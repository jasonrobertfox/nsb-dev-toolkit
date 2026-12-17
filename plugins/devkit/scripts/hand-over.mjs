#!/usr/bin/env node
// A work session's hand-over in one command: rebase the branch on the base it
// was cut from (the board's: origin's develop, origin's main for a patch, or
// the piece it builds on), refuse a commit without its own `Reports: #n` line
// or with GitHub's closing words, run the session's own tests once, push the
// branch, mark it handed over on the board, set its issues back to
// `building`, and print the facts of the note to the Architect (the
// release manager in a project that has not moved). It
// stops, having pushed nothing, at the first thing that is not right.
// Usage: node hand-over.mjs --test "<command>" [--test …] [--base <branch>] [--dry-run] --cwd <worktree> --data <dir>
//        (--test none for a change no test covers)

import { spawnSync } from 'node:child_process';
import { setStatus } from './labels.mjs';
import { baseName } from './lib/base.mjs';
import { isMain } from './lib/main.mjs';
import { projectSettings } from './lib/project.mjs';
import { readArchitect, readRole } from './lib/role.mjs';
import { run } from './lib/run.mjs';
import { readWork, setState } from './lib/work.mjs';
import { reportedIssues } from './release-notes.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */

/** GitHub's words that close an issue when the commit reaches the default branch. */
const CLOSING = /\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\b:?\s+#\d+/i;

/** Whether a commit message uses one of GitHub's closing words on an issue. */
export function closingWords(message) {
  return CLOSING.test(message);
}

/** A piece's own scratch folder, superpowers' progress, kept until the sweep: never work to commit (as in cleanup.mjs). */
const SCRATCH = /^\?\? "?\.superpowers\//;

/** Run one test command in `cwd` through the shell, its output shown. */
function shellTest(command, cwd) {
  const child = spawnSync(command, { cwd, shell: true, stdio: 'inherit', windowsHide: true });
  return { ok: child.status === 0 };
}

/**
 * Hand a work session's branch over. Throws, having pushed nothing, with a
 * message that says what to do, when anything is not right.
 * @param {string} projectDir the piece's worktree
 * @param {string} dataDir
 * @param {{ tests: string[], base?: string, dryRun?: boolean, exec?: Exec,
 *   runTest?: (command: string, cwd: string) => { ok: boolean } }} opts
 *   `tests` are the commands for the tests of what the session touched, each run once; `['none']` runs none.
 * @returns {{ branch: string, base: string, patch: boolean, kind: string, issues: number[],
 *   commits: { sha: string, subject: string }[], design: string[], plan: string[], tests: string[],
 *   level: string, split: boolean, manager: string | null, architect: string | null, jobs: { agent: string, task: string, result: string | null, log: string | null,
 *   ref: string | null }[], problems: string[] }}
 *   `jobs` are every job the board has for the branch, ended or running: work handed to another agent, such as Codex.
 */
