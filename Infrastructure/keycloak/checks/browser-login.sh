#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
source Infrastructure/keycloak/checks/lib.sh

export E2E_EMAIL="ci.browser@players.test"
E2E_PASSWORD="$(new_password)"
export E2E_PASSWORD
expect 201 register_player "$E2E_EMAIL" "$E2E_PASSWORD" ci-browser
cd Frontend
npx playwright test
