// Output formatters for Terminal (human-readable), Markdown (PRs/READMEs), and JSON (CI/API).
const styles = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  white: '\x1b[37m'
};

function scoreColor(percent) {
  if (percent >= 80) return styles.green;
  if (percent >= 60) return styles.cyan;
  if (percent >= 40) return styles.yellow;
  return styles.red;
}

function formatTerminal(report) {
  const lines = [];
  lines.push('');
  lines.push(`${styles.bold}${styles.cyan}▸ CloudDeployX Repo Readiness & Role-Fit Scanner${styles.reset}`);
  lines.push(`${styles.dim}${'─'.repeat(64)}${styles.reset}`);
  lines.push(`  Target: ${styles.white}${report.target}${styles.reset} (${report.fileCount} files scanned)`);
  if (report.detectedStack && report.detectedStack.length > 0) {
    lines.push(`  Stack:  ${styles.dim}${report.detectedStack.join(', ')}${styles.reset}`);
  }
  lines.push('');

  for (const pillar of report.pillars) {
    const pct = pillar.maxScore > 0 ? Math.round((pillar.score / pillar.maxScore) * 100) : 0;
    const dots = '.'.repeat(Math.max(2, 42 - pillar.label.length));
    const color = scoreColor(pct);
    const scoreText = `${String(pillar.score).padStart(2)}/${pillar.maxScore}`;
    lines.push(`  ${pillar.label} ${styles.dim}${dots}${styles.reset} ${color}${scoreText}${styles.reset}`);
  }

  const overallColor = scoreColor(report.totalScore);
  lines.push('');
  lines.push(`${styles.dim}${'═'.repeat(64)}${styles.reset}`);
  lines.push(
    `  ${styles.bold}Overall Readiness:${styles.reset} ${overallColor}${report.totalScore}/${report.maxScore} [${report.rating}]${styles.reset}`
  );
  const roleText = report.bestFitRole.ready
    ? `${styles.green}${report.bestFitRole.role} (${report.bestFitRole.score}%)${styles.reset}`
    : `${styles.yellow}${report.bestFitRole.role}${styles.reset}`;
  lines.push(
    `  ${styles.bold}Role Alignment:${styles.reset}    ${roleText}`
  );
  if (report.bestFitRole.reason) {
    lines.push(`  ${styles.dim}${report.bestFitRole.reason}${styles.reset}`);
  }
  lines.push(`${styles.dim}${'═'.repeat(64)}${styles.reset}`);

  lines.push('');
  lines.push(`  ${styles.bold}Role Signal Alignment (Static Files Only):${styles.reset}`);
  for (const item of report.roleFit) {
    const dots = '.'.repeat(Math.max(2, 34 - item.role.length));
    lines.push(`    ${item.role} ${styles.dim}${dots}${styles.reset} ${scoreColor(item.score)}${item.score}%${styles.reset}`);
  }

  if (report.signals.length > 0) {
    lines.push('');
    lines.push(`  ${styles.bold}Detected Strengths:${styles.reset}`);
    for (const signal of report.signals) {
      lines.push(`    ${styles.green}+${styles.reset} ${signal}`);
    }
  }

  if (report.recommendations.length > 0) {
    lines.push('');
    lines.push(`  ${styles.bold}Top Recommendations:${styles.reset}`);
    for (const rec of report.recommendations.slice(0, 6)) {
      lines.push(`    ${styles.yellow}[+${rec.points} pts]${styles.reset} ${rec.message}`);
    }
  }

  if (report.resumeBullets.length > 0) {
    lines.push('');
    lines.push(`  ${styles.bold}Suggested Resume Bullets:${styles.reset}`);
    for (const bullet of report.resumeBullets) {
      lines.push(`    - ${bullet}`);
    }
  }

  if (report.interviewQuestions && report.interviewQuestions.length > 0) {
    lines.push('');
    lines.push(`  ${styles.bold}Interview Prep Questions for This Repo:${styles.reset}`);
    for (const q of report.interviewQuestions) {
      lines.push(`    ${styles.cyan}[${q.topic}]${styles.reset} ${q.question}`);
    }
  }

  if (report.realityCheck) {
    lines.push('');
    lines.push(`  ${styles.yellow}${report.realityCheck}${styles.reset}`);
  }

  lines.push('');
  return lines.join('\n');
}

