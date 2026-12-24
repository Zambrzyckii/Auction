#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
source Infrastructure/keycloak/checks/lib.sh

sleep 5
email="ci-fleet-bot@bots.test"
password="$(new_password)"
expect 201 provision_bot "$email" "$password" ci-fleet-bot
expect 200 keycloak_login "$email" "$password"
delete_keycloak_user "$email"
expect 400 keycloak_login "$email" "$password"
expect 409 provision_bot "$email" "$password" ci-fleet-bot
expect 200 keycloak_login "$email" "$password"
