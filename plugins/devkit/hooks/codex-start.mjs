#!/usr/bin/env node
// Codex's start line (#119): a SessionStart hook for Codex only, telling a new
// Codex session its project, its own session id, the open release, the work
// on the board and how to title a session. It reads local git and the board
// only, never the network, and prints nothing outside a project on the toolkit
// or on any error. Claude Code has no start hook.
// Usage (hook JSON on stdin): node codex-start.mjs

import { homedir } from 'node:os';
import { join } from 'node:path';
import { isMain } from '../scripts/lib/main.mjs';
import { projectSettings } from '../scripts/lib/project.mjs';
import { run } from '../scripts/lib/run.mjs';
import { readWork } from '../scripts/lib/work.mjs';

/** Whether a ref exists in a checkout. */
function hasRef(cwd, ref) {
  try {
    run('git', ['rev-parse', '--verify', '--quiet', ref], { cwd });
    return true;
  } catch {
    return false;
  }
}

/** `develop, N commits not on main yet`, or null when develop holds nothing main lacks. Local refs only. */
export function openRelease(cwd, { main, develop }) {
  const [onMain, onDevelop] = [`refs/remotes/origin/${main}`, `refs/remotes/origin/${develop}`];
  if (!develop || !hasRef(cwd, onMain) || !hasRef(cwd, onDevelop)) return null;
  const n = Number(run('git', ['rev-list', '--count', `${onMain}..${onDevelop}`], { cwd }));
  return n > 0 ? `${develop}, ${n} commit${n === 1 ? '' : 's'} not on ${main} yet` : null;
}

/**
 * The start line for a Codex session in `cwd`, or '' where there is none to give.
 * @param {string} cwd
 * @param {string} data  the toolkit's data folder, where the board is
 * @param {string} sessionId  Codex's own id, as the hook gives it
 * @returns {string}
 */
export function startLine(cwd, data, sessionId) {
  let top;
  let settings;
  try {
    top = run('git', ['rev-parse', '--show-toplevel'], { cwd });
    ({ settings } = projectSettings(top));
  } catch {
    return '';
  }
  let work = [];
  try {
    work = readWork(data, settings.repo);
  } catch {
    // no board: none in flight
  }
  const id = sessionId && !sessionId.startsWith('codex-') ? `codex-${sessionId}` : sessionId;
  const release = openRelease(top, { main: settings.branches.main, develop: settings.branches.develop });
  const pieces = work.map((e) => `${e.branch}${e.issues?.length ? ` (${e.issues.map((n) => `#${n}`).join(', ')})` : ''}`);
  return [
    `${settings.project} (${settings.acronym}) uses the NSB toolkit: read the toolkit's section of AGENTS.md.`,
    ...(id ? [`Your session id: ${id}.`] : []),
    `Open release: ${release ?? 'none'}.`,
    `Work in flight: ${pieces.length ? pieces.join(', ') : 'none'}.`,
    `Title a session \`${settings.acronym} #<issue> · <few words>\`.`,
  ].join('\n') + '\n';
}

async function main() {
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) text += chunk;
  const input = JSON.parse(text || '{}');
  if (input === null || typeof input !== 'object') return;
  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  const data = process.env.DEVKIT_DATA || join(homedir(), '.claude', 'plugins', 'data', 'devkit-nsb');
  process.stdout.write(startLine(cwd, data, String(input.session_id ?? '')));
}

if (isMain(import.meta.url)) {
  main().catch(() => {
    process.exitCode = 0;
  });
}
