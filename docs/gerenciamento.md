# Gerenciamento administrativo

## Escopo e decisões

Uma SPA Angular em `web/` atende o gerenciamento e a área do cliente. Não há API Gateway. O Nginx serve como proxy de mesma origem para APIs administrativas, de identidade e financeiras. O navegador nunca chama `/internal/`.

- Administradores criam, consultam e editam o nome de exibição dos clientes.
- Transações são somente consultadas: conta, saldo, extrato, transferências e comprovantes. Não há estorno, aprovação ou alteração de saldo.
- Usuários administrativos são provisionados fora da interface.
- Não foram adicionados testes automatizados no incremento de gerenciamento; seus registros de verificação estão preservados abaixo e não comprovam alterações posteriores.
- Todos os valores são fictícios, em centavos de BRL.

## Responsabilidades e autenticação

`users-service` é um projeto Java 21/Spring Boot independente, com banco PostgreSQL e migrations próprios. Mantém administradores ativos/inativos e hashes BCrypt. O grupo inicial é `ADMINISTRATIVE`; suas permissões são criação/leitura/edição de clientes e leitura financeira.

A SPA valida usuário/senha em `GET /api/users/me`, guarda o cabeçalho HTTP Basic somente em memória e o envia nas chamadas administrativas. Recarregar ou sair exige novo login. Não há token, sessão, cookie de autenticação ou armazenamento persistente de credenciais. O campo de senha do formulário é limpo após autenticar.

Identidade e financeiro validam cada chamada administrativa em `GET /internal/users/authenticate`, com Basic e `X-Internal-Key`. Uma falha de comunicação bloqueia o acesso com 503. Uma credencial inválida retorna 401; falta de permissão retorna 403. As credenciais administrativas não dão acesso às rotas financeiras pessoais. As rotas antigas de CRUD e cadastro público ficam fechadas para impedir caminhos alternativos sem autorização.

Basic é apenas uma solução transitória de estudo: envia a senha em toda chamada e a deixa disponível à memória JavaScript. Exige HTTPS fora do Docker local, inclusive entre serviços; nunca registrar Authorization, senhas ou corpos de criação nas ferramentas de diagnóstico. Não existem credenciais administrativas padrão. Há limitação de tentativas no serviço de usuários; uma implantação externa também precisa de limites na borda. O proxy de mesma origem dispensa CORS; acesso por outras origens requer configuração explícita, não wildcard.

No futuro, autenticação federativa (possivelmente Keycloak/OIDC) substituirá Basic. Autenticação e permissões ficam separadas das regras de negócio e das telas. Usuário de acesso não é cliente bancário: `userId` e `customerId` são diferentes. Hoje as credenciais dos clientes permanecem na identidade; migrá-las e definir o vínculo com o provedor federativo é trabalho futuro.

## Criação de cliente e abertura de conta

O administrador informa nome e username. O backend gera uma senha criptograficamente aleatória e armazena somente seu hash. A resposta inicial exibe a senha uma única vez para entrega externa pelo administrador; ela não aparece em consultas posteriores. Não há recuperação da senha nem fluxo de redefinição neste incremento. Se a resposta inicial for perdida, a senha também é perdida: é uma limitação explícita até implementar redefinição segura.

A SPA gera `requestId` por tentativa de cadastro e o reutiliza após falha de rede. A identidade persiste a chave junto ao cliente: repetir os mesmos dados não duplica o cliente e não devolve a senha novamente; reutilizar a chave com dados diferentes retorna 409. Em rejeições definitivas de validação/conflito (400/409), o formulário libera a edição sem apagar os campos; o próximo envio inicia outra tentativa. Em falhas com resultado incerto, mantém os dados e a mesma chave; iniciar outra tentativa exige confirmação explícita.

A identidade persiste o cadastro em `PENDING` e chama imediatamente `POST /internal/accounts`. O financeiro abre a conta e credita 100000 centavos uma única vez. Não há transação distribuída:

