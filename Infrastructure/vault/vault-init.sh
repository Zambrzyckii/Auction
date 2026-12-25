#!/bin/sh
set -eu
export BAO_ADDR=http://vault:8200
BAO_TOKEN="$(cat /run/secrets/vault_root_token)"
export BAO_TOKEN

seed() {
  bao auth enable approle 2>/dev/null || true
  bao secrets enable -path=secret -version=2 kv 2>/dev/null || true

  bao policy write auction-api - <<'EOF'
  path "secret/data/auction/api" {
    capabilities = ["read"]
  }
EOF

  bao write auth/approle/role/auction-api token_policies=auction-api

  bao kv put -mount=secret auction/api \
    "ConnectionStrings:DefaultConnection=Host=pgbouncer;Port=6432;Database=auctionserver;Username=auction;Password=$(cat /run/secrets/postgres_password);No Reset On Close=true" \
    "Jwt:Key=$(cat /run/secrets/jwt_key)" \
    "Bots:ApiKey=$(cat /run/secrets/bots_api_key)" \
    "Oidc:AdminClientSecret=$(cat /run/secrets/keycloak_api_client)" \
    "Oidc:LoginClientSecret=$(cat /run/secrets/keycloak_login_client)" \
    "Messaging:Rabbit:Password=$(cat /run/secrets/rabbitmq_password)" \
    "Cache:Redis:ConnectionString=redis:6379,password=$(cat /run/secrets/redis_password)"

  bao read -field=role_id auth/approle/role/auction-api/role-id > /vault/credentials/role-id
  bao write -f -field=secret_id auth/approle/role/auction-api/secret-id > /vault/credentials/secret-id

  echo "vault-init complete"
}

seeded() {
  bao kv get -mount=secret auction/api >/dev/null 2>&1
}

# The dev-mode vault is in-memory, so any restart wipes it. The reseeder
# service runs this loop and puts the secrets back without a human.
if [ "${1:-}" = "loop" ]; then
  trap 'exit 0' TERM
  while :; do
    if bao status >/dev/null 2>&1 && ! seeded; then
      echo "vault has no application secrets, reseeding"
      seed || echo "reseed failed, retrying on the next pass"
    fi
    sleep 15 &
    wait $!
  done
fi

seed
