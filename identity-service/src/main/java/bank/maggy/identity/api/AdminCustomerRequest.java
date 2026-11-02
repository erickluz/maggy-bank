package bank.maggy.identity.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record AdminCustomerRequest(
        @NotNull UUID requestId,
        @NotBlank @Size(max = 120) String displayName,
        @NotBlank @Pattern(regexp = "[a-zA-Z0-9._-]{3,60}") String username) { }
