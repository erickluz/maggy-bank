-- Massa exclusivamente fictícia para desenvolvimento local; não usar em produção.
-- Requer psql e as migrations V1/V2 dos serviços aplicadas. Pare os serviços
-- durante as duas etapas para evitar concorrência e estados intermediários.
-- Execute primeiro no financeiro e depois na identidade, a partir da raiz:
--
-- psql -X -v ON_ERROR_STOP=1 -v financeiro=true -v identidade=false -U maggy_finance -d maggy_finance -f infra/postgres/massa-100-clientes.sql
-- psql -X -v ON_ERROR_STOP=1 -v financeiro=false -v identidade=true -U maggy_identity -d maggy_identity -f infra/postgres/massa-100-clientes.sql
--
-- Informe também host/porta conforme seu ambiente. Os nomes de banco acima
-- são obrigatórios como proteção contra execução acidental no banco errado.
-- O script usa comandos do psql (\if); não é compatível com executores SQL
-- genéricos. Não há transação distribuída: se a segunda etapa falhar, corrija
-- o problema e execute-a novamente antes de reiniciar os serviços.
--
-- Cria 100 clientes massa_001 a massa_100, com senha pessoal comum
-- MaggyTeste2026! (BCrypt), e uma conta com R$ 1.000,00 e lançamento inicial
-- para cada um. Não cria administradores nem transferências. Credenciais
-- conhecidas são inseguras fora de um ambiente isolado de desenvolvimento.
-- Repetir ambas as etapas não altera cadastros, saldos ou extratos existentes.
-- Alterações de nome e movimentações posteriores são preservadas. Colisões de
-- identificadores com outros dados interrompem a etapa sem sobrescrevê-los.
\set ON_ERROR_STOP on

-- Ambas as variáveis são obrigatórias e exatamente uma deve ser true.
SELECT (:'financeiro'::boolean <> :'identidade'::boolean) AS etapa_valida \gset
\if :etapa_valida
\else
  \echo 'Informe exatamente uma etapa: financeiro ou identidade.'
  SELECT 1 / 0;
\endif

BEGIN;

CREATE TEMP TABLE massa_clientes ON COMMIT DROP AS
SELECT n,
       md5('maggy-massa-100-customer-' || n)::uuid AS customer_id,
       md5('maggy-massa-100-account-' || n)::uuid AS account_id,
       md5('maggy-massa-100-opening-' || n)::uuid AS entry_id,
       md5('maggy-massa-100-request-' || n)::uuid AS request_id,
       'massa_' || lpad(n::text, 3, '0') AS username,
       (ARRAY['Ana', 'Bruno', 'Carla', 'Daniel', 'Elaine', 'Fabio', 'Gabriela', 'Henrique', 'Isabela', 'Joao'])[1 + (n - 1) % 10]
       || ' ' ||
       (ARRAY['Almeida', 'Barbosa', 'Cardoso', 'Dias', 'Ferreira', 'Gomes', 'Lima', 'Martins', 'Oliveira', 'Santos'])[1 + (n - 1) / 10] AS display_name
FROM generate_series(1, 100) AS n;

\if :financeiro
DO $$
BEGIN
  IF current_database() <> 'maggy_finance' THEN
    RAISE EXCEPTION 'Execute a etapa financeira no banco maggy_finance.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM massa_clientes m JOIN account a
      ON a.id = m.account_id OR a.customer_id = m.customer_id
    WHERE a.id <> m.account_id OR a.customer_id <> m.customer_id
  ) OR EXISTS (
    SELECT 1 FROM massa_clientes m JOIN statement_entry e ON e.id = m.entry_id
    WHERE e.account_id <> m.account_id OR e.type <> 'OPENING_CREDIT'
       OR e.amount_cents <> 100000 OR e.transfer_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Colisão de identificador financeiro; nenhuma alteração foi aplicada.';
  END IF;
  -- Não corrigir automaticamente contas preexistentes sem o crédito esperado:
  -- elas podem ter histórico e exigem investigação manual.
  IF EXISTS (
    SELECT 1 FROM massa_clientes m JOIN account a ON a.id = m.account_id
    WHERE NOT EXISTS (SELECT 1 FROM statement_entry e WHERE e.id = m.entry_id)
  ) OR EXISTS (
    SELECT 1 FROM massa_clientes m JOIN statement_entry e ON e.id = m.entry_id
    WHERE NOT EXISTS (SELECT 1 FROM account a WHERE a.id = m.account_id)
  ) THEN
    RAISE EXCEPTION 'Conta e crédito inicial inconsistentes; verifique os dados antes de continuar.';
  END IF;
END $$;

WITH novas_contas AS (
  INSERT INTO account (id, customer_id, account_number, display_name, balance_cents)
  SELECT m.account_id, m.customer_id, nextval('account_number_seq')::text, m.display_name, 100000
  FROM massa_clientes m
  WHERE NOT EXISTS (SELECT 1 FROM account a WHERE a.id = m.account_id)
  RETURNING id, created_at
)
INSERT INTO statement_entry (id, account_id, transfer_id, type, amount_cents, balance_after_cents, occurred_at, description)
SELECT m.entry_id, a.id, NULL, 'OPENING_CREDIT', 100000, 100000, a.created_at, 'Crédito inicial simulado'
FROM novas_contas a JOIN massa_clientes m ON m.account_id = a.id;

SELECT count(*) AS contas_da_massa FROM account a JOIN massa_clientes m ON m.account_id = a.id;
\endif

\if :identidade
DO $$
BEGIN
  IF current_database() <> 'maggy_identity' THEN
    RAISE EXCEPTION 'Execute a etapa de identidade no banco maggy_identity.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM massa_clientes m JOIN customer c
      ON c.id = m.customer_id OR c.username = m.username OR c.creation_request_id = m.request_id
    WHERE c.id <> m.customer_id OR c.username <> m.username
       OR c.creation_request_id IS DISTINCT FROM m.request_id
  ) THEN
    RAISE EXCEPTION 'Colisão de identificador de cliente; nenhuma alteração foi aplicada.';
  END IF;
END $$;

-- READY pressupõe que a etapa financeira tenha sido concluída com sucesso.
-- Os bancos são independentes: esta etapa não consegue verificar isso sozinha.
INSERT INTO customer (id, display_name, username, password_hash, account_status,
                      creation_request_id, creation_display_name, creation_username)
SELECT customer_id, display_name, username,
       '$2a$10$ZRWzmgbHlY3SfA4dKqtHN.zchk8HiDVhgzCuZxHeiSR1/FJXgYCoW',
       'READY', request_id, display_name, username
FROM massa_clientes m
WHERE NOT EXISTS (SELECT 1 FROM customer c WHERE c.id = m.customer_id);

SELECT count(*) AS clientes_da_massa FROM customer c JOIN massa_clientes m ON m.customer_id = c.id;
\endif

COMMIT;
