CREATE ROLE maggy_identity LOGIN PASSWORD 'local-identity-password';
CREATE ROLE maggy_finance LOGIN PASSWORD 'local-finance-password';
CREATE DATABASE maggy_identity OWNER maggy_identity;
CREATE DATABASE maggy_finance OWNER maggy_finance;
CREATE ROLE maggy_users LOGIN PASSWORD 'local-users-password';
CREATE DATABASE maggy_users OWNER maggy_users;

CREATE ROLE maggy_generator LOGIN PASSWORD 'local-generator-password';
CREATE DATABASE maggy_generator OWNER maggy_generator;
