package bank.maggy.identity.application;

import bank.maggy.identity.api.AdminCustomerRequest;
import bank.maggy.identity.api.CustomerResponse;
import bank.maggy.identity.infrastructure.AccountOpeningClient;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AdministrativeCustomers {
    public record Page<T>(List<T> items, long total, int page, int size) { }
    public record Created(CustomerResponse customer, String initialPassword) { }
    private record Registration(UUID id, String name, String username) { }
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final AccountOpeningClient accounts;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder();
    private final SecureRandom random = new SecureRandom();

    public AdministrativeCustomers(JdbcTemplate jdbc, TransactionTemplate transaction, AccountOpeningClient accounts) {
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.accounts = accounts;
    }

    public Page<CustomerResponse> list(String query, int page, int size) {
        validatePage(page, size);
        if (query.length() > 120) throw badRequest("Busca muito longa.");
        String filter = "%" + query.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
        String where = " WHERE display_name ILIKE ? ESCAPE '!' OR username ILIKE ? ESCAPE '!'";
        var items = jdbc.query("SELECT * FROM customer" + where + " ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
                (rs, row) -> new CustomerResponse(rs.getObject("id", UUID.class), rs.getString("display_name"), rs.getString("username"), rs.getString("account_status")),
                filter, filter, size, (long) page * size);
        long total = jdbc.queryForObject("SELECT count(*) FROM customer" + where, Long.class, filter, filter);
        return new Page<>(items, total, page, size);
    }

    public CustomerResponse get(UUID id) {
        return jdbc.query("SELECT * FROM customer WHERE id = ?", (rs, row) -> new CustomerResponse(rs.getObject("id", UUID.class),
                rs.getString("display_name"), rs.getString("username"), rs.getString("account_status")), id)
                .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Cliente não encontrado."));
    }

    public Created create(AdminCustomerRequest request, UUID actor) {
        byte[] bytes = new byte[24];
        random.nextBytes(bytes);
        String password = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        String hash = passwords.encode(password);
        String name = request.displayName().trim();
        boolean inserted = Boolean.TRUE.equals(transaction.execute(status -> {
            // Serializes repeats without holding a database transaction during the remote call.
            jdbc.queryForObject("SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(?::text, 2))) AS lock", Integer.class, request.requestId());
            Registration existing = jdbc.query("SELECT id, creation_display_name, creation_username FROM customer WHERE creation_request_id = ?",
                    (rs, row) -> new Registration(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3)), request.requestId()).stream().findFirst().orElse(null);
            if (existing != null) {
                if (!name.equals(existing.name()) || !request.username().equals(existing.username()))
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Tentativa já utilizada com outros dados.");
                return false;
            }
            UUID id = UUID.randomUUID();
            int changed = jdbc.update("INSERT INTO customer(id, display_name, username, password_hash, account_status, password_change_required, creation_request_id, creation_display_name, creation_username) "
                            + "VALUES (?, ?, ?, ?, 'PENDING', TRUE, ?, ?, ?) ON CONFLICT (username) DO NOTHING",
                    id, name, request.username(), hash, request.requestId(), name, request.username());
            if (changed == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "Nome de usuário já utilizado.");
            audit(actor, id, "CUSTOMER_CREATED");
            return true;
        }));
        UUID id = jdbc.queryForObject("SELECT id FROM customer WHERE creation_request_id = ?", UUID.class, request.requestId());
        CustomerResponse customer = open(id, actor);
        return new Created(customer, inserted ? password : null);
    }

    public CustomerResponse open(UUID id, UUID actor) {
        CustomerResponse customer = get(id);
        boolean success;
        try {
            accounts.open(id, customer.displayName());
            success = true;
        } catch (RestClientException | IllegalStateException ex) {
            success = false;
        }
        boolean confirmed = success;
        transaction.executeWithoutResult(status -> {
            // Never downgrade a confirmed account after another concurrent caller saw a timeout.
            jdbc.update("UPDATE customer SET account_status = ? WHERE id = ? AND (account_status <> 'READY' OR ?)",
                    confirmed ? "READY" : "OPENING_FAILED", id, confirmed);
            audit(actor, id, confirmed ? "ACCOUNT_CONFIRMED" : "ACCOUNT_OPENING_UNCONFIRMED");
        });
        return get(id);
    }

    public CustomerResponse update(UUID id, String name, UUID actor) {
        transaction.executeWithoutResult(status -> {
            if (jdbc.update("UPDATE customer SET display_name = ? WHERE id = ?", name.trim(), id) == 0)
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Cliente não encontrado.");
            audit(actor, id, "CUSTOMER_UPDATED");
        });
        return get(id);
    }

    private void audit(UUID actor, UUID customer, String action) {
        jdbc.update("INSERT INTO customer_audit_event(actor_id, customer_id, action) VALUES (?, ?, ?)", actor, customer, action);
    }

    private void validatePage(int page, int size) {
        if (page < 0 || page > 1000000 || size < 1 || size > 100) throw badRequest("Paginação inválida.");
    }
    private ResponseStatusException badRequest(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
}
