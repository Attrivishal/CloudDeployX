# RoleReady `v1.0.0-rc.1` Release Notes

**Release Date:** 2027-01-01  
**Tag:** `v1.0.0-rc.1`  
**Status:** First Public MVP Release Candidate (**Staging-Ready**; **NOT** claimed vulnerability-free or fully zero-blocker production-ready)

---

## Overview

**RoleReady** *(Know where you stand. Understand what you're missing.)* is an evidence-based technical career readiness and role assessment platform built as a TypeScript modular monolith alongside the preserved legacy **CloudDeployX** scanner, GitHub Action, and CI/CD learning grader.

## Key Capabilities

- **Four Career Domains (20+ Versioned Provisional Roles):**
  - **DevOps Engineering** (Junior/Mid/Senior DevOps, SRE, Platform, Build & Release, Cloud DevOps)
  - **Cloud Engineering** (AWS, Azure, and GCP assessed **separately**)
  - **Software Development** (Frontend, Backend, Full-Stack, API, Software Engineer)
  - **Data Engineering & Analytics** (Data Analyst, Data Engineer, Analytics Engineer, BI, Data Scientist)
- **Resume Intelligence (`@roleready/resume-engine`):** Magic-byte validated PDF/DOCX uploads (5 MB cap), zero-offset buffer handling for Node 24 + `pdf-parse`, section parsing, explicit vs. claimed vs. inferred classification, and actionable feedback.
- **Job Description Intelligence (`/job-descriptions`, `@roleready/role-engine`):** Required vs. preferred skill extraction, seniority detection, provisional role comparison (`matchScore`, `coveragePercent`, matched/missing skills), saved history, and assessment context linking (`jobDescriptionId`).
- **GitHub Technical Analyzer (`@roleready/technical-analyzer`):** Static inspection across Docker, Terraform, Kubernetes, CI/CD, security, testing, and observability with strict GitHub HTTPS SSRF allowlisting and secret redaction. Never executes untrusted repository code.
- **Evidence-Based Assessment Engine (`@roleready/assessment-engine`):** Deterministic 5-state evidence model (`demonstrated`, `partially_demonstrated`, `claimed_unverified`, `not_demonstrated`, `not_assessed`), SHA-256 input hashing, duplicate removal, contradiction downgrades, confidence scoring separate from readiness score, and prioritized recommendations. Never fabricates candidate evidence or predicts hiring success.
- **Dashboard & Reporting (`apps/web/`):** Recharts visualizations, real candidate evidence aggregation across completed repositories **and** uploaded resumes (with inferred matches accurately attributed to `source: 'resume'`, `strength: 'claimed'`), historical assessment trends, and downloadable Markdown reports.
- **Durable Architecture:** PostgreSQL 16 + Prisma 6 ORM, Redis 7 + BullMQ queue, standalone worker (`npm run worker --workspace=@roleready/api`) with retries, exponential backoff, lock renewal (`30s`), stalled/failed event handlers, and graceful shutdown.
- **Production Container Deployment:** Non-root multi-stage Dockerfiles (`infra/docker/` — `api`: `518 MB`, `worker`: `539 MB`, `web`: `76.9 MB`), Nginx `/api/` reverse proxy, one-shot `migrate` service, internal-only Postgres/Redis networking, external secret enforcement, and real `/api/v1/ready` checks (`SELECT 1` + Redis `PING`).

## Automated Verification Results (Baseline `a058704`)

- `npm run build:rr`: **PASS** (all 7 workspaces; Vite built in `924ms`)
- `npm run lint`: **PASS** (`0` errors, `0` warnings)
- `npm run test --workspace=@roleready/api` (live PostgreSQL 16 + Redis 7): **PASS** (`8/8` files, `44/44` tests)
- `npm run test:e2e` (Playwright live full stack): **PASS** (`6/6` tests)
- `npm test` (legacy CloudDeployX): **PASS** (`21/21` tests)
- `npm run grade` (legacy exercises): **PASS** (`31/31`, `100%`)
- `npx prisma validate` & `npx prisma migrate status`: **PASS** (`2 migrations found`, `Database schema is up to date!`)

## Known Limitations & Disclosed Risks

1. **Prisma CLI transitive advisories (`GHSA-ggr8-5vv4-36mx`, `GHSA-7589-6fvf-x4pw`):** 4 high advisories remain in the lockfile, dev/CI, and one-shot `migrate` container (`prisma@6.19.3`). All 4 vulnerable packages are verified **`ABSENT`** from the deployed `api`, `worker`, and `web` runtime images. See [TASK_H2_PRISMA_SECURITY_REPORT.md](../security/TASK_H2_PRISMA_SECURITY_REPORT.md).
2. **Single-host upload storage:** `docker-compose.prod.yml` persists uploaded resumes on a named local Docker volume (`roleready_prod_uploads_data`). Multi-replica deployments require an S3 storage adapter.
3. **Data export & account deletion UI:** Prisma schema supports `ON DELETE CASCADE`, but user-facing export/deletion routes and UI are deferred.
4. **Migration container hardening:** The one-shot `migrate` service installs `openssl` via `apk add` and runs `npx prisma@6.19.3` as root; a pre-built non-root migration image is recommended for hardened production.
