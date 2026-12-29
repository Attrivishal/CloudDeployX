# CloudDeployX

[![CloudDeployX Exercise Grader](https://github.com/Attrivishal/CloudDeployX/actions/workflows/grade.yml/badge.svg)](https://github.com/Attrivishal/CloudDeployX/actions/workflows/grade.yml)

CloudDeployX is a hands-on YAML and GitHub Actions learning lab. It combines beginner-friendly YAML exercises, real-world CI/CD workflow challenges, an automated grader, and a small Node.js application that can be tested, linted, containerized, and executed through GitHub Actions.

The project is designed for practical DevOps learning: write YAML, run the local grader, fix feedback, and then validate the same skills through CI workflows.

## What This Project Covers

- YAML syntax fundamentals: key-value pairs, nesting, lists, lists of objects, and mixed structures.
- GitHub Actions workflow design: triggers, jobs, steps, dependencies, conditions, environments, matrix builds, and scheduled workflows.
- CI/CD fundamentals: checkout, setup, install, lint, test, build, package, and deploy patterns.
- Local validation: Node.js tests, ESLint checks, and a custom YAML exercise grader.
- Docker basics: a simple containerized Node.js web server and a Docker image publishing workflow.
- Local GitHub Actions testing with `act` through the included Devbox environment.

## Repository Structure

```text
.
├── .github/
│   └── workflows/
│       ├── docker.yml          # Docker image build and push workflow
│       ├── grade.yml           # CI workflow for linting, testing, grading & Docker build check
│       └── hello.yml           # Basic GitHub Actions example
├── docs/
│   ├── CICD-CHEAT-SHEET.md     # GitHub Actions and CI/CD reference guide
│   └── QUESTIONS.md            # Exercise syllabus and requirements
├── exercises/
│   ├── github-actions/         # GitHub Actions workflow practice files
│   └── yaml-basics/            # YAML syntax and data-structure exercises
├── src/
│   ├── grader/
│   │   └── index.js            # Automated YAML and workflow grader CLI
│   └── app.js                  # Minimal HTTP server with /health endpoint
├── test/
│   ├── app.test.js             # HTTP server & healthcheck tests
│   └── grader.test.js          # Grader unit tests
├── .dockerignore               # Docker build context exclusions
├── Dockerfile                  # Hardened non-root production container image
├── devbox.json                 # Local toolchain definition
├── eslint.config.js            # ESLint flat config
└── package.json                # Project scripts, CLI bin, and dev dependencies
```

## Prerequisites

- Node.js 20 or compatible Node.js runtime
- npm
- Docker, required for Docker builds and local `act` runs
- Optional: Devbox, if you want the included local tooling environment

## Getting Started

Install project dependencies:

```bash
npm install
```

Run the full YAML and GitHub Actions exercise grader:

```bash
npm run grade
```

Run the Node.js unit tests:

```bash
npm test
```

Run lint checks:

```bash
npm run lint
```

## Available npm Scripts

| Command | Purpose |
|---|---|
| `npm run scan -- <path \| url>` | Audits a local folder or GitHub repo for Cloud/DevOps readiness and role fit. |
| `npm run grade` | Runs the custom CloudDeployX exercise grader. |
| `npm test` | Runs the Node.js test suite with the native test runner. |
| `npm run lint` | Runs ESLint against the app, scanner, grader, and tests. |

## Repo Readiness & Role-Fit Scanner

Scan any local repository or public GitHub repository (even if it is not cloned locally) to get a `0–100` readiness score, best-fit role (*DevOps*, *Cloud / IaC*, *SRE / Observability*, *DevSecOps*), prioritized improvements, and tailored resume bullets:

```bash
# Scan the current repository
npm run scan -- .

# Scan any public GitHub repository directly
# These are my repository Link you can replace them with your repository
npm run scan -- https://github.com/Attrivishal/CloudDeployX
npm run scan -- Attrivishal/CloudDeployX

# Export Markdown or JSON, or gate CI on a minimum score
npm run scan -- . --markdown
npm run scan -- . --json
npm run scan -- . --min-score 70
```

### Use as a Reusable GitHub Action

Any repository can run the CloudDeployX scanner in CI using `action.yml` to post a readiness summary directly in the GitHub Actions job summary:

```yaml
- uses: actions/checkout@v4
- uses: Attrivishal/CloudDeployX@v1.0.0
  with:
    path: '.'
    min-score: '60'
    comment-pr: 'true'
```

### Sample Output

```text
▸ CloudDeployX Repo Readiness & Role-Fit Scanner
────────────────────────────────────────────────────────────────
  Target: https://github.com/Attrivishal/CloudDeployX (56 files scanned)

  CI/CD & Pipeline Security ................. 22/25
  Containerization .......................... 20/20
  Infrastructure as Code ....................  0/20
  Observability & Reliability ...............  9/15
  Testing, Docs & Hygiene ................... 20/20

════════════════════════════════════════════════════════════════
  Overall Readiness: 71/100 [SOLID FOUNDATION]
  Best-Fit Role:     DevSecOps Engineer (86%)
════════════════════════════════════════════════════════════════

  Role-Fit Breakdown:
    DevSecOps Engineer ................ 86%
    DevOps / CI-CD Engineer ........... 85%
    SRE / Observability Engineer ...... 80%
    Cloud / IaC Engineer .............. 48%
```

## Learning Path

### 1. YAML Fundamentals

Practice files are located in `exercises/yaml-basics/`.

The exercises progress through:

- Basic key-value pairs
- Nested objects
- Lists
- Lists of objects
- Mixed data structures
- Workflow-style YAML
- Docker Compose-style configuration

Use `docs/QUESTIONS.md` as the source of truth for each exercise requirement.

### 2. GitHub Actions Practice

Workflow practice files are located in `exercises/github-actions/`.

The exercises cover:

- Push and pull request triggers
- Multiple jobs
- Job dependencies with `needs`
- Conditional execution with `if`
- Manual workflows with `workflow_dispatch`
- Working directories
- Environment variables
- Python and Node.js setup actions
- Matrix strategies
- Scheduled backups
- Docker, npm publish, AWS S3, and CloudFront deployment patterns

### 3. CI/CD Reference Material

Use `docs/CICD-CHEAT-SHEET.md` as a quick reference for common GitHub Actions patterns. It includes examples for checkout, language setup, dependency installation, testing, Docker publishing, AWS deployment, secrets, artifacts, branch conditions, and matrix builds.

## Automated Grader

The grader is implemented in `src/grader/index.js`. It parses YAML files, validates expected structure, and prints a progress dashboard for both exercise sets.

The grader checks:

- Required YAML keys and values
- YAML syntax validity
- Expected nested structures
- Required lists and list items
- GitHub Actions trigger configuration
- Required jobs, steps, dependencies, and matrix values

Run it any time after editing exercises:

```bash
npm run grade
```

For machine-readable JSON output (useful in CI or scripts):

```bash
npm run grade -- --json
```

## GitHub Actions Workflows

This repository includes three workflow examples:

| Workflow | Purpose |
|---|---|
| `.github/workflows/grade.yml` | Runs linting, tests, and the exercise grader on push and pull request events. |
| `.github/workflows/docker.yml` | Builds and pushes a Docker image to Docker Hub. |
| `.github/workflows/hello.yml` | Demonstrates a simple push-triggered workflow. |

The grading workflow is the main CI workflow. It validates the repository the same way a learner should validate locally before pushing changes.

## Running GitHub Actions Locally

If you use Devbox, enter the environment first:

```bash
devbox shell
```

Then use `act` to inspect or run workflows locally:

```bash
act -l
act -n
act push
act -j grade
```

Docker must be running before using `act`.

## Docker Usage

Build the application image locally:

```bash
docker build -t clouddeployx .
```

Run the container:

```bash
docker run --rm -p 3000:3000 clouddeployx
```

Then open:

```text
http://localhost:3000
```

## Recommended Workflow

1. Read the exercise requirement in `docs/QUESTIONS.md`.
2. Edit the matching file in `exercises/yaml-basics/` or `exercises/github-actions/`.
3. Run `npm run grade`.
4. Fix any syntax or structure feedback.
5. Run `npm run lint` and `npm test`.
6. Commit and push once the local checks are clean.

## Project Goal

CloudDeployX helps learners move from basic YAML syntax to practical CI/CD workflow authoring. By the end of the exercises, you should be comfortable reading, writing, debugging, and validating GitHub Actions workflows used in real deployment pipelines.



........
