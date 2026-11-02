package bank.maggy.users;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.UUID;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@SpringBootApplication
public class UsersApplication {
    public static void main(String[] args) {
        boolean provision = Arrays.asList(args).contains("--provision-admin");
        boolean disable = Arrays.asList(args).contains("--disable-admin");
        var application = new SpringApplication(UsersApplication.class);
        if (provision || disable) application.setWebApplicationType(WebApplicationType.NONE);
        var context = application.run(args);
        if (!provision && !disable) return;
        try (context) {
            String username = System.getenv("ADMIN_USERNAME");
            if (username == null || !username.matches("[a-zA-Z0-9._-]{3,60}"))
                throw new IllegalArgumentException("Defina ADMIN_USERNAME com 3 a 60 letras, números, ponto, hífen ou sublinhado.");
            username = username.toLowerCase(java.util.Locale.ROOT);
            var jdbc = context.getBean(JdbcTemplate.class);
            if (disable) {
                if (jdbc.update("UPDATE administrative_user SET active = false, updated_at = now() WHERE username = ?", username) == 0)
                    throw new IllegalArgumentException("Administrador não encontrado.");
            } else {
                String password = System.getenv("ADMIN_PASSWORD");
                String name = System.getenv("ADMIN_DISPLAY_NAME");
                if (password == null || password.length() < 12 || password.getBytes(StandardCharsets.UTF_8).length > 72)
                    throw new IllegalArgumentException("Defina ADMIN_PASSWORD com pelo menos 12 caracteres e no máximo 72 bytes UTF-8.");
                if (name == null || name.isBlank() || name.length() > 120)
                    throw new IllegalArgumentException("Defina ADMIN_DISPLAY_NAME com 1 a 120 caracteres.");
                jdbc.update("INSERT INTO administrative_user(id, username, display_name, password_hash) VALUES (?, ?, ?, ?) "
                                + "ON CONFLICT (username) DO UPDATE SET display_name = EXCLUDED.display_name, password_hash = EXCLUDED.password_hash, active = true, updated_at = now()",
                        UUID.randomUUID(), username, name.trim(), new BCryptPasswordEncoder().encode(password));
            }
            jdbc.update("INSERT INTO security_audit_event(user_id, action) SELECT id, ? FROM administrative_user WHERE username = ?",
                    disable ? "ADMIN_DISABLED" : "ADMIN_PROVISIONED", username);
        }
    }
}
