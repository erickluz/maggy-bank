package bank.maggy.identity.application;

import bank.maggy.identity.api.ProfileResponse;
import bank.maggy.identity.domain.Customer;
import bank.maggy.identity.infrastructure.CustomerRepository;
import java.nio.charset.StandardCharsets;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class PersonalProfile {
    private final CustomerRepository customers;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder();

    public PersonalProfile(CustomerRepository customers) { this.customers = customers; }

    public ProfileResponse profile(Customer customer) { return response(customer); }

    public ProfileResponse changeName(Customer customer, String displayName) {
        Customer updated = new Customer(customer.id(), displayName.trim(), customer.username(), customer.passwordHash(), customer.accountStatus(), customer.passwordChangeRequired());
        customers.update(updated);
        return response(updated);
    }

    public ProfileResponse changePassword(Customer customer, String password) {
        if (password.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A senha deve ter no máximo 72 bytes em UTF-8.");
        Customer updated = new Customer(customer.id(), customer.displayName(), customer.username(), passwords.encode(password), customer.accountStatus(), false);
        customers.update(updated);
        return response(updated);
    }

    private ProfileResponse response(Customer customer) {
        return new ProfileResponse(customer.id(), customer.displayName(), customer.username(), customer.passwordChangeRequired());
    }
}
