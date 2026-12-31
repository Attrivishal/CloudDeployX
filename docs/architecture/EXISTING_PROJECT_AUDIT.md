# CloudDeployX → RoleReady: Existing Project Audit

**Audit Date:** 2027-01-01  
**Baseline Commit:** `28eab82` (`main`)  
**Audited Environment:** Node.js `v24.14.0`, npm `11.9.0`, `docker`, `terraform`, `trivy`, `psql`, `git` installed; `actionlint`, `hadolint`, `gitleaks`, `redis-server` not installed locally.

---

## 1. Existing Architecture Summary

CloudDeployX is currently a single-package CommonJS Node.js repository (`package.json`) with **no build step, no database, no authentication, and no frontend framework**.

```text
CloudDeployX/
├── .github/workflows/       # grade.yml, docker.yml, terraform.yml, hello.yml
├── docs/                    # CICD-CHEAT-SHEET.md, QUESTIONS.md, SCANNER-BLUEPRINT.md
├── exercises/               # 14 YAML basics + 23 GitHub Actions practice files
├── infra/                   # AWS App Runner Terraform (versions, variables, main, outputs, dev/prod tfvars)
├── src/
│   ├── app.js               # Native node:http server (/, /health, /metrics, /api/stats, /api/scan, /api/compare)
│   ├── public/index.html    # Single-file dark/light glassmorphic SPA (vanilla HTML/CSS/JS)
│   ├── grader/index.js      # 1,096-line YAML & GitHub Actions exercise grader CLI
│   └── scanner/             # Repo Readiness & Role-Fit Scanner CLI
│       ├── index.js         # CLI entry, remote git clone, compareReports
│       ├── walker.js        # Recursive file discovery with ignore list & size cap
│       ├── scoring.js       # 5-pillar weighting, stack detection, resume bullets, interview Qs, templates, roadmap
│       ├── reporter.js      # Terminal, Markdown, JSON, and compare formatters
│       └── detectors/       # cicd.js, docker.js, iac.js, observability.js, hygiene.js
├── test/                    # app.test.js, grader.test.js, scanner.test.js (node --test)
├── action.yml               # Reusable composite GitHub Action (PR comments + step summary)
├── Dockerfile               # node:20-alpine + git, npm ci --omit=dev, non-root USER node, HEALTHCHECK
├── docker-compose.yml       # Local single-service Compose definition
├── render.yaml              # Render free-tier Blueprint
├── devbox.json              # Local act tooling
└── eslint.config.js         # ESLint 9 flat config
```

---

## 2. Baseline Verification Results (Executed Live)

| Check | Command | Actual Result |
|---|---|---|
| ESLint | `npm run lint` | **PASS** — 0 errors, 0 warnings |
| Unit & API tests | `npm test` | **PASS** — 21/21 tests passing (`74.8ms`) |
| Exercise Grader | `npm run grade` | **PASS** — 31/31 exercises passing (`100%`) |
| Self-Scan | `npm run scan -- .` | **PASS** — `100/100 [PRODUCTION-GRADE]` |

---

## 3. What Works & Should Be Preserved

1. **Repository Scanner (`src/scanner/`)**: Cleanly modularized (`walker.js`, 5 detectors, `scoring.js`, `reporter.js`, `index.js`). Should be migrated into `packages/technical-analyzer/`.
2. **Evidence & Reality-Check Mindset**: Already distinguishes static file signals from live production experience (`realityCheck`, honest `Not Cloud/DevOps Ready Yet` guard, stack-specific starter templates, interview questions, and practice roadmap).
3. **Reusable GitHub Action (`action.yml`)**: Composite action writing `$GITHUB_STEP_SUMMARY`, PR comments via `actions/github-script@v7`, `score`/`best-role` outputs, and `min-score` gating.
4. **Hardened Container Baseline (`Dockerfile`, `.dockerignore`)**: Pinned `node:20-alpine`, non-root `USER node`, `HEALTHCHECK` against `/health`, and clean `.dockerignore`.
5. **AWS Terraform Baseline (`infra/`)**: Valid App Runner configuration with `dev.tfvars` / `prod.tfvars` and CI format/validate workflow (`.github/workflows/terraform.yml`).
6. **Legacy Exercise Grader & Exercises (`src/grader/index.js`, `exercises/`)**: Working educational lab (31 validated exercises + `docs/QUESTIONS.md` + `docs/CICD-CHEAT-SHEET.md`). Preserve under `packages/` or `legacy/` / `labs/` until explicitly retired.
7. **HTTP Health & Prometheus Metrics (`/health`, `/metrics`)**: Simple, working endpoints ready to be carried into `apps/api/`.

