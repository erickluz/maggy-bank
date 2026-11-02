package bank.maggy.finance;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.server.ResponseStatusException;

@Configuration
public class AdministrativeAccess implements WebMvcConfigurer {
    private final RestClient client;
    private final String key;
    private final JdbcTemplate jdbc;
    public record Principal(UUID userId, List<String> permissions) { }

    public AdministrativeAccess(@Value("${maggy.users-url:http://localhost:8083}") String url,
                                @Value("${maggy.internal-key}") String key, JdbcTemplate jdbc) {
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2))
                .followRedirects(HttpClient.Redirect.NEVER).build());
        factory.setReadTimeout(Duration.ofSeconds(3));
        client = RestClient.builder().baseUrl(url).requestFactory(factory).build();
        this.key = key;
        this.jdbc = jdbc;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override
            public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
                response.setHeader("Cache-Control", "no-store");
                String authorization = request.getHeader("Authorization");
                if (authorization == null || authorization.length() > 1024 || !authorization.regionMatches(true, 0, "Basic ", 0, 6))
                    throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Autenticação administrativa necessária.");
                Principal principal;
                try {
                    principal = client.get().uri("/internal/users/authenticate").header("Authorization", authorization)
                            .header("X-Internal-Key", key).retrieve()
                            .onStatus(status -> status.value() == 401, (req, res) -> { throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Credenciais administrativas inválidas."); })
                            .onStatus(status -> status.value() == 429, (req, res) -> { throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Muitas tentativas de autenticação."); })
                            .onStatus(status -> status.value() != 200, (req, res) -> { throw unavailable(); })
                            .body(Principal.class);
                } catch (RestClientException ex) { throw unavailable(); }
                if (principal == null || principal.userId() == null || principal.permissions() == null) throw unavailable();
                String permission = request.getRequestURI().contains("/transfers") ? "transactions:read" : "accounts:read";
                if (!principal.permissions().contains(permission)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Acesso não permitido.");
                request.setAttribute("administrativeUserId", principal.userId());
                Long event = jdbc.queryForObject("INSERT INTO financial_access_audit(actor_id, resource_path, response_status) VALUES (?, ?, 0) RETURNING id",
                        Long.class, principal.userId(), request.getRequestURI());
                request.setAttribute("financialAccessAuditId", event);
                return true;
            }

            @Override
            public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
                Object event = request.getAttribute("financialAccessAuditId");
                if (event != null) jdbc.update("UPDATE financial_access_audit SET response_status = ? WHERE id = ?", response.getStatus(), event);
            }
        }).addPathPatterns("/api/admin/finance/**");
    }

    private ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Autenticação administrativa indisponível.");
    }
}
