package bank.maggy.identity.api;

import java.util.UUID;
import io.swagger.v3.oas.annotations.media.Schema;

public record CustomerResponse(
        @Schema(description = "Identificador único do cadastro.") UUID customerId,
        @Schema(description = "Nome de exibição fictício.", example = "Maria Silva") String displayName,
        @Schema(description = "Nome de usuário utilizado no login.", example = "maria.silva") String username,
        @Schema(description = "Novos cadastros administrativos só ficam READY após confirmação do financeiro. READY histórico não comprova conta.", allowableValues = {"PENDING", "READY", "OPENING_FAILED"}) String accountStatus) { }
