# Gerador de transações para observabilidade

## Objetivo e escopo

Simular a atividade de várias pessoas no Maggy Bank fictício para estudar observabilidade. Criar um microserviço com projeto de backend próprio e aplicação de frontend própria, no mesmo repositório. O operador controla a geração pela interface: iniciar, pausar e aumentar ou diminuir a intensidade durante a execução. A geração deve produzir tráfego e transferências reais no domínio fictício existente, passando pelas regras e APIs apropriadas, e não apenas criar registros ou métricas artificiais.

## Regras de produto

1. O gerador inicia pausado, inclusive após reinício. Iniciar ou retomar permite novas tentativas; pausar impede a programação de novas tentativas, sem prometer cancelar requisições já enviadas. A interface distingue pausado, executando e falha/indisponibilidade e informa quando ainda houver operações em andamento.
2. Exibir e permitir ajustar a intensidade como taxa-alvo de tentativas por unidade de tempo, com limites explícitos e valor inicial conservador definidos no planejamento técnico e documentados. Alterações validadas valem para as próximas tentativas sem reiniciar. Mostrar a taxa configurada e diferenciar taxa-alvo de taxa efetivamente alcançada; não prometer precisão sob falhas ou saturação.
3. Usar apenas clientes e contas fictícios explicitamente preparados para a simulação, sem selecionar automaticamente clientes preexistentes. Documentar preparação e credenciais por configuração segura, sem exibi-las em telas, logs ou repositório. Sem pelo menos duas contas utilizáveis, informar o impedimento e não iniciar. Não criar, apagar ou modificar cadastros de terceiros automaticamente.
4. As operações usam contas distintas, valores positivos em centavos e saldo disponível, respeitam autenticação e as invariantes do financeiro. Saldos insuficientes, indisponibilidades e outras rejeições são resultados observáveis, sem injeção direta no banco, concessão de saldo ou contorno das regras. O mecanismo de escolha deve evitar parada permanente por esgotamento de uma única conta, sem garantir que toda tentativa terá sucesso.
5. Cada nova intenção recebe um identificador único; repetição de resultado incerto reutiliza identificador e dados originais. Não gerar nova intenção para compensar cegamente uma tentativa incerta. Pausar não apaga o resultado nem dados necessários para resolver operações em andamento. O planejamento deve definir recuperação após reinício e os limites de repetição antes de implementar, sem assumir que ausência de comprovante significa falha.
6. A interface apresenta configuração, estado, tentativas iniciadas, concluídas, rejeitadas e com resultado incerto, além de erros operacionais sem segredos. Identificar operações geradas de forma que possam ser correlacionadas em logs, métricas e rastros sem expor dados sensíveis; documentar como identificá-las. Contadores e período de observação devem ter significado explícito, inclusive após reinício.
7. Tráfego deve ser limitado e controlado; indisponibilidade dos serviços não deve causar laço descontrolado ou acúmulo ilimitado. A aplicação deve comunicar falhas e permitir pausar. O gerador não deve executar automaticamente na inicialização nem afetar dados que não foram preparados para o experimento.

## Critérios de aceite

- Backend e frontend próprios iniciam conforme documentação; o gerador está pausado e não envia transferências antes do comando de iniciar.
- Com duas ou mais contas de simulação elegíveis, iniciar produz múltiplas transferências fictícias verificáveis em extratos/comprovantes e observáveis por identificador; saldos e lançamentos obedecem às regras existentes.
- Alterar a intensidade para cima e para baixo modifica a taxa-alvo das próximas tentativas sem reiniciar; interface mostra valor efetivo configurado, limites e estado. Taxa medida é apresentada separadamente, se disponível.
- Pausar impede novas tentativas depois da confirmação da pausa; requisições já em andamento são identificadas até sua conclusão ou incerteza. Retomar volta a gerar; reinício retorna ao estado pausado.
- Sem contas elegíveis ou com configuração inválida, não inicia e explica o motivo. Erros de serviços ficam visíveis, com geração limitada; segredos não aparecem em mensagens ou registros.
- Uma resposta perdida ou repetida não gera transferência duplicada para a mesma intenção; resultados incertos são diferenciados de rejeições definitivas e o procedimento após reinício é documentado e verificado.
- Interface e documentação explicam preparação do ambiente, controles, limites, identificação das operações, semântica dos contadores e como parar. Testes adequados verificam as regras e a integração viável, com limitações registradas.

## Para o planejamento técnico

Escolher e documentar arquitetura de execução, autenticação, provisionamento explícito da população fictícia, limites de taxa e concorrência, recuperação de tentativas incertas, persistência mínima e integração de observabilidade disponível no repositório. Preservar APIs, idempotência e atomicidade do financeiro. Não presumir que um trace distribuído já exista; informar o que foi efetivamente integrado. O usuário autorizou implementação da funcionalidade; escolhas técnicas e valores iniciais reversíveis ficam a cargo do time.
