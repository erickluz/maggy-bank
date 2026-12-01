# Gerador de transações fictícias

O serviço Java `generator-service` usa exclusivamente as APIs pessoais do financeiro; não acessa seu banco nem cria clientes. Começa pausado mesmo após reinício. Os controles `/api/generator` não exigem autenticação: qualquer pessoa com acesso à interface ou à API pode iniciar, pausar, ajustar a taxa e reconciliar operações. A autenticação pessoal das contas fictícias continua obrigatória nas APIs financeiras. O proxy não expõe `/internal/`; restrinja o acesso de rede ao ambiente de estudo.

## Preparação

Crie manualmente ao menos dois clientes fictícios dedicados, com contas abertas, e troque suas senhas iniciais na área pessoal. Não use contas de terceiros. Em `generator-config/accounts.json`, arquivo ignorado pelo Git, configure até dez clientes nesse formato (exemplos, não credenciais reais):

```json
{"accounts":[{"username":"simulacao1","password":"senha-definida-fora-do-repositorio"},{"username":"simulacao2","password":"outra-senha-definida-fora-do-repositorio"}]}
```

Proteja o arquivo com permissões restritas ao operador e ao processo; não inclua segredos em commits ou logs. O diretório é montado somente para leitura no container. Para execução fora do Compose, aponte `GENERATOR_ACCOUNTS_FILE` para esse arquivo; configure `DB_URL`, `DB_USER`, `DB_PASSWORD` e `FINANCE_URL`. A senha do banco no Compose é configurável por `GENERATOR_DB_PASSWORD`; a senha inicial local do script é somente para estudo isolado. Para mudar uma senha de banco existente é necessário alterá-la também no PostgreSQL; variáveis não alteram senhas existentes.

Para um volume PostgreSQL já existente, crie o banco próprio sem remover dados:

```powershell
docker compose up -d postgres
Get-Content infra/postgres/add-generator.sql | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U maggy_admin -d postgres
docker compose up -d --build generator
```

Em volume novo, `infra/postgres/init.sql` cria o banco. Execute somente uma instância: ela mantém um advisory lock PostgreSQL exclusivo e não inicia uma segunda. Se a conexão desse lock falhar, a geração pausa e exige reinício. Não apague o volume para recuperar uma tentativa.

## Operação e limites

`GET /api/generator` mostra estado, configuração, operações recentes e contadores. `POST /start`, `POST /pause`, `PUT /rate` e `POST /reconcile/{requestId}` são documentados em `contracts/generator.yaml`. A taxa padrão é 6 intenções por minuto; faixa 1–60, até duas operações simultâneas e sem fila de trabalho. Taxa efetiva não é medida e aparece como null. O gerador verifica as contas configuradas na inicialização e antes de iniciar. Enquanto pausado, repete a verificação a cada 30 segundos; após falha, tenta novamente a cada cinco segundos. Iniciar falha se não houver pelo menos duas contas distintas acessíveis. A escolha de origem gira entre as contas; o valor positivo é limitado pelo saldo consultado, sujeito às regras e concorrência do financeiro. Falhas e saldo insuficiente podem ocorrer.

Pausar impede criar novas intenções depois da confirmação; tarefas já iniciadas continuam visíveis. Cada intenção é gravada antes do envio com UUID, origem, destino e valor, sem credenciais. Após reinício, operações que estavam em andamento passam a incertas e o gerador permanece pausado. A reconciliação explícita consulta o comprovante da origem; se não existir, pode reenviar o mesmo UUID e payload, com intervalo de pelo menos cinco segundos e até três envios no total. Uma resposta 404 não comprova falha; esgotado o limite, consulte extrato e apoio administrativo antes de qualquer decisão. Nunca crie uma transferência substituta para compensar automaticamente.

Os contadores são totais duráveis desde a criação do banco do gerador: `started` conta intenções, `completed`, `rejected` e `uncertain` contam seu estado atual; `inFlight` conta tarefas ativas nesta instância e também pode incluir consultas preparatórias. `observationStartedAt` é o início da instância atual, não o início dos totais. O estado mostra até 50 intenções, priorizando em andamento e incertas; `GET /api/generator/operations?page=0&size=50` permite consultar todas, com páginas de até 100 itens; registros não são excluídos automaticamente. Planeje retenção e capacidade de armazenamento; não apague intenções incertas. O UUID permite correlacionar o registro ao comprovante e ao extrato; não há rastreamento distribuído ou taxa efetiva implementados. `lastError` é apenas diagnóstico em memória, sem segredos, e reinicia com o serviço.
