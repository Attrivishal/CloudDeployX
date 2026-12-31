# Technical Evidence Levels

RoleReady distinguishes four levels of repository evidence so file existence is never confused with verified proficiency:

| `evidenceLevel` | Meaning | Assessment Strength |
|---|---|---|
| `detected` | File or config exists (or validator unavailable / `not_run`). | `claimed` |
| `structurally_inspected` | Parsed and checked structurally (AST/YAML/Dockerfile rules). | `explicit` |
| `validated` | External validator actually executed and exited `0`. | `verified` |
| `failed` | Static parse or validator explicitly failed. | `verified` (negative) |

## Locally Verified Validator Availability
- **Installed**: `terraform`, `trivy`, `docker`, `git`
- **Not installed locally** (honestly reported as `not_run`): `hadolint`, `actionlint`, `gitleaks`
