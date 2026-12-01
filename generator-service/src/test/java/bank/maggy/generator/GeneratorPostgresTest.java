package bank.maggy.generator;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Predicate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.servlet.context.ServletWebServerApplicationContext;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

/** Runs only against an explicitly configured, dedicated test PostgreSQL instance. */
@EnabledIfEnvironmentVariable(named = "GENERATOR_TEST_DB_URL", matches = ".+")
@EnabledIfEnvironmentVariable(named = "GENERATOR_TEST_DB_USER", matches = ".+")
@EnabledIfEnvironmentVariable(named = "GENERATOR_TEST_DB_PASSWORD", matches = ".+")
class GeneratorPostgresTest {
    private static final String FIRST_ACCOUNT = "100001";
    private static final String SECOND_ACCOUNT = "100002";
    private final ObjectMapper json = new ObjectMapper();
    private final HttpClient http = HttpClient.newHttpClient();
    @TempDir Path directory;

    @Test
    void exposesControlsWithoutAuthorizationAndRejectsInvalidConfigurationAndRates() throws Exception {
        try (Boundaries boundaries = new Boundaries();
             RunningGenerator generator = start(boundaries, directory.resolve("missing.json"), schema())) {
            JsonNode initial = generator.status();
            assertThat(initial.path("state").asText()).isEqualTo("PAUSED");
            assertThat(initial.path("targetPerMinute").asInt()).isEqualTo(6);
            assertThat(initial.path("minPerMinute").asInt()).isEqualTo(1);
            assertThat(initial.path("maxPerMinute").asInt()).isEqualTo(60);
            assertThat(generator.call("POST", "/start", null, "{}").statusCode()).isEqualTo(409);
            for (String invalid : new String[] {"0", "61", "null", "4.5"}) {
                assertThat(generator.call("PUT", "/rate", null, "{\"targetPerMinute\":" + invalid + "}")
                        .statusCode()).isEqualTo(400);
            }
            assertThat(generator.call("GET", "/operations?page=0&size=10", null, null).statusCode()).isEqualTo(200);
            assertThat(generator.status().path("targetPerMinute").asInt()).isEqualTo(6);
            assertThat(generator.status().path("started").asLong()).isZero();
            assertThat(json.writeValueAsString(initial)).doesNotContain("fixture");
            assertThat(boundaries.transfers).isEmpty();
        }
    }

