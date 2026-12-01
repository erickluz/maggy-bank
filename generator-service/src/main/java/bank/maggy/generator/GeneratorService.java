package bank.maggy.generator;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.Connection;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@Service
class GeneratorService {
    record ConfigAccount(String username, String password) { }
    record Config(List<ConfigAccount> accounts) { }
    record Account(String accountNumber, long balanceCents) { }
    record Participant(String accountNumber, String authorization) { }
    record Operation(UUID requestId, String sourceNumber, String destinationNumber, long amountCents, String state, int attempts, Instant createdAt, Instant updatedAt, Instant nextRetryAt, String result) { }
    record Status(String state, int targetPerMinute, int minPerMinute, int maxPerMinute, Double effectivePerMinute, int inFlight, long started, long completed, long rejected, long uncertain, int eligibleAccounts, String blockedReason, String persistence, Instant observationStartedAt, String lastError, List<Operation> operations) { }
    private final JdbcTemplate db;
    private final DataSource dataSource;
    private final ObjectMapper json;
    private final String financeUrl, configPath;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build();
    private final ExecutorService workers = new ThreadPoolExecutor(0, 2, 30, TimeUnit.SECONDS, new SynchronousQueue<>(), new ThreadPoolExecutor.AbortPolicy());
    private final AtomicInteger inFlight = new AtomicInteger();
    private final Instant observationStartedAt = Instant.now();
    private volatile boolean running;
    private volatile int rate = 6;
    private volatile String lastError;
    private long nextAt;
    private int cursor;
    private final AtomicBoolean checkingEligibility = new AtomicBoolean();
    private volatile long nextEligibilityCheckAt;
    private String blockedReason = "Contas de simulação ainda não verificadas.";
    private List<Participant> participants = List.of();
    private Connection instanceLock;

