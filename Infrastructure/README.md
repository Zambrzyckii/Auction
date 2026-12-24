# Infrastructure

Configuration for the services around the backend, mounted by the root `compose.yaml`.

## observability/

The telemetry pipeline. The API exports traces, metrics and logs over OTLP to the collector,
which fans them out to the storage backends. Grafana reads both backends and is the only
published endpoint (http://127.0.0.1:3000, default credentials admin/admin).

| File | Service | Role |
|---|---|---|
| `otel-collector.yaml` | otel/opentelemetry-collector-contrib | receives OTLP on 4317, exports traces to Tempo and metrics to a Prometheus scrape endpoint on 8889; logs go to the collector's own stdout until a log backend is added |
| `prometheus.yml` | prom/prometheus | scrapes the collector every 10 s |
| `tempo.yaml` | grafana/tempo | stores traces on a local volume, 48 h retention |
| `grafana-datasources.yaml` | grafana/grafana | provisions the Prometheus and Tempo datasources |

The API only sends telemetry when the `Observability` configuration section is present and
enabled; `compose.yaml` sets it through environment variables. Without the section the host
runs exactly as before.

## gateway/

The nginx gateway, the only published entry point (http://localhost:8080). The configuration is
one shared core and two server overlays, mounted read-only into the gateway image that
`Frontend/Dockerfile` builds (`nginx:1.31.7-alpine` with the Angular bundle): `nginx.conf` holds
the `http` level, `server-common.conf` the whole server body, `server-dev.conf` wraps it in the
plain port-80 server that `compose.yaml` mounts, `server-edge.conf` is the production server behind
the host's edge Caddy (`real_ip` from its `X-Forwarded-For`) and `security-headers.conf` is the
shared snippet with HSTS, the Content-Security-Policy and the other security headers. It serves the bundle with an `index.html` fallback
for client routes, proxies `/api/` and `/health` to the api, proxies the login, token and discovery
paths under `/auth/` to Keycloak and answers 404 for the rest of `/auth/`, opens `/openapi/` to
loopback and private networks only, limits each client address on the proxied locations (anonymous 20 r/s,
with an `Authorization` header 60 r/s, login, register and the Keycloak login 1 r/s), caps request bodies at 64 KB
(4 MB for the avatar upload), compresses JSON and the bundle's JS and CSS, writes one JSON access
log line per request to stdout and re-resolves the api through Docker's DNS every 5 s. Check a change with
the two `nginx -t` runs of the `gateway-config` job in `.github/workflows/ci.yml`, which mount the
overlays exactly as compose does.
The full description is in `docs/en/infrastructure.md` and the decision in ADR-006.

## keycloak/

The OIDC provider, added on 2026-12-23. `realm.json` describes the realm `auctionserver` with its
three clients, and Keycloak imports it on the first start only. `db-init.sh` runs as the one-shot
`keycloak-db-init` service and creates the `keycloak` role and database in the shared postgres.
`providers/` holds the BCrypt password provider JAR with its license, mounted into the container.
`checks/` holds the scripts the CI job `compose-keycloak` runs against the started stack, with
their shared helpers in `lib.sh`.
The realm, the addresses and the limits are in `docs/en/infrastructure.md`, the `kcadm` runbook in
`docs/en/operations.md`.

## secrets/

Gitignored secret files for the whole stack. `gen-secrets.sh` generates eleven random `*.secret`
values plus two derived files (the PgBouncer userlist and the RabbitMQ defaults config) and never
overwrites an existing `.secret`. Only the generator and the `*.example` templates are tracked.
Run it once before the first `docker compose up`; the rotation steps are in `docs/en/operations.md`.

## vault/

The OpenBao side of phase six. `vault-init.sh` runs as a one-shot compose service on every stack
start and seeds the dev-mode vault: the `auction-api` policy, the AppRole, the six application
secrets under `secret/auction/api` and the `role-id`/`secret-id` files the api reads at startup.
`vault-persistent.hcl` is the raft configuration used by the `compose.vault-persistent.yaml`
overlay, whose manual unseal drill is described in `docs/en/operations.md` and ADR-014.

## k6/

Load scenarios for the `k6` service behind the `loadtest` Compose profile. `browse.js`,
`bid-storm.js` and `mixed.js` target the api directly, `gateway-limits.js` targets the gateway
(`docker compose run --rm -e BASE_URL=http://gateway k6 run gateway-limits.js`). Raw results go to
the ignored `results/`, the recorded numbers to `docs/en/performance.md`.

## deploy/

The forced command of the production host. `deploy` is installed as `/usr/local/bin/deploy`, owned by
root, and runs whenever the CI deploy key connects. It accepts only `<app> <sha>`, checks out that
commit in `/srv/<app>/repo`, starts the stack with `compose.production.yaml` (from the root, or from
`deploy/` when the root has no `compose.yaml`) and rolls back to the previous commit on failure. It runs the bots
by the content of `Bots/`, so their container survives a deployment that does not change them. The installed
copy is updated by hand. The whole flow is described in `docs/en/deployment.md`.
