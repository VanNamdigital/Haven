-- Run as the migration/table-owning role after migrations, with psql:
-- psql "$DATABASE_ADMIN_URL" -v runtime_role=haven_runtime -f runtime-role.sql
-- Credentials are provisioned separately with psql \password / secret store.
-- This script creates no password and never changes the admin role.
\set ON_ERROR_STOP on
BEGIN;
SELECT format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', :'runtime_role')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=:'runtime_role')
\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'runtime_role')
\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'runtime_role')
\gexec
SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', :'runtime_role')
\gexec
SELECT format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', :'runtime_role')
\gexec
SELECT format('REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM %I', :'runtime_role')
\gexec
SELECT format('REVOKE ALL ON migrations FROM %I', :'runtime_role')
\gexec
SELECT format('GRANT SELECT ON migrations TO %I', :'runtime_role')
\gexec
SELECT format('REVOKE CREATE ON SCHEMA public FROM %I', :'runtime_role')
\gexec
COMMIT;
-- Re-run grants after future migrations introduce tables/sequences. Deliberately
-- no broad default DML privileges that would re-open audit mutations.
