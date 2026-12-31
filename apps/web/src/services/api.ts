const TOKEN_KEY = 'roleready_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...init, headers });
  const payload = (await res.json()) as {
    success?: boolean;
    data?: T;
    error?: { message?: string };
  };

  if (!res.ok || payload.success === false) {
    throw new Error(payload.error?.message || `Request failed (${res.status})`);
  }
  return payload.data as T;
}

export interface RoleSummary {
  role_id: string;
  title: string;
  domain: string;
  seniority: string;
  version: string;
  provisional: boolean;
  description: string;
  requirements: Array<{
    skill_id: string;
    importance: string;
    required_level: string;
    weight: number;
    acceptable_evidence: string[];
  }>;
}

export interface AssessmentSummary {
  id: string;
  createdAt: string;
  roleId: string;
  roleTitle: string;
  overallScore: number;
  requiredSkillCoverage: number;
  preferredSkillCoverage: number;
  evidenceCoverage: number;
  confidenceScore: number;
  confidence: string;
}

export interface AssessmentReport extends AssessmentSummary {
  roleVersion: string;
  assessmentVersion: string;
  inputHash: string;
  evidenceQuality: number;
  provisional: boolean;
  summary: string;
  limitations: string;
  markdown?: string;
  findings: Array<{
    id: string;
    skillId: string;
    skillName: string;
    importance: string;
    status: string;
    skillScore: number;
    confidence: string;
    evidenceSource: string | null;
    explanation: string;
  }>;
  recommendations: Array<{
    id: string;
    skillId: string;
    priority: string;
    reason: string;
    specificAction: string;
    expectedEvidence: string;
    verificationMethod: string;
  }>;
}

export interface RepoSummary {
  id: string;
  owner: string;
  name: string;
  url: string;
  status: string;
  languages: string[];
  fileCount: number;
  findingsCount: number;
  lastAnalyzedAt: string | null;
}

export interface ResumeSummary {
  id: string;
  originalName: string;
  fileType: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
}

export interface JobDescriptionSkillMatch {
  skillId: string;
  skillName: string;
  matchedAliases: string[];
  ambiguous: boolean;
  excerpts: string[];
}

export interface RoleMatchResult {
  roleId: string;
  title: string;
  domain: string;
  seniority: string;
  version: string;
  provisional: boolean;
  matchScore: number;
  coveragePercent: number;
  matchedSkills: string[];
  missingSkills: Array<{ skillId: string; importance: string; requiredLevel: string }>;
  explanation: string;
}

export interface JobDescriptionRecord {
  id: string;
  title: string | null;
  detectedSeniority: string | null;
  requiredSkills: JobDescriptionSkillMatch[];
  preferredSkills: JobDescriptionSkillMatch[];
  roleComparison: RoleMatchResult | null;
  createdAt: string;
}
