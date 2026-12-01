# Contexto para agentes

## Estado atual e fontes

- Para frontend, autenticação administrativa, criação de cliente com conta ou consultas de backoffice, leia `docs/gerenciamento.md`. Esse incremento substitui o escopo anterior de ausência de backoffice. Não adicionar testes automatizados neste incremento; validar builds e registrar verificações manuais realizadas.

- Projeto de estudo com dinheiro fictício. `docs/primeira-iteracao.md` é histórico: ainda descreve token e área do cliente não implementados na SPA atual.
- `contracts/*.yaml` são contratos REST manuais; o Swagger em execução vem das anotações Java. Ao alterar uma interface HTTP, sincronize contratos, anotações e consumidores.
- Administradores usam HTTP Basic, validado em cada chamada no `users-service` por uma interface interna com `X-Internal-Key`. A SPA guarda credenciais somente em memória. Provisionamento e desativação ficam fora da interface; consulte o procedimento em `docs/gerenciamento.md`.
- O cadastro administrativo gera senha aleatória (retornada uma vez), persiste PENDING e tenta abrir conta imediatamente. `requestId` impede duplicação de cadastro; abertura interna é idempotente por `customerId` e credita 100000 centavos uma única vez. Retome falhas pelo mesmo cliente, sem apagar cadastro. READY histórico não prova existência de conta.
- Cadastro e CRUD públicos legados estão bloqueados; use `/api/admin/customers`. `/api/identity/me` continua não implementado. Login pessoal retorna `customerId` e `passwordChangeRequired`; a senha inicial deve ser trocada antes das operações financeiras. As rotas pessoais financeiras usam Basic validado na identidade, separado das credenciais administrativas.
- A SPA atual oferece áreas pessoal e administrativa, sem API Gateway. O Nginx é proxy de infraestrutura. Os módulos Angular ficam em `web/src/app/`; edições cadastrais não alteram dados financeiros históricos.

## Fronteiras e invariantes

- Quatro projetos Maven independentes, Java 21/Spring Boot, sem POM raiz nem Maven Wrapper. Cada serviço é dono de seu banco PostgreSQL e de `src/main/resources/db/migration/`; persistência usa `JdbcTemplate`, não JPA.
- O gerador tem banco próprio, começa pausado e seus controles não exigem autenticação; as APIs financeiras continuam exigindo credenciais pessoais. Leia `docs/gerador-transacoes.md`. Somente contas fictícias configuradas explicitamente são elegíveis, e intenções incertas mantêm UUID e dados para reconciliação.
- No financeiro, `api/FinanceController` chama `application/FinanceService`, que concentra as transações e usa `infrastructure/FinanceStore`. Valores são centavos inteiros (`domain/Money`), não valores decimais em reais.
- Preserve a atomicidade entre saldos, transferência e extratos. A concorrência depende de locks PostgreSQL: advisory locks por cliente/tentativa e `FOR UPDATE` nas duas contas em ordem de UUID. A mesma `requestId` com outros dados retorna conflito. Consulta pessoal de comprovante usa `requestId`; detalhe administrativo usa `transferId`.

## Comandos e verificação

Execute na raiz, com JDK 21 e Maven instalados:

```sh
mvn -f identity-service/pom.xml test
mvn -f finance-service/pom.xml test
mvn -f finance-service/pom.xml "-Dtest=FinanceServiceTest" test
```

- Para um método específico: `"-Dtest=FinanceServiceTest#nomeDoMetodo"`. Os testes rodam pelo Surefire em `test`, inclusive os opcionais de integração; não há etapa separada de Failsafe.
- Para compilar sem executar/compilar testes: `mvn -f <serviço>/pom.xml "-Dmaven.test.skip=true" package`, inclusive `users-service`. Em PowerShell mantenha o argumento entre aspas.
- Em `web/`: `npm ci` e `npm run build`; `npm start` usa `proxy.conf.json` para serviços locais nas portas 8081/8082/8083. O Docker usa Node 24 e serve a SPA com fallback para index.html. Não há tarefas de teste, lint ou formatter configuradas para o frontend.
- Testes financeiros com PostgreSQL exigem banco exclusivo e `FINANCE_TEST_DB_URL`, `FINANCE_TEST_DB_USER`, `FINANCE_TEST_DB_PASSWORD`; aplicam Flyway e simulam autenticação de identidade. Sem a URL, são ignorados.
- `IdentityPostgresTest` exige as três variáveis `IDENTITY_TEST_DB_URL`, `IDENTITY_TEST_DB_USER`, `IDENTITY_TEST_DB_PASSWORD` e a migration de identidade **já aplicada**: esse teste desativa Flyway. Sem qualquer uma delas, é ignorado. Uma suíte verde sem essas variáveis não verifica persistência/concorrência reais.
- `infra/smoke.ps1` ainda exige Bearer token, `/me` e conta automática; não é uma verificação funcional do sistema atual.

## Ambiente local

- `docker compose up -d --build` sobe a aplicação em `http://localhost`. Somente o proxy publica porta (80); serviços (8081/8082/8083) e PostgreSQL não ficam acessíveis diretamente pelo host. Para rodar serviços fora do Docker, providencie PostgreSQL acessível e configure as variáveis de banco.
- O proxy bloqueia `/internal/`; execute chamadas internas pela rede Docker ou por um serviço iniciado diretamente. Swagger da identidade: `/swagger-ui/index.html`; financeiro: `/finance-docs/swagger-ui/index.html`.
- `INTERNAL_API_KEY` deve coincidir nos três serviços (`.env.example`). O SQL de inicialização só roda na criação do volume. Para adicionar o banco de usuários em volume existente, aplique `infra/postgres/add-users.sql`; não apague o volume. Alterar variáveis não altera usuários/senhas existentes. `docker compose down` preserva `postgres_data`.
