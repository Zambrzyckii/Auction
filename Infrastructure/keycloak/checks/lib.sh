GATEWAY="http://localhost:8080"
TOKEN_ADDRESS="$GATEWAY/auth/realms/auctionserver/protocol/openid-connect/token"
SECRETS="Infrastructure/secrets"

new_password() {
  echo "Aa1!$(openssl rand -hex 12)"
}

account_body() {
  jq -n --arg email "$1" --arg password "$2" --arg username "$3" \
    '{email: $email, password: $password, username: $username, name: "Ci", surname: "Check", birthday: "2000-01-01"}'
}

post_json() {
  local path="$1"
  shift
  curl -sS -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d @- "$@" "$GATEWAY$path"
}

register_player() {
  account_body "$1" "$2" "$3" | post_json /api/users/register
}

provision_bot() {
  account_body "$1" "$2" "$3" | post_json /api/users/bots -H "X-Api-Key: $(cat "$SECRETS/bots-api-key.secret")"
}

login_body() {
  jq -n --arg email "$1" --arg password "$2" '{email: $email, password: $password}'
}

api_login() {
  login_body "$1" "$2" | curl -sS -f -H 'Content-Type: application/json' -d @- "$GATEWAY/api/users/login"
}

api_login_status() {
  login_body "$1" "$2" | post_json /api/users/login
}

session_request() {
  jq -n --arg refreshToken "$2" '{refreshToken: $refreshToken}' | post_json "/api/users/$1"
}

password_grant() {
  local email="$1" password="$2"
  shift 2
  curl -sS "$@" "$TOKEN_ADDRESS" -d grant_type=password -d client_id=bots \
    --data-urlencode "username=$email" --data-urlencode "password=$password" \
    --data-urlencode "client_secret=$(cat "$SECRETS/keycloak-bots-client.secret")"
}

keycloak_login() {
  password_grant "$1" "$2" -o /dev/null -w '%{http_code}'
}

keycloak_token() {
  password_grant "$1" "$2" -f | jq -er .access_token
}

push_stream() {
  curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$@" "$GATEWAY/api/push" || true
}

kcadm() {
  docker compose exec -T keycloak sh -c '
    KC_CLI_PASSWORD="$(cat /run/secrets/keycloak_admin_password)" \
    /opt/keycloak/bin/kcadm.sh "$@" --no-config \
      --server http://localhost:8080/auth --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME"' kcadm "$@"
}

delete_keycloak_user() {
  local id
  id="$(kcadm get realms/auctionserver/users -q "username=$1" -q exact=true --fields id 2>/dev/null | jq -er '.[0].id')"
  kcadm delete "realms/auctionserver/users/$id"
}

expect() {
  local expected="$1"
  shift
  local actual
  actual="$("$@")" || true
  echo "$1 answered $actual, expected $expected"
  test "$actual" = "$expected"
}
