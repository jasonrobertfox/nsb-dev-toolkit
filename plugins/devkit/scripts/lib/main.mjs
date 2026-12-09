import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const samePath = (a, b) =>
  process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;

/**
 * Whether the module at `importMetaUrl` is the script Node was asked to run,
 * rather than one imported by it. Pass the module's own `import.meta.url`.
 * @param {string} importMetaUrl
 * @returns {boolean}
 */
export function isMain(importMetaUrl) {
  return Boolean(process.argv[1]) && samePath(resolve(process.argv[1]), fileURLToPath(importMetaUrl));
}
