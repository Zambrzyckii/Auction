#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
source Infrastructure/keycloak/checks/lib.sh

email="ci-bot@bots.test"
password="$(new_password)"
kcadm create realms/auctionserver/users -f - <<EOF
{"username": "$email", "email": "$email", "enabled": true,
 "attributes": {"publicUserId": ["$(cat /proc/sys/kernel/random/uuid)"]}, "groups": ["/Bot"],
 "credentials": [{"type": "password", "value": "$password", "temporary": false}]}
EOF
token="$(keycloak_token "$email" "$password")"
expect 401 push_stream
expect 200 push_stream -H "Authorization: Bearer $token"
