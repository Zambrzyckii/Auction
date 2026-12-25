#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
source Infrastructure/keycloak/checks/lib.sh

sleep 5
email="ci-login-client@players.test"
password="$(new_password)"
expect 201 register_player "$email" "$password" ci-login-client
id="$(kcadm get realms/auctionserver/clients -q clientId=game-login --fields id | jq -er '.[0].id')"
kcadm delete "realms/auctionserver/clients/$id"
expect 503 api_login_status "$email" "$password"
kcadm create realms/auctionserver/clients -f - <<JSON
{"clientId": "game-login", "protocol": "openid-connect", "enabled": true, "publicClient": false,
 "secret": "$(cat "$SECRETS/keycloak-login-client.secret")",
 "standardFlowEnabled": false, "implicitFlowEnabled": false, "directAccessGrantsEnabled": true,
 "serviceAccountsEnabled": false, "fullScopeAllowed": false, "defaultClientScopes": ["basic", "game-claims"]}
JSON
session="$(api_login "$email" "$password")"
expect 200 push_stream -H "Authorization: Bearer $(jq -er .token <<<"$session")"
