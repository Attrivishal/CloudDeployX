# Task H6 — Assessment Evidence Completeness Report

**Baseline:** `main` at `ace7163`  
**Date:** 2027-01-01  
**Recommendation:** **Ready for Release Candidate Tagging (`v1.0.0-rc.1`) Pending Final Approval** *(tag NOT created yet)*

---

## 1. Source-to-Assessment Matrix (After Task H6 Fix)

| Evidence Source | Persisted in DB? | Retrieved by Dashboard? | Submitted to `POST /api/v1/assessments`? | Scored by Engine? |
|---|---|---|---|---|
| **GitHub Repository** | **YES** (`repositories.findings_json`, `evidence_json`) | **YES** (`GET /api/v1/repositories` → `GET /:id/findings` for `completed` repos) | **YES** (deduplicated) | **YES** (preserves provenance & validator status) |
| **Resume** | **YES** (`resumes.extracted_text`; analyzed via `POST /api/v1/resumes/:id/analyze`) | **YES** *(fixed in H6)* | **YES** (deduplicated across resumes & repos) | **YES** (never `demonstrated` from resume alone) |
| **Job Description** | **YES** (`job_descriptions.raw_text`, `extracted_data`) | **YES** (`?jdId=` → `GET /api/v1/job-descriptions/:id`) | **YES** (`jobDescriptionId` stored on `assessments.job_description_id`) | **Context only** (correctly **not** counted as candidate evidence) |

---

## 2. Defect Fixed

- **H6-01 — Resume evidence disconnected in `DashboardPage.tsx`:** Previously, `Run Assessment` collected only completed repository evidence, so a candidate who uploaded a resume without scanning a repository received `0` evidence items.
- **Fix (`apps/web/src/pages/DashboardPage.tsx`):**
  - Fetches both `GET /api/v1/repositories` (completed repos only) and `GET /api/v1/resumes` (`POST /api/v1/resumes/:id/analyze` inside individual `try/catch` so failures are counted and skipped honestly without fabricating evidence).
  - Preserves exact classification safeguards without altering `packages/assessment-engine/`:
    - `explicit_evidence` → `source: 'resume'`, `strength: 'explicit'`, `location: resume:<originalName>:<sections>` *(at most `partially_demonstrated`, **never** `demonstrated`)*
    - `claimed_unverified` → `source: 'user_claim'`, `strength: 'claimed'`, `location: resume:<originalName>:<sections>` *(`claimed_unverified`)*
    - `inferred` → `source: 'user_claim'`, `strength: 'claimed'`, `location: resume_inferred:<originalName>:<sections>`, excerpt prefixed with `[inferred]` *(never `demonstrated` or `partially_demonstrated`)*
  - Deduplicates across multiple resumes and repositories via `${skillId}|${source}|${location}|${validationResult}`.
  - Updated the **Evidence Summary** banner to report completed repositories, resumes analyzed, total evidence items, distinct sources, any failed resume analyses, and the explicit caveat: *"Resume-derived evidence is not equivalent to independent practical validation."*

---

## 3. Verification Results

| Command / Check | Result | Details |
|---|---|---|
| `npm run build:rr` | **PASS** | All 7 workspaces built cleanly; Vite built in `990ms` |
| `npm run lint` | **PASS** | `0` errors, `0` warnings |
| `npm run test --workspace=@roleready/api` (live PostgreSQL 16 + Redis 7) | **PASS** | `8/8` test files, `44/44` tests passed |
| `npm run test:e2e` | **PASS** | `6/6` passed in `8.3s` (including new resume-only candidate journey verifying `overallScore > 0`, `0` findings marked `demonstrated`, `0 completed repositories and 1 resume`, and practical-validation caveat) |
| `npm test` (legacy CloudDeployX) | **PASS** | `21/21` passed |
| `npm run grade` | **PASS** | `31/31` exercises (`100%`) |
| `npx prisma validate` & `npx prisma migrate status` | **PASS** | `2 migrations found`, `Database schema is up to date!` |

---

## 4. Remaining Limitations

- Resume skill analysis is computed on demand via `POST /api/v1/resumes/:id/analyze` rather than cached in `resume_sections`/`evidence` rows.
- `packages/assessment-engine` scoring logic, Prisma schema, and Dockerfiles were intentionally **not** modified.
- Previously tracked release caveats from Tasks H2/H5 remain unchanged (4 Prisma CLI advisories absent from runtime images, non-root migration image follow-up, S3 adapter for multi-replica uploads, user-facing export/delete routes).
