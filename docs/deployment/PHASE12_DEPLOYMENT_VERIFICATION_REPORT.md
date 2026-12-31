# Phase 12 Deployment Verification Report — Task G

**Baseline:** `main` at `065c442`  
**Date:** 2027-01-01  
**Staging Readiness Verdict:** **PASS — Ready for Staging**  
**Production Readiness Verdict:** **CONDITIONAL** (see remaining notes below)

---

## 1. Deployment Architecture

```text
Internet / Client
       │
       ▼ (:8088 -> :8080, non-root nginxinc/nginx-unprivileged:1.27-alpine)
   ┌───────┐
   │  web  │  SPA fallback + /api/ reverse proxy (no hardcoded localhost URLs)
   └───┬───┘
       │ (internal Docker bridge network: roleready_internal)
       ▼ (:4000, non-root node:22-alpine)
   ┌───────┐       ┌─────────┐
   │  api  │──────▶│ migrate │ (one-shot prisma migrate deploy before API/worker)
   └───┬───┘       └────┬────┘
       │                │
       ├────────┬───────┴─────────┐
       ▼        ▼                 ▼
  ┌─────────┐ ┌────────┐    ┌──────────┐
  │postgres │ │ redis  │◀───│  worker  │ (non-root node:22-alpine + git, no ports)
  │16-alpine│ │7-alpine│    └──────────┘
  └─────────┘ └────────┘
  (no host ports)  (no host ports, AOF enabled)
```

- Legacy `Dockerfile`, `docker-compose.yml`, `docker-compose.roleready.yml`, and `.dockerignore` were preserved **untouched**.
- Production Dockerfiles use per-Dockerfile `.dockerignore` files (`*.Dockerfile.dockerignore`) so workspace builds stay minimal without modifying the legacy `.dockerignore`.

---

## 2. Production Docker Images

| Service | Dockerfile | Base Image | Runtime User | Built Size | Health Check |
|---|---|---|---|---:|---|
| `api` | `infra/docker/api.Dockerfile` | `node:22-alpine` | `uid=1000(node)` | `933MB` | `GET http://127.0.0.1:4000/api/v1/ready` |
| `worker` | `infra/docker/worker.Dockerfile` | `node:22-alpine` + `git` | `uid=1000(node)` | `954MB` | Process lifecycle / restart policy |
| `web` | `infra/docker/web.Dockerfile` | `nginxinc/nginx-unprivileged:1.27-alpine` | `uid=101(nginx)` | `76.9MB` | `GET http://127.0.0.1:8080/healthz` |

- Prisma Client is generated during the builder stage (`npx prisma generate --schema database/prisma/schema.prisma`) and copied into runtime images.
- Uploads directory `/app/data/uploads` is owned by `node:node` and backed by named volume `roleready_prod_uploads_data` in `docker-compose.prod.yml`.

---

## 3. Dependency Security Analysis (Phase 2)

```text
@roleready/api@0.1.0
└─┬ @prisma/client@6.19.3
  └── prisma@6.19.3 (deduped)
    └─┬ @prisma/config@6.19.3
      ├── deepmerge-ts@7.1.5   (GHSA-ggr8-5vv4-36mx — high)
      └── effect@3.21.0        (GHSA-7589-6fvf-x4pw — high)
```

- `npm audit fix --dry-run --omit=dev` confirmed all 4 high advisories originate inside `prisma@6.19.3` → `@prisma/config@6.19.3`. Runtime code imports only `@prisma/client` (never `prisma` CLI or `@prisma/config`).
- No forced major upgrade was applied to avoid breaking Prisma 6 schema/migration compatibility.
- Full `npm audit` also retains 6 dev/test-only breaking-major advisories (`vite@8.4.6`, `vitest@5.1.2`).

---

## 4. Required Production Environment Variables

| Variable | Required | Purpose |
|---|---|---|
| `POSTGRES_PASSWORD` | Yes | PostgreSQL password (compose fails fast if unset) |
| `SESSION_SECRET` | Yes (32+ chars, non-default) | HMAC token signing secret (API fails closed if missing/default/short) |
| `WEB_ORIGIN` | Yes | Allowed CORS origin |
| `POSTGRES_USER` / `POSTGRES_DB` | No (default `roleready`) | PostgreSQL user/database |
| `WEB_PORT` | No (default `8088`) | Host port mapped to Nginx `:8080` |
| `REPO_SCAN_CONCURRENCY` | No (default `2`) | BullMQ worker concurrency |
| `REPO_SCAN_TIMEOUT_MS` | No (default `60000`) | Per-job scan timeout |
| `REPO_STALE_JOB_MS` | No (default `180000`) | Stale `processing` recovery threshold |

---

## 5. Isolated Operational Verification Evidence (`roleready-prod-verify`)