---

## 4. Critical Bugs, Security Weaknesses & Technical Debt

### P0 — Critical Bugs & Security Issues
1. **Broken production Docker install (`package.json`)**: `yaml` (`^2.4.5`) is declared under `devDependencies` instead of `dependencies`. Running `npm ci --omit=dev` in `Dockerfile` omits `yaml`, causing `src/app.js` (via `cicd.js`) to crash at runtime with `Cannot find module 'yaml'`.
2. **SSRF & Arbitrary Git URL Cloning (`src/scanner/index.js`)**: `isRemoteTarget()` permits *any* `http://`, `https://`, `git@`, or `ssh://` URL instead of strictly allowlisting `https://github.com/<owner>/<repo>`. An attacker calling `POST /api/scan` or `POST /api/compare` can force the server to probe internal hosts (`127.0.0.1`, `169.254.169.254`).
3. **Event-Loop Blocking & Unbounded Clones (`src/scanner/index.js`)**: `execFileSync('git', ['clone', ...])` blocks the entire Node.js event loop, has no timeout, no clone size limit, and no concurrency cap.
4. **No Auth, Rate Limiting, Security Headers, or CORS Policy (`src/app.js`)**: `POST /api/scan` and `POST /api/compare` are open to trivial DoS via repeated clones.
5. **False-Positive / Over-Generous Scoring (`src/scanner/detectors/`)**:
   - `CloudDeployX` scores `100/100` purely from static presence/regex checks without running real validators (`terraform validate`, `trivy`, `hadolint`, `actionlint`).
   - `observability.js` matches generic `groups:` / `rules:` strings in YAML files (potential false positives).
   - `iac.js` counts `*.tf` existence without distinguishing *detected* vs. *validated* vs. *deployed*.

### P1 — Architectural Debt
1. **No Database / Persistence Layer**: `data/scans.json` is prone to race conditions under concurrent writes and cannot store users, candidate profiles, resumes, job descriptions, versioned assessments, or audit logs.
2. **Monolithic Frontend (`src/public/index.html`)**: 1,382-line single-file HTML/CSS/JS with no component model, routing, type safety, or form validation.
3. **Monolithic Grader (`src/grader/index.js`)**: 1,096 lines mixing test definitions, ANSI rendering, and CLI logic in one file.
4. **No TypeScript / Runtime Schema Validation**: Pure CommonJS with no Zod schemas, OpenAPI docs, or shared domain types.
5. **No Real Validator Execution**: Scanners do not yet invoke `terraform fmt/validate` or `trivy` (both installed on host) with timeouts and sandboxing.
6. **Terraform & CI Gaps**:
   - `infra/environments/*.tfvars` use placeholder `public.ecr.aws/docker/library/node:20-alpine` instead of the built app image.
   - No remote Terraform state backend or locking.
   - `.github/workflows/docker.yml` lacks explicit `permissions:` and vulnerability scanning.
   - `.github/workflows/hello.yml` is leftover starter boilerplate.
7. **No Async Background Queue**: Long-running resume parsing and repo scanning happen synchronously inside HTTP request handlers.

---

## 5. Module Dependency Map

```text
src/app.js
  └── src/scanner/index.js
        ├── src/scanner/scoring.js
        │     ├── src/scanner/walker.js
        │     └── src/scanner/detectors/{cicd,docker,iac,observability,hygiene}.js
        └── src/scanner/reporter.js
src/public/index.html ──(fetch)──> /api/scan, /api/compare, /api/stats
src/grader/index.js   ──(fs/yaml)─> exercises/{yaml-basics,github-actions}/
action.yml            ──(node)────> src/scanner/index.js
```

---

## 6. Migration Risks & Safeguards

| Risk | Impact | Mitigation |
|---|---|---|
| Moving `src/scanner/index.js` breaks `action.yml` or `npm run scan` | High | Keep compatibility wrapper or update `action.yml` + `package.json` atomically in the same PR/commit |
| Breaking existing 21 `node --test` tests during TS monorepo setup | Medium | Keep legacy regression suite green until Vitest equivalents pass |
| External services (Postgres/Redis/S3/LLM) slowing local dev | Medium | Use `docker-compose.yml` for Postgres + Redis, local disk adapter for storage, and make LLM optional with deterministic fallback |
| Executing untrusted repo validators on host | High | Allowlist strictly `github.com` URLs, enforce timeouts + size caps, strip env secrets (`env: {}`), never execute repo code |
| Git history loss during restructuring | Low | Use `git mv` and phase-by-phase Conventional Commits |
