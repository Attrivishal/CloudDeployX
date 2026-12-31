# RoleReady System Architecture

RoleReady is a **TypeScript modular-monolith monorepo** evolved from **CloudDeployX** while preserving full backward compatibility with the legacy scanner, CLI grader, and reusable GitHub Action.

```mermaid
flowchart LR
  Web["apps/web (React + Vite + Recharts)"] --> API["apps/api (Express + Zod + Auth)"]
  API --> Shared["packages/shared (Schemas & Types)"]
  API --> Role["packages/role-engine (Taxonomy & JD Parser)"]
  API --> Resume["packages/resume-engine (PDF/DOCX Extractor)"]
  API --> Assess["packages/assessment-engine (Deterministic Scoring)"]
  API --> Analyzer["packages/technical-analyzer (Repo & Validators)"]
  Analyzer --> Assess
  API --> DB["PostgreSQL (Prisma Schema)"]
  API --> Queue["Redis / BullMQ (Compose Ready)"]
```

## Key Design Decisions
- **Single scoring engine:** `@roleready/assessment-engine` is the sole source of scoring logic; `@roleready/technical-analyzer` only emits structured findings and `EvidenceItem[]`.
- **Fail-closed production guard:** `apps/api` refuses to start with `NODE_ENV=production` unless `DATABASE_URL` is set.
- **No AI-assigned scores:** All assessment scores, coverage percentages, confidence ratings, and `inputHash` values are deterministic and reproducible.
