#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { scanRepository } = require('./scoring');
const { formatTerminal, formatMarkdown, formatJson, formatCompareTerminal } = require('./reporter');

// CLI entry point for CloudDeployX Repo Readiness Scanner.
// Supports local directories, GitHub URLs, and owner/repo slugs without manual cloning.
const GITHUB_HTTPS_RE = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(\.git)?\/?$/i;
const GITHUB_SLUG_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function isRemoteTarget(target) {
  // Strictly allowlist public GitHub HTTPS URLs or owner/repo slugs to prevent SSRF.
  if (GITHUB_HTTPS_RE.test(target)) {
    return true;
  }
  if (/^(https?:\/\/|git@|ssh:\/\/|file:\/\/)/i.test(target)) {
    return false;
  }
  if (fs.existsSync(target)) {
    return false;
  }
  return GITHUB_SLUG_RE.test(target);
}

function normalizeRemoteUrl(target) {
  if (GITHUB_SLUG_RE.test(target)) {
    return `https://github.com/${target}.git`;
  }
  const match = target.match(GITHUB_HTTPS_RE);
  if (match) {
    return `https://github.com/${match[1]}/${match[2]}.git`;
  }
  throw new Error('Only public GitHub HTTPS URLs (https://github.com/owner/repo) or owner/repo slugs are allowed');
}

function parseArgs(argv) {
  let target = '.';
  let compareTarget = null;
  let format = 'terminal';
  let minScore = null;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--json') {
      format = 'json';
    } else if (arg === '--markdown' || arg === '--md') {
      format = 'markdown';
    } else if (arg === '--compare') {
      if (!argv[i + 1]) {
        throw new Error('--compare requires a target directory or GitHub repo');
      }
      compareTarget = argv[i + 1];
      i++;
    } else if (arg === '--min-score') {
      const next = Number(argv[i + 1]);
      if (Number.isNaN(next)) {
        throw new Error('--min-score requires a numeric value');
      }
      minScore = next;
      i++;
    } else if (!arg.startsWith('-')) {
      target = arg;
    }
  }

  return { target, compareTarget, format, minScore, help };
}

function printHelp() {
  console.log(`Usage: clouddeployx-scan [targetDir | githubUrl | owner/repo] [options]

Options:
  --compare <target>  Compare two repositories side-by-side
  --json              Output machine-readable JSON
  --markdown, --md    Output Markdown report
  --min-score <n>     Exit with code 1 if overall score is below <n>
  -h, --help          Show this help message`);
}

function runScan(target) {
  if (!isRemoteTarget(target)) {
    return scanRepository(target);
  }

  const repoUrl = normalizeRemoteUrl(target);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clouddeployx-remote-'));
  try {
    execFileSync('git', ['clone', '--depth', '1', '--quiet', '--', repoUrl, tmpDir], {
      stdio: 'pipe',
      timeout: 30000,
      env: {
        PATH: process.env.PATH,
        GIT_TERMINAL_PROMPT: '0'
      }
    });
    const report = scanRepository(tmpDir);
    report.target = repoUrl;
    return report;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function compareReports(reportA, reportB) {
  const pillarDiffs = reportA.pillars.map((pA, idx) => {
    const pB = reportB.pillars[idx];
    return {
      id: pA.id,
      label: pA.label,
      maxScore: pA.maxScore,
      scoreA: pA.score,
      scoreB: pB.score,
      delta: pB.score - pA.score
    };
  });

  const overallDelta = reportB.totalScore - reportA.totalScore;
  let winner = 'tie';
  if (overallDelta > 0) winner = reportB.target;
  else if (overallDelta < 0) winner = reportA.target;

  return {
    repoA: reportA,
    repoB: reportB,
    pillarDiffs,
    overallDelta,
    winner
  };
}

if (require.main === module) {
  try {
    const { target, compareTarget, format, minScore, help } = parseArgs(process.argv.slice(2));
    if (help) {
      printHelp();
      process.exit(0);
    }

    if (compareTarget) {
      const comparison = compareReports(runScan(target), runScan(compareTarget));
      if (format === 'json') {
        console.log(formatJson(comparison));
      } else {
        console.log(formatCompareTerminal(comparison));
      }
      process.exit(0);
    }

    const report = runScan(target);
    if (format === 'json') {
      console.log(formatJson(report));
    } else if (format === 'markdown') {
      console.log(formatMarkdown(report));
    } else {
      console.log(formatTerminal(report));
    }

    if (minScore !== null && report.totalScore < minScore) {
      process.exit(1);
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  parseArgs,
  isRemoteTarget,
  normalizeRemoteUrl,
  runScan,
  compareReports,
  scanRepository
};
