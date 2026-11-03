package bank.maggy.identity.api;

import java.util.UUID;

public record ProfileResponse(UUID customerId, String displayName, String username, boolean passwordChangeRequired) { }
