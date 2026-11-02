package bank.maggy.identity.infrastructure;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class AccountOpeningClient {
    private final RestClient client;
    private final String key;
    record OpenRequest(UUID customerId, String displayName) { }
    record Account(UUID customerId, String accountNumber) { }

    public AccountOpeningClient(@Value("${maggy.finance-url}") String url, @Value("${maggy.internal-key}") String key) {
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2))
                .followRedirects(HttpClient.Redirect.NEVER).build());
        factory.setReadTimeout(Duration.ofSeconds(5));
        client = RestClient.builder().baseUrl(url).requestFactory(factory).build();
        this.key = key;
    }

    public void open(UUID customerId, String displayName) {
        Account account = client.post().uri("/internal/accounts").header("X-Internal-Key", key)
                .body(new OpenRequest(customerId, displayName)).retrieve().body(Account.class);
        if (account == null || !customerId.equals(account.customerId()) || account.accountNumber() == null)
            throw new IllegalStateException("Resposta de abertura inválida.");
    }
}
