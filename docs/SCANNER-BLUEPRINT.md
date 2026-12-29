# CloudDeployX — Repo Readiness & Role-Fit Scanner Blueprint

## 1. Overview & Purpose

**CloudDeployX Scanner** is a static-analysis CLI tool that audits any local repository for **Cloud, DevOps, SRE, and DevSecOps readiness**.

Instead of generic AI guesswork or security-only checks, it inspects actual project files (`Dockerfile`, `.github/workflows/*.yml`, Terraform, Kubernetes, Prometheus configs, tests, and hygiene files) to answer four questions:
1. **How ready is this repository** for a production or portfolio showcase? (Score: `0–100`)
2. **Which engineering role does it best demonstrate?** (*DevOps*, *Cloud / IaC*, *SRE / Observability*, *DevSecOps*)
3. **What specific improvements** will raise its score the fastest?
4. **What resume bullet points** accurately describe what was built in this repo?

---

## 2. Planned Architecture

```text
src/
├── app.js                      # Existing HTTP server (/ and /health)
├── grader/
│   └── index.js                # Existing YAML & GitHub Actions exercise grader
└── scanner/
    ├── index.js                # CLI entry point (parses args, runs scan, exits with status)
    ├── walker.js               # Safe recursive file discovery (ignores node_modules, .git, etc.)
    ├── detectors/
    │   ├── cicd.js             # GitHub Actions / GitLab CI / Jenkins checks
    │   ├── docker.js           # Dockerfile & .dockerignore checks
    │   ├── iac.js              # Terraform, Kubernetes, Helm, Compose checks
    │   ├── observability.js    # Health endpoints, Prometheus, Grafana, OTel checks
    │   └── hygiene.js          # Tests, linter, README, .gitignore, secret-leak checks
    ├── scoring.js              # Pillar scoring, role-fit calculation, and recommendations
    └── reporter.js             # Terminal (dot-leader), JSON, and Markdown report formatters
test/
└── scanner.test.js             # Unit tests with fixture repositories
```

---

## 3. Detection Rules & Scoring Matrix (100 Points)

### Pillar 1: CI/CD & Pipeline Security (25 pts)
- **Workflow presence (+6)**: `.github/workflows/*.yml`, `.gitlab-ci.yml`, or `Jenkinsfile` exists.
- **Automated checks (+7)**: Workflow runs tests and/or linting (`npm test`, `pytest`, `go test`, `eslint`, etc.).
- **Build & caching (+4)**: Uses dependency caching or Docker Buildx / layer caching.
- **Workflow security (+8)**:
  - Explicit `permissions:` block (least-privilege `GITHUB_TOKEN`).
  - Actions pinned to a version tag or commit SHA (flags unpinned `@main`/`@master`).
  - No obvious script injection patterns (`${{ github.event.* }}` inside `run:`).

### Pillar 2: Containerization (20 pts)
- **Dockerfile present (+5)**: `Dockerfile` exists.
- **Pinned base image (+3)**: Uses explicit version tag (e.g., `node:20-alpine`, not `:latest`).
- **Lean dependencies / multi-stage (+4)**: Uses multi-stage build or production-only install (`npm ci --omit=dev`).
- **Non-root user (+3)**: Defines a non-root `USER` instruction.
- **Healthcheck (+2)**: Defines `HEALTHCHECK`.
- **Build context hygiene (+3)**: `.dockerignore` exists and excludes `node_modules` / `.git`.

### Pillar 3: Infrastructure as Code & Orchestration (20 pts)
- **IaC definitions (+10)**: Detects Terraform (`*.tf`), Pulumi, CloudFormation, or Ansible.
- **Container orchestration (+6)**: Detects Kubernetes manifests (`Deployment`, `Service`, `Ingress`), Helm (`Chart.yaml`), or `docker-compose.yml` / `compose.yaml`.
- **Environment separation (+4)**: Detects `dev`/`staging`/`prod` dirs, `.tfvars`, or Kustomize overlays.

