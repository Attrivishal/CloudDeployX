import crypto from 'node:crypto';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';
import { extractSkillsFromText, type SkillTaxonomy } from '@roleready/role-engine';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB

export type VerifiedResumeType = 'pdf' | 'docx';

/**
 * Validates resume upload using magic bytes (not filename extension alone) and strict size cap.
 */
export function validateResumeBuffer(buffer: Buffer): VerifiedResumeType {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Resume file is empty.');
  }
  if (buffer.length > MAX_RESUME_BYTES) {
    throw new Error(`Resume file exceeds maximum allowed size of ${MAX_RESUME_BYTES / (1024 * 1024)} MB.`);
  }

  // PDF signature: "%PDF-"
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'pdf';
  }

  // DOCX (OpenXML ZIP) signature: PK\x03\x04
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  ) {
    return 'docx';
  }

  throw new Error('Unsupported or malformed file. Only valid PDF and DOCX files are accepted.');
}

export async function extractResumeText(buffer: Buffer): Promise<{
  fileType: VerifiedResumeType;
  text: string;
  sha256: string;
}> {
  const fileType = validateResumeBuffer(buffer);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  let text = '';
  try {
    if (fileType === 'pdf') {
      // Pass a standalone zero-offset Uint8Array copy because pdf-parse's bundled pdf.js
      // misreads Node pooled Buffer slices (from multer/fs) with XRef/token errors.
      const parsed = await pdfParse(Uint8Array.from(buffer) as unknown as Buffer);
      text = parsed.text || '';
    } else {
      const parsed = await mammoth.extractRawText({ buffer });
      text = parsed.value || '';
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown parser error';
    throw new Error(`Failed to extract text from ${fileType.toUpperCase()} file: ${message}`);
  }

  const normalized = text.replace(/\u0000/g, '').trim();
  if (!normalized) {
    throw new Error(`No readable text found in ${fileType.toUpperCase()} file (it may be scanned or image-only).`);
  }

  return { fileType, text: normalized, sha256 };
}

export interface ResumeSections {
  summary: string;
  skills: string;
  experience: string;
  projects: string;
  education: string;
  certifications: string;
  other: string;
}

const SECTION_PATTERNS: Array<{ key: keyof ResumeSections; pattern: RegExp }> = [
  { key: 'summary', pattern: /^(professional\s+)?(summary|profile|objective|about)\s*:?$/i },
  { key: 'skills', pattern: /^(technical\s+)?(skills|technologies|core\s+competencies|tech\s+stack)\s*:?$/i },
  { key: 'experience', pattern: /^(work\s+|professional\s+)?(experience|employment|career\s+history)\s*:?$/i },
  { key: 'projects', pattern: /^(key\s+|selected\s+|personal\s+)?projects?\s*:?$/i },
  { key: 'education', pattern: /^education\s*:?$/i },
  { key: 'certifications', pattern: /^(certifications?|licenses?)\s*:?$/i }
];

export function splitResumeSections(text: string): ResumeSections {
  const sections: ResumeSections = {
    summary: '',
    skills: '',
    experience: '',
    projects: '',
    education: '',
    certifications: '',
    other: ''
  };

  let current: keyof ResumeSections = 'other';
  const lines = text.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const matchedHeader = SECTION_PATTERNS.find((s) => s.pattern.test(line));
    if (matchedHeader) {
      current = matchedHeader.key;
      continue;
    }

    sections[current] = sections[current] ? `${sections[current]}\n${line}` : line;
  }

  return sections;
}

export type ResumeEvidenceKind = 'explicit_evidence' | 'claimed_unverified' | 'inferred';

export interface ResumeSkillEvidence {
  skillId: string;
  skillName: string;
  evidenceKind: ResumeEvidenceKind;
  ambiguous: boolean;
  foundInSections: Array<keyof ResumeSections>;
  supportingExcerpts: string[];
}

export interface ResumeAnalysisResult {
  sections: ResumeSections;
  missingSections: Array<keyof ResumeSections>;
  skills: ResumeSkillEvidence[];
  feedback: string[];
  emailDetected: boolean;
}

export function analyzeResumeText(text: string, taxonomy: SkillTaxonomy): ResumeAnalysisResult {
  const sections = splitResumeSections(text);
  const expectedSections: Array<keyof ResumeSections> = ['skills', 'experience', 'projects', 'education'];
  const missingSections = expectedSections.filter((s) => !sections[s].trim());

  const sectionOrder: Array<keyof ResumeSections> = [
    'experience',
    'projects',
    'skills',
    'summary',
    'certifications',
    'education',
    'other'
  ];

  const skillMap = new Map<string, ResumeSkillEvidence>();

  for (const sectionKey of sectionOrder) {
    const sectionText = sections[sectionKey];
    if (!sectionText) continue;

    const found = extractSkillsFromText(sectionText, taxonomy);
    for (const match of found) {
      const existing = skillMap.get(match.skillId);
      if (existing) {
        if (!existing.foundInSections.includes(sectionKey)) {
          existing.foundInSections.push(sectionKey);
        }
        existing.ambiguous = existing.ambiguous && match.ambiguous;
        existing.supportingExcerpts.push(...match.excerpts.slice(0, 2));
      } else {
        skillMap.set(match.skillId, {
          skillId: match.skillId,
          skillName: match.skillName,
          evidenceKind: 'inferred',
          ambiguous: match.ambiguous,
          foundInSections: [sectionKey],
          supportingExcerpts: match.excerpts.slice(0, 2)
        });
      }
    }
  }

  const feedback: string[] = [];
  const skills: ResumeSkillEvidence[] = [];

  for (const item of skillMap.values()) {
    const hasActionEvidence =
      item.foundInSections.includes('experience') || item.foundInSections.includes('projects');
    const inSkillsOnly =
      item.foundInSections.length === 1 && item.foundInSections[0] === 'skills';

    if (hasActionEvidence && !item.ambiguous) {
      item.evidenceKind = 'explicit_evidence';
    } else if (inSkillsOnly) {
      item.evidenceKind = 'claimed_unverified';
      feedback.push(
        `Your resume lists ${item.skillName} under skills, but the experience/projects sections do not provide supporting evidence. Add a project description showing how you actually used it, if applicable.`
      );
    } else {
      item.evidenceKind = 'inferred';
      if (item.ambiguous) {
        feedback.push(
          `${item.skillName} was matched via a short alias only. Clarify the full technology name in your resume if applicable.`
        );
      }
    }

    item.supportingExcerpts = [...new Set(item.supportingExcerpts)].slice(0, 3);
    skills.push(item);
  }

  if (missingSections.length > 0) {
    feedback.push(`Missing standard resume section(s): ${missingSections.join(', ')}.`);
  }

  return {
    sections,
    missingSections,
    skills,
    feedback,
    emailDetected: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text)
  };
}
