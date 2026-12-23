#!/usr/bin/env bash
set -euo pipefail

app=deploytest
here=$(cd "$(dirname "$0")" && pwd)
production=$here/../../compose.production.yaml
images=ghcr.io/zambrzyckii
origin=$(mktemp -d)
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com

image_of() {
  sed -n "/^  $1:/,/image:/s/^    image: //p" "$production"
}

commit() {
  git -C "$origin" add -A
  git -C "$origin" commit -q -m "$1"
  sha=$(git -C "$origin" rev-parse HEAD)
  docker tag alpine "$images/auction-gateway:$sha"
  docker tag alpine "$images/auction-bots:$sha"
  docker tag alpine "$images/auction-bots:tree-$(git -C "$origin" rev-parse HEAD:Bots)"
}

deploy() {
  SSH_ORIGINAL_COMMAND="$app $sha" "$here/deploy"
}

container() {
  docker inspect -f "$2" "$app-$1-1"
}

fail() {
  echo "FAILED: $1" >&2
  exit 1
}

docker pull -q alpine
git init -q "$origin"
mkdir "$origin/Bots"
echo 1 > "$origin/Bots/version"
cat > "$origin/compose.yaml" <<YAML
services:
  gateway:
    pull_policy: never
    init: true
    command: sleep infinity
    healthcheck:
      test: ["CMD", "true"]
      interval: 1s
  bots:
    pull_policy: never
    init: true
    command: sleep infinity
    depends_on:
      gateway:
        condition: service_healthy
YAML
cat > "$origin/compose.production.yaml" <<YAML
services:
  gateway:
    image: $(image_of gateway)
  bots:
    image: $(image_of bots)
YAML
commit "First version"
sudo install -d -o "$USER" "/srv/$app"
git clone -q "$origin" "/srv/$app/repo"
deploy
gateway=$(container gateway '{{.Id}}')
bots=$(container bots '{{.Id}}')

echo changed > "$origin/README.md"
commit "Change something else"
deploy
[[ $(container gateway '{{.Id}}') != "$gateway" ]] || fail "a new commit must replace the gateway"
[[ $(container bots '{{.Id}}') == "$bots" ]] || fail "a commit without bot changes must keep the bots container"

echo 2 > "$origin/Bots/version"
commit "Change the bots"
deploy
[[ $(container bots '{{.Id}}') != "$bots" ]] || fail "a commit with bot changes must replace the bots container"
bots_image=$(container bots '{{.Config.Image}}')

echo 3 > "$origin/Bots/version"
sed -i 's/"true"/"false"/' "$origin/compose.yaml"
commit "Break the gateway"
if deploy; then fail "a broken gateway must fail the deployment"; fi
[[ $(container bots '{{.Config.Image}}') == "$bots_image" ]] || fail "a rollback must restore the previous bots image"

echo "deploy script test passed"
