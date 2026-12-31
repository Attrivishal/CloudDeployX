# Dependency Vulnerability Audit (Post-Option D)

## Production Runtime Dependencies (`npm audit --omit=dev`)
**Result: `found 0 vulnerabilities`**

### Resolved Upgrades
| Package | Previous | Upgraded To | Status |
|---|---|---|---|
| `brace-expansion` | vulnerable | patched via `npm audit fix` | **FIXED** |
| `cross-spawn` | vulnerable | patched via `npm audit fix` | **FIXED** |
| `js-yaml` | vulnerable | patched via `npm audit fix` | **FIXED** |
| `multer` | `1.x` (deprecated) | `^2.0.2` | **FIXED** |
| `react-router-dom` / `react-router` | `^6.27.0` | `^7.18.8` | **FIXED** |
| `zod` | `^3.23.8` | `^4.6.7` (`z.record(z.string(), z.unknown())`) | **FIXED** |

## Remaining Dev/Test-Only Advisories (Not Shipped in Production)
- `vite <=6.4.5` / `esbuild <=0.24.2` (dev build tooling only; fix requires `vite@8.4.6`).
- `vitest <=4.1.10` / `tinypool` / `@vitest/mocker` / `vite-node` (test runner only; fix requires `vitest@5.1.2`).
