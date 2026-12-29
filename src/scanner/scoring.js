const fs = require('fs');
const path = require('path');
const { walkRepo, readFileSafe } = require('./walker');
const { detectCicd } = require('./detectors/cicd');
const { detectDocker } = require('./detectors/docker');
const { detectIac } = require('./detectors/iac');
const { detectObservability } = require('./detectors/observability');
const { detectHygiene } = require('./detectors/hygiene');

const ROLE_WEIGHTS = [
  {
    role: 'DevOps / CI-CD Engineer',
    weights: { cicd: 0.4, docker: 0.3, hygiene: 0.2, iac: 0.1 }
  },
  {
    role: 'Cloud / IaC Engineer',
    weights: { iac: 0.5, docker: 0.2, cicd: 0.2, hygiene: 0.1 }
  },
  {
    role: 'SRE / Observability Engineer',
    weights: { observability: 0.45, docker: 0.2, cicd: 0.2, hygiene: 0.15 }
  },
  {
    role: 'DevSecOps Engineer',
    weights: { cicd: 0.35, docker: 0.3, hygiene: 0.25, iac: 0.1 }
  }
];

function getRatingLabel(score) {
  if (score >= 80) return 'PRODUCTION-GRADE';
  if (score >= 60) return 'SOLID FOUNDATION';
  if (score >= 40) return 'DEVELOPING';
  return 'EARLY STAGE';
}

function computeRoleFit(pillarsById) {
  return ROLE_WEIGHTS.map(({ role, weights }) => {
    let weighted = 0;
    for (const [id, weight] of Object.entries(weights)) {
      const pillar = pillarsById[id];
      const ratio = pillar && pillar.maxScore > 0 ? pillar.score / pillar.maxScore : 0;
      weighted += ratio * weight;
    }
    return {
      role,
      score: Math.round(weighted * 100)
    };
  }).sort((a, b) => b.score - a.score);
}

function generateResumeBullets(pillarsById) {
  const bullets = [];
  const { cicd, docker, iac, observability, hygiene } = pillarsById;

  if (cicd.score >= 13) {
    bullets.push(
      `Automated CI/CD pipelines (${cicd.signals.join(', ')}) to enforce code quality, testing, and build validation on every commit.`
    );
  }
  if (docker.score >= 10) {
    bullets.push(
      `Containerized the application with hardened Docker practices (${docker.signals.join(', ')}) for reproducible deployments.`
    );
  }
  if (iac.score >= 10) {
    bullets.push(
      `Provisioned and orchestrated infrastructure using declarative IaC (${iac.signals.join(', ')}).`
    );
  }
  if (observability.score >= 5) {
    bullets.push(
      `Implemented service reliability and observability controls (${observability.signals.join(', ')}).`
    );
  }
  if (hygiene.score >= 12) {
    bullets.push(
      `Maintained engineering quality standards with automated testing, linting, and secret-safe repository hygiene.`
    );
  }

  return bullets;
}

/**
 * Scans a repository directory and returns a structured readiness and role-fit report.
 * @param {string} targetDir
 */
function scanRepository(targetDir) {
  const resolvedDir = path.resolve(targetDir);
  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    throw new Error(`Target path is not a valid directory: ${resolvedDir}`);
  }

  const files = walkRepo(resolvedDir);
  const ctx = {
    rootDir: resolvedDir,
    files,
    read: (relPath) => readFileSafe(resolvedDir, relPath)
  };

  const pillars = [
    detectCicd(ctx),
    detectDocker(ctx),
    detectIac(ctx),
    detectObservability(ctx),
    detectHygiene(ctx)
  ];

  const pillarsById = Object.fromEntries(pillars.map((p) => [p.id, p]));
  const totalScore = pillars.reduce((sum, p) => sum + p.score, 0);
  const maxScore = pillars.reduce((sum, p) => sum + p.maxScore, 0);
  const rating = getRatingLabel(totalScore);
  const roleFit = computeRoleFit(pillarsById);
  const signals = pillars.flatMap((p) => p.signals);
  const recommendations = pillars
    .flatMap((p) => p.recommendations)
    .sort((a, b) => b.points - a.points);
  const resumeBullets = generateResumeBullets(pillarsById);

  return {
    target: resolvedDir,
    fileCount: files.length,
    totalScore,
    maxScore,
    rating,
    bestFitRole: roleFit[0],
    roleFit,
    pillars,
    signals,
    recommendations,
    resumeBullets
  };
}

module.exports = {
  scanRepository,
  getRatingLabel,
  computeRoleFit
};
