package bank.maggy.finance.api;

import bank.maggy.finance.application.FinanceService;
import bank.maggy.finance.infrastructure.FinanceStore;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import java.time.Instant;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/finance")
@SecurityScheme(name = "adminBasic", type = SecuritySchemeType.HTTP, scheme = "basic")
@SecurityRequirement(name = "adminBasic")
public class AdministrativeFinanceController {
    private final FinanceService service;
    private final FinanceStore store;

    public AdministrativeFinanceController(FinanceService service, FinanceStore store) {
        this.service = service;
        this.store = store;
    }

    @GetMapping("/customers/{customerId}/account")
    @Operation(summary = "Consulta administrativa de conta; retorna 404 quando não existe")
    public FinanceService.Account account(@PathVariable UUID customerId) { return service.accountByCustomer(customerId); }

    @GetMapping("/customers/{customerId}/statement")
    @Operation(summary = "Consulta administrativa paginada do extrato, incluindo crédito inicial")
    public FinanceStore.Page<FinanceService.StatementEntry> statement(@PathVariable UUID customerId,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return store.statementPage(service.accountByCustomer(customerId).accountId(), page, size);
    }

    @GetMapping("/transfers")
    @Operation(summary = "Pesquisa transferências concluídas", description = "Período UTC: from inclusivo, to exclusivo. Filtros combinados por AND. Máximo de 100 itens por página.")
    public FinanceStore.Page<FinanceService.Receipt> transfers(@RequestParam(required = false) UUID customerId,
            @RequestParam(defaultValue = "") String accountNumber, @RequestParam(required = false) UUID requestId,
            @RequestParam(required = false) Instant from, @RequestParam(required = false) Instant to,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return store.transfers(customerId, accountNumber, requestId, from, to, page, size);
    }

    @GetMapping("/transfers/{transferId}")
    @Operation(summary = "Consulta detalhe e comprovante por transferId, não por requestId")
    public FinanceService.Receipt transfer(@PathVariable UUID transferId) { return store.transferById(transferId); }
}
