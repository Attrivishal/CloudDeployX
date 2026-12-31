# GitHub Integration & Repository API

All endpoints require `Authorization: Bearer <token>` and enforce candidate ownership (`403 FORBIDDEN` for cross-user access).

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v1/repositories` | Registers a public GitHub HTTPS URL or `owner/repo` slug (SSRF-validated). |
| `GET` | `/api/v1/repositories/:id` | Returns repository metadata, detected languages, and status. |
| `POST` | `/api/v1/repositories/:id/analyze` | Queues non-blocking background analysis (`202 Accepted`). |
| `GET` | `/api/v1/repositories/:id/status` | Polls job status (`idle` → `queued` → `processing` → `completed` / `failed`). |
| `GET` | `/api/v1/repositories/:id/findings` | Returns `TechnicalFinding[]` and converted `EvidenceItem[]`. |
