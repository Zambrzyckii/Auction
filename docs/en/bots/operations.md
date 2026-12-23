# Operations: configuration, running and verification

> English version. Polish 1:1 counterpart: [../../pl/bots/operations.md](../../pl/bots/operations.md)

This chapter is for the person who runs the fleet. It covers how the configuration is loaded and what each table of `bots.toml` controls, the secrets and the logging, the image, the Compose service and its production override, the CI job and the live probe that checks a running stack. The behaviour of the fleet itself is in the other chapters of this folder.

## Configuration

[`Bots/bots.toml`](../../../Bots/bots.toml) is the only configuration file. [`config.py`](../../../Bots/src/auction_bots/config.py) declares one plain pydantic `BaseModel` per table, and `load_settings` reads the file with `tomllib`, applies the environment overrides and validates the result. There is no settings library and almost no defaults, so a missing key fails validation at startup.

| Variable | Overrides |
|---|---|
| `BOTS_FLEET_SIZE` | `[fleet] size` |
| `BOTS_SEED` | `[fleet] seed` |
| `BOTS_GATEWAY_URL` | `[gateway] url` |
| `BOTS_AMQP_HOST` | `[amqp] host` |
| `BOTS_API_KEY_FILE` | `[secrets] api_key_file` |
| `BOTS_AMQP_PASSWORD_FILE` | `[secrets] amqp_password_file` |

`BOTS_CONFIG` is not one of these. `app._config_path` reads it first and uses the file it names, then falls back to `./bots.toml` in the working directory and finally to the file next to the package, `Bots/bots.toml`. The image copies the file to `/app`, which is the working directory.

| Table | Keys | Effect |
|---|---|---|
| `[fleet]` | `size`, `seed`, `startup_ramp_s` | the number of bots, the seed of the personas and the spread of the first ticks |
| `[gateway]` | `url`, `stall_timeout_s` | the base URL of the gateway and the silence after which the process exits |
| `[budget]` | `rate_per_s`, `burst`, `login_interval_s`, `saga_rate_per_s`, `saga_rate_min_per_s`, `saga_burst` | the request bucket, the login gate and the saga bucket |
| `[amqp]` | `host`, `port`, `user`, `vhost`, `exchange`, `queue_prefix`, `message_ttl_ms`, `queue_expires_ms`, `prefetch` | the broker connection and the fleet's queue |
| `[secrets]` | `api_key_file`, `amqp_password_file` | the two secret files |
| `[market]` | `resync_interval_s`, `prune_after_s` | the resync period and the pruning horizon |
| `[money]` | `topup_fraction`, `topup_interval_s` | when a bot tops up its wallet and how often |
| `[listing]` | `active_listings_min`, `active_listings_max`, `listing_rate_start`, `listing_rate_min`, `listing_rate_max` | the live-auction band and the listing rate range |
| `[warehouses]` | `list_poll_s`, `detail_poll_s`, `bot_war_target_min`, `bot_war_target_max` | the two polling periods and the range of the target of a war between bots |
| `[director]` | `interval_s`, `window`, `min_outcomes`, `target_margin`, `gain`, `dead_zone`, `generosity_start`, `saga_slow_p50_s`, `saga_fast_p50_s` | the control laws |
| `[persona]` | the ranges of the traits and `birthday` | the sampling of personas |
| `[archetypes.*]` | `share`, the multiplier, bankroll and step ranges, and the optional `activity`, `single_bid`, `list_batch_min` and `list_batch_max` | one table per archetype |

The numbers inside the policies are constants in their modules and not settings, for example the 40 second final window, the 8 second gap after a bid, the 70 second open-bid timeout, the listing prices and durations and the lobby rules. Changing one means a code change and a new image, while the knobs of the director move at run time.

## Secrets and logging

`read_secret` reads a file as UTF-8 and strips trailing newlines. `main` reads the API key and the AMQP password from the two files and passes both to `configure_logging` at the level `INFO`, which is fixed in code. Compose mounts `bots_api_key` from `Infrastructure/secrets/bots-api-key.secret`, which `gen-secrets.sh` generates, and the same file feeds the API as `Bots:ApiKey` through [`vault-init.sh`](../../../Infrastructure/vault/vault-init.sh). The second secret is `rabbitmq_password`.

Logs are JSON lines on standard output with the keys `ts`, `level`, `logger` and `msg`, and an `extra` object when the call passed extra fields. `RedactingFilter` replaces the two secret values with `***` in the message, in the rendered traceback, which appears as `exc` inside `extra`, and in every string extra. Other extra values are not touched. The bot passwords and tokens are not in the filter's list, they are kept out of the logs by `repr=False` and by never being passed to a log call.

## The image

[`Bots/Dockerfile`](../../../Bots/Dockerfile) starts from `python:3.14-slim`, installs the package with `pip`, copies `bots.toml` and runs as the user `bots` with uid 1001. The entry point is `python -m auction_bots`. The dependencies are pinned in [`pyproject.toml`](../../../Bots/pyproject.toml) to `aio-pika`, `httpx` and `pydantic`, and the build backend is `hatchling`. The file declares `requires-python >=3.13` and ruff targets `py313`, which are floors, while the image and CI run Python 3.14.

