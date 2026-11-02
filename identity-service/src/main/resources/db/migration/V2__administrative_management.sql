ALTER TABLE customer DROP CONSTRAINT customer_account_status_check;
ALTER TABLE customer ALTER COLUMN account_status TYPE VARCHAR(20);
ALTER TABLE customer ADD CONSTRAINT customer_account_status_check CHECK (account_status IN ('PENDING', 'READY', 'OPENING_FAILED'));
ALTER TABLE customer ADD COLUMN creation_request_id UUID UNIQUE;
ALTER TABLE customer ADD COLUMN creation_display_name VARCHAR(120);
ALTER TABLE customer ADD COLUMN creation_username VARCHAR(60);
CREATE TABLE customer_audit_event (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID NOT NULL,
  customer_id UUID NOT NULL,
  action VARCHAR(40) NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX customer_name_idx ON customer(lower(display_name));