    GeneratorService(JdbcTemplate db, DataSource dataSource, ObjectMapper json,
            @Value("${FINANCE_URL:http://localhost:8082}") String financeUrl,
            @Value("${GENERATOR_ACCOUNTS_FILE:}") String configPath) {
        this.db = db; this.dataSource = dataSource; this.json = json; this.financeUrl = financeUrl; this.configPath = configPath;
    }
    @PostConstruct void initialize() throws Exception {
        instanceLock = dataSource.getConnection();
        try (var query = instanceLock.prepareStatement("SELECT pg_try_advisory_lock(716839104)"); var rows = query.executeQuery()) {
            rows.next(); if (!rows.getBoolean(1)) throw new IllegalStateException("Outra instância do gerador já está ativa.");
        }
        db.update("UPDATE generator_operation SET state='UNCERTAIN', updated_at=now(), next_retry_at=now()+interval '5 seconds', result='Reinício durante a operação' WHERE state='IN_FLIGHT'");
    }
    @PreDestroy void close() throws Exception { running = false; workers.shutdown(); if (instanceLock != null) instanceLock.close(); }
    private ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }
    private HttpResponse<String> call(String method, String path, String authorization, String body) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(financeUrl + path)).timeout(Duration.ofSeconds(8)).header("Authorization", authorization).header("Accept", "application/json");
        if (body == null) b.GET(); else b.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        return http.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }
    private Account account(Participant p) throws Exception {
        var response = call("GET", "/api/finance/account", p.authorization(), null);
        if (response.statusCode()!=200) throw new IllegalStateException("Conta de simulação indisponível ou credenciais inválidas.");
        return json.readValue(response.body(), Account.class);
    }
    private List<Participant> loadAccounts() {
        try {
            if (configPath.isBlank()) throw new IllegalArgumentException();
            Config config = json.readValue(Files.readString(Path.of(configPath)), Config.class);
            if (config.accounts()==null || config.accounts().size()<2 || config.accounts().size()>10) throw new IllegalArgumentException();
            List<Participant> result = new ArrayList<>(); Set<String> numbers = new HashSet<>();
            for (var item : config.accounts()) {
                if (item.username()==null || item.username().isBlank() || item.password()==null || item.password().isBlank() || item.username().contains(":")) throw new IllegalArgumentException();
                String auth = "Basic " + Base64.getEncoder().encodeToString((item.username()+":"+item.password()).getBytes(StandardCharsets.UTF_8));
                Participant temp = new Participant("", auth); Account a = account(temp);
                if (a.accountNumber()==null || !numbers.add(a.accountNumber())) throw new IllegalArgumentException();
                result.add(new Participant(a.accountNumber(), auth));
            }
            return List.copyOf(result);
        } catch (Exception ex) { throw conflict("Configure ao menos duas contas de simulação distintas e disponíveis."); }
    }
    synchronized Status start() { if (!lockValid()) throw conflict("Bloqueio da instância indisponível; reinicie o gerador."); if (!running) { participants = loadAccounts(); blockedReason=null; running=true; nextAt=0; lastError=null; } return status(); }
    synchronized Status pause() { running=false; return status(); }
    synchronized Status rate(int value) { if (value<1 || value>60) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Taxa deve estar entre 1 e 60 tentativas por minuto."); rate=value; nextAt=0; return status(); }
    @Scheduled(fixedDelay=1000, initialDelay=100) void refreshEligibility() {
        if (running || System.currentTimeMillis()<nextEligibilityCheckAt || !checkingEligibility.compareAndSet(false,true)) return;
        Thread.ofVirtual().start(() -> {
            try {
                var verified=loadAccounts();
                synchronized(this) { if (!running) { participants=verified; blockedReason=null; } }
                nextEligibilityCheckAt=System.currentTimeMillis()+30000;
            } catch (Exception ex) {
                synchronized(this) { if (!running) { participants=List.of(); blockedReason="Configure ao menos duas contas de simulação distintas e disponíveis."; } }
                nextEligibilityCheckAt=System.currentTimeMillis()+5000;
            } finally { checkingEligibility.set(false); }
        });
    }
    private boolean lockValid() { try { return instanceLock!=null && instanceLock.isValid(2); } catch (Exception ex) { return false; } }
    @Scheduled(fixedDelay=250) void tick() {
        synchronized(this) {
            if (!running || System.currentTimeMillis()<nextAt || inFlight.get()>=2) return;
            if (!lockValid()) { running=false; lastError="Bloqueio da instância perdido; reinicie o gerador."; return; }
            nextAt=System.currentTimeMillis()+60000L/rate;
            int selected=Math.floorMod(cursor++, participants.size());
            Participant source=participants.get(selected);
            Participant destination=participants.get((selected+1) % participants.size());
            Participant dst=destination;
            inFlight.incrementAndGet();
            try { workers.execute(() -> { try { generate(source,dst); } finally { inFlight.decrementAndGet(); } }); }
            catch (RejectedExecutionException ex) { inFlight.decrementAndGet(); lastError="Capacidade temporariamente indisponível."; }
        }
    }
    private void generate(Participant source, Participant destination) {
        try {
            Account account=account(source);
            if (account.balanceCents()<=0) { lastError="Conta selecionada sem saldo disponível."; return; }
            long amount=Math.min(account.balanceCents(), ThreadLocalRandom.current().nextLong(1,1001)); UUID id=UUID.randomUUID();
            synchronized(this) {
                if (!running) return;
                db.update("INSERT INTO generator_operation(request_id,source_number,destination_number,amount_cents,state,attempts) VALUES (?,?,?,?, 'IN_FLIGHT',1)",id,source.accountNumber(),destination.accountNumber(),amount);
            }
            send(id,source,destination.accountNumber(),amount,false);
        } catch (Exception ex) { lastError="Não foi possível consultar a conta ou registrar a intenção."; }
    }
    private void send(UUID id, Participant source, String destination, long amount, boolean retry) {
        try {
            String body=json.writeValueAsString(Map.of("requestId",id,"destinationAccountNumber",destination,"amountCents",amount));
            HttpRequest request=HttpRequest.newBuilder(URI.create(financeUrl+"/api/finance/transfers"))
                    .timeout(Duration.ofSeconds(8)).header("Authorization",source.authorization())
                    .header("Accept","application/json").header("Content-Type","application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body)).build();
            CompletableFuture<HttpResponse<String>> future;
            synchronized(this) {
                if (!retry && !running) { finish(id,"UNCERTAIN","Pausada antes do envio; requer reconciliação"); return; }
                future=http.sendAsync(request,HttpResponse.BodyHandlers.ofString());
            }
            var response=future.get(10,TimeUnit.SECONDS);
            int code=response.statusCode();
            if(code==201) finish(id,"COMPLETED","Transferência concluída");
            else if(!retry && (code==400 || code==401 || code==403 || code==409 || code==422 || code==429)) finish(id,"REJECTED","Solicitação rejeitada: HTTP "+code);
            else finish(id,"UNCERTAIN","Resultado desconhecido: HTTP "+code);
        } catch(Exception ex) { finish(id,"UNCERTAIN","Resultado desconhecido: serviço indisponível ou resposta perdida"); }
    }
    private void finish(UUID id,String state,String message) {
        db.update("UPDATE generator_operation SET state=?,result=?,updated_at=now(),next_retry_at=CASE WHEN ?='UNCERTAIN' THEN now()+interval '5 seconds' ELSE NULL END WHERE request_id=?",state,message,state,id);
        if(!state.equals("COMPLETED")) lastError=message;
    }
    synchronized Status reconcile(UUID id) {
        Operation op=operation(id); if (!op.state().equals("UNCERTAIN")) throw conflict("A operação não está incerta.");
        if (op.attempts()>=3) throw conflict("Limite de repetição atingido; consulte extrato e apoio administrativo.");
        if (op.nextRetryAt()!=null && op.nextRetryAt().isAfter(Instant.now())) throw conflict("Aguarde o intervalo antes de reconciliar.");
        if (participants.isEmpty()) participants=loadAccounts();
        Participant source=participants.stream().filter(p->p.accountNumber().equals(op.sourceNumber())).findFirst().orElseThrow(()->conflict("A conta de origem não está configurada."));
        if (inFlight.get()>=2) throw conflict("Capacidade de execução ocupada.");
        int changed=db.update("UPDATE generator_operation SET state='IN_FLIGHT',attempts=attempts+1,updated_at=now() WHERE request_id=? AND state='UNCERTAIN'",id);
        if(changed!=1) throw conflict("Operação já em andamento.");
        inFlight.incrementAndGet();
        try { workers.execute(()->{ try {
            try { var response=call("GET","/api/finance/transfers/"+id,source.authorization(),null);
                if(response.statusCode()==200) finish(id,"COMPLETED","Comprovante encontrado");
                else if(response.statusCode()==404) send(id,source,op.destinationNumber(),op.amountCents(),true);
                else finish(id,"UNCERTAIN","Consulta inconclusiva: HTTP "+response.statusCode());
            } catch(Exception ex) { finish(id,"UNCERTAIN","Consulta inconclusiva: serviço indisponível"); }
        } finally { inFlight.decrementAndGet(); } }); }
        catch(RejectedExecutionException ex) { inFlight.decrementAndGet(); finish(id,"UNCERTAIN","Capacidade temporariamente indisponível"); throw conflict("Capacidade de execução ocupada."); }
        return status();
    }
    private Operation row(java.sql.ResultSet r) throws java.sql.SQLException {
        var next=r.getTimestamp("next_retry_at");
        return new Operation(r.getObject("request_id",UUID.class),r.getString("source_number"),r.getString("destination_number"),r.getLong("amount_cents"),r.getString("state"),r.getInt("attempts"),r.getTimestamp("created_at").toInstant(),r.getTimestamp("updated_at").toInstant(),next==null?null:next.toInstant(),r.getString("result"));
    }
    List<Operation> operations(int page, int size) {
        if (page<0 || size<1 || size>100 || page>1000000) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Paginação inválida.");
        return db.query("SELECT * FROM generator_operation ORDER BY created_at DESC,request_id DESC LIMIT ? OFFSET ?", (r,n)->row(r),size,(long)page*size);
    }
    private Operation operation(UUID id) { var result=db.query("SELECT * FROM generator_operation WHERE request_id=?",(r,n)->row(r),id); if(result.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Operação não encontrada."); return result.get(0); }
    synchronized Status status() {
        if (inFlight.get()==0) db.update("UPDATE generator_operation SET state='UNCERTAIN', updated_at=now(), next_retry_at=now()+interval '5 seconds', result='Resultado desconhecido após interrupção' WHERE state='IN_FLIGHT'");
        var counts=db.queryForMap("SELECT count(*) started, count(*) FILTER (WHERE state='COMPLETED') completed, count(*) FILTER (WHERE state='REJECTED') rejected, count(*) FILTER (WHERE state='UNCERTAIN') uncertain FROM generator_operation");
        return new Status(running?"RUNNING":"PAUSED",rate,1,60,null,inFlight.get(),((Number)counts.get("started")).longValue(),((Number)counts.get("completed")).longValue(),((Number)counts.get("rejected")).longValue(),((Number)counts.get("uncertain")).longValue(),participants.size(),blockedReason,"DURABLE",observationStartedAt,lastError,db.query("SELECT * FROM generator_operation ORDER BY CASE state WHEN 'IN_FLIGHT' THEN 0 WHEN 'UNCERTAIN' THEN 1 ELSE 2 END, created_at DESC LIMIT 50",(r,n)->row(r)));
    }
}
