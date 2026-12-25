# Operations

> English version. Polish 1:1 counterpart: [../pl/operations.md](../pl/operations.md)

Hands-on procedures for running the compose stack. The secret files, the dev vault lifecycle without the reseeder, the unseal drill, the database backups and the restore drill were exercised against the live stack on 2026-11-04. The outbox revival came with the hardening of 2026-11-07, the bot fleet on 2026-11-19, and the vault reseeder and the off-host copies on 2026-12-04, so the 2026-11-04 run did not cover them. The Keycloak procedures joined on 2026-12-23 and the startup user import on 2026-12-24. CI runs the `kcadm` call, the user creation, a second start on an existing database, the re-creation of the client `game-login` and the startup import on every push. The only calls run by hand are those that [Keycloak administration](#keycloak-administration) reports for the production host on 2026-12-25.

## Secret files

`Infrastructure/secrets/gen-secrets.sh` creates everything the stack needs. Run it once before the first `docker compose up`. Eleven random values land in `*.secret` files, three placeholders for the Backblaze values sit beside them for the production host to overwrite, and two derived files are rebuilt on every run, the PgBouncer userlist and the RabbitMQ defaults config. Existing `.secret` files are never overwritten, so re-running is safe.

Git ignores the whole directory except the generator and the `*.example` templates.

The stack consumes the files in three ways.

- Compose file secrets mounted under `/run/secrets`. PostgreSQL and Redis read their passwords there, and all three vault containers read the dev root token. Keycloak reads five, its database password, the bootstrap admin password and the three client secrets, and `keycloak-db-init` reads the PostgreSQL password and the Keycloak database password. The bot fleet reads three, the bot API key, the RabbitMQ password and the secret of the `bots` client.
- Plain read-only mounts for the two derived files. PgBouncer gets `pgbouncer-userlist.txt` as its `auth_file`, RabbitMQ gets `rabbitmq-defaults.conf` as a `conf.d` entry (the image hard-rejects the `RABBITMQ_DEFAULT_PASS_FILE` variable, so a config file is the supported route).
- `vault-init` reads the same files and seeds the application secrets into OpenBao under `secret/auction/api`.

To rotate an infrastructure password, edit its `.secret` file, run `gen-secrets.sh` again to refresh the derived files, recreate the affected service and restart the api (it caches values read from the vault). PostgreSQL is the exception, its data directory keeps the password from the first initialization, so a change there needs `docker volume rm proj_pgdata` (dev data is lost) or a manual `ALTER ROLE`.

The five Keycloak files behave differently, because Keycloak copies four of the values into its own database on the first start.

| File | When it is read | To change it later |
|---|---|---|
| `keycloak-db-password.secret` | on every start, `keycloak-db-init` sets the role password from it | edit the file, then `docker compose up -d --force-recreate keycloak-db-init keycloak` |
| `keycloak-admin-password.secret` | by Keycloak only on the first start against an empty database, when it creates the bootstrap admin, and by every `kcadm` call | change the password in Keycloak, then write the same value into the file |
| `keycloak-api-client.secret` | by Keycloak only in the realm import of the first start, and by `vault-init` as `Oidc:AdminClientSecret` | change the client secret in the realm with `kcadm`, write the same value into the file, then reseed the vault and restart the api like for any application secret |
| `keycloak-bots-client.secret` | by Keycloak only in the realm import of the first start, and by the bot fleet on every start | change the client secret in the realm with `kcadm`, write the same value into the file, then `docker compose --profile bots up -d --force-recreate bots` |
| `keycloak-login-client.secret` | by Keycloak only in the realm import of the first start, and by `vault-init` as `Oidc:LoginClientSecret` | change the client secret in the realm with `kcadm`, write the same value into the file, then reseed the vault and restart the api like for any application secret |

A file edited alone leaves Keycloak on the old value. None of these rotations has been exercised yet. Whether the non-root `bots` user of the production image can read the copy of `keycloak-bots-client.secret` on the production host has not been checked.

## The dev vault lifecycle

The `vault` service runs OpenBao in dev mode, in-memory, auto-unsealed, root token taken from `vault-root-token.secret`. Every restart wipes it clean.

`vault-init` seeds it on every `docker compose up -d`, and the `vault-reseeder` service runs the same script in a loop, reseeding within 15 seconds whenever the vault comes back empty, such as after a host reboot. The script enables AppRole and the KV v2 engine, writes the `auction-api` policy (read on `secret/data/auction/api` only), creates the AppRole, stores the six application secrets and leaves fresh `role-id` and `secret-id` files in the `vaultcreds` volume.

The api reads the vault once at startup, so after anything reseeds the vault, restart the api with `docker compose restart api`. While the vault is away the api fails fast with `Vault at 'http://vault:8200' is unreachable or timed out` and its restart policy keeps retrying until the vault returns. After a vault restart the reseeder refills it on its own; a running api keeps the values it read at startup, so restart the api only when the secret values themselves changed.

## The unseal drill (persistent mode)

`compose.vault-persistent.yaml` switches the vault to raft storage (volume `vaultdata`) with a manual unseal, the behavior real deployments have. The drill, verified end to end:

1. `docker compose -f compose.yaml -f compose.vault-persistent.yaml up -d vault`
2. First time only, initialize and keep the output somewhere safe:
   `docker compose exec -e BAO_ADDR=http://127.0.0.1:8200 vault bao operator init -key-shares=1 -key-threshold=1`
3. Unseal:
   `docker compose exec -e BAO_ADDR=http://127.0.0.1:8200 vault bao operator unseal <unseal key>`
4. Copy the `Initial Root Token` value into `Infrastructure/secrets/vault-root-token.secret` so `vault-init` can log in.
5. `docker compose -f compose.yaml -f compose.vault-persistent.yaml up -d`, then `docker compose restart api`.
6. Restart the vault and run `bao status`. `Initialized true` with `Sealed true` means the data survived and the seal is back. Repeat step 3 and the stack recovers on its own.

Returning to dev mode takes three steps. Regenerate the root token file with `rm Infrastructure/secrets/vault-root-token.secret && ./Infrastructure/secrets/gen-secrets.sh`, because dev mode refuses a root token in the `s.` service-token format (hit live during the drill). Then `docker compose up -d --force-recreate vault vault-init` and `docker compose restart api`. Finally `docker volume rm proj_vaultdata` discards the raft data.

## Keycloak administration

The gateway answers 404 for the Keycloak admin console and for the `master` realm, so administration runs through `kcadm.sh` inside the container. The admin is the bootstrap account named by `KC_BOOTSTRAP_ADMIN_USERNAME` (`admin`), which Keycloak marks as temporary.

Every call has the same shape, and only the part between `kcadm.sh` and `--no-config` changes.

```
docker compose exec -T keycloak sh -c 'KC_CLI_PASSWORD="$(cat /run/secrets/keycloak_admin_password)" /opt/keycloak/bin/kcadm.sh get realms/auctionserver --fields realm --no-config --server http://localhost:8080/auth --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME"'
```

- `KC_CLI_PASSWORD` hands the password to `kcadm` without putting it on the command line.
- `--no-config` logs in for this one call and stores no session file.
- `--server` is Keycloak's own address inside the container and `--realm master` is the realm the admin logs in to. The realm the call works on sits in the path, `realms/auctionserver`.

On the production host the stack runs as the Compose project `auctions`, started with the production override and `IMAGE_TAG` ([deployment.md](deployment.md#the-deploy-command)). The commands on this page are written for a stack started with a plain `docker compose up -d`. A `kcadm.sh` call reaches the production container without the project name, the override or the tag through `docker exec -i`, with the container found by its Compose labels.

```
docker ps -q --filter label=com.docker.compose.project=auctions --filter label=com.docker.compose.service=keycloak
```

Put `docker exec -i <container id>` in place of `docker compose exec -T keycloak` and leave the rest of the call as it is.

To create a user, send the JSON on standard input with `-f -`.

```
docker compose exec -T keycloak sh -c 'KC_CLI_PASSWORD="$(cat /run/secrets/keycloak_admin_password)" /opt/keycloak/bin/kcadm.sh create realms/auctionserver/users -f - --no-config --server http://localhost:8080/auth --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME"' <<EOF
{"username": "<e-mail>", "email": "<e-mail>", "enabled": true,
 "attributes": {"publicUserId": ["<lowercase GUID>"]}, "groups": ["/Bot"],
 "credentials": [{"type": "password", "value": "<password>", "temporary": false}]}
EOF
```

The realm refuses a user without `publicUserId`. The group gives the role, `/User`, `/Bot` or `/Admin`. Since 2026-12-24 Identity creates the Keycloak accounts itself, and a user made by hand with `kcadm` still exists only in Keycloak. The api accepts its token, and no module knows that `publicUserId`.

Keycloak imports `Infrastructure/keycloak/realm.json` only while the realm does not exist. A later edit of the file reaches a new, empty stack and nothing else. On a running realm make the same change with `kcadm.sh update realms/auctionserver -s <key>=<value>` and keep the file in step.

A realm created before 2026-12-25 has no client `game-login`, and the import does not add it. Create the secret file first and then the client, both before the deployment that needs them. The deploy does not run `gen-secrets.sh`, so on the production host the file is made by hand.

```
openssl rand -hex 16 > Infrastructure/secrets/keycloak-login-client.secret
```

```
docker compose exec -T keycloak sh -c 'KC_CLI_PASSWORD="$(cat /run/secrets/keycloak_admin_password)" /opt/keycloak/bin/kcadm.sh create realms/auctionserver/clients -f - --no-config --server http://localhost:8080/auth --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME"' <<EOF
{"clientId": "game-login", "protocol": "openid-connect", "enabled": true, "publicClient": false,
 "secret": "$(cat Infrastructure/secrets/keycloak-login-client.secret)",
 "standardFlowEnabled": false, "implicitFlowEnabled": false, "directAccessGrantsEnabled": true,
 "serviceAccountsEnabled": false, "fullScopeAllowed": false, "defaultClientScopes": ["basic", "game-claims"]}
EOF
```

The JSON repeats the client from `realm.json`, and the shell reads the secret from the file, so the value appears on no command line. The same realm still holds the client `game-spa`, which nothing uses since 2026-12-25. Look up its id and delete it.

```
docker compose exec -T keycloak sh -c 'KC_CLI_PASSWORD="$(cat /run/secrets/keycloak_admin_password)" /opt/keycloak/bin/kcadm.sh get realms/auctionserver/clients -q clientId=game-spa --fields id --no-config --server http://localhost:8080/auth --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME"'
docker compose exec -T keycloak sh -c 'KC_CLI_PASSWORD="$(cat /run/secrets/keycloak_admin_password)" /opt/keycloak/bin/kcadm.sh delete realms/auctionserver/clients/<id> --no-config --server http://localhost:8080/auth --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME"'
```

CI deletes `game-login` and creates it again this way on every push, in the check `login-client.sh`. On the production host the secret file and the client were created on 2026-12-25, with `docker exec` as described above. The deletion of `game-spa` has not run there yet.

CI runs the `get` call and the user creation on every push, in the `compose-keycloak` job. On the production host, where the public address is not `localhost`, `kcadm.sh` first ran on 2026-12-25, for a `get` and a `create` of a client. The user creation has not run there. If the admin password is lost, `kc.sh bootstrap-admin user` creates a new temporary admin, which was not exercised either.

## The startup user import

Since 2026-12-24 the api copies into Keycloak every account of Identity that has none there yet. It does so once at every start while `Oidc__ImportUsersOnStartup` is `true`, which `compose.yaml` sets. Soft-deleted accounts are skipped. The result is in the api log.

```
docker compose logs api
```

A finished run logs `User import finished with ... imported, ... already present, ... conflicting and ... rejected`.

| Number | Meaning |
|---|---|
| imported | accounts this run created in Keycloak |
| already present | accounts Keycloak already holds under the same `publicUserId` |
| conflicting | accounts whose e-mail belongs to another Keycloak account |
| rejected | accounts whose password hash cannot be read or that Keycloak refused |

When one of the last two is above zero, a warning line lists the `PublicUserId` values. The two lines start with `Users whose email belongs to another directory account` and `Users the directory rejected`. A refused service token rejects every account, so when all of them are rejected compare `keycloak-api-client.secret` with the realm ([Secret files](#secret-files)).

The error line `Importing users into the user directory failed` means the run stopped before the end, most often because Keycloak did not answer, which a `Keycloak did not answer` line next to it confirms. The api keeps running and does not retry. The import runs again at the next start, so wait until `docker compose ps keycloak` shows `healthy` and run `docker compose restart api`. The api does not wait for Keycloak, so a start that brings up both can end in this line.

CI restores one deleted account this way in the `compose-keycloak` job. The import ran on the production host on 2026-12-24.

## Database backups

The `pgbackup` service (`prodrigestivill/postgres-backup-local:16-alpine`) runs `pg_dump` against PostgreSQL directly, bypassing PgBouncer, because transaction pooling breaks the single long session a dump needs. The schedule is `@daily` (midnight) and every run rotates three buckets inside the `pgbackups` volume. `daily/` keeps 7 copies, `weekly/` 4 and `monthly/` 6, each bucket cleaned independently, with the newest dump always linked as `last/auctionserver-latest.sql.gz`. The `keycloak` database is dumped in the same run into the same buckets, linked as `last/keycloak-latest.sql.gz`. That name comes from the image's script, and the first such dump has not been inspected.

To take a backup on demand, for example before a risky migration:

```
docker compose exec pgbackup /backup.sh
```

## Off-host copies

The production override runs `restic` (`restic/restic:0.20.0`), which copies the `pgbackups` and `seaweeddata` volumes to a Backblaze B2 bucket once at container start and then every 24 hours, encrypted client side with the password from `restic-password.secret` and pruned to 7 daily, 4 weekly and 6 monthly snapshots. The secret files are deliberately not backed up: every value is regenerable. Since 2026-12-25 that no longer logs players out, because no signing key sits among the files. The Keycloak values are the exception. The admin password and the three client secrets also live in the Keycloak database, so a restored database next to freshly generated files leaves them out of step, and each then needs the rotation from [Secret files](#secret-files). The avatar volume is copied while SeaweedFS runs, which is acceptable for avatars. Keep a copy of `restic-password.secret` away from the host, because without it the repository cannot be read.

The service exports the S3 credentials only in its own shell, so an ad-hoc command exports them again:

```
docker compose exec restic sh -c 'export AWS_ACCESS_KEY_ID=$(cat /run/secrets/b2_key_id) AWS_SECRET_ACCESS_KEY=$(cat /run/secrets/b2_application_key); restic snapshots'
```

The same wrapper around `restic restore latest --target /tmp/restore` brings the newest copy back, and the database dump inside it restores like in the drill below.

## The restore drill

Verified end to end on 2026-11-04 (4 users and 40 tables matched between the source and the restored copy).

1. Create a scratch database:
   `docker compose exec postgres psql -U auction -d postgres -c 'CREATE DATABASE auctionserver_drill'`
2. Restore the latest dump into it:
   `docker compose exec pgbackup sh -c 'export PGPASSWORD=$(cat /run/secrets/postgres_password); zcat /backups/last/auctionserver-latest.sql.gz | psql -h postgres -U auction -d auctionserver_drill -q -v ON_ERROR_STOP=1'`
3. Compare a few counts against the source, for example `SELECT count(*) FROM "Users"` and the `information_schema.tables` total.
4. Drop the scratch database:
   `docker compose exec postgres psql -U auction -d postgres -c 'DROP DATABASE auctionserver_drill'`

To replace the real database instead, stop the api first (`docker compose stop api`), drop and recreate `auctionserver` the same way, restore into it and start the api again. The dump contains plain SQL, so a restore needs an empty database, not a schema-migrated one.

The Keycloak dump restores the same way from `last/keycloak-latest.sql.gz`. To replace the real database, stop Keycloak, drop `keycloak` and recreate it with `OWNER keycloak`, restore into it and start Keycloak again. This path has not been exercised.

## Reviving dead outbox rows

A broker outage no longer parks outbox rows: the processors release their leases and wait (hardening phase, 2026-11-07, amendment in ADR-013). A row still dead-letters when the failure is tied to the message itself, after five attempts. The Prometheus rule `OutboxDeadMessages` fires when that happens (`OutboxPublishFailing` warns earlier about sustained failures); there is no Alertmanager, so check the alerts in Grafana Explore or the Prometheus API.

To revive the parked rows of one module after fixing the cause, reset their counters, here for Identity:

```sql
UPDATE "IdentityOutboxMessages"
SET "IsDead" = FALSE, "AttemptCount" = 1, "NextAttemptOn" = now()
WHERE "IsDead";
```

The eight outbox tables are `OutboxMessages` (Auctions), `IdentityOutboxMessages`, `WalletsOutboxMessages`, `InventoryOutboxMessages`, `WarehousesOutboxMessages`, `BankingOutboxMessages`, `PawnshopOutboxMessages` and `CasinoOutboxMessages`. A dead letter on the delivery side lives per recipient in `DeliveryMessages` and is revived with the same UPDATE against that table. The `Errors` column keeps the failure history, so read it before reviving.

## Running the bot fleet

The market bot fleet is the Compose service `bots` behind the `bots` profile, so a plain `docker compose up -d` never starts it. The production override takes the service out of the profile and pins the fleet at 100, so the deployed stack always runs it ([deployment.md](deployment.md#production-override)). `docker compose --profile bots up -d --build bots` builds `Bots/Dockerfile` and starts 100 bots, `BOTS_FLEET_SIZE=10 docker compose --profile bots up -d bots` starts a smaller fleet for a laptop, `docker compose logs -f bots` shows JSON lines with one `fleet summary` a minute, and `docker compose --profile bots stop bots` stops it. The fleet mounts the same `bots-api-key.secret` the api reads as `Bots:ApiKey`, the `rabbitmq-password.secret` and, since 2026-12-24, the `keycloak-bots-client.secret`, with which it logs in at Keycloak. `gen-secrets.sh` keeps a file that already exists, so rotating the key means deleting `bots-api-key.secret` first, running the script, then reseeding the vault and restarting the api like for any application secret ([Secret files](#secret-files)). The next start of the fleet then provisions a new fleet of accounts because the identities embed the key's fingerprint, while the old accounts stay in the database with their wallets and items. Do not run the `bots` and `loadtest` profiles together: both share the gateway's per-address budget and the k6 thresholds were measured without the fleet. The live probe `Bots/scripts/live_probe.py` checks a running fleet end to end, see [bots/operations.md](bots/operations.md).

## Troubleshooting

| Symptom | Meaning | Fix |
|---|---|---|
| api logs `Vault at ... unreachable or timed out` | vault down or still sealed | start or unseal the vault, the api retries by itself |
| api logs `denied reading ... policy does not cover it` | policy and path disagree | compare the policy in `vault-init.sh` with `Vault__SecretPath` |
| api logs `has no secret at ...` | vault up but never seeded | the reseeder refills it within 15 s; if the entry repeats, check `docker compose logs vault-reseeder` |
| `vault-init` exits 2 with a 403 on `sys/internal/ui/mounts` | KV engine missing on a fresh persistent vault | already handled in the script (`bao secrets enable`), rerun it |
| RabbitMQ management UI rejects the login | the password is generated now | user `auction`, password in `rabbitmq-password.secret` |
| api restarts in a loop with `Vault AppRole login failed with status 403` after a host reboot | the dev-mode vault came back empty and the api still holds credentials from before the reboot | wait: the reseeder refills the vault within 15 s and the api's next restart succeeds; if the loop goes on, check `docker compose logs vault-reseeder` |
| a Keycloak token answers 401 right after a restart | the api could not fetch the realm keys from Keycloak yet | wait until `docker compose ps keycloak` shows `healthy`, the api fetches the keys again on a later request |
| `/auth/admin/` answers 404 in the browser | the gateway does not route the admin console | use `kcadm`, see [Keycloak administration](#keycloak-administration) |
| `kcadm` rejects the admin login | the file no longer holds the password Keycloak stored on its first start | restore the old value in `keycloak-admin-password.secret`, or create a new admin with `kc.sh bootstrap-admin user` |
| registration answers 503 `Registration is temporarily unavailable` | Keycloak does not answer the api, so no account can be created, and bot provisioning answers the same | check `docker compose ps keycloak` and look for `Keycloak did not answer` in `docker compose logs api`, then start Keycloak or wait until it shows `healthy` |
| login, refresh or logout answers 503 `Login is temporarily unavailable` | the api got no usable answer from Keycloak. Its log says `Keycloak did not answer` when Keycloak is unreachable and `Keycloak refused ... with status` when it answered with an error, for example because the client `game-login` is missing or `keycloak-login-client.secret` does not match the realm | check `docker compose ps keycloak` and `docker compose logs api`, then start Keycloak, create the client ([Keycloak administration](#keycloak-administration)) or bring the secret back in step ([Secret files](#secret-files)) |
| bots log `bot NNN provisioning failed` at start | the `status` field points at the cause. 503 is the row above, and the fleet first logs `bot NNN waits for the gateway` for up to 300 seconds. 0 means the bot got no answer within its 10 seconds, which a Keycloak that hangs also causes, 500 can mean `keycloak-api-client.secret` does not match the realm, and a 4xx means the api or Keycloak refused the bot, so check `bots-api-key.secret` against what the api read from the vault and `keycloak-bots-client.secret` against the realm | remove the cause, for a mismatch bring the two values back in step ([Secret files](#secret-files)), then `docker compose --profile bots up -d --force-recreate bots`, because a skipped bot stays out until the fleet restarts |
