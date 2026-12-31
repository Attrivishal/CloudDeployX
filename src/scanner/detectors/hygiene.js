/**
 * Evaluates automated tests, linting, documentation, and secret hygiene.
 * Why: Tests, linters, clear docs, and secret-leak checks are baseline engineering standards for production repositories.
 */
function detectHygiene(ctx) {
  const testFiles = ctx.files.filter(
    (f) => /(^|\/)(tests?|__tests__)\/|(\.test\.|\.spec\.|_test\.go$|test_.*\.py$)/i.test(f)
  );
  const linterConfigs = ctx.files.filter(
    (f) => /(^|\/)(eslint\.config\.js|\.eslintrc.*|\.prettierrc.*|ruff\.toml|\.flake8|\.golangci\.ya?ml|pyproject\.toml)$/i.test(f)
  );
  const readmeFile = ctx.files.find((f) => /^readme\.md$/i.test(f));
  const hasGitignore = ctx.files.includes('.gitignore');
  const sensitiveFiles = ctx.files.filter(
    (f) => /(^|\/)\.env(\.(?!example$|sample$|template$)[^/]+)?$/i.test(f) || /\.(pem|key|p12)$/i.test(f)
  );

  const secretPatterns = [
    /AKIA[0-9A-Z]{16}/,
    /ghp_[A-Za-z0-9]{36}/,
    /github_pat_[A-Za-z0-9_]{22,}/,
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/
  ];

  const filesWithSecrets = [];
  for (const file of ctx.files) {
    if (
      file.startsWith('src/scanner/') ||
      file.startsWith('packages/technical-analyzer/') ||
      file.startsWith('test/') ||
      file.startsWith('docs/') ||
      /\.test\.(js|ts)$/i.test(file)
    ) {
      continue;
    }
    const content = ctx.read(file);
    if (content && secretPatterns.some((pat) => pat.test(content))) {
      filesWithSecrets.push(file);
    }
  }

  const signals = [];
  const recommendations = [];
  let score = 0;

  if (testFiles.length > 0) {
    score += 7;
    signals.push(`Automated test suite (${testFiles.length} test file${testFiles.length > 1 ? 's' : ''})`);
  } else {
    recommendations.push({
      points: 7,
      pillar: 'Hygiene',
      message: 'Add automated unit or integration tests'
    });
  }

  if (linterConfigs.length > 0) {
    score += 3;
    signals.push('Linter/formatter configuration present');
  } else {
    recommendations.push({
      points: 3,
      pillar: 'Hygiene',
      message: 'Add a linter configuration (e.g., ESLint, Ruff, or golangci-lint)'
    });
  }

  const readmeContent = readmeFile ? ctx.read(readmeFile) || '' : '';
  if (readmeContent.trim().length >= 300) {
    score += 5;
    signals.push('Detailed README documentation');
  } else {
    recommendations.push({
      points: 5,
      pillar: 'Hygiene',
      message: 'Expand README.md with architecture, setup, and usage instructions'
    });
  }

  if (hasGitignore) {
    score += 3;
  } else {
    recommendations.push({
      points: 3,
      pillar: 'Hygiene',
      message: 'Add a .gitignore file'
    });
  }

  if (sensitiveFiles.length === 0 && filesWithSecrets.length === 0) {
    score += 2;
    signals.push('No committed .env, key files, or hardcoded secrets');
  } else {
    if (sensitiveFiles.length > 0) {
      recommendations.push({
        points: 2,
        pillar: 'Hygiene',
        message: `Remove sensitive files from repository (${sensitiveFiles.join(', ')})`
      });
    }
    if (filesWithSecrets.length > 0) {
      recommendations.push({
        points: 2,
        pillar: 'Hygiene',
        message: `Remove hardcoded credentials/keys detected in: ${filesWithSecrets.join(', ')}`
      });
    }
  }

  return {
    id: 'hygiene',
    label: 'Testing, Docs & Hygiene',
    score,
    maxScore: 20,
    signals,
    recommendations
  };
}

module.exports = { detectHygiene };
