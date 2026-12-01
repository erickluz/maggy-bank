-- Executar como administrador no PostgreSQL existente. Não remove dados.
SELECT 'CREATE ROLE maggy_generator LOGIN PASSWORD ''local-generator-password'''
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'maggy_generator')\gexec
SELECT 'CREATE DATABASE maggy_generator OWNER maggy_generator'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'maggy_generator')\gexec
