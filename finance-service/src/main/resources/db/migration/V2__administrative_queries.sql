CREATE INDEX transfer_completed_idx ON transfer(completed_at DESC, id DESC);
CREATE INDEX transfer_source_idx ON transfer(source_account_number, completed_at DESC);
CREATE INDEX transfer_destination_idx ON transfer(destination_account_number, completed_at DESC);
CREATE TABLE financial_access_audit (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID NOT NULL,
  resource_path TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
