import { execFileSync } from 'node:child_process';

export interface ValidatorRunResult {
  tool: string;
  available: boolean;
  version: string | null;
  status: 'passed' | 'failed' | 'not_run';
  summary: string;
  rawOutput: string;
}

const SAFE_ENV = {
  PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin:/opt/homebrew/bin',
  HOME: process.env.TMPDIR || '/tmp',
  NO_COLOR: '1'
};

function probeTool(command: string, versionArgs: string[]): { available: boolean; version: string | null } {
  try {
    const out = execFileSync(command, versionArgs, {
      encoding: 'utf8',
      timeout: 5000,
      env: SAFE_ENV,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const firstLine = (out || '').split(/\r?\n/)[0]?.trim() || null;
    return { available: true, version: firstLine };
  } catch {
    return { available: false, version: null };
  }
}

function runSafeCommand(
  tool: string,
  command: string,
  args: string[],
  cwd: string,
  versionArgs = ['--version'],
  timeoutMs = 15000
): ValidatorRunResult {
  const probe = probeTool(command, versionArgs);
  if (!probe.available) {
    return {
      tool,
      available: false,
      version: null,
      status: 'not_run',
      summary: `${tool} is not installed in this environment (validation skipped).`,
      rawOutput: ''
    };
  }

  try {
    const out = execFileSync(command, args, {
      cwd,
      encoding: 'utf8',
      timeout: timeoutMs,
      env: SAFE_ENV,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    return {
      tool,
      available: true,
      version: probe.version,
      status: 'passed',
      summary: `${tool} check passed.`,
      rawOutput: (out || '').slice(0, 4000)
    };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; message?: string };
    const output = [e.stdout, e.stderr, e.message].filter(Boolean).join('\n').slice(0, 4000);
    return {
      tool,
      available: true,
      version: probe.version,
      status: 'failed',
      summary: `${tool} reported issues.`,
      rawOutput: output
    };
  }
}

export function runTerraformFmtCheck(dir: string): ValidatorRunResult {
  // Never executes terraform apply or touches remote cloud state.
  return runSafeCommand('terraform-fmt', 'terraform', ['fmt', '-check', '-recursive'], dir, ['version']);
}

export function runHadolint(dockerfilePath: string, cwd: string): ValidatorRunResult {
  return runSafeCommand('hadolint', 'hadolint', [dockerfilePath], cwd, ['--version']);
}

export function runActionlint(workflowPath: string, cwd: string): ValidatorRunResult {
  return runSafeCommand('actionlint', 'actionlint', [workflowPath], cwd, ['-version']);
}

export function runTrivyConfig(dir: string): ValidatorRunResult {
  return runSafeCommand(
    'trivy-config',
    'trivy',
    ['config', '--quiet', '--severity', 'HIGH,CRITICAL', '--exit-code', '1', '--no-progress', '.'],
    dir,
    ['--version'],
    25000
  );
}

export function runGitleaks(dir: string): ValidatorRunResult {
  return runSafeCommand(
    'gitleaks',
    'gitleaks',
    ['detect', '--source', '.', '--no-git', '--redact', '--no-banner'],
    dir,
    ['version'],
    20000
  );
}
