# RoleReady Local Development Setup

## 1. Install Dependencies & Build Workspaces
```bash
npm install
npm run build:rr
```

## 2. Optional PostgreSQL & Redis (Docker Compose)
```bash
docker compose -f docker-compose.roleready.yml up -d
```
Copy `.env.example` to `.env` and configure `DATABASE_URL` and `SESSION_SECRET`.

## 3. Start API & Web App
```bash
# Terminal 1 (API on http://localhost:4000)
npm run dev:api

# Terminal 2 (Web UI on http://localhost:5173)
npm run dev:web
```

## 4. Run All Tests & Checks
```bash
npm run build:rr
npm run test --workspace=@roleready/api
npm run lint
npm test
npm run grade
```

## Known Limitations (Current Host Verification)
- **PostgreSQL & Docker daemon**: Live `prisma migrate dev` and BullMQ durable queue workers require Docker/PostgreSQL running locally. In dev mode without `DATABASE_URL`, the API uses explicit in-memory stores and reports `in_memory_dev_mode` in `/api/v1/ready` and `/api/v1/assessments`. Production mode (`NODE_ENV=production`) fails closed if `DATABASE_URL` is missing.
- **External Validators**: `terraform` and `trivy` are available locally; `hadolint`, `actionlint`, and `gitleaks` are reported honestly as `not_run` when absent.
