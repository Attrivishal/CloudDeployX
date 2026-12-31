# Task H1 — Docker Image Optimization & Runtime Dependency Audit Report

**Baseline:** `main` at `3699fdb`  
**Date:** 2027-01-01  
**Verdict:** **PASS**

---

## 1. Before / After Image Size Comparison

| Image | Before | After | Reduction | % Reduction |
|---|---:|---:|---:|---:|
| `api` (`infra/docker/api.Dockerfile`) | `933 MB` | **`518 MB`** | **`-415 MB`** | **`-44.5%`** |
| `worker` (`infra/docker/worker.Dockerfile`) | `954 MB` | **`539 MB`** | **`-415 MB`** | **`-43.5%`** |
| `web` (`infra/docker/web.Dockerfile`) | `76.9 MB` | `76.9 MB` *(unchanged)* | `0 MB` | `0%` |

*(Original `roleready-prod-verify-*` images were preserved alongside `roleready-h1-verify-*` for direct measurement.)*

---

## 2. Root Causes Identified (Phase 1 Investigation)

1. **Unpurged `/root/.npm` cache (~170 MB per image):** `docker image history` showed the `RUN npm ci --omit=dev` layer was `485 MB` while `/app/node_modules` itself was `315.6 MB`.
2. **Prisma CLI & transitive build/dev tools in runtime (~147 MB per image):** Because `@prisma/client@6.19.3` pulls `prisma@6.19.3` as a hoisted dependency, `npm ci --omit=dev` installed:
   - `prisma` (`50.1 MB`)
   - `effect` (`33.8 MB` — also linked to `GHSA-7589-6fvf-x4pw`)
   - `@prisma/engines` (`33.5 MB`)
   - `typescript` (`22.9 MB`)
   - `fast-check` (`4.5 MB`)
   - `c12` (`2.1 MB`)
   - `consola` (`440 KB`)
   - `@prisma/config` / `deepmerge-ts` (also linked to `GHSA-ggr8-5vv4-36mx`)

---

## 3. Changes Made (Only Two Files Modified)

- `infra/docker/api.Dockerfile`
- `infra/docker/worker.Dockerfile`

In both runtime stages, replaced `RUN npm ci --omit=dev` with a single-layer install, cache purge, and CLI/build-only cleanup:

```dockerfile
RUN npm ci --omit=dev \
 && npm cache clean --force \
 && rm -rf /root/.npm \
      /app/node_modules/prisma \
      /app/node_modules/@prisma/config \
      /app/node_modules/@prisma/engines \
      /app/node_modules/effect \
      /app/node_modules/fast-check \
      /app/node_modules/c12 \
      /app/node_modules/deepmerge-ts \
      /app/node_modules/typescript \
      /app/node_modules/consola
```

- `/app/node_modules/@prisma/client` and `/app/node_modules/.prisma/client` are preserved intact.
- `docker-compose.prod.yml`, `web.Dockerfile`, `package.json`, `package-lock.json`, and all legacy CloudDeployX files were left **untouched**.
- The dedicated `migrate` service in `docker-compose.prod.yml` still runs `npx --yes prisma@6.19.3 migrate deploy`.

---

## 4. Security Impact

- Removing `prisma`, `@prisma/config`, `deepmerge-ts`, and `effect` from the runtime images **eliminates the Prisma CLI advisory surface (`GHSA-ggr8-5vv4-36mx`, `GHSA-7589-6fvf-x4pw`) from the deployed API and worker container filesystems**.
- Both containers continue running as non-root `uid=1000(node)`.
- Existing health checks, readiness checks (`SELECT 1` + Redis `PING`), external secret requirements, and internal-only database/Redis networking are unchanged.

---

## 5. Verification Evidence (`roleready-h1-verify` Isolated Stack)

| Check | Result | Evidence |
|---|---|---|
| Image builds (`api`, `worker`) | **PASS** | Built cleanly in `50.4s` (`api`: `518 MB`, `worker`: `539 MB`) |
| `migrate` service (`prisma migrate deploy`) | **PASS** | Exited `0` before `api` and `worker` started |
| Web frontend | **PASS** | `GET http://localhost:8089/` → `HTTP 200` |
| Readiness check | **PASS** | `GET http://localhost:8089/api/v1/ready` → `{"success":true,"data":{"status":"ready","database":"ok","redis":"ok"}}` |
| Non-root execution | **PASS** | `api`: `uid=1000(node)`, `worker`: `uid=1000(node)` |
| Removed CLI packages verified absent | **PASS** | `REMOVED:prisma`, `REMOVED:effect`, `REMOVED:@prisma/engines`, `REMOVED:typescript`, `REMOVED:deepmerge-ts` |
| Auth + PDF resume upload + analysis (live Prisma + `pdf-parse`) | **PASS** | Registered user, uploaded `valid-resume.pdf`, analyzed (`sections.skills: "Docker, Terraform, Kubernetes"`) |
| BullMQ repo analysis end-to-end | **PASS** | Enqueued `repo-analysis-b381205f-...` → worker cloned & analyzed `Attrivishal/CloudDeployX` → PostgreSQL updated to `status: "completed"` (`errorMessage: null`) |
| Isolated stack cleanup | **PASS** | `docker compose -p roleready-h1-verify -f docker-compose.prod.yml down -v` removed only test resources |

### Regression Suite Results

| Command | Result | Details |
|---|---|---|
| `npm run test --workspace=@roleready/api` (live PostgreSQL 16 + Redis 7) | **PASS** | `7/7` files, `38/38` tests passed |
| `npm run lint` | **PASS** | `0` errors, `0` warnings |
| `npm test` (legacy CloudDeployX) | **PASS** | `21/21` passed |
| `npm run grade` | **PASS** | `31/31` exercises (`100%`) |

*(Note: Application source and frontend code were untouched in Task H1, so Playwright E2E was not re-run in this turn; it last passed twice consecutively at `3699fdb`.)*

---

## 6. Remaining Large Dependencies (Kept Intentionally)

- `@prisma/client` (`73.7 MB`) + `.prisma/client` (`19.0 MB`) — required runtime ORM & generated query engine.
- `pdf-parse` (`29.9 MB`) — required by `@roleready/resume-engine` for PDF text extraction (contains extra bundled `pdf.js` versions/test data that could be evaluated later if further slimming is desired).
- `node:22-alpine` base image + `git` (worker only, ~21 MB).
