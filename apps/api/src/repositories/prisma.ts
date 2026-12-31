import {
  Prisma,
  PrismaClient,
  type ConfidenceLevel,
  type EvidenceState,
  type ImportanceLevel
} from '@prisma/client';
import type { AssessmentOutput } from '@roleready/assessment-engine';
import type {
  AppRepositories,
  AssessmentRepository,
  JobDescriptionRepository,
  RepositoryStore,
  ResumeRepository,
  StoredAssessmentRecord,
  StoredJobDescriptionRecord,
  StoredRepositoryRecord,
  StoredResumeRecord,
  StoredUserRecord,
  UserRepository
} from './types.js';

const TO_DB_STATE: Record<string, EvidenceState> = {
  demonstrated: 'DEMONSTRATED',
  partially_demonstrated: 'PARTIALLY_DEMONSTRATED',
  claimed_unverified: 'CLAIMED_UNVERIFIED',
  not_demonstrated: 'NOT_DEMONSTRATED',
  not_assessed: 'NOT_ASSESSED'
};

const FROM_DB_STATE: Record<EvidenceState, string> = {
  DEMONSTRATED: 'demonstrated',
  PARTIALLY_DEMONSTRATED: 'partially_demonstrated',
  CLAIMED_UNVERIFIED: 'claimed_unverified',
  NOT_DEMONSTRATED: 'not_demonstrated',
  NOT_ASSESSED: 'not_assessed'
};

const TO_DB_CONF: Record<string, ConfidenceLevel> = {
  low: 'LOW',
  medium: 'MEDIUM',
  high: 'HIGH'
};

const FROM_DB_CONF: Record<ConfidenceLevel, 'low' | 'medium' | 'high'> = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high'
};

const TO_DB_IMP: Record<string, ImportanceLevel> = {
  critical: 'CRITICAL',
  high: 'HIGH',
  medium: 'MEDIUM',
  optional: 'OPTIONAL'
};

const FROM_DB_IMP: Record<ImportanceLevel, 'critical' | 'high' | 'medium' | 'optional'> = {
  CRITICAL: 'critical',
  HIGH: 'high',
  MEDIUM: 'medium',
  OPTIONAL: 'optional'
};

export interface PrismaAppRepositories extends AppRepositories {
  prisma: PrismaClient;
  disconnect: () => Promise<void>;
}

/**
 * Production PostgreSQL-backed repositories using Prisma ORM and transactions.
 */
