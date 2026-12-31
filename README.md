# CloudDeployX

[![CloudDeployX Exercise Grader](https://github.com/Attrivishal/CloudDeployX/actions/workflows/grade.yml/badge.svg)](https://github.com/Attrivishal/CloudDeployX/actions/workflows/grade.yml)

**CloudDeployX** is a **DevOps & Cloud Repo Readiness Scanner**, **Reusable GitHub Action**, and **Interactive CI/CD Learning Lab** built in Node.js. It audits any local or public GitHub repository across CI/CD security, Docker hardening, Infrastructure as Code, Observability, and Hygiene—producing a `0–100` readiness score, role-fit breakdown, prioritized fixes, and tailored resume bullets.

---

## Key Capabilities

- **Repo Readiness & Role-Fit Scanner (`npm run scan`)**: Static-analysis CLI that scans local folders or remote public GitHub repositories (`https://github.com/owner/repo` or `owner/repo`) without requiring manual cloning.
- **Role-Fit Engine & Honest Guard**: Evaluates alignment across **DevOps / CI-CD**, **Cloud / IaC**, **SRE / Observability**, and **DevSecOps** roles, detects the project stack (`Node.js`, `Python`, `Go`, `Rust`, `Java`, `Terraform`, `Docker`, `GitHub Actions`), and flags repositories that lack a Cloud/DevOps foundation yet.
- **Secret & Security Hygiene**: Checks for committed `.env` / private key files, hardcoded credentials (`AKIA...`, `ghp_...`, `github_pat_...`, private key headers), unpinned GitHub Actions, missing `permissions:` blocks, and script injection patterns.
- **Live Web Playground (`npm start`)**: Interactive dark-mode dashboard (`src/public/index.html`) with a `0–100` score gauge, pillar & role-fit bars, `POST /api/scan` API, and one-click copyable resume bullets.
- **Reusable Composite GitHub Action (`action.yml`)**: Drops into any CI workflow to post a Markdown readiness report to `$GITHUB_STEP_SUMMARY`, auto-comment on Pull Requests, expose `score` / `best-role` outputs, and enforce `min-score` quality gates.
- **Automated YAML & Workflow Grader (`npm run grade`)**: Validates 31 progressive YAML and GitHub Actions workflow exercises (`100%` pass rate) with terminal and `--json` output.

---

## Scoring Matrix (100 Points)

| Pillar | Max Score | What It Evaluates |
|---|---:|---|
| **CI/CD & Pipeline Security** | 25 | Workflow presence, automated lint/test steps, dependency/Buildx caching, `permissions:`, pinned action refs, script-injection safety |
| **Containerization** | 20 | `Dockerfile`, pinned base image tag (no `:latest`), multi-stage/lean builds, non-root `USER`, `HEALTHCHECK`, `.dockerignore` |
| **Infrastructure as Code** | 20 | Terraform (`*.tf`), Pulumi, Ansible, Kubernetes manifests, Helm charts, Docker Compose, environment separation (`tfvars`/overlays) |
| **Observability & Reliability** | 15 | `/health` or `/ready` endpoints, `/metrics`, Prometheus/Grafana/OpenTelemetry configs, alerting rules, structured logging |
| **Testing, Docs & Hygiene** | 20 | Automated test suite, linter config, `README.md` depth, `.gitignore`, committed secret/key checks |

---

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Run the Web Playground
```bash
npm start
```
Open `http://localhost:3000` in your browser and enter any public GitHub repository (e.g., `Attrivishal/CloudDeployX`).

- `GET /` — Web Playground UI
- `GET /health` — Health check endpoint (`200` JSON)
- `POST /api/scan` — Scans a public GitHub URL or `owner/repo` slug

### 3. Run the CLI Scanner
```bash
# Scan the current repository
npm run scan -- .

# Scan any public GitHub repository directly (no local clone needed)
npm run scan -- https://github.com/Attrivishal/CloudDeployX
npm run scan -- Attrivishal/CloudDeployX

# Compare two repositories side-by-side
npm run scan -- Attrivishal/CloudDeployX --compare Attrivishal/server-health-check

# Export Markdown or JSON, or gate CI on a minimum score
npm run scan -- . --markdown
npm run scan -- . --json
npm run scan -- . --min-score 60
```

### 4. Use as a Reusable GitHub Action
Add CloudDeployX to any repository's `.github/workflows/*.yml`:

```yaml
- uses: actions/checkout@v4
- uses: Attrivishal/CloudDeployX@v1.0.0
  with:
    path: '.'
    min-score: '60'
    comment-pr: 'true'
```

| Input / Output | Type | Description |
|---|---|---|
| `path` | Input | Directory to scan (default: `.`) |
| `min-score` | Input | Minimum score `0–100` required to pass CI (default: `0`) |
| `comment-pr` | Input | Post/update Markdown report on Pull Requests (default: `'true'`) |
| `score` | Output | Overall readiness score (`0–100`) |
| `best-role` | Output | Top recommended engineering role |

---

## Sample CLI Output

```text
▸ CloudDeployX Repo Readiness & Role-Fit Scanner
────────────────────────────────────────────────────────────────
  Target: /Users/tozo/CloudDeployX (70 files scanned)
  Stack:  Node.js, Docker, GitHub Actions

  CI/CD & Pipeline Security ................. 22/25
  Containerization .......................... 20/20
  Infrastructure as Code ....................  0/20
  Observability & Reliability ...............  9/15
  Testing, Docs & Hygiene ................... 20/20

════════════════════════════════════════════════════════════════
  Overall Readiness: 71/100 [SOLID FOUNDATION]
  Best-Fit Role:     DevSecOps Engineer (86%)
  Strongest alignment in DevSecOps Engineer based on detected CI/CD, container, and infrastructure signals.
════════════════════════════════════════════════════════════════

  Role-Fit Breakdown:
    DevSecOps Engineer ................ 86%
    DevOps / CI-CD Engineer ........... 85%
    SRE / Observability Engineer ...... 80%
    Cloud / IaC Engineer .............. 48%
```

---

## Repository Structure

```text
.
├── .github/
│   └── workflows/
│       ├── docker.yml          # Multi-platform Buildx build & SHA-tagged push
│       ├── grade.yml           # CI: lint, unit tests, grader, scanner gate & Docker build check
│       ├── hello.yml           # Basic GitHub Actions example
│       └── terraform.yml       # Terraform fmt & validate CI workflow
├── docs/
│   ├── CICD-CHEAT-SHEET.md     # GitHub Actions and CI/CD reference guide
│   ├── QUESTIONS.md            # Exercise syllabus and requirements
│   └── SCANNER-BLUEPRINT.md    # Architecture & scoring design specification
├── exercises/
│   ├── github-actions/         # GitHub Actions workflow practice files
│   └── yaml-basics/            # YAML syntax and data-structure exercises
├── infra/
│   ├── environments/           # dev.tfvars and prod.tfvars
│   ├── main.tf                 # AWS App Runner service with /health probe
│   ├── outputs.tf              # Public HTTPS service_url & ARN outputs
│   ├── variables.tf            # Configurable region, image, CPU/memory
│   └── versions.tf             # Terraform & AWS provider constraints
├── src/
│   ├── public/
│   │   └── index.html          # Web Playground UI
│   ├── grader/
│   │   └── index.js            # Automated YAML and workflow grader CLI
│   ├── scanner/
│   │   ├── detectors/          # cicd.js, docker.js, iac.js, observability.js, hygiene.js
│   │   ├── index.js            # Scanner CLI & remote GitHub clone runner
│   │   ├── reporter.js         # Terminal, Markdown, and JSON formatters
│   │   ├── scoring.js          # Pillar scoring, stack detection & role-fit engine
│   │   └── walker.js           # Safe recursive repository file walker
│   └── app.js                  # HTTP server (/, /health, /api/scan)
├── test/
│   ├── app.test.js             # HTTP server, healthcheck & /api/scan tests
│   ├── grader.test.js          # Grader unit tests
│   └── scanner.test.js         # Scanner & secret-detection unit tests
├── .dockerignore               # Docker build context exclusions
├── action.yml                  # Reusable composite GitHub Action
├── Dockerfile                  # Hardened node:20-alpine container (non-root USER, HEALTHCHECK)
├── devbox.json                 # Local toolchain definition (with act support)
├── eslint.config.js            # ESLint flat config
└── package.json                # Scripts, CLI binaries, and dev dependencies
```

---

## Available npm Scripts

| Command | Purpose |
|---|---|
| `npm start` | Starts the Web Playground & API server on port `3000` (or `PORT`). |
| `npm run scan -- <target>` | Runs the Repo Readiness & Role-Fit Scanner on a local path or GitHub repo. |
| `npm run grade` | Runs the YAML & GitHub Actions exercise grader (`--json` supported). |
| `npm test` | Runs all unit tests with Node's native test runner (`node --test`). |
| `npm run lint` | Runs ESLint across `src/` and `test/`. |

---

## Hardened Docker & AWS Terraform Deployment

Build and run the containerized Web Playground locally with Docker or Docker Compose:

```bash
docker compose up --build
```

Deploy the Web Playground to **Render** (free tier) using [render.yaml](render.yaml), or to **AWS App Runner** using Terraform ([infra/](infra/)):

```bash
cd infra
terraform init
terraform plan -var-file=environments/prod.tfvars -var="image_identifier=<YOUR_ECR_PUBLIC_OR_ECR_IMAGE_URI>"
terraform apply -var-file=environments/prod.tfvars -var="image_identifier=<YOUR_ECR_PUBLIC_OR_ECR_IMAGE_URI>"
```

Container hardening highlights:
- `node:20-alpine` pinned base image with `git` for remote repository scanning
- Production-only dependencies (`npm ci --omit=dev`) and `.dockerignore`
- Non-root execution (`USER node`)
- Built-in `HEALTHCHECK` probing `GET /health`

---

## Learning Lab (`exercises/` & Local CI)

1. Read the exercise requirements in [docs/QUESTIONS.md](docs/QUESTIONS.md) and reference [docs/CICD-CHEAT-SHEET.md](docs/CICD-CHEAT-SHEET.md).
2. Edit exercises in `exercises/yaml-basics/` or `exercises/github-actions/`.
3. Validate locally with `npm run grade`, `npm run lint`, and `npm test` (or run workflows locally via `devbox shell` + `act`).