    @Test
    void becomesEligibleAfterMissingAccountFileIsCreatedWhilePaused() throws Exception {
        Path accountFile = directory.resolve("accounts-created-later.json");
        try (Boundaries boundaries = new Boundaries();
             RunningGenerator generator = start(boundaries, accountFile, schema())) {
            JsonNode initial = generator.waitFor(status -> !status.path("blockedReason").asText().isBlank());
            assertThat(initial.path("state").asText()).isEqualTo("PAUSED");
            assertThat(initial.path("eligibleAccounts").asInt()).isZero();
            assertThat(generator.call("POST", "/start", null, "{}").statusCode()).isEqualTo(409);
            assertThat(generator.status().path("started").asLong()).isZero();
            assertThat(boundaries.transfers).isEmpty();

            Files.writeString(accountFile, """
                    {"accounts":[{"username":"first","password":"fixture"},{"username":"second","password":"fixture"}]}
                    """);
            JsonNode eligible = generator.waitFor(status -> status.path("eligibleAccounts").asInt() == 2);
            assertThat(eligible.path("state").asText()).isEqualTo("PAUSED");
            assertThat(eligible.path("blockedReason").isNull()).isTrue();
            assertThat(generator.success("POST", "/start", "{}").path("state").asText()).isEqualTo("RUNNING");
            assertThat(generator.success("POST", "/pause", "{}").path("state").asText()).isEqualTo("PAUSED");
            assertThat(generator.status().path("started").asLong()).isZero();
            assertThat(boundaries.transfers).isEmpty();
        }
    }
    @Test
    void rotatesSourcesAndStopsSchedulingOnPauseEvenWithRequestsInFlight() throws Exception {
        try (Boundaries boundaries = new Boundaries();
             RunningGenerator generator = start(boundaries, accounts(), schema())) {
            generator.waitFor(status -> status.path("eligibleAccounts").asInt() == 2);
            boundaries.blockTransfers.set(true);
            generator.success("PUT", "/rate", "{\"targetPerMinute\":60}");
            generator.success("POST", "/start", "{}");
            generator.waitFor(status -> status.path("inFlight").asInt() == 2 && boundaries.transfers.size() == 2);
            await().during(Duration.ofMillis(1250)).atMost(Duration.ofSeconds(3))
                    .until(() -> boundaries.transfers.size() == 2 && generator.status().path("inFlight").asInt() == 2);
            var sent = boundaries.transfers.stream().toList();
            assertThat(sent).extracting(Transfer::source).containsExactlyInAnyOrder(FIRST_ACCOUNT, SECOND_ACCOUNT);
            assertThat(sent).extracting(transfer -> transfer.data().path("requestId").asText()).doesNotHaveDuplicates();
            for (Transfer transfer : sent) {
                assertThat(transfer.data().path("destinationAccountNumber").asText()).isNotEqualTo(transfer.source());
                assertThat(transfer.data().path("amountCents").asLong()).isBetween(1L, 100L);
            }
            JsonNode paused = generator.success("POST", "/pause", "{}");
            assertThat(paused.path("state").asText()).isEqualTo("PAUSED");
            assertThat(paused.path("inFlight").asInt()).isEqualTo(2);
            boundaries.releaseTransfers.countDown();
            generator.waitFor(status -> status.path("completed").asLong() == 2 && status.path("inFlight").asInt() == 0);
            await().during(Duration.ofMillis(1250)).atMost(Duration.ofSeconds(3))
                    .until(() -> boundaries.transfers.size() == 2);

            assertThat(generator.success("PUT", "/rate", "{\"targetPerMinute\":1}")
                    .path("targetPerMinute").asInt()).isEqualTo(1);
            generator.success("POST", "/start", "{}");
            generator.waitFor(status -> status.path("completed").asLong() == 3);
            generator.success("POST", "/pause", "{}");
            JsonNode firstPage = generator.success("GET", "/operations?page=0&size=2", null);
            JsonNode secondPage = generator.success("GET", "/operations?page=1&size=2", null);
            JsonNode emptyPage = generator.success("GET", "/operations?page=2&size=2", null);
            assertThat(firstPage.size()).isEqualTo(2);
            assertThat(secondPage.size()).isEqualTo(1);
            assertThat(emptyPage).isEmpty();
            assertThat(Instant.parse(firstPage.get(1).path("createdAt").asText()))
                    .isAfter(Instant.parse(secondPage.get(0).path("createdAt").asText()));
        }
    }

