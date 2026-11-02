package bank.maggy.identity.api;

import bank.maggy.identity.AdministrativeAccess;
import bank.maggy.identity.application.AdministrativeCustomers;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/customers")
@SecurityScheme(name = "adminBasic", type = SecuritySchemeType.HTTP, scheme = "basic")
@SecurityRequirement(name = "adminBasic")
public class AdministrativeCustomerController {
    private final AdministrativeCustomers customers;
    public record Update(@NotBlank @Size(max = 120) String displayName) { }

    public AdministrativeCustomerController(AdministrativeCustomers customers) { this.customers = customers; }

    @GetMapping
    @Operation(summary = "Pesquisa clientes com paginação; não retorna credenciais")
    public AdministrativeCustomers.Page<CustomerResponse> list(@RequestParam(defaultValue = "") String query,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return customers.list(query, page, size);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Consulta cadastro; READY histórico não comprova existência de conta")
    public CustomerResponse get(@PathVariable UUID id) { return customers.get(id); }

    @PostMapping
    @Operation(summary = "Cria cliente com senha aleatória e tenta abrir conta imediatamente", description = "Reutilize requestId em falha de rede. Repetições não retornam a senha inicial. Consulte accountStatus e retome a abertura quando necessário.")
    public ResponseEntity<AdministrativeCustomers.Created> create(@Valid @RequestBody AdminCustomerRequest request,
            @Parameter(hidden = true) @RequestAttribute(AdministrativeAccess.ACTOR) UUID actor) {
        return ResponseEntity.status(201).cacheControl(CacheControl.noStore()).body(customers.create(request, actor));
    }

    @PatchMapping("/{id}")
    @Operation(summary = "Edita somente nome de exibição cadastral, sem alterar credenciais ou dados financeiros históricos")
    public CustomerResponse update(@PathVariable UUID id, @Valid @RequestBody Update request,
            @Parameter(hidden = true) @RequestAttribute(AdministrativeAccess.ACTOR) UUID actor) { return customers.update(id, request.displayName(), actor); }

    @PostMapping("/{id}/open-account")
    @Operation(summary = "Retoma abertura idempotente de conta pelo mesmo customerId")
    public CustomerResponse open(@PathVariable UUID id, @Parameter(hidden = true) @RequestAttribute(AdministrativeAccess.ACTOR) UUID actor) { return customers.open(id, actor); }
}
