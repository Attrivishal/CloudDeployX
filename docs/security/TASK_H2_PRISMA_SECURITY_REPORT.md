# Task H2 — Prisma Dependency Advisory Investigation & Security Report

**Baseline:** `main` at `b28df6d`  
**Date:** 2027-01-01  
**Status:** **Completed — risk assessed and mitigated, advisories outstanding** *(NOT vulnerability-free)*

---

## 1. Fresh Audit Results

### `npm audit --omit=dev` (4 high severity advisories — all Prisma CLI chain)

```text
@roleready/api@0.1.0
└─┬ @prisma/client@6.19.3
  └── prisma@6.19.3 (deduped)
    └─┬ @prisma/config@6.19.3
      ├── deepmerge-ts@7.1.5   [HIGH] GHSA-ggr8-5vv4-36mx (<8.0.0) — Stack exhaustion on recursive object graphs
      └── effect@3.21.0        [HIGH] GHSA-7589-6fvf-x4pw (<=3.22.0) — ReDoS in Schema.TemplateLiteral compiled regex
```

| Package | Installed Version | Vulnerable Range | Advisory | Severity |
|---|---|---|---|---|
| `deepmerge-ts` | `7.1.5` | `<8.0.0` | `GHSA-ggr8-5vv4-36mx` | **high** |
| `effect` | `3.21.0` | `<=3.22.0` | `GHSA-7589-6fvf-x4pw` | **high** |
| `@prisma/config` | `6.19.3` | `>=6.13.0-dev.1` | transitive (`deepmerge-ts`, `effect`) | **high** |
| `prisma` | `6.19.3` | `6.13.0-dev.1 - 7.10.0 \|\| 8.1.0-dev.1 - 8.1.0-dev.4` | transitive (`@prisma/config`) | **high** |

### Full `npm audit` Summary
```json
{ "info": 0, "low": 0, "moderate": 3, "high": 4, "critical": 3, "total": 10 }
```
The remaining 6 advisories are dev/test-only breaking majors (`vite@8.4.6`, `vitest@5.1.2`).

---

## 2. Compatibility & Upgrade Decision (Option A — Keep `prisma@6.19.3`)

- **Why Prisma 6 cannot resolve them:** `prisma@6.19.3` is the **latest published `6.x` release**. There is no patched `6.x` release. Although `npm audit` reports `fixAvailable: true`, it does so because `prisma@6.12.0` falls below `6.13.0-dev.1` — a **downgrade** that removes bug and security fixes shipped across `6.13`–`6.19.3`.
- **Why Prisma 7 is not a complete fix:** `prisma@7.10.1` uses `@prisma/config@7.10.1`, which updates `deepmerge-ts` to `8.0.2` **but still pins `effect@3.20.0`** (still vulnerable to `GHSA-7589-6fvf-x4pw <=3.22.0`).
- **Why Prisma 8 requires a separate project:** `prisma@8.0.2` is a major version upgrade requiring dedicated schema/config/client compatibility validation, integration testing, and rollback planning.
- **Decision:** Keep `prisma@6.19.3` and `@prisma/client@6.19.3`. Do **not** downgrade, force npm overrides, or perform an unverified major migration.

---

## 3. Exposure Matrix Across Environments & Images

| Environment / Image | Vulnerable Packages Present? | Verification Evidence | Untrusted Input Exposure |
|---|---|---|---|
| **API runtime (`roleready-h1-verify-api:latest`, `518 MB`)** | **NO** | `ABSENT:prisma`, `ABSENT:@prisma/config`, `ABSENT:@prisma/engines`, `ABSENT:effect`, `ABSENT:deepmerge-ts`, `ABSENT:typescript`; `uid=1000(node)` | **None** |
| **Worker runtime (`roleready-h1-verify-worker:latest`, `539 MB`)** | **NO** | Same verified `ABSENT:*` output; `uid=1000(node)` | **None** |
| **Web runtime (`roleready-prod-verify-web:latest`, `76.9 MB`)** | **NO** | Static Nginx bundle only (`uid=101(nginx)`) | **None** |
| **One-shot `migrate` container** | **YES** (`npx --yes prisma@6.19.3 migrate deploy`) | Reads read-only `./database/prisma:/app/database/prisma:ro` | **Low** (no published ports, short-lived exit-after-run, trusted repo files only) |
| **Development / CI host** | **YES** (`node_modules`) | Present for Prisma CLI and local dev/tests | **Low** (trusted schema/config only) |

---

## 4. Migration Container Security Review (`docker-compose.prod.yml`)

- **Published ports:** None.
- **Lifecycle:** Short-lived one-shot container (`restart: "no"`), exits immediately after `prisma migrate deploy`.
- **Schema mount:** Read-only (`./database/prisma:/app/database/prisma:ro`).
- **Network:** Internal bridge network `roleready_internal` (note: outbound internet access is still available during `apk add openssl` / `npx prisma@6.19.3` at runtime; pre-building a pinned migration image is recommended for air-gapped/hardened production).
- **Non-root:** Currently runs as root solely to install `openssl` via `apk add` at container start; moving `apk add openssl` + `prisma@6.19.3` into a dedicated non-root migration Dockerfile is a recommended future hardening item.
- **Secrets/logs:** `DATABASE_URL` injected from required external env var (`${POSTGRES_PASSWORD:?}`); no credentials embedded in image or repo.

---

## 5. Prisma Schema & Migration Verification

- `npx prisma validate --schema database/prisma/schema.prisma`: **PASS** (`The schema at database/prisma/schema.prisma is valid`).
- `npx prisma migrate status --schema database/prisma/schema.prisma`: **PASS** (`2 migrations found in prisma/migrations`, `Database schema is up to date!`).

---

## 6. Residual Risks & Follow-Up Plan

- The 4 Prisma CLI advisories **remain open** in the lockfile, dev/CI `node_modules`, and the one-shot `migrate` container.
- All deployed long-running runtime containers (`api`, `worker`, `web`) are verified free of these packages via Task H1 pruning.
- **Follow-up:** Track a dedicated **Prisma 8 major migration** milestone once `@prisma/client@8` compatibility is validated across all repositories, transactions, and migrations, and consider a pre-built non-root `migrate.Dockerfile` to eliminate runtime `apk`/`npx` downloads.
