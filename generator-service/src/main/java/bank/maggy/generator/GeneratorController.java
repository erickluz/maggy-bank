package bank.maggy.generator;
import java.util.UUID;
import io.swagger.v3.oas.annotations.Operation;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/api/generator")
class GeneratorController {
    record Rate(@io.swagger.v3.oas.annotations.media.Schema(type="integer", minimum="1", maximum="60") com.fasterxml.jackson.databind.JsonNode targetPerMinute) { }
    private final GeneratorService service;
    GeneratorController(GeneratorService service) { this.service=service; }
    @Operation(summary="Consulta estado e intenções recentes")
    @GetMapping GeneratorService.Status status() { return service.status(); }
    @Operation(summary="Consulta intenções com paginação")
    @GetMapping("/operations") java.util.List<GeneratorService.Operation> operations(@RequestParam(defaultValue="0") int page, @RequestParam(defaultValue="50") int size) { return service.operations(page,size); }
    @Operation(summary="Inicia após validar contas fictícias configuradas")
    @PostMapping("/start") GeneratorService.Status start() { return service.start(); }
    @Operation(summary="Pausa novas intenções sem cancelar operações em andamento")
    @PostMapping("/pause") GeneratorService.Status pause() { return service.pause(); }
    @Operation(summary="Ajusta taxa-alvo entre 1 e 60 tentativas por minuto")
    @PutMapping("/rate") GeneratorService.Status rate(@RequestBody Rate rate) {
        var value=rate.targetPerMinute();
        if (value==null || !value.isIntegralNumber() || !value.canConvertToInt())
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST,"Taxa deve ser um número inteiro entre 1 e 60.");
        return service.rate(value.intValue());
    }
    @Operation(summary="Reconcilia intenção incerta, preservando UUID e dados")
    @PostMapping("/reconcile/{requestId}") GeneratorService.Status reconcile(@PathVariable UUID requestId) { return service.reconcile(requestId); }
}