- **Build:** `docker compose -p roleready-prod-verify -f docker-compose.prod.yml build` — **3/3 built** (`96.4s`).
- **Startup & migrations:** `postgres` healthy → `redis` healthy → `migrate` ran `prisma migrate deploy` and exited `0` → `api` healthy → `worker` running → `web` healthy.
- **External secrets enforcement:** `docker compose -f docker-compose.prod.yml ps` without env vars failed closed on missing `POSTGRES_PASSWORD`, `SESSION_SECRET`, and `WEB_ORIGIN`.
- **Web & API checks through Nginx `/api/` proxy:**
  - `GET http://localhost:8088/` → `HTTP 200`
  - `GET http://localhost:8088/api/v1/health` → `{"success":true,"data":{"status":"ok","service":"@roleready/api",...}}`
  - `GET http://localhost:8088/api/v1/ready` → `{"success":true,"data":{"status":"ready","database":"ok","redis":"ok"}}`
- **Non-root verification:** `api` (`uid=1000(node)`), `worker` (`uid=1000(node)`), `web` (`uid=101(nginx)`).
- **Network isolation:** Only `web` publishes a host port (`8088->8080`). `postgres` (`5432/tcp`) and `redis` (`6379/tcp`) are internal-only.
- **Persistence across API restart:** Registered user, uploaded `valid-resume.pdf`, ran `docker restart roleready-prod-verify-api-1`, then called `POST /api/v1/resumes/:id/analyze` → succeeded (`200`), confirming DB + volume persistence.
- **Redis interruption & recovery:**
  - Stopped `roleready-prod-verify-redis-1` → `GET /api/v1/ready` returned **`HTTP 503`** `{"success":false,"data":{"status":"unavailable","database":"ok","redis":"unhealthy"}}`.
  - Worker logged structured JSON `redis_error` events without crashing or leaking secrets.
  - Restarted `roleready-prod-verify-redis-1` → `GET /api/v1/ready` recovered to **`HTTP 200`** `{"success":true,"data":{"status":"ready","database":"ok","redis":"ok"}}`.
- **Worker `SIGKILL` & restart:**
  - Killed `roleready-prod-verify-worker-1` with `SIGKILL`. Note: Docker's `restart: unless-stopped` intentionally does not auto-restart containers after an explicit manual `docker kill`; after `docker start`, the worker booted cleanly (`{"level":"info","service":"@roleready/worker","concurrency":2,"timeoutMs":60000}`).
- **Cleanup:** Removed **only** the isolated `roleready-prod-verify` stack, network, and volumes (`down -v`). All pre-existing containers and volumes remained untouched.

---

## 6. Migration & Rollback Procedure

- **Deploy:**
  1. Supply external env vars (`POSTGRES_PASSWORD`, `SESSION_SECRET`, `WEB_ORIGIN`).
  2. Run `docker compose -f docker-compose.prod.yml up -d --build`.
  3. The one-shot `migrate` service executes `prisma migrate deploy` before `api` and `worker` start.
- **Rollback:**
  1. Take a pre-deploy `pg_dump -F c` backup.
  2. Revert to the previous image tag and restart `api`, `worker`, and `web`.
  3. If a schema change must be undone, restore the pre-deploy dump into PostgreSQL (never run `prisma migrate reset` in production).

---

## 7. Regression Verification Results

| Command | Result | Details |
|---|---|---|
| `npm run lint` | **PASS** | `0` errors, `0` warnings |
| `npm run test --workspace=@roleready/api` (live PostgreSQL 16 + Redis 7) | **PASS** | `7/7` files, `38/38` tests passed |
| `npm run test:e2e` (Run 1 — live stack) | **PASS** | `4/4` passed in `5.4s` |
| `npm run test:e2e` (Run 2 — consecutive) | **PASS** | `4/4` passed in `6.5s` |
| `npm test` (legacy CloudDeployX) | **PASS** | `21/21` passed |
| `npm run grade` | **PASS** | `31/31` exercises (`100%`) |
| `npx prisma validate` & `npx prisma migrate status` | **PASS** | `2 migrations found`, `Database schema is up to date!` |
| Production Docker builds (`api`, `worker`, `web`) | **PASS** | `3/3` built cleanly on `node:22-alpine` / `nginx-unprivileged` |

---

## 8. Remaining Limitations & Readiness Verdicts

- **Storage:** Local named volume (`roleready_prod_uploads_data`) persists uploads across container recreation on a single host; multi-replica deployments should use the S3 storage adapter.
- **Job Description UI:** API endpoints are complete and tested; React UI page remains deferred.
- **Prisma CLI advisories:** 4 transitive high advisories remain inside `prisma@6.19.3` (CLI tooling, not runtime imports).
- **Worker restart policy:** Change `restart: unless-stopped` to `restart: always` if operators expect auto-restart even after manual kill signals.
- **Image size optimization:** `api` (`933MB`) and `worker` (`954MB`) include the full workspace runtime dependency graph; slimming further can be done in a follow-up optimization pass.
- **Staging Readiness:** **PASS — Ready for Staging.**
- **Production Readiness:** **CONDITIONAL** — ready for single-host containerized deployment once upstream Prisma CLI advisories and TLS termination/S3 storage (if multi-replica) are finalized.
