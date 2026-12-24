#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
source Infrastructure/keycloak/checks/lib.sh

sleep 5
email="ci-import@players.test"
password="$(new_password)"
expect 201 register_player "$email" "$password" ci-import
expect 200 keycloak_login "$email" "$password"
delete_keycloak_user "$email"
expect 400 keycloak_login "$email" "$password"
docker compose restart api
docker compose up -d --wait --wait-timeout 120 api
for attempt in $(seq 1 20); do
  if test "$(keycloak_login "$email" "$password")" = 200; then break; fi
  sleep 3
done
expect 200 keycloak_login "$email" "$password"
docker compose logs api | grep "User import finished with 1 imported"
