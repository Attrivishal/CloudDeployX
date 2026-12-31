import crypto from 'node:crypto';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';
import { buildSpoofedPdf } from './fixtures/pdf';

const DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgresql://roleready:roleready_dev_change_me@localhost:5432/roleready?schema=public';
const API_BASE = 'http://127.0.0.1:4000';

const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
const createdUserEmails: string[] = [];

function uniqueEmail(prefix: string): string {
  const email = `e2e-${prefix}-${crypto.randomUUID().slice(0, 8)}@example.com`;
  createdUserEmails.push(email);
  return email;
}

test.afterAll(async () => {
  // Clean up ONLY synthetic test users created during this E2E run (cascades to child records).
  for (const email of createdUserEmails) {
    await prisma.user.delete({ where: { email } }).catch(() => undefined);
  }
  await prisma.$disconnect();
});

test.describe('RoleReady Live End-to-End Journeys', () => {
  test('1-2. Home health check, register, auth persistence across reload, logout, and login', async ({ page }) => {
    const email = uniqueEmail('auth');
    const password = 'strong-e2e-password-123';

    await page.goto('/');
    await expect(page.getByText('Online')).toBeVisible();

    await page.getByRole('link', { name: 'Sign In' }).click();
    await page.getByLabel('Full Name').fill('E2E Primary User');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Create Account' }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Assessment Dashboard' })).toBeVisible();

    // Persistence across reload
    await page.reload();
    await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();

    // Logout
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page.getByRole('link', { name: 'Sign In' })).toBeVisible();

    // Invalid password rejected
    await page.getByRole('link', { name: 'Sign In' }).click();
    await page.getByRole('button', { name: 'Login' }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('wrong-password');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText(/incorrect/i)).toBeVisible();

    // Valid login succeeds
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  });

  test('3. Role catalogue browsing and domain filtering keeps AWS/Azure/GCP separate', async ({ page }) => {
    await page.goto('/roles');
    await expect(page.getByRole('heading', { name: 'Role Catalogue' })).toBeVisible();

    await page.getByRole('button', { name: 'cloud', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'AWS Cloud Engineer' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Azure Cloud Engineer' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'GCP Cloud Engineer' })).toBeVisible();

    await page.getByRole('heading', { name: 'AWS Cloud Engineer' }).click();
    await expect(page.getByText(/Provisional weights/i)).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Acceptable Evidence' })).toBeVisible();
  });

  test('4 & 12. Resume PDF upload/analysis works and spoofed PDF upload is rejected', async ({ page }) => {
    const email = uniqueEmail('resume');
    await page.goto('/auth');
    await page.getByLabel('Full Name').fill('E2E Resume User');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('strong-e2e-password-123');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.getByRole('link', { name: 'Resume', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Resume Upload/i })).toBeVisible();

    // Spoofed extension file must be rejected by magic-byte validation
    await page.getByLabel('Resume file').setInputFiles({
      name: 'fake-resume.pdf',
      mimeType: 'application/pdf',
      buffer: buildSpoofedPdf()
    });
    await page.getByRole('button', { name: 'Upload & Analyze' }).click();
    await expect(page.getByText(/Unsupported or malformed/i)).toBeVisible();

    // Real PDF upload succeeds and extracts skills
    const fixturePath = path.resolve(process.cwd(), 'tests/e2e/fixtures/valid-resume.pdf');
    await page.getByLabel('Resume file').setInputFiles(fixturePath);
    await page.getByRole('button', { name: 'Upload & Analyze' }).click();
    await expect(page.getByText(/Analyzed valid-resume\.pdf/i)).toBeVisible();
    await expect(page.getByText('Extracted Skills & Evidence Status')).toBeVisible();
  });

  test('5, 6, 7, 8, 9, 10 & 11. Full persisted journey: JD API, BullMQ repo analysis, dashboard assessment/history, and cross-user 403 isolation', async ({
    page,
    request
  }) => {
    const emailA = uniqueEmail('alice');
    const emailB = uniqueEmail('bob');
    const password = 'strong-e2e-password-123';

    // Register User A via UI
    await page.goto('/auth');
    await page.getByLabel('Full Name').fill('E2E Alice');
    await page.getByLabel('Email').fill(emailA);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Register User B via API for cross-user isolation checks
    const regB = await request.post(`${API_BASE}/api/v1/auth/register`, {
      data: { email: emailB, password, fullName: 'E2E Bob' }
    });
    expect(regB.status()).toBe(201);
    const tokenB = (await regB.json()).data.token as string;

    // Extract User A token from localStorage
    const tokenA = await page.evaluate(() => localStorage.getItem('roleready_token'));
    expect(tokenA).toBeTruthy();

    // 5. Job Description creation & retrieval (API-level since no JD React page exists yet)
    const unauthJd = await request.post(`${API_BASE}/api/v1/job-descriptions`, {
      data: { title: 'Unauth', text: 'Senior DevOps Engineer with Docker and Terraform.' }
    });
    expect(unauthJd.status()).toBe(401);

    const jdRes = await request.post(`${API_BASE}/api/v1/job-descriptions`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        title: 'Junior DevOps Engineer',
        text: 'Requirements: Docker, Terraform, GitHub Actions CI/CD, Linux. Nice to have: Prometheus.',
        roleId: 'junior-devops-engineer'
      }
    });
    expect(jdRes.status()).toBe(201);
    const jdId = (await jdRes.json()).data.id as string;

    const jdGetA = await request.get(`${API_BASE}/api/v1/job-descriptions/${jdId}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(jdGetA.status()).toBe(200);

    const jdForbiddenB = await request.get(`${API_BASE}/api/v1/job-descriptions/${jdId}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(jdForbiddenB.status()).toBe(403);

    // 6-8. Repository submission, SSRF check, and durable BullMQ job enqueue via UI
    await page.getByRole('link', { name: 'Repositories', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'GitHub Repositories' })).toBeVisible();

    await page.getByPlaceholder('https://github.com/owner/repo or owner/repo').fill('http://169.254.169.254/latest/meta-data');
    await page.getByRole('button', { name: 'Submit & Analyze' }).click();
    await expect(page.getByText(/Only GitHub HTTPS URLs/i)).toBeVisible();

    // Submit a real GitHub repo URL and verify BullMQ queue accepts & worker processes it
    const repoCreate = await request.post(`${API_BASE}/api/v1/repositories`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { url: 'https://github.com/Attrivishal/CloudDeployX' }
    });
    expect(repoCreate.status()).toBe(201);
    const repoId = (await repoCreate.json()).data.id as string;

    const analyzeRes = await request.post(`${API_BASE}/api/v1/repositories/${repoId}/analyze`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { runValidators: false }
    });
    expect(analyzeRes.status()).toBe(202);
    const analyzeBody = await analyzeRes.json();
    expect(analyzeBody.data.jobId).toBe(`repo-analysis-${repoId}`);
    expect(analyzeBody.meta.queueMode).toBe('bullmq_redis');

    // Poll until standalone BullMQ worker moves the job out of queued/idle (completed or failed if offline)
    await expect
      .poll(
        async () => {
          const st = await request.get(`${API_BASE}/api/v1/repositories/${repoId}/status`, {
            headers: { Authorization: `Bearer ${tokenA}` }
          });
          return (await st.json()).data.status as string;
        },
        { timeout: 30_000, intervals: [500, 1000, 1500] }
      )
      .toMatch(/^(completed|failed)$/);

    // Cross-user isolation on repository
    const repoForbiddenB = await request.get(`${API_BASE}/api/v1/repositories/${repoId}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(repoForbiddenB.status()).toBe(403);

    // Reload Repositories page and confirm persisted record renders
    await page.reload();
    await expect(page.getByText('Attrivishal/CloudDeployX')).toBeVisible();

    // 9-10. Dashboard assessment creation, recommendations, report download, and history persistence
    await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await page.getByLabel('Target role').selectOption('junior-devops-engineer');
    await page.getByRole('button', { name: 'Run Assessment' }).click();

    await expect(page.getByText('Overall Readiness')).toBeVisible();
    await expect(page.getByText(/Evidence included:/i)).toBeVisible();
    await expect(page.getByText('Priority Recommendations')).toBeVisible();

    // Reload Dashboard, verify history persisted in PostgreSQL, open report, and verify download button
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Assessment History' })).toBeVisible();
    await page.getByRole('button', { name: /Junior DevOps Engineer/i }).click();
    await expect(page.getByRole('button', { name: 'Download Report (.md)' })).toBeVisible();

    // Cross-user isolation on assessment
    const listA = await request.get(`${API_BASE}/api/v1/assessments`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    const assessmentId = (await listA.json()).data[0].id as string;

    const assessForbiddenB = await request.get(`${API_BASE}/api/v1/assessments/${assessmentId}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(assessForbiddenB.status()).toBe(403);
  });

  test('Job Description Intelligence UI: validation, analysis, reload/reopen, and assessment integration', async ({
    page
  }) => {
    const email = uniqueEmail('jdui');
    await page.goto('/auth');
    await page.getByLabel('Full Name').fill('E2E JD UI User');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('strong-e2e-password-123');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Open Job Description Intelligence UI
    await page.getByRole('link', { name: 'Job Descriptions', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Job Description Intelligence' })).toBeVisible();

    // Validation error on short input
    await page.getByLabel('Job Description Text').fill('Too short');
    await page.getByRole('button', { name: 'Analyze Job Description' }).click();
    await expect(page.getByText(/at least 20 characters/i)).toBeVisible();

    // Submit real JD
    await page.getByLabel('Job Title (optional)').fill('Junior DevOps Engineer UI');
    await page.getByLabel('Compare Against RoleReady Role').selectOption('junior-devops-engineer');
    await page
      .getByLabel('Job Description Text')
      .fill(
        'Requirements:\n- Experience with Docker, Terraform, Linux, and GitHub Actions CI/CD.\nNice to have:\n- Prometheus and Grafana observability.'
      );
    await page.getByRole('button', { name: 'Analyze Job Description' }).click();

    await expect(page.getByRole('heading', { name: 'Junior DevOps Engineer UI' })).toBeVisible();
    await expect(page.getByText(/Role Comparison: Junior DevOps Engineer/i)).toBeVisible();
    await expect(page.getByText(/not a prediction of hiring/i)).toBeVisible();

    // Reload and reopen persisted JD from PostgreSQL
    await page.reload();
    await page.getByRole('button', { name: /Junior DevOps Engineer UI/i }).click();
    await expect(page.getByRole('heading', { name: 'Junior DevOps Engineer UI' })).toBeVisible();

    // Navigate into Dashboard with real roleId + jdId
    await page.getByRole('link', { name: 'Start Assessment for This Role' }).click();
    await expect(page).toHaveURL(/\/dashboard\?roleId=junior-devops-engineer&jdId=/);
    await expect(page.getByText(/Using Job Description context:/i)).toBeVisible();

    // Verify assessment API receives and returns jobDescriptionId
    const [assessResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/v1/assessments') && res.request().method() === 'POST'
      ),
      page.getByRole('button', { name: 'Run Assessment' }).click()
    ]);
    expect(assessResponse.status()).toBe(201);
    const body = await assessResponse.json();
    expect(body.data.jobDescriptionId).toBeTruthy();
    expect(body.meta.jobDescriptionId).toBe(body.data.jobDescriptionId);
    await expect(page.getByText('Overall Readiness')).toBeVisible();
  });

  test('Resume-only candidate journey includes real resume evidence without marking skills demonstrated', async ({
    page
  }) => {
    const email = uniqueEmail('resume-only');
    await page.goto('/auth');
    await page.getByLabel('Full Name').fill('E2E Resume Only');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('strong-e2e-password-123');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Upload real PDF resume (0 repositories submitted)
    await page.getByRole('link', { name: 'Resume', exact: true }).click();
    const fixturePath = path.resolve(process.cwd(), 'tests/e2e/fixtures/valid-resume.pdf');
    await page.getByLabel('Resume file').setInputFiles(fixturePath);
    await page.getByRole('button', { name: 'Upload & Analyze' }).click();
    await expect(page.getByText(/Analyzed valid-resume\.pdf/i)).toBeVisible();

    // Run Dashboard assessment and inspect real resume-backed response
    await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await page.getByLabel('Target role').selectOption('junior-devops-engineer');

    const [assessResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/v1/assessments') && res.request().method() === 'POST'
      ),
      page.getByRole('button', { name: 'Run Assessment' }).click()
    ]);
    expect(assessResponse.status()).toBe(201);
    const payload = await assessResponse.json();

    expect(payload.data.overallScore).toBeGreaterThan(0);
    // Resume-derived evidence must NEVER mark a skill as independently demonstrated
    const demonstrated = payload.data.findings.filter((f: { status: string }) => f.status === 'demonstrated');
    expect(demonstrated.length).toBe(0);

    await expect(page.getByText(/0 completed repositories and 1 resume/i)).toBeVisible();
    await expect(page.getByText(/not equivalent to independent practical validation/i)).toBeVisible();
  });
});
