# Maggy Bank

Banco digital fictício para estudo de engenharia de software. Nenhuma operação movimenta dinheiro real. Não use como banco real.

## Gerenciamento administrativo

A SPA Angular permite entrar como administrador, criar e consultar clientes, editar seus nomes e consultar contas, extratos, transferências e comprovantes. Não permite alterar saldos ou executar transações administrativas.

Ao criar cliente, a identidade gera uma senha aleatória, retorna-a uma única vez e tenta abrir imediatamente a conta financeira com R$ 1.000,00 fictícios. Uma falha preserva o cadastro e permite retomar a abertura sem duplicar a conta ou o crédito. Repetir o cadastro com o mesmo `requestId` não duplica cliente nem retorna a senha novamente. Se a resposta inicial se perder, não há recuperação/redefinição de senha neste incremento.

O desenho, contratos, limitações e roteiro manual estão em [docs/gerenciamento.md](docs/gerenciamento.md). A [primeira iteração](docs/primeira-iteracao.md) é histórica; sua autenticação por token não representa a implementação atual.

## Área do cliente

Em `/cliente/login`, clientes entram com o usuário e a senha fornecidos pelo administrador. No primeiro acesso, precisam trocar a senha em **Configurações** antes de consultar a conta ou fazer transferências. Em Configurações podem alterar o nome de exibição e a senha. Podem consultar conta, saldo e extrato, conferir destinatário pelo número da conta ou pelo username único, transferir valores fictícios e consultar/imprimir comprovantes. As contas são abertas no cadastro administrativo; caso não exista conta, procure o administrador.

Uma transferência com resposta incerta permanece pendente em memória nesta aba e pode ser retomada com o mesmo `requestId`. Guarde o identificador exibido antes de recarregar ou fechar: a tentativa em memória será perdida, embora seja possível consultar um comprovante pelo identificador depois de entrar novamente. Um comprovante não encontrado não prova que a operação falhou ou não está em andamento; verifique o extrato e peça apoio administrativo antes de iniciar outra transferência.

## Gerador de transações fictícias

O gerador inicia pausado e usa somente contas de simulação explicitamente preparadas. Para configuração, limites, reconciliação e segurança das credenciais, consulte [docs/gerador-transacoes.md](docs/gerador-transacoes.md). A configuração inicial de contas é obrigatória antes de iniciar a geração.

## Executar localmente

Requer Docker Compose:

```powershell
docker compose up -d --build
```

Para um volume PostgreSQL **já existente**, adicione primeiro o banco do serviço de usuários sem remover dados:

```powershell
docker compose up -d postgres
Get-Content infra/postgres/add-users.sql | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U maggy_admin -d postgres
docker compose up -d --build
```

Não há administrador padrão. Configure no ambiente do terminal `ADMIN_USERNAME`, `ADMIN_DISPLAY_NAME` e `ADMIN_PASSWORD` (mínimo de 12 caracteres, máximo de 72 bytes UTF-8) e execute:

```powershell
docker compose run --rm -e ADMIN_USERNAME -e ADMIN_DISPLAY_NAME -e ADMIN_PASSWORD users --provision-admin
Remove-Item Env:ADMIN_PASSWORD
```

O provisionamento também atualiza a senha e reativa um usuário existente. Para desativar, defina `ADMIN_USERNAME` e execute `docker compose run --rm -e ADMIN_USERNAME users --disable-admin`.

Acesse `http://localhost`. Somente o proxy publica porta. Serviços e PostgreSQL ficam na rede interna. `docker compose down` preserva o volume. Senhas/chaves locais são apenas para estudo isolado. `INTERNAL_API_KEY` deve coincidir nos três serviços; alterar variáveis não altera credenciais de volumes existentes.

## Autenticação e evolução

- Administradores usam HTTP Basic validado no `users-service` em cada chamada; credenciais ficam apenas em memória na SPA. Sair ou recarregar exige novo login. Não há token, sessão nem API Gateway.
- O Nginx é apenas proxy de mesma origem. As interfaces administrativas são protegidas também nos serviços; as antigas rotas públicas de cadastro/CRUD estão bloqueadas.
- Basic não criptografa a senha. Fora do ambiente local, HTTPS é obrigatório inclusive entre serviços. Senhas e Authorization não devem aparecer em logs. A autenticação federativa, possivelmente Keycloak, será um incremento futuro.
- O login pessoal retorna `customerId` e `passwordChangeRequired`, sem token; a SPA mantém Basic pessoal somente em memória, separado do administrativo. Rotas financeiras pessoais validam as credenciais na identidade a cada chamada. `/api/identity/me` continua não implementado.