    @Test
    void restartsPausedAndReconcilesThePersistedIntentionWithoutChangingItsPayload() throws Exception {
        String testSchema = schema();
        Path accounts = accounts();
        try (Boundaries boundaries = new Boundaries()) {
            boundaries.transferStatus.set(503);
            boundaries.dropNextTransferResponse.set(true);
            Transfer original;
            String requestId;
            try (RunningGenerator first = start(boundaries, accounts, testSchema)) {
                first.success("POST", "/start", "{}");
                JsonNode uncertain = first.waitFor(status -> status.path("uncertain").asLong() == 1
                        && status.path("inFlight").asInt() == 0);
                first.success("POST", "/pause", "{}");
                original = boundaries.transfers.element();
                requestId = original.data().path("requestId").asText();
                assertThat(operation(uncertain, requestId).path("state").asText()).isEqualTo("UNCERTAIN");
            }
            // Recreate the durable state at the point where a process could have stopped without recording a response.
            try (var connection = java.sql.DriverManager.getConnection(dbUrl(testSchema), env("USER"), env("PASSWORD"));
                 var statement = connection.prepareStatement(
                         "UPDATE generator_operation SET state = 'IN_FLIGHT', next_retry_at = NULL WHERE request_id = ?")) {
                statement.setObject(1, UUID.fromString(requestId));
                assertThat(statement.executeUpdate()).isEqualTo(1);
            }
            try (RunningGenerator restarted = start(boundaries, accounts, testSchema)) {
                JsonNode status = restarted.status();
                assertThat(status.path("state").asText()).isEqualTo("PAUSED");
                assertThat(status.path("started").asLong()).isEqualTo(1);
                assertThat(status.path("uncertain").asLong()).isEqualTo(1);
                assertThat(operation(status, requestId).path("nextRetryAt").isTextual()).isTrue();
                var tooEarly = restarted.call("POST", "/reconcile/" + requestId, null, "{}");
                assertThat(tooEarly.statusCode()).isEqualTo(409);
                assertThat(tooEarly.body()).contains("Aguarde");

                for (int expectedAttempts : new int[] {2, 3}) {
                    JsonNode previous = operation(restarted.status(), requestId);
                    String retryAt = previous.path("nextRetryAt").asText();
                    if (!retryAt.isBlank() && !retryAt.equals("null")) {
                        await().atMost(Duration.ofSeconds(7)).until(() -> !Instant.now().isBefore(Instant.parse(retryAt)));
                    }
                    restarted.success("POST", "/reconcile/" + requestId, "{}");
                    restarted.waitFor(current -> {
                        JsonNode attempt = operation(current, requestId);
                        return attempt.path("attempts").asInt() == expectedAttempts
                                && attempt.path("state").asText().equals("UNCERTAIN")
                                && current.path("inFlight").asInt() == 0;
                    });
                }
                assertThat(restarted.call("POST", "/reconcile/" + requestId, null, "{}").statusCode()).isEqualTo(409);
                assertThat(operation(restarted.status(), requestId).path("state").asText()).isEqualTo("UNCERTAIN");
                assertThat(boundaries.receiptRequests).containsExactly(requestId, requestId);
                assertThat(boundaries.transfers).containsExactly(original, original, original);
            }
        }
    }

    private Path accounts() throws IOException {
        return Files.writeString(directory.resolve("accounts.json"), """
                {"accounts":[{"username":"first","password":"fixture"},{"username":"second","password":"fixture"}]}
                """);
    }

    private String schema() {
        return "qa_" + UUID.randomUUID().toString().replace("-", "");
    }

    private static String env(String suffix) {
        return System.getenv("GENERATOR_TEST_DB_" + suffix);
    }

    private static String dbUrl(String schema) {
        String url = env("URL");
        return url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema;
    }

    private RunningGenerator start(Boundaries boundaries, Path accounts, String schema) {
        ServletWebServerApplicationContext context = (ServletWebServerApplicationContext)
                new SpringApplicationBuilder(GeneratorApplication.class).run(
                        "--server.port=0", "--server.address=127.0.0.1",
                        "--spring.datasource.url=" + dbUrl(schema),
                        "--spring.datasource.username=" + env("USER"),
                        "--spring.datasource.password=" + env("PASSWORD"),
                        "--spring.flyway.default-schema=" + schema,
                        "--FINANCE_URL=" + boundaries.url(), "--USERS_URL=" + boundaries.url(),
                        "--INTERNAL_API_KEY=qa-internal", "--GENERATOR_ACCOUNTS_FILE=" + accounts);
        return new RunningGenerator(context);
    }

    private static JsonNode operation(JsonNode status, String requestId) {
        for (JsonNode operation : status.path("operations")) {
            if (operation.path("requestId").asText().equals(requestId)) {
                return operation;
            }
        }
        throw new AssertionError("Intenção ausente: " + requestId);
    }

    private final class RunningGenerator implements AutoCloseable {
        private final ServletWebServerApplicationContext context;

