import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The path with links and 8.3 short names expanded; the plain resolved path if that fails. */
function realPath(path) {
  try {
    return realpathSync.native(path);
  } catch {
    return resolve(path);
  }
}

const samePath = (a, b) =>
  process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;

/**
 * Whether the module at `importMetaUrl` is the script Node was asked to run,
 * rather than one imported by it. Pass the module's own `import.meta.url`.
 * Both sides are compared as real paths, so a link, a short name or a
 * different letter case on Windows still counts as the same script.
 * @param {string} importMetaUrl
 * @returns {boolean}
 */
export function isMain(importMetaUrl) {
  if (!process.argv[1]) return false;
  return samePath(realPath(process.argv[1]), realPath(fileURLToPath(importMetaUrl)));
}
