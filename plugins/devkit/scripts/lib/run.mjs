import { execFileSync } from 'node:child_process';

/**
 * Run a command without a shell and return its trimmed standard output.
 * Throws an Error whose message holds the command and its standard error.
 * `env`, when given, is the command's whole environment.
 *
 * @typedef {(cmd: string, args: string[], opts?: { cwd?: string, env?: NodeJS.ProcessEnv }) => string} Exec
 * @type {Exec}
 */
export function run(cmd, args, opts = {}) {
  try {
    return execFileSync(cmd, args, {
      cwd: opts.cwd,
      ...(opts.env ? { env: opts.env } : {}),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }).trim();
  } catch (err) {
    const stderr = (err.stderr ?? '').toString().trim();
    throw new Error(`${cmd} ${args.join(' ')} failed: ${stderr || err.message}`);
  }
}
