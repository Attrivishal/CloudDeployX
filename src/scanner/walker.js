const fs = require('fs');
const path = require('path');

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.devbox',
  'dist',
  'build',
  'coverage',
  '.next',
  '__pycache__',
  '.venv',
  'venv'
]);

/**
 * Recursively collects relative file paths inside rootDir, skipping build/vendor directories.
 * @param {string} rootDir
 * @returns {string[]}
 */
function walkRepo(rootDir) {
  const files = [];

  function visit(currentDir, relPrefix) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          const nextPrefix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
          visit(path.join(currentDir, entry.name), nextPrefix);
        }
      } else if (entry.isFile()) {
        const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        files.push(relPath);
      }
    }
  }

  visit(rootDir, '');
  return files.sort();
}

/**
 * Safely reads a UTF-8 text file up to maxBytes; returns null if missing or too large.
 * @param {string} rootDir
 * @param {string} relPath
 * @param {number} maxBytes
 * @returns {string|null}
 */
function readFileSafe(rootDir, relPath, maxBytes = 256 * 1024) {
  try {
    const fullPath = path.join(rootDir, relPath);
    const stat = fs.statSync(fullPath);
    if (!stat.isFile() || stat.size > maxBytes) {
      return null;
    }
    return fs.readFileSync(fullPath, 'utf8');
  } catch {
    return null;
  }
}

module.exports = {
  walkRepo,
  readFileSafe
};
