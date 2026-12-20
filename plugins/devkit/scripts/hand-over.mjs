#!/usr/bin/env node
// A work session's hand-over in one command: bring the branch up to the base
// it was cut from (the board's: origin's develop, or origin's main for a
// patch) by a rebase while it has never been pushed, and
// once pushed by merging that base in, so nothing ever needs force; run the
// own-issue check (lib/own-issue.mjs) on its commits not yet pushed; run the session's own
// tests once, or with no --test the project's commands.related on the files
// the branch changed; push the branch; open its pull request against the project's
// develop (main for a patch, as a draft: ship.mjs --branch ships it), or keep the one already open; mark it
// handed over on the board; note in the pull request what the builder dropped
// as a matter of taste; once the pull request is open, file each follow-up
// Jason kept, said in words, as a plain issue (no milestone, no label) unless
// it lists it already, and list it there by number,
// set its issues to `to-look` (it waits on Jason's
// look and his merge: the "Merge it" button or his "merge it", and finish.mjs), and print the pull
// request and the facts. It stops, having pushed nothing, at the first thing
// that is not right before the push. A project with no develop is refused:
// refresh.mjs --pr makes it.
// Usage: node hand-over.mjs [--test "<command>" …] [--base <branch>] [--title "<title>"]
//        [--walkthrough <url>] [--dropped "<text>" …] [--follow-up "<text or #n>" …] [--dry-run] --cwd <worktree> --data <dir>
//        (--test none for a change no test covers; no --test runs commands.related;
//        --follow-up only for what Jason kept: a builder files nothing by itself)

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setStatus } from './labels.mjs';
import { baseName } from './lib/base.mjs';
import { isMain } from './lib/main.mjs';
import { answeredIssues, checkOwnIssues } from './lib/own-issue.mjs';
import { projectSettings } from './lib/project.mjs';
import { asToolkitPush } from './lib/protected-push.mjs';
import { run } from './lib/run.mjs';
import { readWork, setState } from './lib/work.mjs';
import { reportedIssues } from './release-notes.mjs';

export { closingWords } from './lib/own-issue.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */

/** A piece's own scratch folder, superpowers' progress, kept until the sweep: never work to commit (as in cleanup.mjs). */
const SCRATCH = /^\?\? "?\.superpowers\//;

/**
 * The lines of `git status --porcelain` in a checkout that are work not
 * committed, the piece's own .superpowers scratch folder left out.
 * @param {(...args: string[]) => string} git
 * @returns {string[]}
 */
export function uncommittedWork(git) {
  return git('status', '--porcelain').split(/\r?\n/).filter((line) => line && !SCRATCH.test(line));
}

/** The headings of a pull request body's two lists: the follow-ups Jason kept, and what the builder dropped as taste. */
const FOLLOW_UPS = '## Follow-ups';
const DROPPED = '## Dropped';

/**
 * A pull request's body: one `Reports: #n` line per issue, for a patch the
 * line saying how it ships, the walkthrough link when there is one, the
 * follow-ups Jason kept, one line each ("None." when there are none), and
 * what the builder dropped as a matter of taste, when there is any.
 * @param {{ issues: number[], walkthrough?: string | null, followUps?: string[], dropped?: string[], patch?: boolean }} input
 * @returns {string}
 */
export function pullRequestBody({ issues, walkthrough, followUps = [], dropped = [], patch = false }) {
  return [
    ...issues.map((n) => `Reports: #${n}`),
    '',
    ...(patch ? ["Ships with ship.mjs --branch on Jason's yes.", ''] : []),
    ...(walkthrough ? [`Walkthrough: ${walkthrough}`, ''] : []),
    FOLLOW_UPS,
    '',
    ...(followUps.length ? followUps.map((f) => `- ${f}`) : ['None.']),
    '',
    ...(dropped.length ? [DROPPED, '', ...dropped.map((d) => `- ${d}`), ''] : []),
  ].join('\n');
}

