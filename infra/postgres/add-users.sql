-- Executar com psql como administrador em volumes existentes. Não remove dados.
-- Exemplo: Get-Content infra/postgres/add-users.sql | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U maggy_admin -d postgres
SELECT 'CREATE ROLE maggy_users LOGIN PASSWORD ''local-users-password'''
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'maggy_users')\gexec
SELECT 'CREATE DATABASE maggy_users OWNER maggy_users'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'maggy_users')\gexec
