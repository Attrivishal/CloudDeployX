# Dependency Vulnerability Audit (Phase 2)

## Resolved via Non-Breaking `npm audit fix`
- **`brace-expansion`** (High) — patched
- **`cross-spawn`** (Critical) — patched
- **`js-yaml`** (High) — patched

## Remaining (Major Version Breaking Changes — Intentionally Not Force-Upgraded)
| Package | Severity | Reason Deferred | Active Mitigation |
|---|---|---|---|
| `zod` (`<4.6.6`) | High | Fix requires major bump to `zod@4.6.7` | API enforces `express.json({ limit: '1mb' })` and bounded `.max()` lengths on Zod schemas |
| `react-router` / `react-router-dom` (`6.x`) | High | Fix requires major bump to `react-router-dom@7.18.8` | No SSR hydration used; no user-controlled redirect paths passed to `<Link>` or `useNavigate` |
| `esbuild` / `vite` (`<=6.4.5`) | Moderate | Dev-server only; fix requires major bump to `vite@8.4.6` | Vite dev server is never exposed in production builds |
