# Etapa 1 — coerência do produto Maggy Bank

**Estado:** proposta para planejamento; decisões pendentes não estão aprovadas. O Maggy Bank é um ambiente de estudo com valores fictícios. Esta etapa busca alinhar o comportamento existente, a informação apresentada e a documentação, preservando a integridade financeira. Não pressupõe um banco pronto para operação real.

## Prioridades e decisões de produto propostas

### P0 — informações fiéis e operações financeiras seguras

1. Manter as jornadas administrativa e pessoal existentes. O cliente entra em `/cliente/login`; o login retorna `customerId` e `passwordChangeRequired`, sem token. A senha inicial exige troca antes de operações financeiras. Credenciais pessoais e administrativas são independentes.
2. Manter a identidade de cada tentativa de transferência: mesmo `requestId`, origem, destino e valor representam uma única operação; reutilizar o identificador com dados diferentes gera conflito. Uma resposta incerta não autoriza afirmar sucesso ou falha. A consulta de comprovante é restrita à origem; a busca administrativa de operações concluídas pode usar `requestId` e o detalhe usa `transferId`.
3. Enquanto não houver decisão sobre recuperação após recarga, explicitar na jornada que a tentativa pendente existe somente na memória da aba, que fechar/recarregar a perde, e que o identificador deve ser guardado. Comprovante não encontrado não prova falha nem ausência de operação em andamento; orientar consulta ao extrato e apoio administrativo antes de uma nova tentativa. Não prometer recuperação automática nem permitir que a mensagem sugira que é seguro reenviar com novo identificador.
4. Diferenciar nome cadastral atual de nome financeiro armazenado na abertura da conta. Hoje alterar o cadastro não atualiza a conta financeira: consultas de destinatário tanto por número como por username mostram o nome armazenado na conta. O username é resolvido na identidade, mas o nome retornado vem do financeiro. Comprovantes e descrições de transferências capturam os nomes financeiros existentes na operação, que podem já estar desatualizados em relação ao cadastro. Não descrevê-los como necessariamente o nome cadastral vigente na data da transferência. A decisão de mudar essa regra depende do usuário abaixo.
5. A senha inicial é exibida apenas na resposta inicial; repetição do cadastro não a revela. Caso essa resposta seja perdida, não há recuperação ou redefinição. Comunicar essa limitação ao administrador antes da criação e orientar a guardar e entregar a senha por meio apropriado, sem prometer que o sistema poderá recuperá-la. A abertura de conta pode ser retomada para o mesmo cliente, mas isso não recupera a senha.

### P1 — preservar limites conhecidos

Não incluir exclusão de cliente, estorno, ajuste administrativo de saldo, recuperação de senha ou recuperação persistente de tentativa como funcionalidades aprovadas nesta etapa. A administração consulta movimentações e não altera saldos; ausência dessas operações deve estar clara. Não apagar registros, recriar cliente ou efetuar nova transferência como procedimento de recuperação. A necessidade de novas jornadas está sujeita às decisões abaixo.

## Correções de documentação — sem nova regra de negócio

- Corrigir `AGENTS.md`: a SPA oferece área pessoal e administrativa; Nginx continua proxy, não gateway; login pessoal retorna ambos os campos. Preservar informações técnicas válidas e distinguir `docs/primeira-iteracao.md` como histórico.
- Corrigir no `README.md` a afirmação de que login retorna somente `customerId`; manter consistente com `contracts/identity.yaml` e com a troca obrigatória.
- Em `docs/gerenciamento.md`, esclarecer que nomes financeiros são cópias da conta, inclusive na consulta de destinatário e em transferências posteriores à edição cadastral. Rever descrições de comprovante que digam ou impliquem nome cadastral vigente no momento da transferência, inclusive documentação de API gerada, sem alterar dados históricos.
- Tratar relatos de testes em documentação como registros datados, não como validação da presente etapa. Corrigir afirmações atuais sobre cobertura de testes se a inspeção mostrar inconsistência, sem apagar histórico de execução.

## Critérios de aceite

1. README, AGENTS, documentação operacional e descrições de contrato pertinentes concordam quanto à existência das duas áreas, retorno do login, senha inicial e sua troca obrigatória. A documentação histórica permanece identificada como tal.
2. Ao criar cliente, o administrador recebe aviso claro de exibição única e ausência de redefinição antes de depender da senha; após perda da resposta, a interface não afirma que repetição do cadastro devolverá a senha. A retomada de abertura não duplica conta ou crédito.
3. Com resposta incerta de transferência, a interface identifica o resultado como desconhecido, mostra o identificador e orienta a retomada da mesma tentativa enquanto disponível. Repetir mesmos dados e identificador produz no máximo uma transferência; dados diferentes com o mesmo identificador geram conflito. Ausência de comprovante não é apresentada como falha definitiva.
4. Após recarga, documentação e mensagens não prometem recuperar dados que existiam apenas em memória. O cliente autenticado pode consultar comprovante pelo identificador guardado; outro cliente não acessa o comprovante da origem. O resultado não encontrado orienta extrato e apoio administrativo.
5. Após editar nome na identidade, conta e buscas de destinatário por número e por username refletem a regra de nome financeiro armazenado; comprovantes existentes não são alterados. Uma transferência posterior registra os nomes financeiros então armazenados, mesmo se divergirem dos nomes cadastrais. Essa diferença é explicada nos pontos em que o nome é apresentado para conferência, sem insinuar que é o cadastro atual.
6. As telas e a documentação não oferecem nem anunciam exclusão, estorno ou ajuste administrativo como disponíveis. Falhas de serviços não são apresentadas como certeza de inexistência ou falha da operação.

## Decisões pendentes do usuário

1. **Nome para conferência do destinatário:** manter o nome da abertura, claramente identificado (menor mudança), ou passar a apresentar o nome cadastral atual? Se mudar, definir fonte de verdade, comportamento quando identidade estiver indisponível, tratamento de nomes anteriores e que nome deve constar em novas transferências. Preservar comprovantes já emitidos é a recomendação.
2. **Senha perdida:** manter a limitação documentada nesta etapa ou priorizar redefinição? Se for priorizada, definir quem inicia, como verifica a identidade, entrega da credencial e como invalidar credenciais anteriores; não retornar senha já armazenada.
3. **Transferência incerta após recarga:** manter orientação manual ou priorizar recuperação segura entre recargas? Se for priorizada, definir duração, dispositivo, privacidade e acesso por cliente, além de como resolver tentativas sem resultado conclusivo. Guardar apenas `requestId` permite consultar comprovante, mas não reconstituir necessariamente os dados para repetição.
4. **Operações administrativas futuras:** confirmar se exclusão, estorno ou ajuste são necessários e, caso sejam, definir separadamente autorização, rastreabilidade, efeitos no extrato e regras de saldo antes de planejar implementação.

## Evidências e limites da análise

Leitura estática de `README.md`, `AGENTS.md`, `docs/gerenciamento.md`, `contracts/identity.yaml`, `contracts/finance.yaml`, `web/src/app/routes.ts`, `web/src/app/core/personal.ts`, `web/src/app/features/personal/transfer.ts`, `identity-service/.../PersonalProfile.java`, `finance-service/.../FinanceService.java` e `finance-service/.../FinanceStore.java`. Não foram executados testes nem jornadas de navegador; critérios descrevem o comportamento a verificar, não resultados observados em execução. Esta proposta não altera implementação nem aprova as decisões pendentes.