| Estado | Significado |
| --- | --- |
| `PENDING` | Cadastro persistido, abertura ainda não confirmada; pode incluir resultado desconhecido após interrupção. |
| `READY` | Abertura confirmada pelo financeiro para os novos cadastros administrativos. |
| `OPENING_FAILED` | A chamada de abertura falhou ou não pôde ser confirmada; requer retomada. |

A ação administrativa de retomar usa o mesmo `customerId` e a abertura idempotente existente. Falha não exclui cadastro. Falha na atualização local após abertura também pode ser recuperada pela mesma operação. Nenhuma chamada interna parte do navegador. Os `READY` históricos não comprovam conta: o detalhe sempre consulta o financeiro e distingue 404 de indisponibilidade.

Edição altera apenas nome de exibição na identidade, não username, senha ou nome armazenado na conta financeira. Consultas de destinatário por número ou username retornam esse nome da conta; o username é resolvido pela identidade. Transferências posteriores registram nos comprovantes e nas descrições os nomes financeiros armazenados no momento da operação, que podem divergir do cadastro atual. Comprovantes anteriores não são alterados. Exclusão física não está disponível. As alterações cadastrais são auditadas no mesmo commit; consultas financeiras e autenticação também deixam eventos sem credenciais.

## Interface e contratos

Rotas Angular: `/login`, `/gerenciamento/clientes`, `/gerenciamento/clientes/novo`, `/gerenciamento/clientes/:id`, `/gerenciamento/transacoes`, `/gerenciamento/transacoes/:id`. Cada funcionalidade carrega sob demanda. Filtros e paginação ficam na URL; dados e credenciais sensíveis não ficam na URL.

Área pessoal: `/cliente/login`, `/cliente/conta`, `/cliente/extrato`, `/cliente/transferir`, `/cliente/configuracoes` e `/cliente/comprovantes/:requestId`. A sessão pessoal usa Basic em memória, independente da sessão administrativa; a identidade valida o login e o financeiro valida as credenciais em cada chamada. A senha gerada no cadastro é temporária: no primeiro login, o cliente é limitado às configurações até definir uma nova senha. Em configurações, pode alterar o nome de exibição e a senha. O destinatário pode ser localizado pelo número da conta ou pelo username único. O comprovante continua restrito ao cliente de origem. A consulta do comprovante pelo identificador também está disponível na tela de transferência.

O formulário consulta e mostra o destinatário antes da confirmação. Uma tentativa é criada com UUID e permanece em memória até receber resultado conclusivo; após falha incerta ou navegação, retomar envia os mesmos dados e UUID. A ausência de comprovante não comprova falha, pois a operação pode estar em andamento. Recarregar ou fechar perde a tentativa em memória e as credenciais; o navegador avisa enquanto houver tentativa pendente. O usuário deve guardar o identificador exibido para consultar comprovante depois e, se não encontrado, verificar o extrato e buscar apoio administrativo antes de enviar outra transferência. Não há recuperação automática após fechamento nem persistência local da tentativa.

### Registro histórico de verificação da área pessoal (data não registrada)

Este registro não valida a etapa 1 de coerência.

Build `npm run build` executado com sucesso. A jornada no navegador e a integração com os serviços não foram executadas nesta alteração. Para aceite manual, criar dois clientes com contas e verificar: login pessoal e separação do administrativo; saldo e extrato; conferência de destinatário e transferência com comprovante e saldos atualizados; saldo insuficiente, conta inexistente e identidade/financeiro indisponíveis; perda de resposta e retomada com o mesmo UUID sem duplicação; consulta de comprovante restrita à origem; recarga e saída exigindo novo login. Conferir também a exibição em dispositivo móvel e impressão.

Contratos administrativos estão em `contracts/management.yaml` e `contracts/users.yaml`; APIs legadas continuam descritas separadamente. Swagger em execução é gerado pelas anotações Java. Lista de transferências contém apenas operações concluídas, não tentativas falhas. `transferId` identifica o detalhe administrativo; `requestId` continua identificando a tentativa na interface pessoal existente.