export function handOver(projectDir, dataDir, { tests = [], base, dryRun = false, exec = run, runTest = shellTest }) {
  const git = (...args) => exec('git', args, { cwd: projectDir });
  const top = git('rev-parse', '--show-toplevel');
  const { repo, level, branches, roles } = projectSettings(top, exec).settings;
  const split = roles === 'split';
  let branch;
  try {
    branch = git('symbolic-ref', '--quiet', '--short', 'HEAD');
  } catch {
    throw new Error('this checkout is on no branch: hand over from the piece\'s own branch');
  }
  if ([branches.main, branches.develop, branches.production].includes(branch)) {
    throw new Error(`this is ${branch}: a hand-over is made from the piece's own branch, in its worktree`);
  }
  const toRun = tests.filter((t) => t && t !== 'none');
  if (!tests.length) throw new Error('name the tests for what you touched with --test "<command>" (or --test none when no test covers the change)');
  const uncommitted = git('status', '--porcelain').split(/\r?\n/).filter((line) => line && !SCRATCH.test(line));
  if (uncommitted.length) throw new Error('there are uncommitted changes: commit everything first, each commit ending with its own Reports: #n line');

  const entry = readWork(dataDir, repo).find((e) => e.branch === branch) ?? null;
  let onto = base ?? entry?.base ?? baseName(branches);
  const patch = Boolean(branches.develop) && onto === branches.main;
  const kind = branch.split('/')[0];
  const facts = { branch, base: onto, patch, kind, level, split, tests: toRun, problems: [] };
  const manager = level === 'managed' && !split ? (readRole(dataDir, repo)?.title ?? null) : null;
  // In a moved project a builder's note goes to the Architect, whoever holds the release role.
  const architect = split ? (readArchitect(dataDir, repo)?.title ?? null) : null;
  const jobs = (entry?.jobs ?? []).map(({ agent, task, result, log, ref }) => ({ agent, task, result, log, ref }));

  if (dryRun) {
    return { ...facts, issues: entry?.issues ?? [], commits: [], design: [], plan: [], manager, architect, jobs };
  }

  git('fetch', '-q', 'origin');
  try {
    git('rev-parse', '--verify', '--quiet', `refs/remotes/origin/${onto}^{commit}`);
  } catch {
    // The piece this one was built on is finished and its branch swept: its work is on the project's base now.
    if (base || onto === baseName(branches) || patch) throw new Error(`origin has no ${onto} to rebase on: nothing was pushed`);
    onto = baseName(branches);
    facts.base = onto;
  }
  try {
    git('rebase', '-q', `origin/${onto}`);
  } catch (err) {
    let files = '';
    try {
      files = git('diff', '--name-only', '--diff-filter=U');
    } catch {
      // no list of files
    }
    try {
      git('rebase', '--abort');
    } catch {
      // nothing to abort
    }
    const named = files ? ` in ${files.split(/\r?\n/).join(', ')}` : '';
    throw new Error(`the rebase on origin/${onto} stopped on a conflict${named}; it is undone and nothing was pushed: `
      + `resolve it with a rebase of your own if the conflict is plainly yours, else tell Jason (${err.message.split('\n')[0]})`);
  }

  const range = `origin/${onto}..HEAD`;
  const log = git('log', '--reverse', '--format=%h%x1f%s%x1f%B%x1e', range);
  const commits = log.split('\x1e').map((c) => c.trim()).filter(Boolean).map((c) => {
    const [sha, subject, body] = c.split('\x1f');
    return { sha, subject, body: body ?? '' };
  });
  if (!commits.length) throw new Error(`the branch has no commits on top of origin/${onto}: nothing to hand over`);
  const bad = commits.flatMap((c) => {
    const why = [];
    if (!reportedIssues(c.body).length) why.push('it has no line of its own Reports: #n');
    if (closingWords(c.body)) why.push("it uses one of GitHub's closing words");
    return why.length ? [`${c.sha} "${c.subject}": ${why.join(', and ')}`] : [];
  });
  if (bad.length) {
    throw new Error(`nothing was pushed: fix these commits (git commit --amend for the last, a rebase for older ones), then run this again:\n  ${bad.join('\n  ')}`);
  }

  for (const command of toRun) {
    if (!runTest(command, top).ok) throw new Error(`the tests failed (${command}): nothing was pushed. Fix them, commit, and run this again`);
  }

  let pushed = false;
  try {
    pushed = Boolean(git('ls-remote', '--heads', 'origin', `refs/heads/${branch}`));
  } catch {
    // origin cannot say: a plain push
  }
  git('push', '-q', ...(pushed ? ['--force-with-lease'] : []), '-u', 'origin', branch);

  try {
    setState(dataDir, repo, branch, 'handed-over');
  } catch (err) {
    facts.problems.push(`could not mark ${branch} handed over on the board: ${err.message}`);
  }
  const issues = [...new Set([...(entry?.issues ?? []), ...commits.flatMap((c) => reportedIssues(c.body))])].sort((a, b) => a - b);
  for (const n of issues) {
    try {
      setStatus(repo, n, 'building', exec);
    } catch (err) {
      facts.problems.push(`could not set #${n} to building: ${err.message}`);
    }
  }
  const added = (folder) => {
    const out = git('diff', '--name-only', '--diff-filter=A', range, '--', folder);
    return out ? out.split(/\r?\n/) : [];
  };
  return {
    ...facts,
    issues,
    commits: commits.map(({ sha, subject }) => ({ sha, subject })),
    design: added('docs/superpowers/specs'),
    plan: added('docs/superpowers/plans'),
    manager,
    architect,
    jobs,
  };
}

