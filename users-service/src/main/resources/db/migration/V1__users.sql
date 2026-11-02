CREATE TABLE administrative_user (
  id UUID PRIMARY KEY,
  username VARCHAR(60) NOT NULL UNIQUE,
  display_name VARCHAR(120) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  group_name VARCHAR(30) NOT NULL DEFAULT 'ADMINISTRATIVE' CHECK (group_name = 'ADMINISTRATIVE'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE security_audit_event (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID,
  action VARCHAR(40) NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