### Pillar 4: Observability & Reliability (15 pts)
- **Health/readiness endpoint (+5)**: Detects `/health`, `/healthz`, or `/ready` in source code.
- **Metrics & monitoring (+6)**: Detects `/metrics`, Prometheus (`prometheus.yml`, `alerts.yml`), Grafana dashboards, or OpenTelemetry.
- **Structured logging / alerts (+4)**: Detects alert rules or structured logging libraries (`pino`, `winston`, `structlog`, etc.).

### Pillar 5: Testing, Documentation & Repo Hygiene (20 pts)
- **Automated test suite (+7)**: Detects test files (`test/`, `*.test.js`, `*_test.go`, `pytest`).
- **Linter / formatter (+3)**: Detects ESLint, Ruff, Flake8, golangci-lint, or Prettier config.
- **Documentation quality (+5)**: `README.md` exists with setup/usage instructions (>300 chars).
- **Hygiene & secret safety (+5)**: `.gitignore` exists and no `.env` or private key files (`*.pem`, `*.key`) are tracked.

---

## 4. Role-Fit Engine

Each repository is evaluated against four role profiles using weighted pillar scores:

| Role Profile | Primary Signals |
|---|---|
| **DevOps Engineer** | CI/CD pipelines, Docker, automated tests, linting |
| **Cloud / IaC Engineer** | Terraform/CloudFormation, Kubernetes/Helm, environment separation |
| **SRE / Observability** | Health checks, Prometheus/Grafana, alerting, reliability |
| **DevSecOps Engineer** | Workflow `permissions:`, pinned actions, non-root Docker, secret hygiene |

The report highlights the **Top Recommended Role** (e.g., `DevOps Engineer (84%)`) and explains *why*, plus which pillar is holding back the other roles.

---

## 5. CLI Interface & Output

### Commands
```bash
# Scan current repository
npm run scan -- .

# Scan another local repository
npm run scan -- /path/to/another-repo

# Output machine-readable JSON
npm run scan -- . --json

# Output Markdown report (great for PRs or READMEs)
npm run scan -- . --markdown

# CI quality gate (exits 1 if score < 70)
npm run scan -- . --min-score 70
```

### Example Terminal Output
```text
▸ CloudDeployX Repo Readiness & Role-Fit Scanner ────────────

Target: /Users/tozo/CloudDeployX

  CI/CD & Pipeline Security ......................... 23/25
  Containerization .................................. 20/20
  Infrastructure as Code ............................  0/20
  Observability & Reliability .......................  5/15
  Testing, Docs & Hygiene ........................... 20/20

  Overall Readiness Score: 68/100 [SOLID FOUNDATION]
  Best-Fit Role:           DevOps / CI-CD Engineer

  Detected Stack:
  + GitHub Actions (grade.yml, docker.yml)
  + Docker (node:20-alpine, non-root USER, HEALTHCHECK)
  + Node.js test suite & ESLint

  Top Recommendations to Improve Score:
  1. [+10 pts] Add Terraform or IaC templates in infra/
  2. [+6 pts]  Add docker-compose.yml or Kubernetes manifests
  3. [+6 pts]  Expose /metrics or add monitoring config

  Suggested Resume Bullets:
  - Built automated CI/CD pipelines with GitHub Actions (linting, unit tests, cached Docker Buildx).
  - Containerized application using hardened Alpine images with non-root user and health checks.
```

---

## 6. Build Phases

1. **Phase 1 — Core Scanner CLI (Next)**:
   - Implement `walker.js`, all 5 detectors (`cicd.js`, `docker.js`, `iac.js`, `observability.js`, `hygiene.js`), `scoring.js`, `reporter.js`, and `src/scanner/index.js`.
   - Add `npm run scan` in `package.json` and unit tests in `test/scanner.test.js`.
   - Test on both `CloudDeployX` and `server-health-check`.
2. **Phase 2 — Export & CI Gate**:
   - Add `--json`, `--markdown`, and `--min-score <n>` flags.
   - Integrate `npm run scan -- . --min-score 60` into `.github/workflows/grade.yml`.
3. **Phase 3 — GitHub Action / Web Playground (Optional)**:
   - Package as a reusable GitHub Action or add a `/scan` endpoint to `src/app.js`.
