# RoleReady Evidence Model (`v1.0.0`)

RoleReady classifies every role requirement into one of **five distinct evidence states**:

| State | Credit | Classification Rule |
|---|---:|---|
| `demonstrated` | `1.00` | Verified by a passing validator/practical assessment **or** explicit evidence from `>= 2` independent sources. |
| `partially_demonstrated` | `0.60` | Explicit evidence from `1` source without validator verification, **or** contradictory `passed` + `failed` evidence. |
| `claimed_unverified` | `0.25` | Listed only as a claim (e.g., skills list or user claim) with no supporting project, repo, or validation evidence. |
| `not_demonstrated` | `0.00` | Validation explicitly `failed` with no compensating passing evidence. |
| `not_assessed` | `0.00` | Zero evidence submitted. **Missing evidence does not prove lack of competency.** |

## Deduplication & Provenance
Every evidence item retains `source`, `location`, `excerpt`, `validationMethod`, `validationResult`, `strength`, and `timestamp`. Items with identical normalized `(skillId, source, location, validationResult, excerpt)` keys are deduplicated before scoring so repeated claims cannot inflate scores.
