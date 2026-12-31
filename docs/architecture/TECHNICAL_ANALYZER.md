# RoleReady Technical Analyzer Architecture

`@roleready/technical-analyzer` is a framework-independent static analysis package that produces structured `TechnicalFinding[]` and `@roleready/assessment-engine` `EvidenceItem[]` records.

**Important:** It contains **no scoring engine** — `@roleready/assessment-engine` remains the sole source of scoring logic.

## Modules
- `common/walker.ts` — Symlink-safe, bounded recursive file discovery (`MAX_FILES = 2000`, `MAX_FILE_BYTES = 256 KB`).
- `repository/github.ts` — SSRF-safe GitHub URL validation, official GitHub REST metadata client, and shallow `git clone --depth 1`.
- `validators/runner.ts` — Safe external validator execution with stripped environment, timeouts, and honest `not_run` reporting when tools are unavailable.
- `detectors/` — `docker`, `terraform`, `kubernetes`, `cicd`, `security`, `testing`, and `observability`.
- `evidence/adapter.ts` — Maps findings into provenance-preserving `EvidenceItem[]` records.
