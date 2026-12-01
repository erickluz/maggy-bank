CREATE TABLE generator_operation (
  request_id UUID PRIMARY KEY, source_number VARCHAR(40) NOT NULL, destination_number VARCHAR(40) NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0), state VARCHAR(16) NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), next_retry_at TIMESTAMPTZ, result VARCHAR(160)
);
CREATE INDEX generator_operation_created ON generator_operation(created_at DESC);
