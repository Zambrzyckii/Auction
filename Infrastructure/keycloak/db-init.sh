#!/bin/sh
set -eu
PGPASSWORD="$(cat /run/secrets/postgres_password)"
export PGPASSWORD
password="$(cat /run/secrets/keycloak_db_password)"
: "${password:?keycloak_db_password is empty}"

psql -v ON_ERROR_STOP=1 -h postgres -U auction -d postgres -v password="$password" <<'EOF'
SELECT 'CREATE ROLE keycloak LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'keycloak') \gexec
ALTER ROLE keycloak PASSWORD :'password';
SELECT 'CREATE DATABASE keycloak OWNER keycloak' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'keycloak') \gexec
EOF

echo "keycloak database ready"