export function createPrismaRepositories(databaseUrl: string): PrismaAppRepositories {
  const prisma = new PrismaClient({
    datasources: { db: { url: databaseUrl } }
  });

  const users: UserRepository = {
    async findByEmail(email) {
      const row = await prisma.user.findUnique({
        where: { email: email.toLowerCase() },
        include: { profile: true }
      });
      if (!row) return null;
      return {
        id: row.id,
        email: row.email,
        fullName: row.profile?.fullName || row.email,
        role: row.role,
        passwordHash: row.passwordHash,
        createdAt: row.createdAt.toISOString()
      };
    },

    async create(user) {
      const email = user.email.toLowerCase();
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        throw new Error('EMAIL_EXISTS');
      }

      const created = await prisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            id: user.id,
            email,
            passwordHash: user.passwordHash,
            role: user.role,
            profile: {
              create: {
                fullName: user.fullName
              }
            }
          },
          include: { profile: true }
        });
        return u;
      });

      return {
        id: created.id,
        email: created.email,
        fullName: created.profile?.fullName || user.fullName,
        role: created.role,
        passwordHash: created.passwordHash,
        createdAt: created.createdAt.toISOString()
      };
    }
  };

  function mapAssessmentRow(row: {
    id: string;
    userId: string;
    jobDescriptionId: string | null;
    createdAt: Date;
    role: { slug: string; title: string };
    roleVersion: { version: string; isProvisional: boolean };
    assessmentVersion: { version: string };
    result: {
      overallScore: number;
      evidenceCoverage: number;
      confidence: ConfidenceLevel;
      summary: string;
      limitations: string;
    } | null;
    findings: Array<{
      id: string;
      skill: { slug: string; name: string };
      status: EvidenceState;
      evidenceSource: string | null;
      evidenceLocation: string | null;
      validationMethod: string | null;
      validationResult: string;
      confidence: ConfidenceLevel;
      explanation: string;
      recommendation: string;
    }>;
    recommendations: Array<{
      id: string;
      skill: { slug: string };
      priority: ImportanceLevel;
      reason: string;
      actionSteps: string[];
      expectedEvidence: string;
      verificationMethod: string;
    }>;
  }): StoredAssessmentRecord {
    const overallScore = row.result?.overallScore ?? 0;
    const confidence = row.result ? FROM_DB_CONF[row.result.confidence] : 'low';
    const result: AssessmentOutput = {
      assessmentVersion: row.assessmentVersion.version,
      roleId: row.role.slug,
      roleTitle: row.role.title,
      roleVersion: row.roleVersion.version,
      provisional: row.roleVersion.isProvisional,
      inputHash: '',
      overallScore,
      requiredSkillCoverage: 0,
      preferredSkillCoverage: 0,
      evidenceQuality: 0,
      evidenceCoverage: row.result?.evidenceCoverage ?? 0,
      confidenceScore: Math.round(row.result?.evidenceCoverage ?? 0),
      confidence,
      duplicateEvidenceRemoved: 0,
      contradictionCount: 0,
      domainScores: {},
      findings: row.findings.map((f) => ({
        id: f.id,
        skillId: f.skill.slug,
        skillName: f.skill.name,
        importance: 'medium',
        requiredLevel: 'foundational',
        weight: 0,
        status: FROM_DB_STATE[f.status] as AssessmentOutput['findings'][number]['status'],
        skillScore: f.status === 'DEMONSTRATED' ? 100 : f.status === 'PARTIALLY_DEMONSTRATED' ? 60 : f.status === 'CLAIMED_UNVERIFIED' ? 25 : 0,
        confidence: FROM_DB_CONF[f.confidence],
        evidenceCount: f.evidenceSource ? 1 : 0,
        contradictory: false,
        evidenceSource: (f.evidenceSource as AssessmentOutput['findings'][number]['evidenceSource']) || null,
        evidenceLocation: f.evidenceLocation,
        validationMethod: f.validationMethod,
        validationResult: f.validationResult as AssessmentOutput['findings'][number]['validationResult'],
        explanation: f.explanation,
        recommendation: f.recommendation
      })),
      recommendations: row.recommendations.map((rec) => ({
        id: rec.id,
        findingId: '',
        skillId: rec.skill.slug,
        priority: FROM_DB_IMP[rec.priority],
        reason: rec.reason,
        specificAction: rec.actionSteps[0] || '',
        expectedEvidence: rec.expectedEvidence,
        verificationMethod: rec.verificationMethod
      })),
      summary: row.result?.summary || '',
      limitations: row.result?.limitations || ''
    };

    return {
      id: row.id,
      ownerUserId: row.userId,
      jobDescriptionId: row.jobDescriptionId,
      createdAt: row.createdAt.toISOString(),
      result
    };
  }

  const assessments: AssessmentRepository = {
    async create(record) {
      const role = await prisma.role.findUnique({ where: { slug: record.result.roleId } });
      if (!role) throw new Error(`ROLE_NOT_FOUND:${record.result.roleId}`);

      const roleVersion = await prisma.roleVersion.findUnique({
        where: { roleId_version: { roleId: role.id, version: record.result.roleVersion } }
      });
      if (!roleVersion) throw new Error(`ROLE_VERSION_NOT_FOUND:${record.result.roleVersion}`);

      const av = await prisma.assessmentVersion.findUnique({
        where: { version: record.result.assessmentVersion }
      });
      if (!av) throw new Error(`ASSESSMENT_VERSION_NOT_FOUND:${record.result.assessmentVersion}`);

      const allSkills = await prisma.skill.findMany();
      const skillIdBySlug = new Map(allSkills.map((s) => [s.slug, s.id]));

      await prisma.$transaction(async (tx) => {
        await tx.assessment.create({
          data: {
            id: record.id,
            userId: record.ownerUserId,
            roleId: role.id,
            roleVersionId: roleVersion.id,
            assessmentVersionId: av.id,
            jobDescriptionId: record.jobDescriptionId ?? null,
            status: 'COMPLETED',
            completedAt: new Date(record.createdAt),
            result: {
              create: {
                overallScore: record.result.overallScore,
                evidenceCoverage: record.result.evidenceCoverage,
                confidence: TO_DB_CONF[record.result.confidence],
                summary: record.result.summary,
                limitations: record.result.limitations
              }
            }
          }
        });

        for (const f of record.result.findings) {
          const skillUuid = skillIdBySlug.get(f.skillId);
          if (!skillUuid) continue;
          await tx.assessmentFinding.create({
            data: {
              assessmentId: record.id,
              skillId: skillUuid,
              status: TO_DB_STATE[f.status],
              evidenceSource: f.evidenceSource,
              evidenceLocation: f.evidenceLocation,
              validationMethod: f.validationMethod,
              validationResult: f.validationResult,
              confidence: TO_DB_CONF[f.confidence],
              explanation: f.explanation,
              recommendation: f.recommendation
            }
          });
        }

        for (const rec of record.result.recommendations) {
          const skillUuid = skillIdBySlug.get(rec.skillId);
          if (!skillUuid) continue;
          await tx.recommendation.create({
            data: {
              assessmentId: record.id,
              skillId: skillUuid,
              priority: TO_DB_IMP[rec.priority],
              title: `${rec.skillId} (${rec.priority})`,
              reason: rec.reason,
              actionSteps: [rec.specificAction],
              expectedEvidence: rec.expectedEvidence,
              verificationMethod: rec.verificationMethod
            }
          });
        }
      });

      return record;
    },

    async findById(id) {
      const row = await prisma.assessment.findUnique({
        where: { id },
        include: {
          role: true,
          roleVersion: true,
          assessmentVersion: true,
          result: true,
          findings: { include: { skill: true } },
          recommendations: { include: { skill: true } }
        }
      });
      return row ? mapAssessmentRow(row) : null;
    },

    async listByUser(userId) {
      const rows = await prisma.assessment.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        include: {
          role: true,
          roleVersion: true,
          assessmentVersion: true,
          result: true,
          findings: { include: { skill: true } },
          recommendations: { include: { skill: true } }
        }
      });
      return rows.map(mapAssessmentRow);
    }
  };

  function mapRepoRow(row: {
    id: string;
    userId: string;
    owner: string;
    name: string;
    url: string;
    status: string;
    errorMessage: string | null;
    languages: string[];
    fileCount: number;
    findingsJson: Prisma.JsonValue;
    evidenceJson: Prisma.JsonValue;
    lastJobId: string | null;
    analysisStartedAt: Date | null;
    createdAt: Date;
    lastScannedAt: Date | null;
  }): StoredRepositoryRecord {
    const findings = Array.isArray(row.findingsJson)
      ? (row.findingsJson as unknown as StoredRepositoryRecord['findings'])
      : [];
    const evidence = Array.isArray(row.evidenceJson)
      ? (row.evidenceJson as unknown as StoredRepositoryRecord['evidence'])
      : [];
    return {
      id: row.id,
      ownerUserId: row.userId,
      owner: row.owner,
      name: row.name,
      url: row.url,
      cloneUrl: `${row.url.replace(/\.git$/, '')}.git`,
      status: row.status as StoredRepositoryRecord['status'],
      errorMessage: row.errorMessage,
      findings,
      evidence,
      languages: row.languages,
      fileCount: row.fileCount,
      lastJobId: row.lastJobId,
      analysisStartedAt: row.analysisStartedAt ? row.analysisStartedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      lastAnalyzedAt: row.lastScannedAt ? row.lastScannedAt.toISOString() : null
    };
  }

  const repositories: RepositoryStore = {
    async create(record) {
      const row = await prisma.repository.create({
        data: {
          id: record.id,
          userId: record.ownerUserId,
          owner: record.owner,
          name: record.name,
          url: record.url,
          status: record.status,
          errorMessage: record.errorMessage,
          languages: record.languages,
          fileCount: record.fileCount,
          findingsJson: record.findings as unknown as Prisma.InputJsonValue,
          evidenceJson: record.evidence as unknown as Prisma.InputJsonValue,
          lastJobId: record.lastJobId ?? null,
          analysisStartedAt: record.analysisStartedAt ? new Date(record.analysisStartedAt) : null
        }
      });
      return mapRepoRow(row);
    },

    async findById(id) {
      const row = await prisma.repository.findUnique({ where: { id } });
      return row ? mapRepoRow(row) : null;
    },

    async listByUser(userId) {
      const rows = await prisma.repository.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' }
      });
      return rows.map(mapRepoRow);
    },

    async update(record) {
      const row = await prisma.repository.update({
        where: { id: record.id },
        data: {
          status: record.status,
          errorMessage: record.errorMessage,
          languages: record.languages,
          fileCount: record.fileCount,
          findingsJson: record.findings as unknown as Prisma.InputJsonValue,
          evidenceJson: record.evidence as unknown as Prisma.InputJsonValue,
          lastJobId: record.lastJobId ?? null,
          analysisStartedAt: record.analysisStartedAt ? new Date(record.analysisStartedAt) : null,
          lastScannedAt: record.lastAnalyzedAt ? new Date(record.lastAnalyzedAt) : null
        }
      });
      return mapRepoRow(row);
    },

    async markProcessingIfOwned(id, ownerUserId, jobId, startedAtIso) {
      const updated = await prisma.repository.updateMany({
        where: { id, userId: ownerUserId },
        data: {
          status: 'processing',
          lastJobId: jobId,
          errorMessage: null,
          analysisStartedAt: new Date(startedAtIso)
        }
      });
      if (updated.count === 0) return null;
      const row = await prisma.repository.findUnique({ where: { id } });
      return row ? mapRepoRow(row) : null;
    },

    async findStaleProcessing(olderThanIso) {
      const rows = await prisma.repository.findMany({
        where: {
          status: 'processing',
          analysisStartedAt: { lt: new Date(olderThanIso) }
        }
      });
      return rows.map(mapRepoRow);
    }
  };

  function mapResumeRow(row: {
    id: string;
    userId: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
    extractedText: string | null;
    sha256: string;
    createdAt: Date;
  }): StoredResumeRecord {
    return {
      id: row.id,
      ownerUserId: row.userId,
      originalName: row.originalName,
      fileType: row.mimeType.includes('pdf') ? 'pdf' : 'docx',
      sizeBytes: row.sizeBytes,
      sha256: row.sha256,
      storageKey: row.storageKey,
      extractedText: row.extractedText || '',
      createdAt: row.createdAt.toISOString()
    };
  }

  const resumes: ResumeRepository = {
    async create(record) {
      const mimeType =
        record.fileType === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const row = await prisma.resume.create({
        data: {
          id: record.id,
          userId: record.ownerUserId,
          originalName: record.originalName,
          mimeType,
          sizeBytes: record.sizeBytes,
          storageKey: record.storageKey,
          extractedText: record.extractedText,
          sha256: record.sha256,
          createdAt: new Date(record.createdAt)
        }
      });
      return mapResumeRow(row);
    },

    async findById(id) {
      const row = await prisma.resume.findUnique({ where: { id } });
      return row ? mapResumeRow(row) : null;
    },

    async listByUser(userId) {
      const rows = await prisma.resume.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' }
      });
      return rows.map(mapResumeRow);
    }
  };

  function mapJobDescriptionRow(row: {
    id: string;
    userId: string;
    title: string | null;
    rawText: string;
    extractedData: Prisma.JsonValue;
    createdAt: Date;
  }): StoredJobDescriptionRecord {
    const data =
      row.extractedData && typeof row.extractedData === 'object' && !Array.isArray(row.extractedData)
        ? (row.extractedData as Record<string, unknown>)
        : {};
    return {
      id: row.id,
      ownerUserId: row.userId,
      title: row.title,
      rawText: row.rawText,
      detectedSeniority: typeof data.detectedSeniority === 'string' ? data.detectedSeniority : null,
      requiredSkills: Array.isArray(data.requiredSkills) ? data.requiredSkills : [],
      preferredSkills: Array.isArray(data.preferredSkills) ? data.preferredSkills : [],
      roleComparison: data.roleComparison ?? null,
      createdAt: row.createdAt.toISOString()
    };
  }

  const jobDescriptions: JobDescriptionRepository = {
    async create(record) {
      const extractedData = {
        detectedSeniority: record.detectedSeniority,
        requiredSkills: record.requiredSkills,
        preferredSkills: record.preferredSkills,
        roleComparison: record.roleComparison
      } as Prisma.InputJsonValue;

      const row = await prisma.jobDescription.create({
        data: {
          id: record.id,
          userId: record.ownerUserId,
          title: record.title,
          rawText: record.rawText,
          extractedData,
          createdAt: new Date(record.createdAt)
        }
      });
      return mapJobDescriptionRow(row);
    },

    async findById(id) {
      const row = await prisma.jobDescription.findUnique({ where: { id } });
      return row ? mapJobDescriptionRow(row) : null;
    },

    async listByUser(userId) {
      const rows = await prisma.jobDescription.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' }
      });
      return rows.map(mapJobDescriptionRow);
    }
  };

  return {
    mode: 'postgresql',
    prisma,
    users,
    assessments,
    repositories,
    resumes,
    jobDescriptions,
    ping: async () => {
      await prisma.$queryRaw`SELECT 1`;
      return true;
    },
    disconnect: () => prisma.$disconnect()
  };
}
