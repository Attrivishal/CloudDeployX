import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const GITHUB_HTTPS_RE = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(\.git)?\/?$/i;
const GITHUB_SLUG_RE = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;

export interface ParsedGithubRepo {
  owner: string;
  repo: string;
  cloneUrl: string;
  htmlUrl: string;
}

/**
 * Strictly allowlists public GitHub HTTPS URLs or owner/repo slugs to prevent SSRF.
 */
export function parseGithubRepoUrl(input: string): ParsedGithubRepo {
  const trimmed = input.trim();
  const slugMatch = trimmed.match(GITHUB_SLUG_RE);
  if (slugMatch) {
    const [, owner, repo] = slugMatch;
    return {
      owner,
      repo,
      cloneUrl: `https://github.com/${owner}/${repo}.git`,
      htmlUrl: `https://github.com/${owner}/${repo}`
    };
  }

  const urlMatch = trimmed.match(GITHUB_HTTPS_RE);
  if (urlMatch) {
    const [, owner, repo] = urlMatch;
    return {
      owner,
      repo,
      cloneUrl: `https://github.com/${owner}/${repo}.git`,
      htmlUrl: `https://github.com/${owner}/${repo}`
    };
  }

  throw new Error('Only GitHub HTTPS URLs (https://github.com/owner/repo) or owner/repo slugs are allowed.');
}

export function cloneGithubRepoShallow(
  parsed: ParsedGithubRepo,
  timeoutMs = 30000
): { tmpDir: string; cleanup: () => void } {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'roleready-repo-'));
  try {
    execFileSync(
      'git',
      ['clone', '--depth', '1', '--single-branch', '--quiet', '--', parsed.cloneUrl, tmpDir],
      {
        stdio: 'pipe',
        timeout: timeoutMs,
        env: {
          PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin:/opt/homebrew/bin',
          GIT_TERMINAL_PROMPT: '0'
        }
      }
    );
  } catch (err) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  }

  return {
    tmpDir,
    cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true })
  };
}

export interface GithubRepoMetadata {
  owner: string;
  repo: string;
  defaultBranch: string;
  isPrivate: boolean;
  description: string | null;
  primaryLanguage: string | null;
  stars: number;
}

export async function fetchGithubRepoMetadata(
  parsed: ParsedGithubRepo,
  accessToken?: string
): Promise<GithubRepoMetadata> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RoleReady-Technical-Analyzer'
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, { headers });
  if (res.status === 403 || res.status === 429) {
    throw new Error('GitHub API rate limit exceeded. Provide a token or retry later.');
  }
  if (!res.ok) {
    throw new Error(`GitHub API error (${res.status}) fetching ${parsed.owner}/${parsed.repo}.`);
  }
  const data = (await res.json()) as {
    default_branch: string;
    private: boolean;
    description: string | null;
    language: string | null;
    stargazers_count: number;
  };
  return {
    owner: parsed.owner,
    repo: parsed.repo,
    defaultBranch: data.default_branch,
    isPrivate: Boolean(data.private),
    description: data.description,
    primaryLanguage: data.language,
    stars: data.stargazers_count || 0
  };
}
