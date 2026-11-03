package bank.maggy.identity.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ProfileRequest(@NotBlank(message = "Informe o nome de exibição.")
                             @Size(max = 120, message = "O nome deve ter no máximo 120 caracteres.") String displayName) { }
