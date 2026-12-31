# RoleReady Role Catalogue & Skill Taxonomy (v1.0.0 — Provisional)

All initial weights are **provisional** product rules stored under `data/roles/` and `data/skills/taxonomy.json`. They are validated via Zod schemas (`@roleready/shared` and `@roleready/role-engine`) and are **not** claimed to be authoritative industry standards.

## Domains Covered
- **DevOps Engineering (`data/roles/devops.json`)**: Junior DevOps Engineer, DevOps Engineer, Senior DevOps Engineer, Site Reliability Engineer, Platform Engineer, Build and Release Engineer, Cloud DevOps Engineer.
- **Cloud Engineering (`data/roles/cloud.json`)**: Cloud Support Engineer, AWS Cloud Engineer, Azure Cloud Engineer, GCP Cloud Engineer, Cloud Architect. **AWS, Azure, and GCP use separate skill IDs** (`aws-cloud`, `azure-cloud`, `gcp-cloud`) so proficiency in one provider does not imply proficiency in another.
- **Software Development (`data/roles/software.json`)**: Frontend Developer, Backend Developer, Full-Stack Developer, Junior Software Developer.
- **Data Engineering & Analytics (`data/roles/data.json`)**: Data Analyst, Data Engineer, Analytics Engineer, Data Scientist.
