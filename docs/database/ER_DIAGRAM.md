# RoleReady Database ER Diagram

Defined in [database/prisma/schema.prisma](../../database/prisma/schema.prisma).

```mermaid
erDiagram
  users ||--o| candidate_profiles : has
  users ||--o{ resumes : uploads
  users ||--o{ job_descriptions : submits
  users ||--o{ repositories : connects
  users ||--o{ assessments : owns
  candidate_profiles ||--o{ candidate_skills : lists
  resumes ||--o{ resume_sections : contains
  roles ||--o{ role_versions : versions
  role_versions ||--o{ role_requirements : defines
  assessments ||--|| assessment_results : produces
  assessments ||--o{ assessment_findings : records
  assessments ||--o{ recommendations : generates
  assessments ||--o| learning_roadmaps : tracks
  skills ||--o{ role_requirements : required_by
  skills ||--o{ evidence : supports
```
