import fs from 'node:fs';
import path from 'node:path';

export const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.devbox',
  '.terraform',
  'dist',
  'build',
  'coverage',
  '.next',
  '__pycache__',
  '.venv',
  'venv'
]);

export const MAX_FILE_BYTES = 256 * 1024;
export const MAX_FILES = 2000;

export interface RepoContext {
  rootDir: string;
  files: string[];
  read: (relPath: string) => string | null;
}

/**
 * Safely collects relative file paths inside rootDir while guarding against symlinks and traversal.
 */
export function walkRepository(rootDir: string): string[] {
  const resolvedRoot = path.resolve(rootDir);
  const files: string[] = [];

  function visit(currentDir: string, prefix: string): void {
    if (files.length >= MAX_FILES) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (files.length >= MAX_FILES) break;
      if (entry.isSymbolicLink()) continue; // Never follow symlinks out of repository root

      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.resolve(currentDir, entry.name);
      if (!full.startsWith(resolvedRoot + path.sep)) continue;

      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          visit(full, rel);
        }
      } else if (entry.isFile()) {
        files.push(rel);
      }
    }
  }

  visit(resolvedRoot, '');
  return files.sort();
}

export function createRepoContext(rootDir: string): RepoContext {
  const resolvedRoot = path.resolve(rootDir);
  const files = walkRepository(resolvedRoot);

  return {
    rootDir: resolvedRoot,
    files,
    read(relPath: string): string | null {
      const safe = path.resolve(resolvedRoot, relPath);
      if (!safe.startsWith(resolvedRoot + path.sep)) return null;
      try {
        const stat = fs.statSync(safe);
        if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return null;
        return fs.readFileSync(safe, 'utf8');
      } catch {
        return null;
      }
    }
  };
}
