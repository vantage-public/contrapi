# Deployment, switching LaunchPad to contrapi, and the performance comparison

## What Vantage already does

- The desktop app runs every enabled API on its own loopback port (`api_status` gives the
  URL). Method and `{name}` routes work there on 1.21.6.
- vantage-server serves one or more APIs per container: `VANTAGE_API=<api>=<addr>[,<api>=<addr>]`
  (`vantage-deploy`), with `VANTAGE_PROFILE` and secrets as environment variables.
- **vantage-server 1.21.1 doesn't serve method / `{name}` routes yet** (FEEDBACK.md status
  line; the image `Dockerfile` pins it). So `api/strapi.yaml` runs only in the desktop app
  until a newer vantage-server ships.

## What that means

| | now (server 1.21.1) | with a server that has routes |
|---|---|---|
| local development, contract tests | the desktop app's `strapi` API on its loopback port | same |
| CI (`ci` profile, pull-request checks) | can't run the contract tests in the stack job; run them only locally, or mark the job "skipped: needs vantage-server ≥ <next>" | add a contract-test step against the stack's container |
| production (GKE, Argo CD) | not deployable; LaunchPad keeps Strapi | the same image, second listener: `VANTAGE_API=admin=0.0.0.0:8080,strapi=0.0.0.0:8081`, a second Service/Ingress host (e.g. `api.<site>` → 8081) |
| performance comparison | indicative only: the desktop app is a debug-rich GUI process on the laptop, not the server binary | the real comparison: both servers in containers |

So: build and contract-test chunk 10 against the desktop now; run the benchmark that counts
once the server catches up (bump the pinned `romaninsh/vantage-server` tag in `Dockerfile`
then). Record a desktop baseline anyway, labelled as such. Q10 asks whether to wait.

## Switching LaunchPad (no code change in the frontends)

Every frontend reads one base URL and appends `/api`; media URLs that start with `/` are
resolved against the same base.

| frontend | variable | file | value for contrapi |
|---|---|---|---|
| Next | `NEXT_PUBLIC_API_URL` | `next/.env` (`lib/utils.ts`, `next.config.mjs` redirects) | the strapi API's base, e.g. `http://127.0.0.1:<port>` from `api_status`, or `https://api.<site>` |
| Astro | `STRAPI_URL` | `astro/.env` (`src/lib/strapi.ts`, `content.config.ts`) | same |
| Nuxt | `STRAPI_URL` (runtime config `strapiUrl`) | `nuxt/.env` | same |
| TanStack | `VITE_STRAPI_URL` | `tanstack/.env` (`src/lib/utils.ts`) | same |

- Next fetches `/api/redirections` **at build time** (`next.config.mjs redirects()`): rebuild
  after switching.
- `next.config.mjs` `images.remotePatterns` must allow the contrapi host once 08 serves real
  files (placeholders are `data:` URLs and need nothing).
- Preview (`PREVIEW_SECRET`, `/api/preview`) is chunk 11; draft mode already works through
  `status=draft` (access-and-tokens.md, Q1).
- A frontend points at one backend at a time; a comparison run starts both frontends twice or
  switches the variable between runs.

## The performance comparison (a later step; method fixed now)

Goal: the same requests, the same data, both on Postgres, measured the same way.

1. **Same data.** The reference Strapi on its Postgres (`refs/launchpad-docker`, port 15441,
   after `refs/launchpad-run.sh seed`) and contrapi on its own Postgres loaded from the same
   seed (`tests/seed.sql`). Check with the contract tests first: every `lp-*` request must pass
   (allowed differences only) before timing anything. Media: compare with 08 built, or strip
   media from both answers' size accounting (the placeholder is smaller than Strapi's file
   objects): note which.
2. **Same mode.** Strapi in production mode (`NODE_ENV=production yarn build && yarn start`,
   not `develop`: dev mode runs admin watchers; today's reference is `develop`). contrapi on
   vantage-server in a container, `prod`-like profile, `log_events: false` (already), no
   `query_log`. Both containers with the same CPU and memory limits (`--cpus=2 --memory=1g`),
   on the same host, Postgres 16 in its own container for each, same `shared_buffers`.
3. **Same requests.** The request list is `fixtures/requests.txt` lines `lp-*` (what LaunchPad
   really sends), also grouped as page views: home = global + pages(homepage); product =
   global + products(by slug); products list = global + product-page + products; blog =
   global + blog-page + articles. Plus three `core-*` reads (a plain list, a filtered list, a deep
   populate) for the API itself.
4. **Tool.** `oha` (or `autocannon`) from a container on the same Docker network:
   `docker run --rm --network bench ghcr.io/hatoo/oha -z 30s -c 16 --latency-correction
   --disable-keepalive=false http://contrapi:8081/api/pages?...`. One URL per run; concurrency
   1, 8 and 32.
5. **Cold and warm.** Cold: first request after a container start (report it alone, 5
   restarts, median). Warm: discard the first 10 s, then 30 s per run.
6. **Report.** p50, p95, p99 latency, requests/s, error count, response bytes, CPU and RSS of
   the server container (`docker stats`), and the number of SQL statements per request
   (contrapi: `query_stats`; Strapi: Postgres `pg_stat_statements` delta). One table per
   request, both systems side by side, in `agents/chunks/10-rest-api/benchmark.md`, with the
   exact versions, flags and the commit.

Scripts to write then (not now): `scripts/bench/run.sh` (starts both stacks, runs `oha` over
the list, writes JSON), `scripts/bench/report.mjs` (the tables).
