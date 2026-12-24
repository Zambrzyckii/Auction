#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."

sleep 5
BOTS_FLEET_SIZE=3 docker compose --profile bots up -d --build bots
for attempt in $(seq 1 40); do
  if docker compose --profile bots logs bots | grep -q '"msg": "fleet started"'; then break; fi
  sleep 3
done
docker compose --profile bots logs bots | grep '"msg": "fleet started"' | grep '"agents": 3'
docker compose --profile bots exec -T bots python - < Bots/scripts/keycloak_token_check.py
