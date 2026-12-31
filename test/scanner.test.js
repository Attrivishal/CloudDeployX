const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scanRepository } = require('../src/scanner/scoring');
const { formatMarkdown, formatJson } = require('../src/scanner/reporter');
const { parseArgs, isRemoteTarget, normalizeRemoteUrl, compareReports } = require('../src/scanner/index');

function createTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clouddeployx-scan-'));
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf8');
  }
  return dir;
}

test('CloudDeployX Repo Readiness Scanner', async (t) => {
  await t.test('scores a minimal repo low and marks it Not Cloud/DevOps Ready Yet', () => {
    const dir = createTempRepo({
      'package.json': '{"name":"sample-node-app"}\n',
      'index.js': 'console.log("hello");\n'
    });
    try {
      const report = scanRepository(dir);
      assert.ok(report.totalScore < 40);
      assert.strictEqual(report.rating, 'EARLY STAGE');
      assert.strictEqual(report.bestFitRole.ready, false);
      assert.strictEqual(report.bestFitRole.role, 'Not Cloud/DevOps Ready Yet');
      assert.ok(report.detectedStack.includes('Node.js'));
      assert.ok(report.recommendations.some((r) => r.message.includes('node:20-alpine')));
      assert.ok(report.starterTemplates.some((tpl) => tpl.filename === 'Dockerfile'));
      assert.ok(report.starterTemplates.some((tpl) => tpl.filename === '.github/workflows/ci.yml'));
      assert.ok(Array.isArray(report.practiceRoadmap) && report.practiceRoadmap.length > 0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await t.test('scores a full Cloud/DevOps/SRE fixture high and generates resume bullets', () => {
    const dir = createTempRepo({
      '.gitignore': 'node_modules/\n.env\n',
      '.dockerignore': 'node_modules/\n.git/\n',
      'README.md': '# Sample Service\n\n' + 'Production-ready cloud microservice with Terraform, Docker, Prometheus, and CI/CD. '.repeat(6),
      'eslint.config.js': 'module.exports = [];\n',
      'Dockerfile': [
        'FROM node:20-alpine',
        'WORKDIR /app',
        'RUN npm ci --omit=dev',
        'HEALTHCHECK CMD node -e "process.exit(0)"',
        'USER node',
        'CMD ["node", "src/server.js"]'
      ].join('\n'),
      '.github/workflows/ci.yml': [
        'name: CI',
        'on: [push]',
        'permissions:',
        '  contents: read',
        'jobs:',
        '  test:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - uses: actions/checkout@v4',
        '      - uses: actions/setup-node@v4',
        '        with:',
        '          cache: npm',
        '      - run: npm test'
      ].join('\n'),
      'infra/main.tf': 'resource "aws_s3_bucket" "app" {}\n',
      'infra/environments/prod.tfvars': 'env = "prod"\n',
      'docker-compose.yml': 'services:\n  app:\n    build: .\n',
      'src/server.js': 'app.get("/health", () => {}); app.get("/metrics", () => {});\n',
      'monitoring/alerts.yml': 'groups:\n  - name: app\n    rules: []\n',
      'test/server.test.js': 'test("ok", () => {});\n'
    });

    try {
      const report = scanRepository(dir);
      assert.ok(report.totalScore >= 90, `Expected >= 90, got ${report.totalScore}`);
      assert.strictEqual(report.rating, 'PRODUCTION-GRADE');
      assert.ok(report.resumeBullets.length >= 4);
      assert.ok(report.interviewQuestions.length >= 4);

      const md = formatMarkdown(report);
      assert.match(md, /# CloudDeployX Repo Readiness Report/);
      assert.match(md, /## Suggested Resume Bullets/);

      const parsedJson = JSON.parse(formatJson(report));
      assert.strictEqual(parsedJson.totalScore, report.totalScore);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await t.test('parses CLI flags and remote repository targets accurately', () => {
    const parsed = parseArgs(['./my-repo', '--markdown', '--min-score', '75']);
    assert.strictEqual(parsed.target, './my-repo');
    assert.strictEqual(parsed.format, 'markdown');
    assert.strictEqual(parsed.minScore, 75);
    assert.throws(() => parseArgs(['--min-score', 'abc']), /numeric/);

    assert.strictEqual(isRemoteTarget('https://github.com/Attrivishal/CloudDeployX'), true);
    assert.strictEqual(isRemoteTarget('Attrivishal/CloudDeployX'), true);
    assert.strictEqual(isRemoteTarget('http://127.0.0.1:8080/repo'), false);
    assert.strictEqual(isRemoteTarget('http://169.254.169.254/latest/meta-data'), false);
    assert.strictEqual(isRemoteTarget('https://evil.example.com/owner/repo'), false);
    assert.strictEqual(isRemoteTarget('git@github.com:owner/repo.git'), false);
    assert.strictEqual(isRemoteTarget('.'), false);
    assert.strictEqual(isRemoteTarget('exercises/yaml-basics'), false);
    assert.strictEqual(normalizeRemoteUrl('Attrivishal/CloudDeployX'), 'https://github.com/Attrivishal/CloudDeployX.git');
  });

  await t.test('detects hardcoded secrets in repository files', () => {
    const dir = createTempRepo({
      'config.js': 'const awsKey = "AKIA1234567890ABCDEF";\n'
    });
    try {
      const report = scanRepository(dir);
      const hygiene = report.pillars.find((p) => p.id === 'hygiene');
      assert.strictEqual(hygiene.score, 0);
      assert.ok(
        report.recommendations.some((r) => r.message.includes('config.js')),
        'Expected hardcoded secret recommendation referencing config.js'
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await t.test('flags deprecated GitHub Actions versions in workflows', () => {
    const dir = createTempRepo({
      '.github/workflows/ci.yml': 'on: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v2\n      - run: npm test\n'
    });
    try {
      const report = scanRepository(dir);
      assert.ok(
        report.recommendations.some((r) => r.message.includes('actions/checkout@v2')),
        'Expected deprecated action recommendation'
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await t.test('flags missing probes and resource limits in Kubernetes manifests', () => {
    const dir = createTempRepo({
      'k8s/deployment.yaml': 'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\n'
    });
    try {
      const report = scanRepository(dir);
      assert.ok(
        report.recommendations.some((r) => r.message.includes('liveness/readiness probes')),
        'Expected Kubernetes probe/resource recommendation'
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await t.test('compares two repositories and computes pillar deltas', () => {
    const repoA = createTempRepo({ 'index.js': 'console.log(1);\n' });
    const repoB = createTempRepo({
      'Dockerfile': 'FROM node:20-alpine\nUSER node\n',
      '.dockerignore': 'node_modules/\n',
      'index.js': 'console.log(1);\n'
    });
    try {
      const comparison = compareReports(scanRepository(repoA), scanRepository(repoB));
      assert.ok(comparison.overallDelta > 0);
      assert.strictEqual(comparison.winner, comparison.repoB.target);
    } finally {
      fs.rmSync(repoA, { recursive: true, force: true });
      fs.rmSync(repoB, { recursive: true, force: true });
    }
  });

  await t.test('scans CloudDeployX itself without errors', () => {
    const report = scanRepository(path.resolve(__dirname, '..'));
    assert.ok(report.totalScore >= 60);
    assert.ok(
      ['DevOps / CI-CD Engineer', 'DevSecOps Engineer'].includes(report.bestFitRole.role),
      `Unexpected bestFitRole: ${report.bestFitRole.role}`
    );
  });
});