        private RunningGenerator(ServletWebServerApplicationContext context) {
            this.context = context;
        }

        private HttpResponse<String> call(String method, String path, String authorization, String body)
                throws IOException, InterruptedException {
            var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:"
                    + context.getWebServer().getPort() + "/api/generator" + path)).timeout(Duration.ofSeconds(10));
            if (authorization != null) {
                request.header("Authorization", authorization);
            }
            if (body != null) {
                request.header("Content-Type", "application/json");
            }
            return http.send(request.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                    : HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
        }

        private JsonNode success(String method, String path, String body) throws Exception {
            var response = call(method, path, null, body);
            assertThat(response.statusCode()).as("%s %s", method, path).isEqualTo(200);
            return json.readTree(response.body());
        }

        private JsonNode status() throws Exception {
            return success("GET", "", null);
        }

        private JsonNode waitFor(Predicate<JsonNode> predicate) throws Exception {
            await().atMost(Duration.ofSeconds(9)).until(() -> predicate.test(status()));
            return status();
        }

        @Override public void close() {
            context.close();
        }
    }

    private record Transfer(String source, JsonNode data) {}

    private final class Boundaries implements AutoCloseable {
        private final HttpServer server;
        private final java.util.concurrent.ExecutorService executor = Executors.newCachedThreadPool();
        private final ConcurrentLinkedQueue<Transfer> transfers = new ConcurrentLinkedQueue<>();
        private final ConcurrentLinkedQueue<String> receiptRequests = new ConcurrentLinkedQueue<>();
        private final AtomicInteger transferStatus = new AtomicInteger(201);
        private final AtomicBoolean dropNextTransferResponse = new AtomicBoolean();
        private final AtomicBoolean blockTransfers = new AtomicBoolean();
        private final CountDownLatch releaseTransfers = new CountDownLatch(1);

        private Boundaries() throws IOException {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.setExecutor(executor);
            server.createContext("/api/finance/account", this::account);
            server.createContext("/api/finance/transfers", this::transfer);
            server.start();
        }

        private String url() {
            return "http://127.0.0.1:" + server.getAddress().getPort();
        }

        private String source(HttpExchange exchange) {
            return switch (exchange.getRequestHeaders().getFirst("Authorization")) {
                case "Basic Zmlyc3Q6Zml4dHVyZQ==" -> FIRST_ACCOUNT;
                case "Basic c2Vjb25kOmZpeHR1cmU=" -> SECOND_ACCOUNT;
                case null, default -> throw new AssertionError("Credencial fictícia de origem inesperada");
            };
        }

        private void account(HttpExchange exchange) throws IOException {
            reply(exchange, 200, "{\"accountNumber\":\"" + source(exchange)
                    + "\",\"balanceCents\":100,\"currency\":\"BRL\"}");
        }

        private void transfer(HttpExchange exchange) throws IOException {
            if (exchange.getRequestMethod().equals("GET")) {
                receiptRequests.add(exchange.getRequestURI().getPath().substring("/api/finance/transfers/".length()));
                reply(exchange, 404, "{}");
                return;
            }
            transfers.add(new Transfer(source(exchange), json.readTree(exchange.getRequestBody())));
            if (dropNextTransferResponse.getAndSet(false)) {
                exchange.close();
                return;
            }
            if (blockTransfers.get()) {
                try {
                    releaseTransfers.await(7, TimeUnit.SECONDS);
                } catch (InterruptedException exception) {
                    Thread.currentThread().interrupt();
                    exchange.close();
                    return;
                }
            }
            reply(exchange, transferStatus.get(), "{}");
        }

        private void reply(HttpExchange exchange, int status, String body) throws IOException {
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length);
            try (var output = exchange.getResponseBody()) {
                output.write(bytes);
            }
        }

        @Override public void close() {
            releaseTransfers.countDown();
            server.stop(0);
            executor.shutdownNow();
        }
    }
}