## Compose

The service `bots` in [`compose.yaml`](../../../compose.yaml) is behind the profile `bots`, so a plain `docker compose up` does not start it. It builds `./Bots` and restarts with `unless-stopped`. It has 1 CPU and 256 MB, a read-only filesystem with a tmpfs on `/tmp`, and it sits on the networks `edge` and `data`. It waits for a healthy `gateway` and a healthy `rabbitmq`, and the gateway in turn waits for a healthy `api`. The environment sets the gateway URL, the broker host, the two secret file paths and `BOTS_FLEET_SIZE`, which defaults to 100. The broker publishes only its management port on the host, so the fleet reaches AMQP over the `data` network.

```bash
docker compose --profile bots up -d --build bots
docker compose logs -f bots
BOTS_FLEET_SIZE=10 docker compose --profile bots up -d bots
docker compose --profile bots stop bots
```

All commands run from the repository root after `./Infrastructure/secrets/gen-secrets.sh` has created the secret files. A start takes about 4 minutes until `logged_in` reaches 100, on a fresh database and on a restart alike. Each bot makes two calls through the 1.2 second login gate, the provisioning call that answers 409 for an existing account and the login, and 200 gated calls take 240 seconds. The tick work is then spread over `startup_ramp_s`, 600 seconds. Rotating the API key creates a new fleet of accounts at the next start, see [accounts-and-gateway.md](accounts-and-gateway.md).

The Compose file also has a profile `loadtest` for the k6 scenarios. The scenarios target `http://api:8080` directly and bypass the gateway, so they do not touch the fleet's gateway budget, but a running fleet still adds its load to the same API. Only `gateway-limits.js` goes through the gateway ([performance.md](../performance.md)).

## Production

[`compose.production.yaml`](../../../compose.production.yaml) overrides the service. It removes the build and uses the image `ghcr.io/zambrzyckii/auction-bots` with the tag `BOTS_IMAGE_TAG`, or `IMAGE_TAG` when that is empty, it resets the profiles to an empty list so the fleet starts without any profile, and it pins `BOTS_FLEET_SIZE` to 100. The deploy command in [`Infrastructure/deploy/deploy`](../../../Infrastructure/deploy/deploy) pulls the images and runs `up -d --wait` with a timeout of 300 seconds, and it rolls back to the previous commit when that fails. `BOTS_IMAGE_TAG` names the content of `Bots/`, so a deploy that does not touch the fleet leaves its container running. The path from a commit to the host is described in [deployment.md](../deployment.md).

## CI

The job `bots` in [`ci.yml`](../../../.github/workflows/ci.yml) runs in the `Bots` directory on Python 3.14. It installs the package with `pip install -e ".[dev]"` and then runs `ruff check .`, `ruff format --check .` and `pytest -q`, which includes the broker test. The `image` job has a matrix leg that builds `Bots` as `ghcr.io/zambrzyckii/auction-bots` and pushes it on a push, and the `deploy` job needs both the `bots` job and the `image` job.

## The live probe

[`Bots/scripts/live_probe.py`](../../../Bots/scripts/live_probe.py) checks a running stack from the outside. Run it from `Bots/` with the stack and the profile up.

```bash
.venv/bin/python scripts/live_probe.py --fleet-size 10 [--resilience]
```

It prints one `PASS` or `FAIL` line per check and a final count, and exits with a non-zero code when any check failed. It registers its own human player, uses a helper bot with the index 999 to give that player money and reads the fleet log through `docker compose logs`.

| Phase | What it checks |
|---|---|
| P1 | `/health/ready` answers 200, the container runs, a summary shows `logged_in` equal to the fleet size within 3 minutes and the log has no 429 |
| P2 | the player registers and logs in, gets a wallet and three starter items |
| P3 | the player lists an item, the fleet bids at or above the official price within 60 seconds, a bot wins and the seller is paid at least the official price |
| P4 | the player buys a cheap fleet listing under the buy cap, no fleet bid falls in the last 30 seconds and the item arrives |
| P5 | the player joins a war, the lobby reaches 3 players within 15 seconds, the fleet raises over the player stay under the cap, and the manifest, the items and the refund of the entry fee arrive |
| P6 | no 429, bids per minute above zero, the director steers the live auctions toward the band for the fleet size and the fleet queue has exactly one consumer |
| P7 | with `--resilience` only, the feed reconnects within 30 seconds of a broker restart, the fleet keeps bidding, and the container survives an API restart |

The band of live auctions depends on the fleet size, `ACTIVE_LISTINGS_RANGE` holds 5 to 30 for a fleet of 10 and 20 to 30 for 100, and any other size uses 5 to 30. The probe depends on timing, for example it polls a war once a second and may miss two raises in the same second.

## Related documents

- [README.md](README.md) - the overview of the fleet.
- [accounts-and-gateway.md](accounts-and-gateway.md) - the two secrets in use, the login gate and the buckets.
- [director.md](director.md) - the settings of the control laws.
- [../operations.md](../operations.md) - the runbook for the rest of the stack.
- [../deployment.md](../deployment.md) - the pipeline and the production override.
- [../infrastructure.md](../infrastructure.md) - the gateway and the broker.