## Operação local

Execute `docker compose up -d --build`. Para volume PostgreSQL já existente, aplique antes `infra/postgres/add-users.sql` com o administrador do banco (não remova o volume). O script adiciona somente o banco/role do novo serviço; Flyway cria suas tabelas.

Provisione o administrador com `ADMIN_USERNAME`, `ADMIN_DISPLAY_NAME` e `ADMIN_PASSWORD` no ambiente do terminal e execute:

```powershell
docker compose run --rm -e ADMIN_USERNAME -e ADMIN_DISPLAY_NAME -e ADMIN_PASSWORD users --provision-admin
```

O comando cria ou atualiza o usuário, substitui o hash e o ativa. Remova a variável da senha do terminal depois. Para desativar, use `--disable-admin` e `ADMIN_USERNAME`. Não existe interface web de manutenção de administradores.

## Verificação manual de aceite

1. Provisionar administrador, entrar na SPA e conferir que recarregar exige novo login.
2. Conferir que credencial errada é rejeitada, usuário desativado perde acesso e chamadas sem Basic não acessam clientes/financeiro administrativo.
3. Criar cliente e guardar a senha exibida; conferir conta e crédito único de R$ 1.000,00 no extrato.
4. Repetir a mesma tentativa: não deve duplicar cadastro, conta ou crédito nem retornar a senha novamente. Mesma chave com outros dados deve retornar conflito.
5. Parar o financeiro, cadastrar cliente e conferir estado de falha sem perder cadastro. Reativar e retomar abertura duas vezes; conferir crédito único.
6. Editar nome, pesquisar/paginar clientes, abrir conta, extrato e transferências. Conferir estados vazio, 404 de conta e indisponibilidade.
7. Consultar detalhes por transferId e filtrar por requestId. Não deve haver ações de escrita financeira.
8. Sair e conferir bloqueio de rotas administrativas; `/internal/` deve permanecer bloqueado no proxy.
9. Inspecionar eventos de auditoria sem senhas, hashes ou cabeçalhos Basic. Conferir que rotas antigas de cadastro/CRUD não contornam autorização.

Sem a execução deste roteiro e sem PostgreSQL real, um build bem-sucedido não comprova a jornada distribuída.

## Registro histórico de verificação do gerenciamento (data não registrada)

Os resultados abaixo referem-se à versão então verificada, não à etapa 1 de coerência.

- Os três serviços passaram por `mvn -f <serviço>/pom.xml "-Dmaven.test.skip=true" package`.
- A SPA passou por `npm run build`, incluindo checagem estrita dos templates e rotas carregadas sob demanda.
- `docker compose config --quiet` validou a configuração do Compose.
- Os quatro contratos YAML passaram por leitura sintática; isso não equivale a validar seu comportamento em execução.
- Não foi adicionada suíte de testes automatizados. A verificação de integração abaixo foi pontual, por chamadas HTTP e consultas SQL, sem criar arquivos de teste.

### Integração Docker/PostgreSQL — 2026-11-01

Com o Docker disponível, o Compose foi reconstruído e iniciado. O banco `maggy_users` foi adicionado ao volume existente pelo script `add-users.sql`, sem remover dados. O PostgreSQL externo ao Compose, já existente no host na porta 5432, não foi alterado.

Verificações executadas com sucesso:

