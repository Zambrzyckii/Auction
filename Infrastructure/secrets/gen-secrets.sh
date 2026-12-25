#!/bin/sh
set -eu
cd "$(dirname "$0")"

generate() {
  [ -f "$1" ] || openssl rand -hex "$2" > "$1"
}

generate postgres-password.secret 16
generate rabbitmq-password.secret 16
generate redis-password.secret 16
generate jwt-key.secret 24
generate bots-api-key.secret 16
generate vault-root-token.secret 16
generate restic-password.secret 16
generate keycloak-db-password.secret 16
generate keycloak-admin-password.secret 16
generate keycloak-api-client.secret 16
generate keycloak-bots-client.secret 16
generate keycloak-login-client.secret 16

# External Backblaze values: the real ones are filled in on the production
# host, the placeholders only keep the compose config valid elsewhere.
placeholder() {
  [ -f "$1" ] || echo "$2" > "$1"
}

placeholder restic-repository.secret "s3:https://replace-me.example/bucket"
placeholder b2-key-id.secret "replace-me"
placeholder b2-application-key.secret "replace-me"

printf '"auction" "%s"\n' "$(cat postgres-password.secret)" > pgbouncer-userlist.txt
printf 'default_user = auction\ndefault_pass = %s\n' "$(cat rabbitmq-password.secret)" > rabbitmq-defaults.conf

echo "secret files ready in $(pwd)"
