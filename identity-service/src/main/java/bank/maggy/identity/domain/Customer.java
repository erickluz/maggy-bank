package bank.maggy.identity.domain;

import java.util.UUID;

public record Customer(UUID id, String displayName, String username, String passwordHash, String accountStatus,
                       boolean passwordChangeRequired) {
    public Customer(UUID id, String displayName, String username, String passwordHash, String accountStatus) {
        this(id, displayName, username, passwordHash, accountStatus, false);
    }
}
