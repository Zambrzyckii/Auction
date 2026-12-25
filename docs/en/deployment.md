# Deployment

> English version. Polish 1:1 counterpart: [../pl/deployment.md](../pl/deployment.md)

Every push to `main` that passes CI is deployed to the production host without a manual step. CI builds three images per commit, the api, the gateway with the Angular bundle and the market bot fleet, the host pulls exactly those images and starts the stack with a production override that keeps every published port on the loopback interface. The internet entry is the host's shared edge, a Caddy outside this repository that terminates TLS for the game's domain and proxies to the gateway on `127.0.0.1:8080` ([Preparing a host](#preparing-a-host)).

## Status

Continuous deployment landed on 2026-11-21. The production host runs the stack as the Compose project `auctions` with the telemetry services switched off. Since 2026-12-04 the stack faces the internet through the host's edge Caddy, which terminates TLS and owns the certificates. Since 2026-12-23 the stack also runs Keycloak, whose token endpoint is reachable under `/auth/` of the game's domain through the same edge and gateway. The rest of `/auth/` answers 404 there.

## Pipeline

The diagram shows how a push to `main` becomes the running production stack and how players and the backups reach it, with the systems outside this repository (CI, GHCR, the edge Caddy and Backblaze B2) drawn in stone.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/deployment-01-production-path.dark.svg">
  <img alt="Production deployment path diagram" src="../diagrams/deployment-01-production-path.svg">
</picture>

CI pushes the three images to GHCR (`auction`, `auction-gateway` and `auction-bots`) and sends the commit sha over SSH to the forced command, the deploy script on the production host, which pulls the api and the gateway at that sha and the bots by the content of `Bots/`, and starts the stack. Players arrive over HTTPS at the edge Caddy, which runs on the host outside the repository, terminates TLS and proxies to the nginx gateway on `127.0.0.1:8080`. Inside the stack the gateway sits on the `edge` network, the api, the bots and Keycloak on both networks, and PostgreSQL behind PgBouncer, `pgbackup` and `restic` on the `data` network. `pgbackup` dumps the application database and the `keycloak` database daily straight to postgres, bypassing PgBouncer, and `restic` copies the dumps and the avatars to Backblaze B2 every 24 hours. The telemetry services, drawn dashed, stay off unless the `observability` profile starts them. Keycloak connects to PostgreSQL directly, without PgBouncer. The one-shot `keycloak-db-init`, which creates the `keycloak` database, is not drawn. The numbered steps below follow one push through CI and the host.

1. Every job of [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) runs on the push to `main`.
2. `image` pushes `ghcr.io/zambrzyckii/auction`, `ghcr.io/zambrzyckii/auction-gateway`, the nginx gateway with the Angular bundle built from `Frontend/`, and `ghcr.io/zambrzyckii/auction-bots`, the market bot fleet built from `Bots/`, each tagged `latest`, with the commit sha and with `tree-<hash>`, where the hash is git's id of the build context (`git rev-parse HEAD:Bots`). The job is a three-leg matrix. A leg that finds its `tree-<hash>` image published tags it with the new sha instead of rebuilding.
3. `deploy` waits for every test job and for `image`, then runs in the GitHub environment `production`, which accepts deployments from `main` only. One deployment runs at a time (concurrency group `deploy-production`) and the job gives up after 15 minutes.
4. The job loads the deploy key into `ssh-agent`, so the key never lands on the runner's disk, writes the host keys from a secret into `known_hosts` and sends `auctions <sha>` over SSH.
5. The host checks out the commit, pulls the api and the gateway with the same sha and the bots with the `tree-<hash>` of that commit, and starts the stack. If anything fails, it starts the previous commit again.
6. The job calls `https://auction-game.com/health/ready` with `curl --fail`, retrying up to 10 times 6 seconds apart. This checks the path from the internet through DNS, TLS and the edge Caddy, which the host's own `up --wait` does not see. A failure marks the run red but rolls nothing back.

## The deploy command

The CI key cannot open a shell. Its line in `authorized_keys` on the host is `command="/usr/local/bin/deploy",restrict`, so whatever the client sends reaches [`Infrastructure/deploy/deploy`](../../Infrastructure/deploy/deploy) in `SSH_ORIGINAL_COMMAND`, and `restrict` turns off terminals and every kind of forwarding. The script is installed owned by root, so the `deploy` user can run it but cannot change it.

The command is `<app> <sha>`. The app name may hold only lowercase letters, digits and dashes and needs a clone in `/srv/<app>/repo`, and the sha must be a full 40-character commit hash. Anything else is rejected before the script touches the host, which also rules out paths such as `../etc`.

| Step | What happens |
|---|---|
| lock | `flock` on `/srv/<app>/.lock`, so two deployments of one app never overlap |
| checkout | `git fetch --prune origin` and `git checkout --detach <sha>` in `/srv/<app>/repo` |
| start | `docker compose -p <app> -f compose.yaml -f compose.production.yaml` with `IMAGE_TAG=<sha>` and `BOTS_IMAGE_TAG=tree-<hash of Bots/>`, first `pull`, then `up -d --wait --wait-timeout 300 --remove-orphans` |
| rollback | on any failure, checkout of the previous commit and the same `up` with its sha and its bots tag |

Both Compose files come from the repository root, or from `deploy/` when the root has no `compose.yaml`. The script looks again after every checkout, so a rollback uses the layout of the commit it returns to.

| Exit code | Meaning |
|---|---|
| 0 | deployed |
| 1 | the deployment failed and the previous commit was started again |
| 2 | the command was rejected |
| 3 | another deployment of the same app is running |

When the rollback fails as well, the script stops at that command and exits with its code, and the job log shows which step it was.

## Production override

[`compose.production.yaml`](../../compose.production.yaml) adapts [`compose.yaml`](../../compose.yaml) to the host and is validated in the `compose-config` job with `IMAGE_TAG=ci`.

- `api` runs the GHCR image tagged `IMAGE_TAG` instead of building `Backend/`, and exports no telemetry (`Observability__Enabled` is `false`).
- `api` also expects the public issuer. `Oidc__Authority` is `https://auction-game.com/auth/realms/auctionserver`, while `Oidc__MetadataAddress` keeps the internal address from `compose.yaml`.
- `api` inherits `Oidc__AdminAddress`, `Oidc__TokenAddress`, `Oidc__RevocationAddress`, `Oidc__LoginClientId` and `Oidc__ImportUsersOnStartup` from `compose.yaml`. The import of the existing accounts ran on 2026-12-24. The api does not wait for Keycloak, and an import that fails runs again only at the next start ([operations.md](operations.md#the-startup-user-import)).
- `keycloak` gets `KC_HOSTNAME` with the `https` address of the domain, so every token carries that issuer. Since 2026-12-25 the override sets nothing else for it, because the client `game-spa` with its two origins left the realm.
- `gateway` likewise runs its GHCR image tagged `IMAGE_TAG` instead of building `Frontend/`, so the host needs no Node toolchain.
- `postgres` publishes no port and `gateway` publishes `127.0.0.1:8080` only, for the edge Caddy. Docker writes its own firewall rules, so a port published on all interfaces would be public even with the host firewall closed.
- `gateway` also swaps the mounted server file for [`server-edge.conf`](../../Infrastructure/gateway/server-edge.conf), which trusts the `X-Forwarded-For` header from the edge (`real_ip`), so the nginx rate limits and the access log key on players instead of on Docker's bridge gateway, through which every connection from the host arrives.
- `otel-collector`, `prometheus`, `tempo` and `grafana` move behind the `observability` profile and start only with `--profile observability`.
- `pgbackup` probes its health every 15 s instead of the image's 5 minutes, so `up --wait` does not stall on its first probe.
- `restic` joins as a production-only service: once at start and then every 24 hours it copies the `pgbackups` and `seaweeddata` volumes to an off-host restic repository on Backblaze B2, encrypted client side, keeping 7 daily, 4 weekly and 6 monthly snapshots ([operations.md](operations.md#off-host-copies)).
- `bots` leaves the `bots` profile (`profiles: !reset []`) and runs its GHCR image, so the production market always has the fleet. Its tag is `BOTS_IMAGE_TAG`, which stays the same until something in `Bots/` changes, so other deployments leave the container and its 100 sessions alone. Without that variable the tag falls back to `IMAGE_TAG`. The size is pinned to 100 in the override instead of the `BOTS_FLEET_SIZE` interpolation, so a stray `.env` on the host cannot resize it. Since 2026-12-24 the fleet logs in through Keycloak and also mounts `keycloak-bots-client.secret`, which the host already holds for Keycloak. Whether the non-root `bots` user of the image can read the host's copy has not been checked.

## Secrets

| Secret | Purpose |
|---|---|
| `DEPLOY_HOST` | address of the production host |
| `DEPLOY_SSH_KEY` | private half of the deploy key, the only copy |
| `DEPLOY_KNOWN_HOSTS` | host keys of the production host, so the job refuses any other machine |

The three secrets live in the GitHub environment `production`, not in the repository, so a job on another branch never receives them. The application secrets never leave the host. [`Infrastructure/secrets/gen-secrets.sh`](../../Infrastructure/secrets/gen-secrets.sh) generates them there once, and because the files are gitignored a checkout never touches them. The host pulls from GHCR with a read-only token of its own. A commit that adds a secret file needs the generator run again on the host before that commit is deployed, because the deploy script never runs it. The generator keeps every existing file. `restic-password.secret` of 2026-12-04, the four Keycloak files of 2026-12-23 and `keycloak-login-client.secret` of 2026-12-25 are the three cases so far.

## Preparing a host

1. Ubuntu with Docker Engine and the Compose plugin, SSH by key only and a firewall that admits SSH, 80 and 443.
2. A `deploy` user without sudo and with a locked password, in the `docker` group, whose only key carries the forced command.
3. The script installed owned by root with `sudo install -m 0755 -o root -g root Infrastructure/deploy/deploy /usr/local/bin/deploy`.
4. `/srv/auctions` owned by `deploy`, the repository cloned into `/srv/auctions/repo` as `deploy`, `gen-secrets.sh` run once and `docker login ghcr.io` with a `read:packages` token.
5. A DNS A record pointing the domain at the host, and a site block in the host's edge Caddy (`/srv/edge/Caddyfile`), which holds ports 80 and 443 for every application on this host:

   ```
   <domain> {
           reverse_proxy 127.0.0.1:8080
   }

   www.<domain> {
           redir https://<domain>{uri} permanent
   }
   ```

   `docker restart edge-caddy-1` applies the edit (the Caddy admin API is off). Caddy then issues and renews the Let's Encrypt certificate on its own, so no certificate lives in this repository. The domain itself appears in `compose.production.yaml` and in the health call of the `deploy` job.
6. A private Backblaze B2 bucket with an application key scoped to it, for the off-host backups. Overwrite three placeholder files in `Infrastructure/secrets/` with the real values: `restic-repository.secret` with `s3:https://<endpoint>/<bucket>`, `b2-key-id.secret` with the keyID and `b2-application-key.secret` with the applicationKey. Keep a copy of the generated `restic-password.secret` away from the host, because without it the backups cannot be read.
7. The environment `production` in the GitHub repository, limited to `main`, with the three secrets.

## Known limitations

- The edge Caddy is shared host infrastructure outside this repository, so the game's TLS, its certificate and the `www` redirect are configured on the host, not here. A rebuilt host needs the Caddyfile block restored by hand.
- The rollback starts the previous commit with the images tagged by its sha and by its `Bots/` content, so it relies on every deployed commit coming from `main`, where CI pushes those images.
- The deploy script on the host is a copy installed by hand, so a change of [`Infrastructure/deploy/deploy`](../../Infrastructure/deploy/deploy) takes effect only after step 3 of [Preparing a host](#preparing-a-host) is repeated.
- Membership in the `docker` group is equivalent to root, so the forced command, not the group, is the security boundary of the deploy key.
- The api does not wait for Keycloak. After a deployment that recreates both, a token answers 401 until the api can fetch the realm keys ([infrastructure.md](infrastructure.md#oidc-provider)). Since 2026-12-25 every token comes from Keycloak. Registration, bot provisioning, login, refresh and logout answer 503 while Keycloak does not answer the api.
- The realm import runs only on the first start, so the deployment of 2026-12-25 needed two manual steps on the host before it, the secret file `keycloak-login-client.secret` and the client `game-login` in the running realm ([operations.md](operations.md#keycloak-administration)). Both were done before the merge. Without the file Compose cannot start the services that mount it, and without the client every login answers 503. Sessions from before that deployment ended with it, because their tokens were signed with the removed key, so every player logs in once more.

## Related documents

- [infrastructure.md](infrastructure.md) - the services the override adapts.
- [operations.md](operations.md) - the secret files and the vault lifecycle.
- [ARCHITECTURE.md](ARCHITECTURE.md#build-and-ci) - the CI pipeline that ends in `deploy`.