/**
 * What a pull request's body lists under `heading`, one per `- ` line.
 * @param {string | null | undefined} body
 * @param {string} heading
 * @returns {string[]}
 */
function listedUnder(body, heading) {
  const lines = String(body ?? '').replace(/\r\n/g, '\n').split('\n');
  const at = lines.findIndex((line) => line.trimEnd() === heading);
  if (at < 0) return [];
  const listed = [];
  for (const line of lines.slice(at + 1)) {
    if (/^#{1,2} /.test(line)) break;
    const item = /^- (.+)$/.exec(line.trim())?.[1];
    if (item) listed.push(item.trim());
  }
  return listed;
}

/**
 * The body with the section under `heading` listing `items`, the rest kept as it is.
 * @param {string} body
 * @param {string} heading
 * @param {string[]} items
 * @returns {string}
 */
function withListUnder(body, heading, items) {
  const lines = String(body ?? '').replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n');
  const section = [heading, '', ...(items.length ? items.map((f) => `- ${f}`) : ['None.'])];
  const at = lines.findIndex((line) => line.trimEnd() === heading);
  if (at < 0) return [...lines, '', ...section, ''].join('\n');
  const next = lines.findIndex((line, i) => i > at && /^#{1,2} /.test(line));
  const rest = next < 0 ? [] : ['', ...lines.slice(next)];
  return [...lines.slice(0, at), ...section, ...rest, ''].join('\n');
}

/** Run `fn` with the path of a file holding `body`, removed after. */
function withBodyFile(body, fn) {
  const folder = mkdtempSync(join(tmpdir(), 'devkit pull request '));
  try {
    const file = join(folder, 'body.md');
    writeFileSync(file, body);
    return fn(file);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/**
 * The branch's open pull request, kept as it is, or a new one against `base`.
 * @returns {{ number: number | null, url: string, opened: boolean, body: string }}
 */
function pullRequest({ repo, base, branch, title, body, draft, exec }) {
  const open = JSON.parse(exec('gh', ['pr', 'list', '--repo', repo, '--head', branch, '--state', 'open', '--json', 'number,url,body']) || '[]');
  if (open.length) return { number: open[0].number, url: open[0].url, opened: false, body: open[0].body ?? '' };
  const out = withBodyFile(body, (file) => exec('gh', ['pr', 'create', '--repo', repo, '--base', base, '--head', branch, '--title', title, '--body-file', file, ...(draft ? ['--draft'] : [])]));
  const url = out.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).at(-1) ?? '';
  return { number: Number(/\/pull\/(\d+)/.exec(url)?.[1]) || null, url, opened: true, body };
}

/**
 * A follow-up Jason kept, as its pull request lists it: `#n` alone links an
 * issue that exists; words are filed as a plain issue in the project (no
 * milestone, no label: Jason places it), linked back to `lead` and the pull
 * request he kept it from, and listed as `#n <words>`.
 * An issue that cannot be filed is a problem, and the words are listed as they are.
 */
function fileFollowUp(repo, text, lead, pr, exec, problems) {
  const words = String(text).trim();
  if (/^#\d+$/.test(words)) return words;
  try {
    const url = exec('gh', ['issue', 'create', '--repo', repo, '--title', words, '--body', `Kept by Jason from #${lead}${pr.url ? `: ${pr.url}` : '.'}`]);
    const n = /\/issues\/(\d+)\s*$/.exec(url.trim())?.[1];
    if (!n) throw new Error(`gh issue create gave no issue number: ${url.trim()}`);
    return `#${n} ${words}`;
  } catch (err) {
    problems.push(`could not file the follow-up "${words}" as an issue: ${err.message.split('\n')[0]}`);
    return words;
  }
}

/**
 * List in the open pull request `pr` the follow-ups Jason kept, filing each
 * in words that it does not already list as filed (`#n <words>`), so a rerun
 * files none twice, and what was dropped that it does not list yet; its body
 * is rewritten only when something is new.
 */
function listInPullRequest(repo, pr, followUps, dropped, lead, exec, problems) {
  const listed = listedUnder(pr.body, FOLLOW_UPS);
  const was = listedUnder(pr.body, DROPPED);
  // What Jason keeps after all is a follow-up, no longer dropped.
  const kept = new Set(followUps.map((f) => String(f).trim()));
  const noted = was.filter((d) => !kept.has(d));
  const fresh = dropped.filter((d) => !noted.includes(d) && !kept.has(d));
  let changed = false;
  for (const text of followUps) {
    const words = String(text).trim();
    if (!words) continue;
    if (/^#\d+$/.test(words) ? listed.includes(words) : listed.some((item) => item.replace(/^#\d+ /, '') === words && item !== words)) continue;
    const item = fileFollowUp(repo, words, lead, pr, exec, problems);
    const unfiled = listed.indexOf(words);
    if (unfiled >= 0) {
      if (item === words) continue;
      listed[unfiled] = item;
    } else listed.push(item);
    changed = true;
  }
  if (!changed && !fresh.length && noted.length === was.length) return;
  let body = changed ? withListUnder(pr.body, FOLLOW_UPS, listed) : pr.body;
  if (fresh.length || noted.length !== was.length) body = withListUnder(body, DROPPED, [...noted, ...fresh]);
  try {
    withBodyFile(body, (file) => exec('gh', ['pr', 'edit', String(pr.number ?? pr.url), '--repo', repo, '--body-file', file]));
  } catch (err) {
    problems.push(`could not list the follow-ups and what was dropped in ${pr.url} (${err.message.split('\n')[0]}): add them by hand: ${[...listed, ...fresh].join('; ')}`);
  }
}

/** The longest command the shell takes: cmd.exe's 8,191 characters, or one argument to sh -c elsewhere. */
const COMMAND_LIMIT = process.platform === 'win32' ? 8191 : 131072;

const quotedFiles = (files) => files.map((file) => `"${file}"`).join(' ');

// A list needs one argument per file. Consume quotes around the placeholder
// itself, and use a callback so a filename containing $& or $$ stays literal.
const fillFiles = (template, args) => template.replace(/(["'])\{files\}\1|\{files\}/g, () => args);

/**
 * Render the hand-over note and check the expanded length. Never send this
 * text to a shell: the files are data. No files means no test command.
 * @param {string} related
 * @param {string[]} files
 * @param {number} [limit]
 * @returns {string | null}
 */
export function relatedCommand(related, files, limit = COMMAND_LIMIT) {
  if (!files.length) return null;
  const command = fillFiles(related, quotedFiles(files));
  if (command.length > limit) {
    throw new Error(`the tests for the ${files.length} changed files make a command too long for the shell (${command.length} characters): `
      + 'name the tests with --test "<command>"; nothing was pushed');
  }
  return command;
}

/** Keep the project's shell syntax, passing filenames separately from the script. */
export function relatedShell(template, files, platform = process.platform) {
  if (platform !== 'win32') {
    return { file: '/bin/sh', args: ['-c', fillFiles(template, '"$@"'), 'sh', ...files] };
  }
  // Git can name a path a Windows checkout cannot represent.
  if (files.some((file) => /["\r\n]/.test(file))) {
    throw new Error('a changed path cannot be quoted for cmd.exe: name the tests with --test; nothing was pushed');
  }
  // cmd expands this variable once. Percent signs in its value stay literal,
  // and /v:off prevents a second expansion of exclamation marks.
  const script = fillFiles(template, '%DEVKIT_RELATED_FILES%');
  return {
    file: process.env.ComSpec || 'cmd.exe',
    args: ['/d', '/v:off', '/s', '/c', `"${script}"`],
    options: { windowsVerbatimArguments: true, env: { ...process.env, DEVKIT_RELATED_FILES: quotedFiles(files) } },
  };
}

/** Explicit --test commands still run through the project's usual shell. */
function shellTest(command, cwd, related) {
  const options = { cwd, stdio: 'inherit', windowsHide: true };
  const child = related
    ? spawnSync(related.file, related.args, { ...options, ...related.options })
    : spawnSync(command, { ...options, shell: true });
  return { ok: child.status === 0 };
}

/**
 * Hand a work session's branch over. Throws, with a message that says what
 * to do, when anything is not right: having pushed nothing, up to the push;
 * after it, only when its pull request cannot be opened.
 * @param {string} projectDir the piece's worktree
 * @param {string} dataDir
 * @param {{ tests: string[], base?: string, title?: string, walkthrough?: string, followUps?: string[], dropped?: string[], dryRun?: boolean, exec?: Exec,
 *   runTest?: (command: string, cwd: string, related?: ReturnType<typeof relatedShell>) => { ok: boolean } }} opts
 *   `tests` are the commands for the tests of what the session touched, each run once; `['none']` runs none;
 *   none given runs the project's `commands.related` on the files the branch changed.
 *   `title` is the pull request's, the lead issue's title when not given. `followUps` are only what Jason kept;
 *   `dropped` what the builder dropped as a matter of taste, noted in the pull request and never filed.
 * @returns {{ branch: string, base: string, patch: boolean, kind: string, issues: number[], merged: boolean,
 *   commits: { sha: string, subject: string }[], design: string[], plan: string[], tests: string[],
 *   pullRequest: { number: number | null, url: string, opened: boolean } | null,
 *   jobs: { agent: string, task: string, result: string | null, log: string | null, ref: string | null }[], problems: string[] }}
 *   `merged`: the base was merged in, the branch having been pushed before, rather than the branch rebased on it.
 *   `jobs` are every job the board has for the branch, ended or running: work handed to another agent, such as Codex.
 */
export function handOver(projectDir, dataDir, {
  tests = [], base, title, walkthrough, followUps = [], dropped = [], dryRun = false, exec = run, runTest = shellTest,
}) {
  const git = (...args) => exec('git', args, { cwd: projectDir });
  const top = git('rev-parse', '--show-toplevel');
  const { repo, branches, commands } = projectSettings(top, exec).settings;
  if (!branches.develop) throw new Error('this project has no develop branch: run refresh.mjs --pr, which makes it; nothing was pushed');
  let branch;
  try {
    branch = git('symbolic-ref', '--quiet', '--short', 'HEAD');
  } catch {
    throw new Error('this checkout is on no branch: hand over from the piece\'s own branch');
  }
  if ([branches.main, branches.develop, branches.production].includes(branch)) {
    throw new Error(`this is ${branch}: a hand-over is made from the piece's own branch, in its worktree`);
  }
  let toRun = tests.filter((t) => t && t !== 'none');
  const related = tests.length ? null : commands.related;
  if (!tests.length && !related) {
    throw new Error('name the tests for what you touched with --test "<command>" (or --test none when no test covers the change), '
      + 'or name the command that runs the tests for changed files as commands.related in .claude/dev-toolkit.json');
  }
  if (uncommittedWork(git).length) throw new Error('there are uncommitted changes: commit everything first, each commit ending with its own Reports: #n line');

  const entry = readWork(dataDir, repo).find((e) => e.branch === branch) ?? null;
  const answers = answeredIssues(branch, entry);
  const onto = base ?? entry?.base ?? baseName(branches);
  const patch = onto === branches.main;
  const kind = branch.split('/')[0];
  const facts = { branch, base: onto, patch, kind, tests: related ? [related] : toRun, merged: false, problems: [] };
  const jobs = (entry?.jobs ?? []).map(({ agent, task, result, log, ref }) => ({ agent, task, result, log, ref }));

  if (dryRun) {
    return { ...facts, issues: answers, commits: [], design: [], plan: [], pullRequest: null, jobs };
  }

  git('fetch', '-q', 'origin');
  try {
    git('rev-parse', '--verify', '--quiet', `refs/remotes/origin/${onto}^{commit}`);
  } catch {
    throw new Error(`origin has no ${onto} to rebase on: nothing was pushed`);
  }
  let pushed;
  let onOrigin;
  try {
    onOrigin = git('ls-remote', '--heads', 'origin', `refs/heads/${branch}`).split(/\s/)[0] || null;
    pushed = Boolean(onOrigin);
  } catch (err) {
    throw new Error(`origin can't be reached: nothing was pushed (${err.message.split('\n')[0]})`);
  }
  // Once pushed, the branch's commits stay as they are: the base is merged in, so nothing needs force (#43).
  const way = pushed ? 'merge' : 'rebase';
  try {
    if (pushed) git('merge', '-q', '--no-edit', `origin/${onto}`);
    else git('rebase', '-q', `origin/${onto}`);
  } catch (err) {
    let files = '';
    try {
      files = git('diff', '--name-only', '--diff-filter=U');
    } catch {
      // no list of files
    }
    try {
      git(way, '--abort');
    } catch {
      // nothing to abort
    }
    const named = files ? ` in ${files.split(/\r?\n/).join(', ')}` : '';
    const what = pushed ? `the merge of origin/${onto}` : `the rebase on origin/${onto}`;
    throw new Error(`${what} stopped on a conflict${named}; it is undone and nothing was pushed: `
      + `resolve it with a ${way} of your own if the conflict is plainly yours, else tell Jason (${err.message.split('\n')[0]})`);
  }
  facts.merged = pushed;

  const range = `origin/${onto}..HEAD`;
  // What is pushed is done (#89): only the commits origin does not have yet are checked.
  const commits = checkOwnIssues(git, range, answers, 'nothing was pushed', { pushed: onOrigin });
  if (!commits.length) throw new Error(`the branch has no commits on top of origin/${onto}: nothing to hand over`);

  let relatedTest;
  if (related) {
    // NUL-separated status/path pairs preserve whitespace even though run() trims its output.
    // A rename becomes a deletion (excluded) and an addition at the new path.
    const changed = git('diff', '--name-status', '-z', '--no-renames', '--diff-filter=d', `origin/${onto}`, 'HEAD', '--');
    const files = changed.split('\0').filter((_, i) => i % 2 === 1);
    const command = relatedCommand(related, files);
    if (command) relatedTest = relatedShell(related, files);
    toRun = command ? [command] : [];
    facts.tests = toRun;
  }

  for (const command of toRun) {
    if (!runTest(command, top, relatedTest).ok) throw new Error(`the tests failed (${command}): nothing was pushed. Fix them, commit, and run this again`);
  }

  // Its push carries DEVKIT_PUSH: the git hook lets a piece's branch go only through here, after the checks above.
  exec('git', ['push', '-q', '-u', 'origin', branch], { cwd: projectDir, ...asToolkitPush('hand-over.mjs') });

  const issues = [...new Set([...answers, ...commits.flatMap((c) => reportedIssues(c.body))])].sort((a, b) => a - b);
  // The lead issue: the board entry's first, else the branch name's number; the pull request is titled after it.
  const lead = answers[0] ?? issues[0];
  const taste = [...new Set(dropped.map((d) => String(d).trim()).filter(Boolean))];
  let pr;
  try {
    const named = title ?? exec('gh', ['issue', 'view', String(lead), '--repo', repo, '--json', 'title', '--jq', '.title']);
    // A patch's is a draft: finish.mjs refuses it, and ship.mjs --branch ships it.
    pr = pullRequest({
      repo, base: patch ? branches.main : baseName(branches), branch, title: named, body: pullRequestBody({ issues, walkthrough, dropped: taste, patch }), draft: patch, exec,
    });
  } catch (err) {
    throw new Error(`${branch} is pushed, but its pull request could not be opened (${err.message.split('\n')[0]}): run this again`);
  }
  // Filed only once the pull request is open, so a rerun after a failed open files nothing twice.
  listInPullRequest(repo, pr, followUps, taste, lead, exec, facts.problems);
  const { body: _body, ...opened } = pr;
  try {
    setState(dataDir, repo, branch, 'handed-over');
  } catch (err) {
    facts.problems.push(`could not mark ${branch} handed over on the board: ${err.message}`);
  }
  for (const n of issues) {
    try {
      setStatus(repo, n, 'to-look', exec);
    } catch (err) {
      facts.problems.push(`could not set #${n} to to-look: ${err.message}`);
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
    pullRequest: opened,
    jobs,
  };
}

/** One job as the note's line: `codex: task 3, ok, log <file>, ref <id>`. */
const jobLine = (job) => [`${job.agent}: ${job.task}`, job.result ?? 'running', job.log && `log ${job.log}`, job.ref && `ref ${job.ref}`]
  .filter(Boolean).join(', ');

/**
 * The hand-over's facts, as lines, the pull request first.
 * @param {ReturnType<typeof handOver>} done
 * @returns {string[]}
 */
export function noteLines(done) {
  const kind = done.patch ? 'a patch' : { feat: 'a feature', fix: 'a fix', chore: 'a chore' }[done.kind] ?? done.kind;
  const brought = done.merged ? `origin/${done.base} merged in` : `rebased on origin/${done.base}`;
  const lines = [
    ...(done.pullRequest ? [`Pull request: ${done.pullRequest.url}`] : []),
    `Branch: ${done.branch}, ${brought}${done.patch ? ' (a patch: it ships from main)' : ''}`,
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

/**
 * What the session does next, printed above the facts: the one message a
 * piece ends in. The facts are the record, never chat (#98).
 * @returns {string[]}
 */
export function nextLines() {
  return [
    'End this turn in one message: the result running, the short list of what is worth a talk, each for Jason to answer file it or let it go, '
      + 'and a "Merge it" button (in the app, a wrap_up reply button), never a question in words.',
    'On his "merge it" this session runs finish.mjs. A fix after it is handed over again. The facts below are the record, not for chat:',
  ];
}

function parse(argv) {
  const flags = { test: [], followUp: [], dropped: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') flags.dryRun = true;
    else if (['--test', '--base', '--title', '--walkthrough', '--follow-up', '--dropped', '--cwd', '--data'].includes(arg)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${arg} needs a value`);
      if (arg === '--test') flags.test.push(v);
      else if (arg === '--follow-up') flags.followUp.push(v);
      else if (arg === '--dropped') flags.dropped.push(v);
      else flags[arg.slice(2)] = v;
      i += 1;
    } else throw new Error(`"${arg}" is not an option`);
  }
  if (!flags.data) throw new Error("--data needs the plugin's data folder");
  return flags;
}

function main(argv) {
  const flags = parse(argv);
  const done = handOver(flags.cwd ?? process.cwd(), flags.data, {
    tests: flags.test, base: flags.base, title: flags.title, walkthrough: flags.walkthrough, followUps: flags.followUp, dropped: flags.dropped,
    dryRun: flags.dryRun,
  });
  if (flags.dryRun) {
    console.log(`Would bring ${done.branch} up to origin/${done.base}${done.patch ? ' (a patch)' : ''} (a rebase while it has never been pushed, else a merge), `
      + `check its commits, run ${done.tests.join('; ').replaceAll('{files}', '<the changed files>') || 'no tests'}, push it, open its pull request and mark it handed over.`);
    return;
  }
  const pr = done.pullRequest;
  console.log(`${done.branch} is handed over: its pull request is ${pr.url}${pr.opened ? '' : ' (already open)'}.`);
  for (const line of nextLines()) console.log(line);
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
