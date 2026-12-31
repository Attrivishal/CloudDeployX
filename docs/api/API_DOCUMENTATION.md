# RoleReady API Documentation (`/api/v1`)

## Authentication
Protected routes require `Authorization: Bearer <token>`. Cross-user access returns `403 FORBIDDEN`.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/health` | No | Service health check |
| `GET` | `/api/v1/ready` | No | Readiness + database mode (`postgresql` vs `in_memory_dev_mode`) |
| `POST` | `/api/v1/auth/register` | No | Register candidate account (`scrypt` hashed password) |
| `POST` | `/api/v1/auth/login` | No | Authenticate and receive signed Bearer token |
| `GET` | `/api/v1/auth/me` | Yes | Current authenticated user |
| `GET` | `/api/v1/roles` | No | List roles (supports `?domain=` and `?seniority=`) |
| `GET` | `/api/v1/roles/:id` | No | Role details with provisional weights |
| `POST` | `/api/v1/job-descriptions` | No | Parse JD into required vs. preferred skills & seniority |
| `GET` | `/api/v1/resumes` | No | List uploaded resumes (dev session) |
| `POST` | `/api/v1/resumes` | No | Upload PDF/DOCX (magic-byte verified, 5 MB limit) |
| `POST` | `/api/v1/resumes/:id/analyze` | No | Extract sections, skills, evidence classification, feedback |
| `GET` | `/api/v1/repositories` | Yes | List owned repositories |
| `POST` | `/api/v1/repositories` | Yes | Register GitHub HTTPS URL or `owner/repo` slug (SSRF-safe) |
| `GET` | `/api/v1/repositories/:id` | Yes | Repository metadata & scan status |
| `POST` | `/api/v1/repositories/:id/analyze` | Yes | Start async analysis (`202 Accepted`) |
| `GET` | `/api/v1/repositories/:id/status` | Yes | Poll analysis status |
| `GET` | `/api/v1/repositories/:id/findings` | Yes | Findings & `EvidenceItem[]` |
| `GET` | `/api/v1/assessments` | Yes | List owned assessment history |
| `POST` | `/api/v1/assessments` | Yes | Run deterministic assessment |
| `GET` | `/api/v1/assessments/:id` | Yes | Full assessment result |
| `GET` | `/api/v1/assessments/:id/findings` | Yes | Assessment findings |
| `GET` | `/api/v1/assessments/:id/recommendations` | Yes | Prioritized recommendations |
| `GET` | `/api/v1/assessments/:id/report` | Yes | JSON + downloadable Markdown report |
