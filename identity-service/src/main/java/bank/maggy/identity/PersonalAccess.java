package bank.maggy.identity;

import bank.maggy.identity.application.AuthenticationService;
import bank.maggy.identity.domain.Customer;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class PersonalAccess implements WebMvcConfigurer {
    public static final String CUSTOMER = "bank.maggy.identity.authenticatedCustomer";
    private final AuthenticationService authentication;

    public PersonalAccess(AuthenticationService authentication) { this.authentication = authentication; }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override
            public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
                String authorization = request.getHeader(HttpHeaders.AUTHORIZATION);
                if (authorization == null || authorization.length() <= 6 || !authorization.regionMatches(true, 0, "Basic ", 0, 6))
                    throw AuthenticationService.unauthorized();
                try {
                    String credentials = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(Base64.getDecoder().decode(authorization.substring(6)))).toString();
                    int separator = credentials.indexOf(':');
                    if (separator < 1) throw AuthenticationService.unauthorized();
                    Customer customer = authentication.authenticateCustomer(credentials.substring(0, separator), credentials.substring(separator + 1));
                    request.setAttribute(CUSTOMER, customer);
                    response.setHeader("Cache-Control", "no-store");
                    return true;
                } catch (IllegalArgumentException | CharacterCodingException ex) {
                    throw AuthenticationService.unauthorized();
                }
            }
        }).addPathPatterns("/api/identity/profile", "/api/identity/profile/**");
    }
}