- Flyway: identidade V1/V2, financeiro V1/V2 e usuários V1 aplicadas e confirmadas no PostgreSQL.
- Autenticação administrativa e rejeição de credenciais incorretas; requisições administrativas sem Basic retornam 401.
- Cadastro/CRUD público legado bloqueados com 403; interfaces internas inacessíveis pelo proxy, com 404.
- Criação de clientes com senha aleatória de 32 caracteres e conta imediatamente confirmada em READY.
- Repetição do mesmo cadastro mantém customerId e não retorna senha; mesmos requestId com outros dados retornam 409.
- Pesquisa paginada, consulta e edição de nome cadastral sem alterar o nome financeiro.
- Conta e extrato com crédito inicial único de 100000 centavos; conta inexistente retorna 404 e paginação/período inválidos retornam 400.
- Transferência fictícia de 1234 centavos pela interface pessoal existente, usando a senha gerada; detalhe administrativo por transferId e filtros combinados por cliente, conta, requestId e período.
- Saldos após transferência: 98766 e 101234 centavos, preservando o total.
- Credenciais de cliente não autorizam o gerenciamento; credenciais administrativas não autenticam a interface financeira pessoal.
- Interrupção do financeiro: cadastro preservado em OPENING_FAILED. Após restabelecimento, duas retomadas confirmaram uma única conta com um único crédito inicial.
- Interrupção do users-service: identidade e financeiro administrativos negam acesso com 503. Após restabelecimento e desativação do administrador, as chamadas retornam 401 imediatamente.
- Eventos de criação, edição, confirmação/falha de abertura, autenticação e acesso financeiro persistidos nos bancos responsáveis, sem consultar ou exibir senhas/hashes na saída de verificação.
- URL profunda da SPA `/gerenciamento/clientes` servida com HTTP 200 e documento Angular, incluindo base href.

Os serviços foram restabelecidos e ficaram em execução em `http://localhost`. Foram mantidos três clientes fictícios identificados por `check_910ae3b712`, com três contas somando 300000 centavos; nenhum cadastro preexistente foi removido. O administrador temporário de verificação foi desativado e suas credenciais não foram disponibilizadas nem gravadas em arquivo. Para usar a interface, provisione seu próprio administrador pelo procedimento acima.

Essa verificação HTTP não cobriu o navegador nem concorrência real. A exploração visual e a perda de resposta após commit foram verificadas posteriormente, conforme a seção seguinte.

### Exploração com Playwright — 2026-11-01

Execução pontual contra `http://localhost`, com Chromium headless via Playwright, viewports desktop de 1365×900 e mobile de 390×844. Playwright e o roteiro de diagnóstico ficaram exclusivamente no diretório temporário aprovado, fora do repositório; não houve inclusão de dependências, suíte ou tarefas de teste no projeto. Screenshots mascaram senhas, e não foram gerados HARs/traces com credenciais.

Na rodada final, **18 cenários passaram**:

1. Entrada profunda protegida redireciona para login.
2. Senha incorreta mostra erro e limpa o campo.
3. Login administrativo renderiza listagem.
4. Paginação avança para segunda página, atualiza a URL e permite retornar.
5. Campos vazios, nome somente com espaços e username inválido bloqueiam envio.
6. Criação pela tela confirma conta e exibe senha inicial; storage do navegador permanece vazio.
7. Detalhe mostra conta/extrato e permite editar nome, sem exibir novamente a senha.
8. Nome válido de 120 caracteres sem espaços cabe no detalhe mobile.
9. Navegação do cliente para transações propaga o filtro e apresenta estado vazio; limpar filtros retorna à listagem geral.
10. Comprovante existente renderiza, botão aciona impressão, menu fica oculto na mídia print e PDF é gerado.
11. Listagens de clientes/transações não geram overflow horizontal da página no mobile; tabelas podem rolar internamente.
12. Falha de rede na listagem apresenta erro e permite nova consulta sem recarregar.
13. Falhas 503 e 404 somente no extrato preservam conta/saldo, não são confundidas com conta inexistente e permitem recuperação.
14. Username duplicado retorna 409, libera correção sem apagar nome e permite concluir novo envio.
15. Resposta perdida depois do cadastro no backend mantém o mesmo requestId; retomada conclui sem devolver novamente a senha.
16. Recarregar exige login; sair bloqueia retorno aos dados pelo histórico.
17. Administrador desativado é redirecionado ao login na próxima consulta.
18. Nenhuma exceção JavaScript não tratada durante essas jornadas. Erros de recurso no console corresponderam às respostas/rede deliberadamente rejeitadas para explorar os estados de falha.

