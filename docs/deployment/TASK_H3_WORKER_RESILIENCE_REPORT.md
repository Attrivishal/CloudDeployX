# Task H3 — Worker Crash Recovery & BullMQ Resilience Report

**Baseline:** `main` at `a20b548`  
**Date:** 2027-01-01  
**Verdict:** **PASS**

---

## 1. Implementation Changes

- **`apps/api/src/jobs/repo-analysis-worker.ts`:**
  - Tuned BullMQ lock configuration to `lockDuration: 30_000` (auto-renewed by BullMQ while the worker is healthy) and `stalledInterval: 10_000` for faster crash detection.
  - Added structured `worker.on('stalled', ...)` warning log.
  - Added structured `worker.on('failed', ...)` handler distinguishing `unrecoverable`, `retry_exhausted`, and `transient_retry` with `jobId`, `repositoryId`, `attemptsMade`, `maxAttempts`, and redacted error message.
  - On terminal failure only (`!isUnrecoverable && attemptsMade >= maxAttempts`), idempotently persists `status: 'failed'` **without** ever overwriting a `completed` repository record or crossing ownership boundaries.
- **`apps/api/src/worker.ts`:**
  - Added idempotent `shuttingDown` guard so duplicate `SIGTERM`/`SIGINT` signals cannot trigger concurrent shutdown calls.
- **`apps/api/src/jobs/repo-analysis-queue.ts`:**
  - Checks `job.getState()` after `queue.add()` so concurrent callers racing on the same deterministic `jobId` receive `duplicate: true` when the job is already `active`.
- **`apps/api/src/routes/repositories.ts`:**
  - Avoids overwriting `status` back to `'queued'` if a fast worker has already transitioned the record to `'processing'`.
- **`apps/api/src/bullmq.integration.test.ts`:**
  - Added live concurrent duplicate submission (`5` simultaneous `Promise.all` enqueues) and active-job graceful shutdown drain verification.

---

## 2. Resilience Scenarios Verified

| Scenario | Environment | Observed Behavior | Result |
|---|---|---|---|
| **A. Unexpected in-container worker termination** | Isolated `roleready-h3-verify` Compose stack (`process.kill(1, 'SIGTERM')`) | Worker logged `shutdown_started` (`22:11:31.579Z`), `shutdown_complete` (`22:11:31.581Z`, **2 ms**), and Docker `restart: unless-stopped` **automatically restarted** the worker (`22:11:32.023Z`, **442 ms** recovery). | **PASS** |
| **B. Redis interruption & recovery** | Isolated `roleready-h3-verify` (`docker stop`/`start` Redis) | `/api/v1/ready` returned **`HTTP 503`** (`database: "ok", redis: "unhealthy"`) during outage, then automatically recovered to **`HTTP 200`** (`database: "ok", redis: "ok"`) after restart. | **PASS** |
| **C. Retry exhaustion & permanent failure** | Live PostgreSQL 16 + Redis 7 (`bullmq.integration.test.ts`) | Transient failure retried with exponential backoff and succeeded on attempt 2; timeout failure persisted `status: "failed"` with redacted error message after exhausting retries. | **PASS** |
| **D. Concurrent duplicate submissions** | Live PostgreSQL 16 + Redis 7 (`bullmq.integration.test.ts`) | 5 simultaneous `enqueue()` calls returned the exact same `jobId`; worker executed **exactly once** (`executions === 1`). Subsequent re-scan after completion returned `duplicate: false`. | **PASS** |
| **E. Graceful shutdown during active processing** | Live PostgreSQL 16 + Redis 7 (`bullmq.integration.test.ts`) | `worker.close()` called while status was `'processing'` drained the active 400 ms job and persisted `status: "completed"`, `fileCount: 7` before returning. | **PASS** |
| **F. Persistence & cross-user ownership** | Live PostgreSQL 16 + Redis 7 (`bullmq.integration.test.ts` + `postgres.integration.test.ts`) | Spoofed job with wrong `ownerUserId` rejected via `UnrecoverableError` without mutating victim repo; results survived fresh Prisma/API reconnect. | **PASS** |

---

## 3. Regression & Image Verification

| Command / Check | Result | Details |
|---|---|---|
| `npm run build:rr` | **PASS** | All 7 workspaces built cleanly; Vite built in `1.00s` |
| `npm run lint` | **PASS** | `0` errors, `0` warnings |
| `npm run test --workspace=@roleready/api` (live Postgres + Redis) | **PASS** | `7/7` files, `39/39` tests passed (`bullmq.integration.test.ts` 4/4 in `2321ms`) |
| `npm run test:e2e` | **PASS** | `4/4` passed in `7.3s` |
| `npm test` (legacy CloudDeployX) | **PASS** | `21/21` passed |
| `npm run grade` | **PASS** | `31/31` exercises (`100%`) |
| `npx prisma validate` & `npx prisma migrate status` | **PASS** | `2 migrations found`, `Database schema is up to date!` |
| Optimized image sizes preserved (`roleready-h3-verify-*`) | **PASS** | `api`: `518MB`, `worker`: `539MB`, `web`: `76.9MB` |

---

## 4. Remaining Risks & Distinctions

- **Manual `docker kill` vs in-container termination:** As verified in Task G, `restart: unless-stopped` does not auto-restart after an explicit host-level `docker kill`, whereas an in-container process exit (verified above via `process.kill(1, 'SIGTERM')`) auto-restarts in `~442 ms`.
- **Stalled-job ceiling:** With `lockDuration: 30_000` and `stalledInterval: 10_000`, worst-case crash recovery of an active locked job is ~40 seconds.
- **No shared Docker resources modified:** Only the isolated `roleready-h3-verify` project was created and removed (`down -v`).
