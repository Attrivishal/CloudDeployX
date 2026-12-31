#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { scanRepository } = require('./scoring');
const { formatTerminal, formatMarkdown, formatJson } = require('./reporter');

// CLI entry point for CloudDeployX Repo Readiness Scanner.
// Supports local directories, GitHub URLs, and owner/repo slugs without manual cloning.
function isRemoteTarget(target) {
  // Explicit URLs are always remote; existing local paths take precedence over owner/repo slugs.
  if (/^(https?:\/\/|git@|ssh:\/\/)/i.test(target)) {
    return true;
  }
  if (fs.existsSync(target)) {
    return false;
  }
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(target);
}

function normalizeRemoteUrl(target) {
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(target)) {
    return `https://github.com/${target}.git`;
  }
  return target;
}

function parseArgs(argv) {
  let target = '.';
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

  return { target, format, minScore, help };
}

function printHelp() {
  console.log(`Usage: clouddeployx-scan [targetDir | githubUrl | owner/repo] [options]

Options:
  --json            Output machine-readable JSON
  --markdown, --md  Output Markdown report
  --min-score <n>   Exit with code 1 if overall score is below <n>
  -h, --help        Show this help message`);
}

function runScan(target) {
  if (!isRemoteTarget(target)) {
    return scanRepository(target);
  }

  const repoUrl = normalizeRemoteUrl(target);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clouddeployx-remote-'));
  try {
    execFileSync('git', ['clone', '--depth', '1', '--quiet', repoUrl, tmpDir], {
      stdio: 'pipe'
    });
    const report = scanRepository(tmpDir);
    report.target = repoUrl;
    return report;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try {
    const { target, format, minScore, help } = parseArgs(process.argv.slice(2));
    if (help) {
      printHelp();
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
  scanRepository
};
