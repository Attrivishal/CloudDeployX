const fs = require('fs');
const path = require('path');
const { walkRepo, readFileSafe } = require('./walker');
const { detectCicd } = require('./detectors/cicd');
const { detectDocker } = require('./detectors/docker');
const { detectIac } = require('./detectors/iac');
const { detectObservability } = require('./detectors/observability');
const { detectHygiene } = require('./detectors/hygiene');

// Weighted role profiles: maps static repository signals to DevOps, Cloud, SRE, and DevSecOps alignment.
// Note: Static analysis reflects tooling structure, not live production experience.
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

function detectProjectStack(ctx) {
  const stack = [];
  if (ctx.files.includes('package.json')) stack.push('Node.js');
  if (ctx.files.some((f) => /^(requirements\.txt|pyproject\.toml|Pipfile)$/i.test(f))) stack.push('Python');
  if (ctx.files.includes('go.mod')) stack.push('Go');
  if (ctx.files.includes('Cargo.toml')) stack.push('Rust');
  if (ctx.files.some((f) => /^(pom\.xml|build\.gradle)$/i.test(f))) stack.push('Java');
  if (ctx.files.some((f) => /\.tf$/i.test(f))) stack.push('Terraform');
  if (ctx.files.some((f) => /(^|\/)Dockerfile/i.test(f))) stack.push('Docker');
  if (ctx.files.some((f) => /^\.github\/workflows\//i.test(f))) stack.push('GitHub Actions');
  if (stack.length === 0 && ctx.files.some((f) => /\.html?$/i.test(f))) stack.push('Static Web / HTML');
  return stack;
}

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
function determineBestFitRole(pillarsById, roleFit, detectedStack) {
  const { cicd, docker, iac } = pillarsById;
  const hasCoreInfra = cicd.score > 0 || docker.score > 0 || iac.score > 0;
  const top = roleFit[0];

  if (!hasCoreInfra || top.score < 35) {
    const stackText = detectedStack.length > 0 ? detectedStack.join(', ') : 'General code';
    return {
      role: 'Not Cloud/DevOps Ready Yet',
      score: top.score,
      ready: false,
      reason: `Detected ${stackText} project with no CI/CD, Docker, or IaC foundation yet.`
    };
  }

  return {
    role: top.role,
    score: top.score,
    ready: true,
    reason: `Strongest tooling alignment in ${top.role} based on files in this repo. Static checks only—real job readiness also requires live cloud deployment, debugging, and system design.`
  };
}

const REALITY_CHECK =
  'Reality Check: A high score reflects strong repository structure and tooling signals, not full job readiness. Real roles also test live cloud troubleshooting, IAM/networking, cost trade-offs, and production debugging.';

function personalizeRecommendations(recommendations, detectedStack) {
  const isNode = detectedStack.includes('Node.js');
  const isPython = detectedStack.includes('Python');
  const isGo = detectedStack.includes('Go');

  return recommendations.map((rec) => {
    if (rec.pillar === 'Docker' && rec.points === 5) {
      if (isNode) return { ...rec, message: 'Add a node:20-alpine Dockerfile with non-root USER node and npm ci --omit=dev' };
      if (isPython) return { ...rec, message: 'Add a python:3.12-slim Dockerfile with non-root USER and --no-cache-dir' };
      if (isGo) return { ...rec, message: 'Add a multi-stage golang:1.22 -> distroless Dockerfile for a minimal binary image' };
    }
    if (rec.pillar === 'CI/CD' && rec.points === 6) {
      if (isNode) return { ...rec, message: 'Add .github/workflows/ci.yml running npm ci, npm run lint, and npm test' };
      if (isPython) return { ...rec, message: 'Add .github/workflows/ci.yml running ruff/flake8 and pytest' };
      if (isGo) return { ...rec, message: 'Add .github/workflows/ci.yml running go vet and go test ./...' };
    }
    return rec;
  });
}

function generateInterviewQuestions(pillarsById, detectedStack) {
  const questions = [];
  const { cicd, docker, iac, observability, hygiene } = pillarsById;

  if (cicd.score >= 6) {
    questions.push({
      topic: 'CI/CD',
      question: 'How do you prevent supply-chain attacks and overly broad token access in your GitHub Actions workflows?'
    });
  }
  if (docker.score >= 5) {
    questions.push({
      topic: 'Docker',
      question: 'Why is running containers as a non-root USER with a pinned Alpine/distroless base image important in production?'
    });
  }
  if (iac.score >= 10 || detectedStack.includes('Terraform')) {
    questions.push({
      topic: 'Terraform / IaC',
      question: 'How do you manage remote Terraform state, state locking, and environment isolation between dev and prod?'
    });
  }
  if (observability.score >= 5) {
    questions.push({
      topic: 'Observability',
      question: 'What is the difference between a /health readiness probe and Prometheus /metrics, and how do you alert on failures?'
    });
  }
  if (hygiene.score >= 7) {
    questions.push({
      topic: 'Testing & Security',
      question: 'How do you ensure secrets are never leaked into git history and automated tests gate every pull request?'
    });
  }

  return questions;
}

function generateStarterTemplates(pillarsById, detectedStack) {
  const templates = [];
  const isPython = detectedStack.includes('Python');
  const isGo = detectedStack.includes('Go');

  if (pillarsById.docker.score === 0) {
    if (isPython) {
      templates.push({
        filename: 'Dockerfile',
        content: 'FROM python:3.12-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY . .\nRUN useradd -m appuser && chown -R appuser /app\nUSER appuser\nCMD ["python", "app.py"]'
      });
    } else if (isGo) {
      templates.push({
        filename: 'Dockerfile',
        content: 'FROM golang:1.22-alpine AS builder\nWORKDIR /src\nCOPY go.mod go.sum ./\nRUN go mod download\nCOPY . .\nRUN CGO_ENABLED=0 go build -o /app/server .\n\nFROM gcr.io/distroless/static-debian12:nonroot\nCOPY --from=builder /app/server /server\nUSER nonroot:nonroot\nENTRYPOINT ["/server"]'
      });
    } else {
      templates.push({
        filename: 'Dockerfile',
        content: 'FROM node:20-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY . .\nUSER node\nEXPOSE 3000\nCMD ["node", "index.js"]'
      });
    }
  }

  if (pillarsById.cicd.score === 0) {
    if (isPython) {
      templates.push({
        filename: '.github/workflows/ci.yml',
        content: 'name: CI\non: [push, pull_request]\npermissions:\n  contents: read\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-python@v5\n        with:\n          python-version: "3.12"\n          cache: pip\n      - run: pip install -r requirements.txt\n      - run: pytest'
      });
    } else if (isGo) {
      templates.push({
        filename: '.github/workflows/ci.yml',
        content: 'name: CI\non: [push, pull_request]\npermissions:\n  contents: read\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-go@v5\n        with:\n          go-version: "1.22"\n      - run: go test ./...'
      });
    } else {
      templates.push({
        filename: '.github/workflows/ci.yml',
        content: 'name: CI\non: [push, pull_request]\npermissions:\n  contents: read\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: "20"\n          cache: npm\n      - run: npm ci\n      - run: npm test'
      });
    }
  }

  return templates;
}

function generatePracticeRoadmap(pillarsById) {
  const roadmap = [];
  if (pillarsById.cicd.score < 20) {
    roadmap.push({
      skill: 'CI/CD & GitHub Actions',
      task: 'Practice workflow triggers, needs, matrix builds, and permissions: in exercises/github-actions/.'
    });
  }
  if (pillarsById.docker.score < 16) {
    roadmap.push({
      skill: 'Container Hardening',
      task: 'Build a non-root Alpine Dockerfile, add .dockerignore, and test locally with docker compose up --build.'
    });
  }
  if (pillarsById.iac.score < 15) {
    roadmap.push({
      skill: 'Terraform & IaC',
      task: 'Practice terraform init, fmt, validate, and plan with separate dev.tfvars and prod.tfvars.'
    });
  }
  if (pillarsById.observability.score < 10) {
    roadmap.push({
      skill: 'Observability & Reliability',
      task: 'Implement /health readiness probes and Prometheus /metrics counters, then test alert thresholds.'
    });
  }
  if (roadmap.length === 0) {
    roadmap.push({
      skill: 'Production Operations',
      task: 'Deploy to a live cloud environment and practice incident debugging, log tracing, and rollback drills.'
    });
  }
  return roadmap;
}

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

  const detectedStack = detectProjectStack(ctx);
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
  const bestFitRole = determineBestFitRole(pillarsById, roleFit, detectedStack);
  const signals = pillars.flatMap((p) => p.signals);
  const rawRecommendations = pillars
    .flatMap((p) => p.recommendations)
    .sort((a, b) => b.points - a.points);
  const recommendations = personalizeRecommendations(rawRecommendations, detectedStack);
  const resumeBullets = generateResumeBullets(pillarsById);
  const interviewQuestions = generateInterviewQuestions(pillarsById, detectedStack);
  const starterTemplates = generateStarterTemplates(pillarsById, detectedStack);
  const practiceRoadmap = generatePracticeRoadmap(pillarsById);

  return {
    target: resolvedDir,
    fileCount: files.length,
    detectedStack,
    totalScore,
    maxScore,
    rating,
    bestFitRole,
    roleFit,
    realityCheck: REALITY_CHECK,
    pillars,
    signals,
    recommendations,
    resumeBullets,
    interviewQuestions,
    starterTemplates,
    practiceRoadmap
  };
}

module.exports = {
  scanRepository,
  getRatingLabel,
  computeRoleFit
};
