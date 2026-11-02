package bank.maggy.users;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class UserAuthentication {
    public record Principal(UUID userId, String username, String displayName, String group, List<String> permissions) { }
    private record User(UUID id, String username, String name, String hash, boolean active) { }
    private record Attempt(int failures, Instant until) { }
    private final JdbcTemplate jdbc;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder();
    private final String dummyHash = passwords.encode(UUID.randomUUID().toString());
    // Bounded, process-local throttling. An external deployment also needs edge rate limiting.
    private final Map<String, Attempt> attempts = new HashMap<>();

    public UserAuthentication(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public Principal authenticate(String authorization) {
        String[] credentials = decode(authorization);
        String username = credentials[0].toLowerCase(Locale.ROOT);
        checkLimit(username);
        User user = jdbc.query("SELECT * FROM administrative_user WHERE username = ?", (rs, row) ->
                new User(rs.getObject("id", UUID.class), rs.getString("username"), rs.getString("display_name"),
                        rs.getString("password_hash"), rs.getBoolean("active")), username).stream().findFirst().orElse(null);
        boolean matches = passwords.matches(credentials[1], user == null ? dummyHash : user.hash());
        if (!matches || user == null || !user.active()) {
            failed(username);
            jdbc.update("INSERT INTO security_audit_event(user_id, action) VALUES (?, 'AUTHENTICATION_FAILED')", user == null ? null : user.id());
            throw unauthorized();
        }
        synchronized (attempts) { attempts.remove(username); }
        jdbc.update("INSERT INTO security_audit_event(user_id, action) VALUES (?, 'AUTHENTICATED')", user.id());
        return new Principal(user.id(), user.username(), user.name(), "ADMINISTRATIVE",
                List.of("customers:create", "customers:read", "customers:update", "accounts:read", "transactions:read"));
    }

    private String[] decode(String header) {
        if (header == null || header.length() > 1024 || !header.regionMatches(true, 0, "Basic ", 0, 6)) throw unauthorized();
        try {
            String decoded = new String(Base64.getDecoder().decode(header.substring(6)), StandardCharsets.UTF_8);
            int colon = decoded.indexOf(':');
            if (colon < 3) throw unauthorized();
            String username = decoded.substring(0, colon);
            String password = decoded.substring(colon + 1);
            if (!username.matches("[a-zA-Z0-9._-]{3,60}") || password.isEmpty() || password.getBytes(StandardCharsets.UTF_8).length > 72)
                throw unauthorized();
            return new String[] { username, password };
        } catch (IllegalArgumentException ex) { throw unauthorized(); }
    }

    private void checkLimit(String username) {
        synchronized (attempts) {
            attempts.entrySet().removeIf(entry -> entry.getValue().until().isBefore(Instant.now()));
            Attempt attempt = attempts.get(username);
            if ((attempt != null && attempt.failures() >= 10) || (attempt == null && attempts.size() >= 10000))
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Muitas tentativas. Aguarde alguns minutos.");
        }
    }

    private void failed(String username) {
        synchronized (attempts) {
            Attempt previous = attempts.get(username);
            if (previous == null && attempts.size() >= 10000) return;
            attempts.put(username, new Attempt(previous == null ? 1 : previous.failures() + 1,
                    previous == null ? Instant.now().plusSeconds(300) : previous.until()));
        }
    }

    private ResponseStatusException unauthorized() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Usuário ou senha inválidos.");
    }
}
