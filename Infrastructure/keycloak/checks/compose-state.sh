#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."

docker compose --profile bots ps -a
docker compose --profile bots logs --no-color --tail 300