## Desenvolvimento e verificação

Quatro projetos independentes, Java 21/Maven, PostgreSQL, Flyway e `JdbcTemplate`. Não há POM raiz ou Maven Wrapper.

```powershell
mvn -f users-service/pom.xml "-Dmaven.test.skip=true" package
mvn -f identity-service/pom.xml "-Dmaven.test.skip=true" package
mvn -f finance-service/pom.xml "-Dmaven.test.skip=true" package
```

Em `web/`, execute `npm ci`, `npm run build` ou `npm start`. O dev server encaminha APIs aos serviços locais nas portas 8081, 8082 e 8083; eles precisam de PostgreSQL acessível e variáveis de banco configuradas. URLs administrativas são centralizadas no token `API_URLS` em `web/src/app/core/api.ts`.

### Executar os serviços no host, sem Compose

Iniciar somente `npm start` não inicia os microsserviços. O proxy do Angular retorna **502** se o backend de destino não estiver disponível.

Primeiro, disponibilize no PostgreSQL acessível pelo host os bancos `maggy_users`, `maggy_identity` e `maggy_finance`. Cada serviço executa suas migrations Flyway ao iniciar; o usuário de conexão precisa de permissão para criar/alterar tabelas no respectivo banco. Não aponte URLs para nomes internos do Compose, como `postgres`, `users`, `identity` ou `finance`.

Compile os três projetos com os comandos acima. Em **três terminais separados na raiz**, configure o banco correspondente e inicie o serviço:

```powershell
# Terminal 1: usuários administrativos (porta 8083)
$env:DB_URL = 'jdbc:postgresql://localhost:5432/maggy_users'
$env:DB_USER = '<usuario-do-banco>'
$env:DB_PASSWORD = '<senha-do-banco>'
java -jar users-service/target/users-service-0.1.0.jar
```

```powershell
# Terminal 2: identidade (porta 8081)
$env:DB_URL = 'jdbc:postgresql://localhost:5432/maggy_identity'
$env:DB_USER = '<usuario-do-banco>'
$env:DB_PASSWORD = '<senha-do-banco>'
java -jar identity-service/target/identity-service-0.1.0.jar
```

```powershell
# Terminal 3: financeiro (porta 8082)
$env:DB_URL = 'jdbc:postgresql://localhost:5432/maggy_finance'
$env:DB_USER = '<usuario-do-banco>'
$env:DB_PASSWORD = '<senha-do-banco>'
java -jar finance-service/target/finance-service-0.1.0.jar
```

Mantenha `INTERNAL_API_KEY` igual nos três terminais. Os endereços internos padrão já usam `localhost`: `USERS_URL=http://localhost:8083`, `IDENTITY_URL=http://localhost:8081` e `FINANCE_URL=http://localhost:8082`. Se essas variáveis estiverem definidas no seu ambiente com outros endereços, ajuste-as antes de iniciar.

Confirme HTTP 200 com `status: UP` nos três endereços:

- `http://localhost:8083/actuator/health`
- `http://localhost:8081/actuator/health`
- `http://localhost:8082/actuator/health`

Em outro terminal, execute `npm start` em `web/` e acesse **http://localhost:4200**, não a porta 80. Se mudar `proxy.conf.json`, reinicie o dev server.

Para provisionar um administrador sem SQL/pgcrypto, em outro terminal configure as mesmas variáveis de banco do `users-service` e `ADMIN_USERNAME`, `ADMIN_DISPLAY_NAME`, `ADMIN_PASSWORD`; execute `java -jar users-service/target/users-service-0.1.0.jar --provision-admin`. Remova `ADMIN_PASSWORD` do ambiente depois. O comando pode atualizar/reactivar usuário existente: escolha o username conscientemente.

Não foram adicionados testes automatizados neste incremento. Execute o roteiro manual em `docs/gerenciamento.md`. Os testes antigos não são critérios completos do novo gerenciamento; alguns preservam pressupostos do cadastro/CRUD público anterior. Testes opcionais de persistência existentes exigem bancos exclusivos e as variáveis descritas em `AGENTS.md`.

Swagger identidade: `/swagger-ui/index.html`; financeiro: `/finance-docs/swagger-ui/index.html`. Usuários: `/swagger-ui/index.html` na porta interna 8083. Contratos manuais: `contracts/users.yaml`, `contracts/management.yaml`, `contracts/identity.yaml` e `contracts/finance.yaml`.

`infra/smoke.ps1` usa um contrato antigo com Bearer token e não verifica a jornada atual. `/internal/` é bloqueado no proxy.