#### Falhas encontradas e corrigidas

| Falha reproduzida | Correção |
| --- | --- |
| Após 409 de username duplicado, formulário ficava desabilitado e exigia apagar todos os dados. | `web/src/app/features/customers/create.ts`: reabilitar campos após 400/409 e preservar seus valores; manter a tentativa bloqueada/reutilizável nas falhas incertas. |
| Falha do extrato descartava conta e saldo recebidos com sucesso; um 404 do extrato também podia indicar falsamente conta inexistente. | `web/src/app/features/customers/detail.ts`: separar resultado/erro do extrato, preservando os dados da conta e a ação de atualização. |
| Nome válido sem espaços fazia a largura da página mobile crescer de 390 para 1305 px. | `web/src/styles.css`: permitir quebra de conteúdo textual dos painéis, sem fragmentar arbitrariamente valores das tabelas. |

O frontend foi reconstruído e recriado no Docker depois das correções; os 18 cenários foram repetidos na versão final. Foram revisadas screenshots desktop/mobile e gerado PDF do comprovante. Artefatos da rodada final: `C:\Users\Erick Luz\AppData\Local\Temp\opencode\maggy-bank-exploration\artifacts\play_b6ba32de`.

As rodadas deixaram clientes/contas fictícios identificados por `play_` para preservar o histórico financeiro; administradores temporários foram desativados após cada execução. Nenhum cadastro preexistente foi removido. Os serviços continuam em execução.

**Limites:** apenas Chromium; não houve teste em Firefox/WebKit, dispositivo físico, impressora física, auditoria completa de acessibilidade, carga ou concorrência. As falhas isoladas de extrato e rede foram simuladas na camada de rede do navegador; a recuperação de interrupção real do financeiro foi verificada na etapa HTTP anterior.

### Diagnóstico com serviços no host — 2026-11-01

Investigado o relato de cadastro exibindo `Não foi possível concluir a operação.` sem executar os serviços pelo Docker. O Angular já estava em `localhost:4200`; inicialmente não havia listeners nas portas 8081/8082/8083. Um POST pelo proxy retornou HTTP 502, corpo vazio e Content-Type text/plain, reproduzindo uma causa da mensagem genérica. Isso descreve o estado observado no diagnóstico, não comprova o estado dos serviços no momento da tentativa original do usuário.

Foram iniciados os três JARs diretamente com Java no host, usando as configurações locais de PostgreSQL. Os três endpoints `/actuator/health` responderam 200/UP. Sem alterar administradores existentes, foi provisionado um administrador temporário pelo comando Java e executada a jornada pelo Playwright contra o Angular dev server:

- Login administrativo: HTTP 200.
- Cadastro pela tela: HTTP 201, senha gerada e conta READY.
- Detalhe: conta e crédito inicial exibidos no extrato.
- Falhas de proxy 502/504 simuladas no navegador: mensagens específicas, dados preservados e mesmo requestId na retomada.
- Nenhuma exceção JavaScript não tratada e build Angular aprovado.

`web/src/app/core/api.ts` agora diferencia backend inacessível (502) e timeout (504), em vez de retornar uma mensagem genérica sem diagnóstico. O README inclui execução dos JARs, configuração de banco, health checks e provisionamento sem Docker/pgcrypto.

Os processos Java foram deixados em execução no host; o dev server Angular existente não foi substituído. Os clientes fictícios `local_` foram mantidos e os administradores temporários desativados. Nenhum comando Docker foi usado nesta verificação. Não foi adicionada suíte de testes; o roteiro pontual ficou no diretório temporário aprovado. Outras causas para a mesma mensagem não foram descartadas: se a tentativa do usuário ainda falhar com os serviços saudáveis, será necessário comparar status HTTP e logs dessa tentativa específica.
