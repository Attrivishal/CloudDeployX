# RoleReady Confidence Model (`v1.0.0`)

**Score and confidence are strictly separate.** A candidate can score high on a single assessed skill and still receive `low` confidence if most requirements were `not_assessed`.

## Formula
```text
verificationRatio = (count of requirements with verified passed evidence / total requirements) * 100
confidenceScore   = clamp(0, 100, round(evidenceCoverage * 0.65 + verificationRatio * 0.35 - contradictionCount * 15))
```

## Confidence Bands
- **`high`**: `confidenceScore >= 70`
- **`medium`**: `40 <= confidenceScore < 70`
- **`low`**: `confidenceScore < 40`

## Contradictory Evidence
If a skill has both `passed` and `failed` validator evidence, it is downgraded to `partially_demonstrated` and penalizes `confidenceScore` by `15` points per contradictory skill.
