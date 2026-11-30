#!/bin/sh

# PostgreSQL запускает init-скрипты при создании нового тома.
# Скрипт также допускает ручной повторный запуск без удаления базы.
(
    set -eu
    PGPASSWORD="$POSTGRES_PASSWORD" psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres --set=user_db_password="$USER_DB_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'users_app', :'user_db_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'users_app')
\gexec

SELECT 'CREATE DATABASE users_db OWNER users_app'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'users_db')
\gexec

REVOKE CONNECT ON DATABASE users_db FROM PUBLIC;
GRANT CONNECT ON DATABASE users_db TO users_app;
SQL
)
