#!/bin/sh

# Отдельная база Rental Service. Повторный запуск сохраняет все данные.
(
    set -eu
    PGPASSWORD="$POSTGRES_PASSWORD" psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres --set=rental_db_password="$RENTAL_DB_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'rentals_app', :'rental_db_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rentals_app')
\gexec

SELECT 'CREATE DATABASE rentals_db OWNER rentals_app'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'rentals_db')
\gexec

REVOKE CONNECT ON DATABASE rentals_db FROM PUBLIC;
GRANT CONNECT ON DATABASE rentals_db TO rentals_app;
SQL
)
