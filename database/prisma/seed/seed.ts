import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const DATA_DIR = path.resolve(process.cwd(), 'data');

interface RawSkill {
  skill_id: string;
  name: string;
  category: string;
  aliases: string[];
}

interface RawRole {
  role_id: string;
  title: string;
  domain: string;
  seniority: string;
  version: string;
  provisional: boolean;
  description: string;
  requirements: Array<{
    skill_id: string;
    importance: 'critical' | 'high' | 'medium' | 'optional';
    required_level: string;
    weight: number;
    acceptable_evidence: string[];
  }>;
}

const IMPORTANCE_MAP = {
  critical: 'CRITICAL',
  high: 'HIGH',
  medium: 'MEDIUM',
  optional: 'OPTIONAL'
} as const;

async function main() {
  const taxonomy = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, 'skills', 'taxonomy.json'), 'utf8')
  ) as { skills: RawSkill[] };

  const categoryIds = new Map<string, string>();
  const skillIds = new Map<string, string>();

  for (const s of taxonomy.skills) {
    let catId = categoryIds.get(s.category);
    if (!catId) {
      const cat = await prisma.skillCategory.upsert({
        where: { slug: s.category },
        update: { name: s.category.charAt(0).toUpperCase() + s.category.slice(1) },
        create: { slug: s.category, name: s.category.charAt(0).toUpperCase() + s.category.slice(1) }
      });
      catId = cat.id;
      categoryIds.set(s.category, catId);
    }

    const skill = await prisma.skill.upsert({
      where: { slug: s.skill_id },
      update: { name: s.name, categoryId: catId },
      create: { slug: s.skill_id, name: s.name, categoryId: catId }
    });
    skillIds.set(s.skill_id, skill.id);
  }

  await prisma.assessmentVersion.upsert({
    where: { version: '1.0.0' },
    update: {},
    create: {
      version: '1.0.0',
      methodology: 'Deterministic 5-state evidence model with separate confidence calculation (provisional).',
      weightsJson: {
        demonstrated: 1.0,
        partially_demonstrated: 0.6,
        claimed_unverified: 0.25,
        not_demonstrated: 0.0,
        not_assessed: 0.0
      }
    }
  });

  const rolesDir = path.join(DATA_DIR, 'roles');
  const roleFiles = fs.readdirSync(rolesDir).filter((f) => f.endsWith('.json')).sort();
  let roleCount = 0;

  for (const file of roleFiles) {
    const roles = JSON.parse(fs.readFileSync(path.join(rolesDir, file), 'utf8')) as RawRole[];
    for (const r of roles) {
      const role = await prisma.role.upsert({
        where: { slug: r.role_id },
        update: {
          title: r.title,
          domain: r.domain,
          seniority: r.seniority,
          description: r.description
        },
        create: {
          slug: r.role_id,
          title: r.title,
          domain: r.domain,
          seniority: r.seniority,
          description: r.description
        }
      });

      const version = await prisma.roleVersion.upsert({
        where: { roleId_version: { roleId: role.id, version: r.version } },
        update: { isProvisional: r.provisional },
        create: {
          roleId: role.id,
          version: r.version,
          isProvisional: r.provisional,
          sourceNote: 'Provisional RoleReady MVP weights'
        }
      });

      for (const req of r.requirements) {
        const skillId = skillIds.get(req.skill_id);
        if (!skillId) continue;
        await prisma.roleRequirement.upsert({
          where: { roleVersionId_skillId: { roleVersionId: version.id, skillId } },
          update: {
            importance: IMPORTANCE_MAP[req.importance],
            requiredLevel: req.required_level,
            weight: req.weight,
            acceptableEvidence: req.acceptable_evidence
          },
          create: {
            roleVersionId: version.id,
            skillId,
            importance: IMPORTANCE_MAP[req.importance],
            requiredLevel: req.required_level,
            weight: req.weight,
            acceptableEvidence: req.acceptable_evidence
          }
        });
      }
      roleCount++;
    }
  }

  console.log(JSON.stringify({ seededSkills: skillIds.size, seededRoles: roleCount }));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
