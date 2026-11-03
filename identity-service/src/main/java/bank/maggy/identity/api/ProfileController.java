package bank.maggy.identity.api;

import bank.maggy.identity.PersonalAccess;
import bank.maggy.identity.application.PersonalProfile;
import bank.maggy.identity.domain.Customer;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ProfileController {
    private final PersonalProfile profile;
    public ProfileController(PersonalProfile profile) { this.profile = profile; }

    @GetMapping("/api/identity/profile")
    @Operation(summary = "Consulta o próprio perfil", security = @SecurityRequirement(name = "basicAuth"))
    public ProfileResponse get(@RequestAttribute(PersonalAccess.CUSTOMER) Customer customer) { return profile.profile(customer); }

    @PatchMapping("/api/identity/profile")
    @Operation(summary = "Altera o próprio nome de exibição", security = @SecurityRequirement(name = "basicAuth"))
    public ProfileResponse name(@RequestAttribute(PersonalAccess.CUSTOMER) Customer customer, @Valid @RequestBody ProfileRequest body) { return profile.changeName(customer, body.displayName()); }

    @PatchMapping("/api/identity/profile/password")
    @Operation(summary = "Altera a própria senha", security = @SecurityRequirement(name = "basicAuth"))
    public ProfileResponse password(@RequestAttribute(PersonalAccess.CUSTOMER) Customer customer, @Valid @RequestBody PasswordChangeRequest body) { return profile.changePassword(customer, body.newPassword()); }
}
