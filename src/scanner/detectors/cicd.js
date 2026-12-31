const YAML = require('yaml');

/**
 * Evaluates CI/CD workflows and pipeline security practices.
 * Why: Automated tests, caching, least-privilege permissions, and pinned actions prevent broken builds and supply-chain attacks.
 */
function detectCicd(ctx) {
  const workflowFiles = ctx.files.filter(
    (f) => /^\.github\/workflows\/.+\.(yml|yaml)$/i.test(f)
  );
  const otherCi = ctx.files.filter(
    (f) => f === '.gitlab-ci.yml' || f === 'Jenkinsfile' || f === '.circleci/config.yml'
  );

  const allCiFiles = [...workflowFiles, ...otherCi];
  const signals = [];
  const recommendations = [];
  let score = 0;

  if (allCiFiles.length === 0) {
    recommendations.push({
      points: 6,
      pillar: 'CI/CD',
      message: 'Add a CI workflow (.github/workflows/ci.yml) to run automated checks on push/PR'
    });
    return {
      id: 'cicd',
      label: 'CI/CD & Pipeline Security',
      score: 0,
      maxScore: 25,
      signals,
      recommendations
    };
  }

  score += 6;
  signals.push(`CI workflows configured (${allCiFiles.length} file${allCiFiles.length > 1 ? 's' : ''})`);

  let hasTestsOrLint = false;
  let hasCaching = false;
  let hasPermissions = false;
  let hasUnpinnedAction = false;
  let hasScriptInjection = false;
  let usesActions = false;
  const deprecatedActions = new Set();

  for (const file of workflowFiles) {
    const content = ctx.read(file);
    if (!content) continue;

    if (/\b(npm test|npm run lint|pytest|go test|cargo test|jest|vitest|eslint|ruff)\b/i.test(content)) {
      hasTestsOrLint = true;
    }
    if (/\bcache\s*:|actions\/cache|cache-from\s*:/i.test(content)) {
      hasCaching = true;
    }

    try {
      const parsed = YAML.parse(content);
      if (parsed && typeof parsed === 'object') {
        if (parsed.permissions) {
          hasPermissions = true;
        }
        const jobs = parsed.jobs && typeof parsed.jobs === 'object' ? Object.values(parsed.jobs) : [];
        for (const job of jobs) {
          if (job && job.permissions) {
            hasPermissions = true;
          }
          const steps = Array.isArray(job && job.steps) ? job.steps : [];
          for (const step of steps) {
            if (step && typeof step.uses === 'string') {
              usesActions = true;
              const ref = step.uses.split('@')[1];
              if (!ref || /^(main|master|head)$/i.test(ref)) {
                hasUnpinnedAction = true;
              }
              if (/^actions\/(checkout|setup-node)@v[123]$/i.test(step.uses) || /^actions\/setup-python@v[1-4]$/i.test(step.uses)) {
                deprecatedActions.add(step.uses);
              }
            }
            if (
              step &&
              typeof step.run === 'string' &&
              /\$\{\{\s*github\.event\.(issue|pull_request|comment|head_commit)\./i.test(step.run)
            ) {
              hasScriptInjection = true;
            }
          }
        }
      }
    } catch {
      // Malformed YAML is skipped for AST-level checks
    }
  }

  if (otherCi.length > 0 && workflowFiles.length === 0) {
    hasTestsOrLint = true;
  }

  if (hasTestsOrLint) {
    score += 7;
    signals.push('Automated testing/linting in CI');
  } else {
    recommendations.push({
      points: 7,
      pillar: 'CI/CD',
      message: 'Run automated tests and linting inside your CI workflow'
    });
  }

  if (hasCaching) {
    score += 4;
    signals.push('Dependency or Docker layer caching enabled');
  } else {
    recommendations.push({
      points: 4,
      pillar: 'CI/CD',
      message: 'Enable dependency or Docker layer caching in CI workflows'
    });
  }

  if (hasPermissions) {
    score += 3;
    signals.push('Explicit least-privilege workflow permissions');
  } else if (workflowFiles.length > 0) {
    recommendations.push({
      points: 3,
      pillar: 'CI/CD',
      message: 'Add an explicit permissions: block to GitHub Actions workflows'
    });
  }

  if (!usesActions || !hasUnpinnedAction) {
    score += 3;
  } else {
    recommendations.push({
      points: 3,
      pillar: 'CI/CD',
      message: 'Pin GitHub Actions to a version tag or commit SHA instead of @main/@master'
    });
  }

  if (!hasScriptInjection) {
    score += 2;
  } else {
    recommendations.push({
      points: 2,
      pillar: 'CI/CD',
      message: 'Avoid interpolating untrusted github.event.* values directly inside run: scripts'
    });
  }

  if (deprecatedActions.size > 0) {
    recommendations.push({
      points: 1,
      pillar: 'CI/CD',
      message: `Upgrade deprecated GitHub Actions (${[...deprecatedActions].join(', ')}) to @v4+`
    });
  }

  return {
    id: 'cicd',
    label: 'CI/CD & Pipeline Security',
    score,
    maxScore: 25,
    signals,
    recommendations
  };
}

module.exports = { detectCicd };
