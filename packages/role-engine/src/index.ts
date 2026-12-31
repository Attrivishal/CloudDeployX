import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { RoleDefinitionSchema, type RoleDefinition, type Seniority } from '@roleready/shared';

export const SkillDefinitionSchema = z.object({
  skill_id: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  aliases: z.array(z.string().min(1)).min(1)
});
export type SkillDefinition = z.infer<typeof SkillDefinitionSchema>;

export const SkillTaxonomySchema = z.object({
  version: z.string(),
  provisional: z.boolean().default(true),
  source_note: z.string().optional(),
  skills: z.array(SkillDefinitionSchema).min(1)
});
export type SkillTaxonomy = z.infer<typeof SkillTaxonomySchema>;

export function loadSkillTaxonomy(dataDir: string): SkillTaxonomy {
  const filePath = path.join(dataDir, 'skills', 'taxonomy.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return SkillTaxonomySchema.parse(raw);
}

export function loadRoleCatalogue(dataDir: string): RoleDefinition[] {
  const rolesDir = path.join(dataDir, 'roles');
  const files = fs.readdirSync(rolesDir).filter((f) => f.endsWith('.json')).sort();
  const roles: RoleDefinition[] = [];
  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(rolesDir, file), 'utf8'));
    const parsed = z.array(RoleDefinitionSchema).parse(raw);
    roles.push(...parsed);
  }
  return roles;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Matches a skill alias with word-boundary awareness to avoid false positives (e.g. "git" inside "digital").
 */
export function containsAlias(text: string, alias: string): boolean {
  const pattern = new RegExp(`(^|[^a-zA-Z0-9+#])${escapeRegExp(alias)}([^a-zA-Z0-9+#]|$)`, 'i');
  return pattern.test(text);
}

export interface SkillMatch {
  skillId: string;
  skillName: string;
  matchedAliases: string[];
  ambiguous: boolean;
  excerpts: string[];
}

export function extractSkillsFromText(text: string, taxonomy: SkillTaxonomy): SkillMatch[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const matches: SkillMatch[] = [];

  for (const skill of taxonomy.skills) {
    const matchedAliases = skill.aliases.filter((alias) => containsAlias(text, alias));
    if (matchedAliases.length === 0) continue;

    const excerpts = lines
      .filter((line) => matchedAliases.some((alias) => containsAlias(line, alias)))
      .slice(0, 3);

    // Flag single very-short alias matches (e.g. "ts", "k8s", "ci") as ambiguous when no other alias confirms them.
    const ambiguous = matchedAliases.length === 1 && matchedAliases[0].length <= 2;

    matches.push({
      skillId: skill.skill_id,
      skillName: skill.name,
      matchedAliases,
      ambiguous,
      excerpts
    });
  }

  return matches;
}

export interface ParsedJobDescription {
  detectedSeniority: Seniority;
  requiredSkills: SkillMatch[];
  preferredSkills: SkillMatch[];
  allDetectedSkills: SkillMatch[];
  rawLineCount: number;
}

export function parseJobDescription(rawText: string, taxonomy: SkillTaxonomy): ParsedJobDescription {
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const preferredLines: string[] = [];
  const requiredLines: string[] = [];

  let inPreferredSection = false;
  for (const line of lines) {
    if (/^(preferred|nice to have|bonus|optional|plus|good to have)\b/i.test(line)) {
      inPreferredSection = true;
      preferredLines.push(line);
      continue;
    }
    if (/^(required|requirements|must have|qualifications|responsibilities|skills)\b/i.test(line)) {
      inPreferredSection = false;
      requiredLines.push(line);
      continue;
    }
    if (inPreferredSection || /\b(preferred|nice to have|bonus|a plus|optional)\b/i.test(line)) {
      preferredLines.push(line);
    } else {
      requiredLines.push(line);
    }
  }

  const requiredSkills = extractSkillsFromText(requiredLines.join('\n'), taxonomy);
  const reqIds = new Set(requiredSkills.map((s) => s.skillId));
  const preferredSkills = extractSkillsFromText(preferredLines.join('\n'), taxonomy)
    .filter((s) => !reqIds.has(s.skillId));

  let detectedSeniority: Seniority = 'mid';
  if (/\b(senior|staff|principal|lead|architect|5\+\s*years|7\+\s*years)\b/i.test(rawText)) {
    detectedSeniority = 'senior';
  } else if (/\b(junior|entry[- ]level|intern|graduate|fresher|0-2\s*years|1\+\s*year)\b/i.test(rawText)) {
    detectedSeniority = 'junior';
  }

  return {
    detectedSeniority,
    requiredSkills,
    preferredSkills,
    allDetectedSkills: [...requiredSkills, ...preferredSkills],
    rawLineCount: lines.length
  };
}

export interface RoleMatchResult {
  roleId: string;
  title: string;
  domain: string;
  seniority: Seniority;
  version: string;
  provisional: boolean;
  matchScore: number;
  coveragePercent: number;
  matchedSkills: string[];
  missingSkills: Array<{ skillId: string; importance: string; requiredLevel: string }>;
  explanation: string;
}

export function matchCandidateToRole(
  candidateSkillIds: Set<string>,
  role: RoleDefinition,
  candidateSeniority?: Seniority
): RoleMatchResult {
  let matchedWeight = 0;
  let totalWeight = 0;
  const matchedSkills: string[] = [];
  const missingSkills: Array<{ skillId: string; importance: string; requiredLevel: string }> = [];

  for (const req of role.requirements) {
    totalWeight += req.weight;
    if (candidateSkillIds.has(req.skill_id)) {
      matchedWeight += req.weight;
      matchedSkills.push(req.skill_id);
    } else {
      missingSkills.push({
        skillId: req.skill_id,
        importance: req.importance,
        requiredLevel: req.required_level
      });
    }
  }

  const rawScore = totalWeight > 0 ? matchedWeight / totalWeight : 0;
  // Transparent seniority note without fabricating scores
  let seniorityNote = '';
  if (candidateSeniority && candidateSeniority !== role.seniority) {
    seniorityNote = ` Candidate seniority (${candidateSeniority}) differs from role target (${role.seniority}).`;
  }

  const matchScore = Math.round(rawScore * 100);
  const coveragePercent = role.requirements.length > 0
    ? Math.round((matchedSkills.length / role.requirements.length) * 100)
    : 0;

  return {
    roleId: role.role_id,
    title: role.title,
    domain: role.domain,
    seniority: role.seniority,
    version: role.version,
    provisional: role.provisional,
    matchScore,
    coveragePercent,
    matchedSkills,
    missingSkills,
    explanation: `Matched ${matchedSkills.length}/${role.requirements.length} required skills using provisional v${role.version} weights.${seniorityNote}`
  };
}
