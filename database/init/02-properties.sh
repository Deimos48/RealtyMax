#!/bin/sh

# Отдельная база и роль Property Service; существующие записи не изменяются.
(
    set -eu
    PGPASSWORD="$POSTGRES_PASSWORD" psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres --set=property_db_password="$PROPERTY_DB_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'properties_app', :'property_db_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'properties_app')
\gexec

SELECT 'CREATE DATABASE properties_db OWNER properties_app'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'properties_db')
\gexec

REVOKE CONNECT ON DATABASE properties_db FROM PUBLIC;
GRANT CONNECT ON DATABASE properties_db TO properties_app;
SQL
)
