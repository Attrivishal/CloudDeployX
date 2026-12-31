/**
 * Evaluates Dockerfile hardening and container build hygiene.
 * Why: Pinned Alpine/distroless images, non-root USER, HEALTHCHECK, and .dockerignore shrink attack surface and build size.
 */
function detectDocker(ctx) {
  const dockerfiles = ctx.files.filter((f) => /(^|\/)Dockerfile(\.[^/]+)?$/i.test(f));
  const hasDockerignore = ctx.files.some((f) => /(^|\/)\.dockerignore$/i.test(f));

  const signals = [];
  const recommendations = [];
  let score = 0;

  if (dockerfiles.length === 0) {
    recommendations.push({
      points: 5,
      pillar: 'Docker',
      message: 'Add a Dockerfile to containerize the application'
    });
    return {
      id: 'docker',
      label: 'Containerization',
      score: 0,
      maxScore: 20,
      signals,
      recommendations
    };
  }

  score += 5;
  const content = ctx.read(dockerfiles[0]) || '';

  const fromLines = content.match(/^\s*FROM\s+([^\s]+)/gim) || [];
  const hasPinnedBase =
    fromLines.length > 0 &&
    fromLines.every((line) => {
      const image = line.replace(/^\s*FROM\s+/i, '').trim();
      return image.includes(':') && !/:latest$/i.test(image);
    });

  if (hasPinnedBase) {
    score += 3;
    signals.push('Docker base image pinned to explicit version tag');
  } else {
    recommendations.push({
      points: 3,
      pillar: 'Docker',
      message: 'Pin the Dockerfile FROM base image to an explicit version tag (avoid :latest)'
    });
  }

  const isMultiStage = fromLines.length > 1 || /\s+AS\s+\w+/i.test(content);
  const isLeanInstall = /(--omit=dev|--only=production|--no-cache-dir|alpine)/i.test(content);
  if (isMultiStage || isLeanInstall) {
    score += 4;
    signals.push(isMultiStage ? 'Multi-stage Docker build' : 'Lean production Docker image');
  } else {
    recommendations.push({
      points: 4,
      pillar: 'Docker',
      message: 'Use a multi-stage Dockerfile or production-only dependency install'
    });
  }

  if (/^\s*USER\s+(?!root\b)\S+/im.test(content)) {
    score += 3;
    signals.push('Non-root USER configured in Dockerfile');
  } else {
    recommendations.push({
      points: 3,
      pillar: 'Docker',
      message: 'Add a non-root USER instruction in Dockerfile'
    });
  }

  if (/^\s*HEALTHCHECK\s+/im.test(content)) {
    score += 2;
    signals.push('Docker HEALTHCHECK configured');
  } else {
    recommendations.push({
      points: 2,
      pillar: 'Docker',
      message: 'Add a HEALTHCHECK instruction to Dockerfile'
    });
  }

  if (hasDockerignore) {
    const ignoreContent = ctx.read('.dockerignore') || '';
    if (/node_modules|\.git/i.test(ignoreContent)) {
      score += 3;
      signals.push('.dockerignore excludes build/VCS artifacts');
    } else {
      score += 1;
      recommendations.push({
        points: 2,
        pillar: 'Docker',
        message: 'Exclude node_modules and .git in .dockerignore'
      });
    }
  } else {
    recommendations.push({
      points: 3,
      pillar: 'Docker',
      message: 'Add a .dockerignore file to keep container build contexts small'
    });
  }

  return {
    id: 'docker',
    label: 'Containerization',
    score,
    maxScore: 20,
    signals,
    recommendations
  };
}

module.exports = { detectDocker };
