# RoleReady Scoring Methodology (`v1.0.0` — Provisional)

All scoring is **deterministic, rule-based, and versioned** (`ASSESSMENT_ENGINE_VERSION = '1.0.0'`). No LLM independently assigns or modifies final scores.

## Formula
For each role requirement `i` with provisional weight `w_i` and evidence credit `c_i ∈ {1.0, 0.6, 0.25, 0.0}`:

```text
overallScore = round( ( Σ (c_i * w_i) / Σ w_i ) * 100 )
```

Additional metrics calculated separately:
- **`requiredSkillCoverage`**: `%` of `critical`/`high` requirements with `demonstrated` or `partially_demonstrated` evidence.
- **`preferredSkillCoverage`**: `%` of `medium`/`optional` requirements with `demonstrated` or `partially_demonstrated` evidence.
- **`evidenceQuality`**: Average strength score across deduplicated evidence (`verified = 100`, `explicit = 70`, `claimed = 30`).
- **`evidenceCoverage`**: `%` of role requirements that have any submitted evidence (not `not_assessed`).
- **`inputHash`**: SHA-256 hash of canonicalized role definition + sorted evidence for historical reproducibility.

## Limitations
Initial role weights are **provisional** product rules, not authoritative industry standards. Static analysis cannot verify live production ownership, system design reasoning, or interview performance.
