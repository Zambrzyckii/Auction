#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
source Infrastructure/keycloak/checks/lib.sh

email="Ci.Player@players.test"
password="$(new_password)"
expect 201 register_player "$email" "$password" ci-player
token="$(keycloak_token "${email,,}" "$password")"
expect 200 push_stream -H "Authorization: Bearer $token"
expect 200 legacy_login "$email" "$password"