/**
 * Who the note goes to, as the line that says so: the Architect in a moved
 * project, else the release manager.
 * @param {{ split?: boolean, architect?: string | null, manager?: string | null }} done
 * @returns {string}
 */
export function sendTo(done) {
  const who = done.split
    ? (done.architect ? `the Architect, "${done.architect}"` : 'the Architect (none is recorded: role.mjs show names it once it is)')
    : (done.manager ?? 'the release manager (no session holds the role: ask Jason which one does)');
  return `Send this note to ${who}, with what each issue does and anything you found and did not finish, with why:`;
}

/** One job as the note's line: `codex: task 3, ok, log <file>, ref <id>`. */
const jobLine = (job) => [`${job.agent}: ${job.task}`, job.result ?? 'running', job.log && `log ${job.log}`, job.ref && `ref ${job.ref}`]
  .filter(Boolean).join(', ');

/**
 * The note's facts, as lines.
 * @param {ReturnType<typeof handOver>} done
 * @returns {string[]}
 */
export function noteLines(done) {
  const kind = done.patch ? 'a patch' : { feat: 'a feature', fix: 'a fix', chore: 'a chore' }[done.kind] ?? done.kind;
  const lines = [
    `Branch: ${done.branch}, rebased on origin/${done.base}${done.patch ? ' (a patch: it ships from main)' : ''}`,
    `Issues: ${done.issues.map((n) => `#${n}`).join(', ') || 'none'} (${kind})`,
    'Commits:',
    ...done.commits.map((c) => `  ${c.sha} ${c.subject}`),
    `Design: ${done.design.join(', ') || 'none on the branch'}`,
    `Plan: ${done.plan.join(', ') || 'none on the branch'}`,
    `Tests run: ${done.tests.join('; ') || 'none'}`,
    ...(done.jobs?.length ? ['Jobs:', ...done.jobs.map((job) => `  ${jobLine(job)}`)] : ['Jobs: none']),
  ];
  return lines;
}

function parse(argv) {
  const flags = { test: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') flags.dryRun = true;
    else if (['--test', '--base', '--cwd', '--data'].includes(arg)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${arg} needs a value`);
      if (arg === '--test') flags.test.push(v);
      else flags[arg.slice(2)] = v;
      i += 1;
    } else throw new Error(`"${arg}" is not an option`);
  }
  if (!flags.data) throw new Error("--data needs the plugin's data folder");
  return flags;
}

function main(argv) {
  const flags = parse(argv);
  const done = handOver(flags.cwd ?? process.cwd(), flags.data, { tests: flags.test, base: flags.base, dryRun: flags.dryRun });
  if (flags.dryRun) {
    console.log(`Would rebase ${done.branch} on origin/${done.base}${done.patch ? ' (a patch)' : ''}, check its commits, run ${done.tests.join('; ') || 'no tests'}, push it and mark it handed over.`);
    return;
  }
  console.log(`${done.branch} is handed over.`);
  if (done.level === 'managed') {
    console.log(sendTo(done));
  } else {
    console.log('A basics project: this session ships it, on Jason\'s yes. The facts:');
  }
  for (const line of noteLines(done)) console.log(`  ${line}`);
  for (const problem of done.problems) console.error(problem);
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
