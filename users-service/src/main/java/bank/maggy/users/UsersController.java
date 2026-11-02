package bank.maggy.users;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@SecurityScheme(name = "adminBasic", type = SecuritySchemeType.HTTP, scheme = "basic")
public class UsersController {
    private final UserAuthentication authentication;
    private final byte[] internalKey;

    public UsersController(UserAuthentication authentication, @Value("${maggy.internal-key}") String internalKey) {
        this.authentication = authentication;
        this.internalKey = internalKey.getBytes(StandardCharsets.UTF_8);
    }

    @GetMapping("/api/users/me")
    @Operation(summary = "Valida credenciais administrativas e consulta o usuário atual", security = @SecurityRequirement(name = "adminBasic"))
    public ResponseEntity<UserAuthentication.Principal> me(@RequestHeader(value = "Authorization", required = false) String authorization) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(authentication.authenticate(authorization));
    }

    @GetMapping("/internal/users/authenticate")
    @Operation(summary = "Validação interna de administrador; exige também X-Internal-Key", security = @SecurityRequirement(name = "adminBasic"))
    public ResponseEntity<UserAuthentication.Principal> authenticate(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "X-Internal-Key", required = false) String key) {
        if (key == null || !MessageDigest.isEqual(internalKey, key.getBytes(StandardCharsets.UTF_8)))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Acesso interno negado.");
        return me(authorization);
    }
}
