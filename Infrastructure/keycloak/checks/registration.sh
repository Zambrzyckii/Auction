#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
source Infrastructure/keycloak/checks/lib.sh

email="Ci.Player@players.test"
password="$(new_password)"
expect 201 register_player "$email" "$password" ci-player
token="$(keycloak_token "${email,,}" "$password")"
expect 200 push_stream -H "Authorization: Bearer $token"
session="$(api_login "$email" "$password")"
refresh_token="$(jq -er .refreshToken <<<"$session")"
expect 200 push_stream -H "Authorization: Bearer $(jq -er .token <<<"$session")"
expect 200 session_request logout "$refresh_token"
expect 400 session_request refresh "$refresh_token"
