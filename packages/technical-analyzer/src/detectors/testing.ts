import type { RepoContext } from '../common/walker.js';
import type { TechnicalFinding } from './types.js';

export function analyzeTesting(ctx: RepoContext): TechnicalFinding[] {
  const now = new Date().toISOString();
  const findings: TechnicalFinding[] = [];

  const testFiles = ctx.files.filter(
    (f) => /(^|\/)(tests?|__tests__)\/|(\.test\.|\.spec\.|_test\.go$|test_.*\.py$)/i.test(f)
  );
  const lintConfigs = ctx.files.filter(
    (f) => /(^|\/)(eslint\.config\.js|\.eslintrc.*|\.prettierrc.*|ruff\.toml|tsconfig\.json)$/i.test(f)
  );

  if (testFiles.length > 0) {
    findings.push({
      skillId: 'testing-qa',
      category: 'testing',
      severity: 'info',
      filePath: testFiles[0],
      evidenceLevel: 'detected',
      detectionMethod: 'test_file_detection',
      validatorName: null,
      validatorVersion: null,
      validationResult: 'not_run',
      explanation: `Detected ${testFiles.length} test file(s). Test files exist, though tests are not executed on untrusted repositories by default.`,
      remediation: 'Run tests in an isolated CI pipeline and publish coverage reports.',
      excerpt: `${testFiles.length} test file(s)`,
      timestamp: now
    });
  }

  if (lintConfigs.length > 0) {
    findings.push({
      skillId: 'testing-qa',
      category: 'testing',
      severity: 'info',
      filePath: lintConfigs[0],
      evidenceLevel: 'detected',
      detectionMethod: 'lint_config_detection',
      validatorName: null,
      validatorVersion: null,
      validationResult: 'not_applicable',
      explanation: `Quality/type configuration detected (${lintConfigs.slice(0, 3).join(', ')}).`,
      remediation: 'Ensure lint and typecheck commands run on every pull request.',
      excerpt: lintConfigs[0],
      timestamp: now
    });
  }

  return findings;
}