function formatMarkdown(report) {
  const lines = [];
  lines.push('# CloudDeployX Repo Readiness Report');
  lines.push('');
  lines.push(`- **Target:** \`${report.target}\` (${report.fileCount} files scanned)`);
  if (report.detectedStack && report.detectedStack.length > 0) {
    lines.push(`- **Detected Stack:** ${report.detectedStack.join(', ')}`);
  }
  lines.push(`- **Overall Score:** **${report.totalScore}/${report.maxScore}** (\`${report.rating}\`)`);
  const mdRole = report.bestFitRole.ready
    ? `**${report.bestFitRole.role}** (${report.bestFitRole.score}%)`
    : `**${report.bestFitRole.role}** — ${report.bestFitRole.reason}`;
  lines.push(`- **Primary Role Alignment:** ${mdRole}`);
  if (report.realityCheck) {
    lines.push(`> ${report.realityCheck}`);
  }
  lines.push('');
  lines.push('## Pillar Breakdown');
  lines.push('');
  lines.push('| Pillar | Score |');
  lines.push('|---|---:|');
  for (const pillar of report.pillars) {
    lines.push(`| ${pillar.label} | ${pillar.score}/${pillar.maxScore} |`);
  }

  lines.push('');
  lines.push('## Role Signal Alignment (Static Files Only)');
  lines.push('');
  lines.push('| Role | Fit |');
  lines.push('|---|---:|');
  for (const item of report.roleFit) {
    lines.push(`| ${item.role} | ${item.score}% |`);
  }

  if (report.recommendations.length > 0) {
    lines.push('');
    lines.push('## Top Recommendations');
    lines.push('');
    for (const rec of report.recommendations.slice(0, 6)) {
      lines.push(`- **[+${rec.points} pts]** (${rec.pillar}) ${rec.message}`);
    }
  }

  if (report.resumeBullets.length > 0) {
    lines.push('');
    lines.push('## Suggested Resume Bullets');
    lines.push('');
    for (const bullet of report.resumeBullets) {
      lines.push(`- ${bullet}`);
    }
  }

  if (report.interviewQuestions && report.interviewQuestions.length > 0) {
    lines.push('');
    lines.push('## Interview Prep Questions');
    lines.push('');
    for (const q of report.interviewQuestions) {
      lines.push(`- **[${q.topic}]** ${q.question}`);
    }
  }

  if (report.realityCheck) {
    lines.push('');
    lines.push(`  ${styles.yellow}${report.realityCheck}${styles.reset}`);
  }

  lines.push('');
  return lines.join('\n');
}

function formatJson(report) {
  return JSON.stringify(report, null, 2);
}

function formatCompareTerminal(comparison) {
  const { repoA, repoB, pillarDiffs, overallDelta, winner } = comparison;
  const lines = [];
  lines.push('');
  lines.push(`${styles.bold}${styles.cyan}▸ CloudDeployX Repository Comparison${styles.reset}`);
  lines.push(`${styles.dim}${'─'.repeat(68)}${styles.reset}`);
  lines.push(`  Repo A: ${styles.white}${repoA.target}${styles.reset} (${repoA.totalScore}/100)`);
  lines.push(`  Repo B: ${styles.white}${repoB.target}${styles.reset} (${repoB.totalScore}/100)`);
  lines.push('');

  for (const diff of pillarDiffs) {
    const dots = '.'.repeat(Math.max(2, 34 - diff.label.length));
    const sign = diff.delta > 0 ? `+${diff.delta}` : String(diff.delta);
    const deltaColor = diff.delta > 0 ? styles.green : diff.delta < 0 ? styles.red : styles.dim;
    lines.push(
      `  ${diff.label} ${styles.dim}${dots}${styles.reset} A: ${String(diff.scoreA).padStart(2)}/${diff.maxScore}  B: ${String(diff.scoreB).padStart(2)}/${diff.maxScore}  (${deltaColor}${sign}${styles.reset})`
    );
  }

  const overallSign = overallDelta > 0 ? `+${overallDelta}` : String(overallDelta);
  lines.push('');
  lines.push(`${styles.dim}${'═'.repeat(68)}${styles.reset}`);
  lines.push(`  ${styles.bold}Overall Delta (B - A):${styles.reset} ${overallSign} pts`);
  lines.push(`  ${styles.bold}Stronger Signals:${styles.reset}      ${winner === 'tie' ? 'Tie' : winner}`);
  lines.push(`${styles.dim}${'═'.repeat(68)}${styles.reset}`);
  lines.push('');
  return lines.join('\n');
}

module.exports = {
  formatTerminal,
  formatMarkdown,
  formatJson,
  formatCompareTerminal
};
