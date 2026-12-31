import { describe, expect, it } from 'vitest';
import { createInMemoryRepositories, createRepositories } from './repositories/index.js';

describe('Repository layer contracts', () => {
  it('stores and retrieves users while preventing duplicate emails', async () => {
    const repos = createInMemoryRepositories();
    const user = {
      id: 'u-1',
      email: 'Alice@Example.com',
      fullName: 'Alice',
      role: 'candidate',
      passwordHash: 'hash',
      createdAt: '2027-01-01T00:00:00.000Z'
    };

    await repos.users.create(user);
    expect((await repos.users.findByEmail('alice@example.com'))?.id).toBe('u-1');
    await expect(repos.users.create(user)).rejects.toThrow('EMAIL_EXISTS');
  });

  it('isolates assessment and repository listings by owner userId', async () => {
    const repos = createInMemoryRepositories();
    await repos.repositories.create({
      id: 'r-1',
      ownerUserId: 'u-1',
      owner: 'Attrivishal',
      name: 'CloudDeployX',
      url: 'https://github.com/Attrivishal/CloudDeployX',
      cloneUrl: 'https://github.com/Attrivishal/CloudDeployX.git',
      status: 'idle',
      errorMessage: null,
      findings: [],
      evidence: [],
      languages: [],
      fileCount: 0,
      createdAt: '2027-01-01T00:00:00.000Z',
      lastAnalyzedAt: null
    });

    expect((await repos.repositories.listByUser('u-1')).length).toBe(1);
    expect((await repos.repositories.listByUser('u-2')).length).toBe(0);
  });

  it('isolates resume and job description listings by owner userId', async () => {
    const repos = createInMemoryRepositories();
    await repos.resumes.create({
      id: 'res-1',
      ownerUserId: 'u-1',
      originalName: 'cv.pdf',
      fileType: 'pdf',
      sizeBytes: 1024,
      sha256: 'abc123',
      storageKey: 'res-1.pdf',
      extractedText: 'Docker Terraform',
      createdAt: '2027-01-01T00:00:00.000Z'
    });
    await repos.jobDescriptions.create({
      id: 'jd-1',
      ownerUserId: 'u-1',
      title: 'DevOps Engineer',
      rawText: 'Need Docker, Terraform, and Kubernetes experience.',
      detectedSeniority: 'mid',
      requiredSkills: [{ skillId: 'docker-containers' }],
      preferredSkills: [],
      roleComparison: null,
      createdAt: '2027-01-01T00:00:00.000Z'
    });

    expect((await repos.resumes.listByUser('u-1')).length).toBe(1);
    expect((await repos.resumes.listByUser('u-2')).length).toBe(0);
    expect((await repos.jobDescriptions.listByUser('u-1')).length).toBe(1);
    expect((await repos.jobDescriptions.listByUser('u-2')).length).toBe(0);
  });

  it('fails closed in production when DATABASE_URL is missing', () => {
    expect(() => createRepositories('production', undefined)).toThrow(/DATABASE_URL/);
    expect(createRepositories('development', undefined).mode).toBe('in_memory_dev_mode');
  });
});
