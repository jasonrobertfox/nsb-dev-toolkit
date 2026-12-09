# Devkit Step 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `devkit` plugin's first usable slice (the standard, a project settings file, the audit, the push guard, and the adopt, start-feature, hand-over, release-manager and improve-toolkit skills) and adopt it on the Timber Frame Analyzer.

**Architecture:** One repo, `nsb-dev-toolkit`, is a local-directory plugin marketplace holding one plugin, `devkit`, which loads in place from the clone. The plugin's scripts are dependency-free Node ES modules that use only `git` and `gh`; every script takes its command runner as a parameter so tests fake `gh`. Skills are Markdown that call those scripts; two hooks (session start, push guard) run the same modules.

**Tech Stack:** Node 24 (ES modules, `node --test`, no dependencies), `git`, `gh`, Claude Code 2.1.92 plugins.

**Spec:** `docs/superpowers/specs/2026-12-09-dev-toolkit-design.md`. Read it before any task.

**Builders run on Opus** (Jason, 2026-12-09: "use opus for the builders").

**Not in this plan** (later steps of the spec, each with its own plan): the GitHub key set once (next, since it changes `nsb-feedback`), the dashboard, the Keep sweep, new-project setup with the deploy patterns and the general release script, the shared cleanup, and adopting the portal (after its v0.47.0 ships).

## Global Constraints

- The repo is `C:\Software Development\nsb-dev-toolkit`; the plugin is `plugins/devkit`; the plugin is named `devkit`.
- Paths contain spaces (`C:\Software Development`, `C:\Users\Jason Fox`). Every hook command, script argument and test must work from a path with a space.
- Scripts are `.mjs`, import nothing outside Node's standard library, and never write inside the plugin's folder. Anything remembered on this machine goes under the directory passed as `--data` (the plugin's data folder).
- No script calls the network except through the injected runner calling `gh`. The session-start hook never calls the network.
- A project's settings file is `.claude/dev-toolkit.json`.
- Status labels, exactly: `planned`, `building`, `to-look`, `handed-over`, `in-release`.
- Branch names: `feat/<issue>-<few-words>`, `fix/<issue>-<few-words>`, `chore/<issue>-<few-words>`, `release/vX.Y.0`. A long-lived deploy branch is `production`, never `release`.
- Versions: `vMAJOR.MINOR.PATCH`; a release is the next minor, a patch the next patch; a first version is `v0.1.0`.
- Commit messages are one plain sentence saying what changed; a commit that fixes an issue ends with its own line `Reports: #n`. Never GitHub's closing words ("fixes #n").
- Nothing outside the toolkit's own repo is changed without Jason's yes: creating a GitHub repo, labels, milestones, tags, branch renames, pushes to another project, anything in Keep.
- Sessions are remote controllable by default: nothing the toolkit writes into a project sets `remoteControlAtStartup` to `false`.
- Shipping has two weights, set per project as `shipping`: `light` (the default) or `full`. Light is: check, Jason's yes, the project's ship command, see it live, tag, close the issues; no release branch, milestone, review pass or batching is required. Full adds the release branch, the milestone, `/code-review` and `/security-review`, and a required rollback command. No skill or script makes a light project do a full step, and `adopt` never raises a project's weight.
- Checks run through `scripts/check.mjs`, never the raw `commands.check`: a pass on exactly this code is not run again. No skill tells a session to run the check twice on unchanged code.
- The release manager merges, checks and ships only work marked handed over on the board (`scripts/work.mjs`); no skill tells any session to run a check on another session's work in progress. In a full project the check runs once after the batch's last merge.
- In a managed project work starts at the release manager: it sets up each batch with `scripts/start-work.mjs` and starts or briefs the work session. The release manager does no feature work itself.
- Jason's five rules bind every skill: a work session runs only the tests for what it touched, once, never the whole check; the whole check runs once on the candidate (CI where the project has it, else `check.mjs`); a flaky test is fixed or set aside with a note, never rerun until green; review is one pass, the rest becomes follow-up issues; releases are small. The release manager makes the final adjustments and bug fixes of consolidating and starts no new feature work.
- The full suite is CI's job, never a session's: where a project has CI it runs on every pushed branch and on the candidate by itself, and no skill tells a session to run the full suite, wait on it or rerun it; where a project has no CI, the release manager runs `check.mjs` once on the candidate.
- Skill text is plain and short, in the voice of the portal's `ship-a-change` skill. No skill tells a session to push `main` except `release-manager`.

## Review Focus

1. **A path with a space.** A hook or script started from `C:\Software Development\...` must run, not split its path. Pinned in Task 1 (helper makes every temp repo in a folder with a space) and Task 5.
2. **The guard reading a push wrongly.** `git push origin feat/12-main-menu` must pass; `git push origin HEAD:main`, a bare `git push` while on `main`, and `cd x && git push origin main` must be stopped. Pinned in Task 5.
3. **GitHub unreachable or `gh` signed out.** The audit must report it as a finding and finish; the session-start line must not depend on it. Pinned in Tasks 6 and 7.
4. **A project with no `package.json` and no tags** (DJ track prep). `nextVersion` and the audit must work. Pinned in Tasks 3 and 7.
5. **The release manager's session id changing** (a resumed session). The holder must be able to retake the role in one step, and the guard's message must say how. Pinned in Task 5.

---

## File Structure

```
.claude-plugin/marketplace.json        the local marketplace "nsb", one plugin
package.json                           "type": "module", "test": "node --test"
CHANGELOG.md
docs/superpowers/specs/…design.md      the spec
docs/superpowers/plans/…step-1.md      this plan
plugins/devkit/
  .claude-plugin/plugin.json           name devkit, version
  STANDARD.md                          the standard, one page
  hooks/hooks.json                     SessionStart, PreToolUse
  hooks/session-start.mjs              the session-start line
  hooks/guard.mjs                      the push guard
  scripts/lib/run.mjs                  run a command, return its output
  scripts/lib/settings.mjs             read and check the settings file
  scripts/lib/names.mjs                branch, session and release names
  scripts/lib/role.mjs                 who holds the release manager role
  scripts/next-version.mjs
  scripts/labels.mjs
  scripts/role.mjs                     command line over lib/role.mjs
  scripts/audit.mjs
  skills/{adopt,start-feature,hand-over,release-manager,improve-toolkit}/SKILL.md
  templates/dev-toolkit.json
  templates/claude-md-section.md
test/helpers.mjs                       tempRepo, fakeExec
test/*.test.mjs                        one file per module, plus skills.test.mjs
```

---

### Task 1: The repo, the plugin skeleton, and proof it loads

**Files:**
- Create: `.claude-plugin/marketplace.json`, `plugins/devkit/.claude-plugin/plugin.json`, `package.json`, `CHANGELOG.md`, `.gitignore`, `plugins/devkit/scripts/lib/run.mjs`, `test/helpers.mjs`, `test/run.test.mjs`
- Move in: the spec and this plan, to the paths above

**Interfaces:**
- Produces: `run(cmd: string, args: string[], opts?: { cwd?: string }): string` (trimmed stdout; throws an `Error` whose message holds stderr). `tempRepo(): { dir: string, git: (...args: string[]) => string }` (a new repo on `main` with one commit, inside a temp folder whose name contains a space). `fakeExec(table: Record<string, string | Error>): Exec` where the key is `cmd + ' ' + args.join(' ')` matched by prefix, with `.calls: string[]`. `Exec` is the type of `run`.

- [ ] **Step 1:** `git init -b main` in `C:\Software Development\nsb-dev-toolkit`; write `package.json` (`"name": "nsb-dev-toolkit"`, `"private": true`, `"type": "module"`, `"scripts": { "test": "node --test" }`).
- [ ] **Step 2:** Write `marketplace.json`: `name` "nsb", `owner.name` "Never Stop Building", one plugin `{ "name": "devkit", "source": "./plugins/devkit", "description": "Never Stop Building's development toolkit" }`. Write `plugin.json`: `name` "devkit", `version` "0.1.0", the same description.
- [ ] **Step 3: Write the failing test** in `test/run.test.mjs`:

```js
test('run returns trimmed output from a folder with a space', () => {
  const { dir } = tempRepo();
  assert.match(dir, / /);
  assert.equal(run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir }), 'main');
});
test('run throws with stderr', () => {
  assert.throws(() => run('git', ['no-such-command']), /no-such-command/);
});
```

- [ ] **Step 4:** Run `npm test`. Expected: FAIL, module not found.
- [ ] **Step 5:** Implement `run` (with `execFileSync`, never a shell string) and the two helpers.
- [ ] **Step 6:** Run `npm test`. Expected: PASS, 2 tests.
- [ ] **Step 7: Prove the plugin loads.** Run `claude plugin validate "C:/Software Development/nsb-dev-toolkit/plugins/devkit"`; expected: no errors. Then `claude plugin marketplace add "C:/Software Development/nsb-dev-toolkit"` and `claude plugin install devkit@nsb`; expected: `claude plugin list` shows `devkit@nsb`. If a command's name differs in 2.1.92, read `claude plugin --help` and use what it lists; record the exact commands in `README.md`.
- [ ] **Step 8:** Commit: "The toolkit's repo: a local marketplace, the devkit plugin's skeleton, and the command runner". Ask Jason before `gh repo create jasonrobertfox/nsb-dev-toolkit --private --source . --push`.

---

### Task 2: The settings file

**Files:**
- Create: `plugins/devkit/scripts/lib/settings.mjs`, `plugins/devkit/templates/dev-toolkit.json`, `test/settings.test.mjs`

**Interfaces:**
- Produces: `SETTINGS_FILE = '.claude/dev-toolkit.json'`; `validateSettings(obj: unknown): string[]` (one line per problem, empty when valid); `readSettings(projectDir: string): Settings` (throws `SettingsError` with `.code` `'missing'` or `'invalid'` and `.problems: string[]`); and

```ts
type Settings = {
  toolkit: string;                 // toolkit version last adopted, "0.1.0"
  project: string;                 // "Timber Frame Analyzer"
  repo: string;                    // "owner/name"
  level: 'basics' | 'managed';
  keepEfforts: string[];           // default []
  branches: { main: string; production: string | null };   // default { main: 'main', production: null }
  commands: { check: string; ship: string | null; patch: string | null; rollback: string | null; live: string | null };
  guard: { commands: string[] };   // default { commands: [] }: commands only the release manager may run
  counters: Record<string, string>;                        // default {}: name -> folder whose highest number is the last used
  devServer: { command: string; oneAtATime: boolean } | null; // default null
};
```

Required: `toolkit`, `project`, `repo` (must match `^[^/\s]+/[^/\s]+$`), `level`, `commands.check`. `readSettings` fills every default.

- [ ] **Step 1: Write the failing tests:**

```js
test('a valid file reads with defaults filled', ...);      // keepEfforts deepEqual [], branches.production === null, guard.commands deepEqual []
test('every missing required field is named', () => {
  assert.deepEqual(validateSettings({}).length, 5);
  assert.ok(validateSettings({}).some((p) => p.includes('commands.check')));
});
test('level must be basics or managed', ...);               // problems include 'level'
test('repo must be owner/name', ...);                       // 'nsb-keep' is a problem
test('no file throws SettingsError code missing', ...);
test('unparseable JSON throws SettingsError code invalid', ...);
```

- [ ] **Step 2:** Run `node --test test/settings.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement. Write the template with every field, the Analyzer's values as the example.
- [ ] **Step 4:** Run. Expected: PASS, 6 tests.
- [ ] **Step 5:** Commit: "A project's settings file: read, checked, defaults filled".

---

### Task 3: Names and version numbers

**Files:**
- Create: `plugins/devkit/scripts/lib/names.mjs`, `plugins/devkit/scripts/next-version.mjs`, `test/names.test.mjs`, `test/next-version.test.mjs`

**Interfaces:**
- Produces: `slug(title: string, maxWords = 5): string`; `branchName(kind: 'feat' | 'fix' | 'chore', issue: number, title: string): string`; `sessionTitle(issue: number, title: string): string` (at most 60 characters); `releaseBranch(version: string): string`; `managerTitle(version: string): string`; `issueOfBranch(branch: string): number | null`; `nextVersion(tags: string[], kind: 'release' | 'patch'): string`. Command line: `node next-version.mjs release|patch --cwd <dir>` prints the next version from `git tag`.

- [ ] **Step 1: Write the failing tests:**

```js
assert.equal(branchName('feat', 143, 'Work in hand: internal landing page (#143)'), 'feat/143-work-in-hand-internal-landing');
assert.equal(sessionTitle(143, 'Work in hand'), '#143 Work in hand');
assert.equal(releaseBranch('v0.47.0'), 'release/v0.47.0');
assert.equal(managerTitle('v0.47.0'), 'Release manager (v0.47.0)');
assert.equal(issueOfBranch('feat/143-work-in-hand'), 143);
assert.equal(issueOfBranch('claude/feat-143-work-in-hand-6fdd2c'), 143);
assert.equal(issueOfBranch('main'), null);

assert.equal(nextVersion(['v0.46.0', 'v0.45.0', 'feedback-assets'], 'release'), 'v0.47.0');
assert.equal(nextVersion(['v0.46.0'], 'patch'), 'v0.46.1');
assert.equal(nextVersion(['v0.46.1', 'v0.46.0'], 'release'), 'v0.47.0');
assert.equal(nextVersion(['v0.9.2', 'v0.10.0'], 'release'), 'v0.11.0');   // numbers, not text
assert.equal(nextVersion(['0.52.0'], 'release'), 'v0.53.0');              // a tag without the v
assert.equal(nextVersion([], 'release'), 'v0.1.0');
assert.throws(() => nextVersion([], 'patch'), /no version to patch/);
```

- [ ] **Step 2:** Run both test files. Expected: FAIL.
- [ ] **Step 3:** Implement. `slug` lower-cases, drops a trailing `(#n)`, turns every run of non-letters-and-digits into one hyphen, keeps the first `maxWords` words.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: "Branch, session and release names, and the next version from the tags".

---

### Task 4: Status labels

**Files:**
- Create: `plugins/devkit/scripts/labels.mjs`, `test/labels.test.mjs`

**Interfaces:**
- Consumes: `Exec`, `fakeExec` (Task 1).
- Produces: `STATUS_LABELS: readonly string[]` (the five, in order); `ensureLabels(repo: string, exec: Exec): { created: string[] }`; `setStatus(repo: string, issue: number, status: string, exec: Exec): void`. Command line: `node labels.mjs ensure --repo o/n` and `node labels.mjs set <issue> <status> --repo o/n`.

- [ ] **Step 1: Write the failing tests:**

```js
test('ensureLabels creates only what is missing', () => {
  const exec = fakeExec({ 'gh label list': JSON.stringify([{ name: 'planned' }, { name: 'bug' }]), 'gh label create': '' });
  assert.deepEqual(ensureLabels('o/n', exec).created, ['building', 'to-look', 'handed-over', 'in-release']);
});
test('setStatus adds one and removes the other four in one call', () => {
  const exec = fakeExec({ 'gh issue edit': '' });
  setStatus('o/n', 143, 'to-look', exec);
  assert.equal(exec.calls.length, 1);
  assert.match(exec.calls[0], /--add-label to-look/);
  assert.match(exec.calls[0], /--remove-label planned,building,handed-over,in-release/);
});
test('setStatus refuses a label that is not a status', ...);   // throws /not a status/
```

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS, 3 tests.
- [ ] **Step 5:** Commit: "The five status labels: made where missing, one at a time on an issue".

---

### Task 5: The release manager role and the push guard

**Files:**
- Create: `plugins/devkit/scripts/lib/role.mjs`, `plugins/devkit/scripts/role.mjs`, `plugins/devkit/hooks/guard.mjs`, `plugins/devkit/hooks/hooks.json`, `test/role.test.mjs`, `test/guard.test.mjs`

**Interfaces:**
- Consumes: `Settings`, `readSettings` (Task 2); `run` (Task 1).
- Produces: `type Role = { sessionId: string; title: string; since: string }`; `readRole(dataDir: string, repo: string): Role | null`; `takeRole(dataDir: string, repo: string, who: { sessionId: string; title: string }): Role` (overwrites any holder); `dropRole(dataDir: string, repo: string): void`. The file is `<dataDir>/roles/<owner>__<name>.json`. Command line: `node role.mjs show|take <sessionId> <title>|drop --data <dir> --cwd <projectDir>`.
- Produces: `pushTargets(command: string, currentBranch: string): string[] | 'all'` (the branch names a `git push` in the command would update; `[]` when it holds no push); `decide(input: { command: string; sessionId: string; settings: Settings | null; role: Role | null; currentBranch: string }): { allow: boolean; reason?: string }`.

Rules for `decide`, in order: no settings, or `level` is `basics`: allow. The session holds the role: allow. Otherwise deny when `pushTargets` is `'all'` or includes `branches.main` or `branches.production`, or when the command contains any of `guard.commands`. The reason, exactly:

- with a holder: `Only the release manager ships here: "<title>" has held the role since <since>. Hand your branch over with /devkit:hand-over. If this session is the release manager, retake the role with /devkit:release-manager.`
- with none: `No session holds the release manager role for <project>. Ask Jason which session ships before pushing.`

`guard.mjs` run as a hook reads the hook's JSON on stdin (`tool_name`, `tool_input.command`, `session_id`, `cwd`), finds the project by `git rev-parse --show-toplevel` in `cwd`, and on a deny writes the reason to stderr and exits 2. Any error inside it (no repo, bad settings, bad JSON) exits 0: the guard never stops work by breaking.

`hooks.json` registers `PreToolUse` with matcher `Bash|PowerShell` running `guard.mjs` with `--data` set to the plugin's data folder, timeout 10. Use the `"command": "node", "args": [...]` form Jason's own settings use, so a path with a space is one argument.

- [ ] **Step 1: Write the failing tests.** `role.test.mjs`: take then read returns the same holder; a second take replaces the first; drop then read is `null`; `o/n` maps to `roles/o__n.json`. `guard.test.mjs`, with `managed` settings (`production: 'production'`, `guard.commands: ['npm run release']`) and a holder `{ sessionId: 'mgr' }`:

```js
const stopped = ['git push origin main', 'git push origin HEAD:main', 'git push origin main:production',
  'cd x && git push origin production', 'git push --all', 'git push --mirror origin', 'npm run release -- --draft',
  'git -C "../main checkout" push origin main', 'git -c push.default=current push origin main'];
const passed = ['git push origin feat/12-main-menu', 'git push -u origin fix/9-production-notes',
  'git status', 'git fetch origin main', 'echo "git push origin main"'];
for (const command of stopped) assert.equal(decide({ command, sessionId: 'other', settings, role, currentBranch: 'feat/1-x' }).allow, false, command);
for (const command of passed)  assert.equal(decide({ command, sessionId: 'other', settings, role, currentBranch: 'feat/1-x' }).allow, true, command);

assert.equal(decide({ command: 'git push', sessionId: 'other', settings, role, currentBranch: 'main' }).allow, false);       // bare push on main
assert.equal(decide({ command: 'git push', sessionId: 'other', settings, role, currentBranch: 'feat/1-x' }).allow, true);
assert.equal(decide({ command: 'git push origin main', sessionId: 'mgr', settings, role, currentBranch: 'main' }).allow, true);  // the holder
assert.equal(decide({ command: 'git push origin main', sessionId: 'x', settings: basics, role: null, currentBranch: 'main' }).allow, true);
assert.equal(decide({ command: 'git push origin main', sessionId: 'x', settings: null, role: null, currentBranch: 'main' }).allow, true);
const none = decide({ command: 'git push origin main', sessionId: 'x', settings, role: null, currentBranch: 'main' });
assert.equal(none.allow, false); assert.match(none.reason, /No session holds the release manager role/);
assert.match(decide({ command: 'git push origin main', sessionId: 'other', settings, role, currentBranch: 'x' }).reason, /retake the role with \/devkit:release-manager/);
```

And one test that spawns `guard.mjs` itself from a temp repo in a folder with a space, feeding the hook's JSON on stdin: exit code 2 and the reason on stderr for a stopped push; exit code 0 for bad JSON.

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `role.mjs`, then `pushTargets` and `decide`. `pushTargets` splits the command on `&&`, `;` and `|`, ignores quoted text when splitting, and reads only segments that run `git` with `push` as its subcommand (after any `-C <dir>` or `-c key=value` options); a refspec `a:b` updates `b`; no refspec updates `currentBranch`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Prove the hook fires.** In a scratch repo with managed settings and no holder, start `claude` and ask it to run `git push origin main`; expected: the push is stopped with the "No session holds" reason. If the `args` form does not expand the plugin's root in 2.1.92, switch to one quoted command string and note it in `README.md`.
- [ ] **Step 6:** Commit: "Who holds the release manager role, and a guard that stops any other session pushing main".

---

### Task 6: The session-start line

**Files:**
- Create: `plugins/devkit/hooks/session-start.mjs`, `test/session-start.test.mjs`
- Modify: `plugins/devkit/hooks/hooks.json` (add `SessionStart`)

**Interfaces:**
- Consumes: `readSettings`, `readRole`, `run`.
- Produces: `startLine(input: { settings: Settings | null; role: Role | null; sessionId: string; toolkitVersion: string; unmerged: number; isGitHubRepo: boolean }): string` (empty string means print nothing).

What it says, each case one or two short sentences (wording is the builder's; the tests pin the facts):

- Not a GitHub repo: nothing.
- A GitHub repo with no settings file: that the project is not on the toolkit, and the sentence "bring this project up to standard".
- `basics`: the project's name and level; when `unmerged` is 2 or more, a suggestion to say "start a release manager".
- `managed`, this session holds the role: that it is the release manager.
- `managed`, another session holds it: the holder's title, that this session never pushes main, and this session's id.
- `managed`, no holder: that nobody holds the role, and this session's id.
- `settings.toolkit` older than `toolkitVersion`: add that the project is behind the toolkit and "bring this project up to standard" brings it up.

`unmerged` is the number of worktrees (`git worktree list --porcelain`) whose branch has commits `origin/main` lacks, counted with local refs only.

- [ ] **Step 1: Write the failing tests:** one per case above, each asserting with `assert.match` on the pinned facts (for example `/Release manager \(v0\.53\.0\)/`, `/never pushes main/`, `/Session id: abc/`, `/bring this project up to standard/`), and `assert.equal(startLine({ ...notGitHub }), '')`. One test spawns the script from a temp repo with no `origin`: exit code 0, empty stdout, and no `gh` on the PATH needed.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. It reads the hook's JSON on stdin for `session_id` and `cwd`, and exits 0 with nothing printed on any error.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Start `claude` in the scratch repo from Task 5; expected: the line appears in the session's opening context.
- [ ] **Step 6:** Commit: "A line at session start: the project's level, who ships, and whether it is behind the toolkit".

---

### Task 7: The audit

**Files:**
- Create: `plugins/devkit/scripts/audit.mjs`, `test/audit.test.mjs`

**Interfaces:**
- Consumes: `readSettings`, `STATUS_LABELS`, `nextVersion`, `Exec`, `tempRepo`, `fakeExec`.
- Produces: `type Finding = { id: string; ok: boolean; found: string; change: string }`; `audit(projectDir: string, opts: { exec: Exec; userSettingsPath: string; toolkitVersion: string }): Finding[]` (always every id below, in this order). Command line: `node audit.mjs --cwd <dir> [--json]` prints a three-column table (the standard, this project, the change) or the JSON.

| id | ok when |
|---|---|
| `github-remote` | `origin` is a github.com address |
| `settings` | the settings file reads without problems |
| `production-branch` | no local or remote branch is named `release` |
| `version-tag` | a `vX.Y.Z` tag exists, and equals `package.json`'s version when there is one |
| `status-labels` | the repo has all five |
| `milestone` | `basics`, or an open milestone named `vX.Y.Z` exists |
| `branch-names` | every local branch but `main`, `production` and `release/v*` starts `feat/`, `fix/` or `chore/` then a number (found lists the others) |
| `claude-md` | `CLAUDE.md` holds the marker `<!-- devkit:start -->` |
| `feedback` | no `package.json` at the root or one folder down depends on `react` without `nsb-feedback` |
| `keep-efforts` | the settings name at least one |
| `plugins` | the user's settings enable none of `feature-dev@…`, `commit-commands@…`, `git-workflow-toolkit@…` |
| `remote-control` | neither `.claude/settings.json` nor `.claude/settings.local.json` in the project sets `remoteControlAtStartup` to `false`, and the user's settings set neither `disableRemoteControl` to `true` nor `remoteControlAtStartup` to `false`. `found` also says whether the user's settings set `remoteControlAtStartup` to `true` ("on for terminal sessions too") or leave it out ("left to the desktop app's switch") |
| `toolkit-version` | the settings' `toolkit` equals `toolkitVersion` |

- [ ] **Step 1: Write the failing tests,** each on a `tempRepo` with a `fakeExec` for `gh`:

```js
test('a bare repo fails every check it can and still returns all thirteen', ...);   // length 13; github-remote, settings, version-tag not ok
test('a branch named release is found', ...);                                      // production-branch.ok === false, change mentions 'production'
test('a project with no package.json passes version-tag on a tag alone', ...);
test('package.json 0.52.0 with no tag says to tag the live commit', ...);
test('branches that do not fit are listed, not renamed', ...);                     // found includes 'claude/app-rename-branding-8df68c'
test('gh failing marks status-labels and milestone "could not reach GitHub" and the rest still run', () => {
  const exec = fakeExec({ 'gh': new Error('HTTP 401') });
  const f = audit(dir, { exec, userSettingsPath, toolkitVersion: '0.1.0' });
  assert.equal(f.find((x) => x.id === 'status-labels').found, 'could not reach GitHub');
  assert.equal(f.length, 13);
});
test('an enabled git-workflow-toolkit is found', ...);
test('a project that turns Remote Control off is found', ...);                    // .claude/settings.json { remoteControlAtStartup: false } -> remote-control.ok === false, change says to remove the line
test('Remote Control passes when nothing turns it off, and says whether terminal sessions connect too', ...);
```

`exec` is used for `gh` only; the audit runs `git` itself against `projectDir`.

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The audit only reads: no test may see it change the repo (assert `git status --porcelain` is unchanged after).
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Run `node plugins/devkit/scripts/audit.mjs --cwd "C:/Software Development/nsb-truss-solver-app"`; expected: a table whose `production-branch`, `version-tag`, `status-labels`, `settings` rows are not ok. It changes nothing there.
- [ ] **Step 6:** Commit: "The audit: a project against the standard, thirteen checks, reading only".

---

### Task 8: The standard and the CLAUDE.md section

**Files:**
- Create: `plugins/devkit/STANDARD.md`, `plugins/devkit/templates/claude-md-section.md`, `test/skills.test.mjs`

**Interfaces:**
- Produces: `STANDARD.md`, which every skill points at instead of repeating; the template, which `adopt` writes into a project's `CLAUDE.md` between `<!-- devkit:start -->` and `<!-- devkit:end -->`.

- [ ] **Step 1: Write the failing test:** `STANDARD.md` exists and names each of: the three branch prefixes, `release/vX.Y.0`, `production`, the five status labels, `Reports: #n`, `v0.1.0`, "patch", "basics", "managed"; it says sessions are remote controllable by default and that a project never sets `remoteControlAtStartup` to `false`; it is under 120 lines. The template holds both markers and the words "never push `main`", "Reports:", "pull request"; it is under 25 lines.
- [ ] **Step 2:** Run `node --test test/skills.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Write `STANDARD.md` from the spec's sections "The standard every project follows" (branches, versions, patches, issues, sessions, the two levels, the release manager), as rules, each with its one-line reason. Write the template: the rules a cloud session needs (branch names, never push `main`, the `Reports:` line, open a draft pull request, the project's check command), and one line saying a local session has the full toolkit as `/devkit:` skills.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: "The standard on one page, and the short section a project's CLAUDE.md carries".

---

### Task 9: `start-feature` and `hand-over`

**Files:**
- Create: `plugins/devkit/skills/start-feature/SKILL.md`, `plugins/devkit/skills/hand-over/SKILL.md`
- Modify: `test/skills.test.mjs`

**Interfaces:**
- Consumes: `labels.mjs`, `lib/names.mjs` (through a one-line `node -e` or the scripts' command lines), `role.mjs show`, the settings file.

The test helper added here, used by Tasks 9 to 13: `checkSkill(name, { triggers: string[], scripts: string[], mustSay: RegExp[], mustNotSay: RegExp[] })` asserts the frontmatter has `name` and `description`, the description holds every trigger phrase, every script named in the body exists under `plugins/devkit/scripts`, and the body matches and avoids the given patterns.

`start-feature` must instruct, in order: read the settings and `STANDARD.md`; find where the checkout stands; if the work has no issue, create one with `gh issue create` (title from Jason's words, body quoting them) without asking; set the label `building`; in a managed project, put the issue in the open milestone only if Jason or the release manager said which release; name the branch with `branchName` off `origin/main` in its own worktree, renaming the app's auto-made `claude/…` branch when the session already sits in one and it is not pushed; set this session's title with `sessionTitle` (if the app refuses, tell Jason the title); write the branch and session name as a comment on the issue; then continue with Superpowers' brainstorming for the feature itself. In a managed project, also: never push `main`, ask the release manager for any number in `counters` and for the dev server when `devServer.oneAtATime`.

`hand-over` must instruct: only once Jason has OK'd the work in development; rebase onto `origin/main`; run `commands.check` and every test file the change touched; make sure each fixing commit ends with `Reports: #n`; push the branch; set the label `handed-over`; in a managed project, message the release manager (found with `role.mjs show`) with the branch, what it does, the `Reports:` line, and whether it can go as a patch; in a basics project, ask Jason for his yes, then ship with `commands.ship` and tag with `next-version.mjs`. If no session holds the role in a managed project, ask Jason which one does.

- [ ] **Step 1: Write the failing tests** with `checkSkill`: `start-feature` triggers `"start a feature"`, `"new feature"`, `"fix #"`; must say `/building/`, `/origin\/main/`, `/superpowers:brainstorming/`; must not say `/git push origin main/`. `hand-over` triggers `"hand over"`, `"ready to ship"`; must say `/handed-over/`, `/Reports: #/`, `/rebase/`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Write both skills.
- [ ] **Step 4:** Run. Expected: PASS. Run `claude plugin validate` on the plugin; expected: no errors.
- [ ] **Step 5:** Commit: "Starting a feature and handing it over".

---

### Task 10: `release-manager`

**Files:**
- Create: `plugins/devkit/skills/release-manager/SKILL.md`
- Modify: `test/skills.test.mjs`

**Interfaces:**
- Consumes: `role.mjs`, `labels.mjs`, `next-version.mjs`, `lib/names.mjs`, the settings file, the session id printed at session start.

The skill must cover, each as a short section:

1. **Taking the role:** `role.mjs take <this session's id> "<managerTitle>"`; set the session's title; set the project's `level` to `managed` if it is `basics` (a commit on `main`, on Jason's yes); open the milestone for the next release (`gh api` to create it) if none is open.
2. **Running notes:** the milestone's description holds the merge order and every number handed out. Read it first; update it whenever either changes.
3. **Handing out:** a counter is the highest number in its folder on `origin/main`, plus those already noted, plus one. The dev server goes to one session at a time.
4. **Receiving a hand-over:** put the issue in the milestone, label it `handed-over`; when merged into `releaseBranch(version)`, label it `in-release`. Read files git merged by itself, not only the conflicted ones.
5. **Before shipping:** run `commands.check` on the release branch; list every finished branch that is not going and ask Jason about each; run `/code-review` on the release, and a Codex second opinion when Jason asks for one.
6. **Shipping:** only on Jason's yes; the project's own `commands.ship`; confirm with `commands.live` that production runs the commit; tag with `next-version.mjs release`; close the milestone; issues close by their `Reports:` lines, never by hand.
7. **A patch:** the standard's patch rule; `commands.patch` when the project has one; no milestone.
8. **After shipping:** tell the sessions that were waiting; write one line to each of the project's Keep efforts with the Keep connector's `leave_off` ("Dec 12: v0.53.0 shipped: …"); offer to archive finished sessions; then hand the role to a fresh session: it takes the role itself, and this one stops shipping.
9. **Retaking the role** after a resume: the same `role.mjs take`.

- [ ] **Step 1: Write the failing test:** triggers `"release manager"`, `"start a release manager"`, `"ship the release"`; must say `/role\.mjs take/`, `/milestone/`, `/in-release/`, `/Jason's yes/i`, `/leave_off/`, `/never by hand/`; every section heading above is present.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Write the skill.
- [ ] **Step 4:** Run. Expected: PASS; `claude plugin validate` clean.
- [ ] **Step 5:** Commit: "The release manager: taking the role, handing out, assembling, shipping, handing on".

---

### Task 11: `adopt`

**Files:**
- Create: `plugins/devkit/skills/adopt/SKILL.md`
- Modify: `test/skills.test.mjs`

**Interfaces:**
- Consumes: `audit.mjs`, `labels.mjs ensure`, the two templates, `STANDARD.md`.

The skill must instruct, in order:

1. Find where the checkout stands. Run `audit.mjs` and read how the project checks and ships today (`package.json` scripts, `DEPLOYMENT.md`, the workflows, `CLAUDE.md`).
2. Show Jason one table: the standard, this project, what would change, what stays. Below it, how the project ships today in two lines, and the settings file as it would be written. Changes outside the repo (labels, a milestone, a tag, a branch rename, a host setting) are listed apart.
3. Wait for his yes.
4. In the repo, on `chore/<issue>-adopt-toolkit` in a worktree, with an issue made for it: write `.claude/dev-toolkit.json`; put the template between its markers in `CLAUDE.md` (make the file if there is none), then use `claude-md-management` to cut what `STANDARD.md` now covers, showing Jason the cut; replace any `release-manager-session.md` memory note with a pointer to `/devkit:release-manager` plus only the facts special to the project.
5. Outside the repo, one at a time, each on his yes: `labels.mjs ensure`; the tag for the live version on the commit production runs; the milestone for the next release; the `production` rename (all of: the workflows, the docs, a new `production` branch at the old `release` commit, and deleting `release` only after one green deploy from `production`).
6. A release under way is not interrupted: label and place its open issues; leave its branches' names; put off anything that touches shipping until it is out.
7. Name the plugins the audit found that steer against the standard; turning one off is Jason's. Where `remote-control` is not ok, propose removing the line that turns it off. Say where the two switches are: the desktop app's "Connect new sessions to Remote Control" (Settings, Code), and `remoteControlAtStartup: true` in `~/.claude/settings.json` for terminal sessions; a project's own settings can only turn it off, never on. Changing either is Jason's, or done on his yes.
8. Hand the branch over like any other change.
9. For a folder that is not yet a repo: `git init -b main`, the settings at `basics`, `v0.1.0` as the first version, and `gh repo create --private` on his yes.

- [ ] **Step 1: Write the failing test:** triggers `"bring this project up to standard"`, `"integrate our best practices toolkit"`, `"adopt the toolkit"`, `"new project"`; must say `/audit\.mjs/`, `/Remote Control/`, `/one at a time/`, `/production/`, `/claude-md-management/`, `/not interrupted/`; must not say `/git push origin main/`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Write the skill.
- [ ] **Step 4:** Run. Expected: PASS; `claude plugin validate` clean.
- [ ] **Step 5: Rehearse it.** Copy the Analyzer to a throwaway folder (`git clone "C:/Software Development/nsb-truss-solver-app" <temp>`, remote removed so nothing can be pushed), start `claude` there, say "integrate our best practices toolkit and bring this project up to standard". Expected: the table appears before any change; it names `release` to `production`, the missing tag `v0.52.0`, the missing labels and the settings file. Fix the skill's wording where the rehearsal went wrong and rerun the tests.
- [ ] **Step 6:** Commit: "Bringing a project up to standard, or starting one".

---

### Task 12: A new project in one step

Added 2026-12-09 on Jason's word ("a streamlined process for repo creation"). See the spec's "A new project in one step".

**Files:**
- Create: `plugins/devkit/config.json`, `plugins/devkit/scripts/new-project.mjs`, `test/new-project.test.mjs`
- Modify: `plugins/devkit/skills/adopt/SKILL.md` (step 9 calls this script), `test/skills.test.mjs`

**Interfaces:**
- Consumes: `slug` (Task 3), `ensureLabels` (Task 4), `validateSettings` (Task 2), `Exec`.
- Produces: `config.json` = `{ "owner": "jasonrobertfox", "projectsRoot": "C:/Software Development", "visibility": "private" }`; `planNewProject(input: { name: string; slug?: string; effort?: string; config: ToolkitConfig; toolkitVersion: string }): { dir: string; repo: string; files: Record<string, string> }` (pure); `createProject(plan, exec: Exec): void`. Command line: `node new-project.mjs --name "<Name>" [--slug <slug>] [--effort "<Keep effort>"] [--dry-run]`.

`createProject`, in order: refuse if `dir` exists; refuse if `gh repo view <repo>` succeeds; make the folder and write the files; `git init -b main`, add, commit "The project's first commit: the development toolkit's basics"; `gh repo create <repo> --private --source . --push`; `ensureLabels`. The files: `.claude/dev-toolkit.json` (level `basics`, `commands.check` `"echo no checks yet"`), `CLAUDE.md` holding the template between its markers, `.gitignore` (`.env`, `node_modules`, `.claude/worktrees`), `README.md` (the name as a heading).

- [ ] **Step 1: Write the failing tests:**

```js
const plan = planNewProject({ name: 'Tank Level Alarm', effort: 'Wood Boiler', config, toolkitVersion: '0.1.0' });
assert.equal(plan.repo, 'jasonrobertfox/tank-level-alarm');
assert.ok(plan.dir.endsWith('tank-level-alarm'));
const s = JSON.parse(plan.files['.claude/dev-toolkit.json']);
assert.deepEqual(validateSettings(s), []);
assert.equal(s.level, 'basics'); assert.deepEqual(s.keepEfforts, ['Wood Boiler']);
assert.match(plan.files['CLAUDE.md'], /<!-- devkit:start -->/);
assert.match(plan.files['.gitignore'], /^\.env$/m);
```

And with `config.projectsRoot` set to a temp folder whose name has a space, and a `fakeExec` for `gh`: `createProject` writes the four files, leaves a repo on `main` with one commit, and calls `gh repo view`, then `gh repo create … --private --source . --push`, then the label calls, in that order; a second run throws `/already exists/` and calls nothing; `gh repo view` succeeding throws `/already on GitHub/` before any folder is made; `--dry-run` prints the plan and makes nothing.

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Update `adopt`'s step 9: Jason saying "start a new project called X" is his yes for the private repo, so the skill runs this script without asking again, then says what it made. Add to `adopt`'s test: must say `/new-project\.mjs/`.
- [ ] **Step 4:** Run. Expected: PASS. Run it once with `--dry-run --name "Scratch Lark"`; expected: the plan printed, nothing made.
- [ ] **Step 5:** Commit: "A new project in one step: folder, settings, first commit, private repo, labels".

---

### Task 13: `improve-toolkit`, and the toolkit's own first version

**Files:**
- Create: `plugins/devkit/skills/improve-toolkit/SKILL.md`, `README.md`, `.claude/dev-toolkit.json` (the toolkit's own, `basics`)
- Modify: `test/skills.test.mjs`, `CHANGELOG.md`

**Interfaces:**
- Consumes: `audit.mjs`, `next-version.mjs`, `npm test`.

`improve-toolkit` must instruct: the change is made in `C:\Software Development\nsb-dev-toolkit`, on a `feat/` or `fix/` branch in a worktree of it, never in its main checkout, which every project's sessions are running; `npm test` green; `audit.mjs --cwd` run against every project that has a settings file (it only reads) to see what the change would newly flag; show Jason the change; on his yes merge to `main`, raise `plugin.json`'s version, add a `CHANGELOG.md` entry that says whether projects have to do anything, tag `vX.Y.Z`, push; the change is live in each project at its next session start, or now with `/reload-plugins`; to put the last good version back, check out its tag in the clone.

`README.md`: what the toolkit is in five lines, the install commands recorded in Task 1, the layout, `npm test`.

- [ ] **Step 1: Write the failing test:** triggers `"improve the toolkit"`, `"change the toolkit"`, `"fix the toolkit"`; must say `/worktree/`, `/npm test/`, `/CHANGELOG/`, `/reload-plugins/`, `/check out its tag/`. One more test over all five skills: none mentions a script that does not exist, and none but `release-manager` contains the command `git push origin main`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Write the skill, the README and the toolkit's own settings file.
- [ ] **Step 4:** Run `npm test`. Expected: every test passes. `claude plugin validate` clean.
- [ ] **Step 5:** Add the `0.1.0` entry to `CHANGELOG.md`. Commit: "Changing the toolkit from any project, and version 0.1.0". On Jason's yes: tag `v0.1.0` and push `main` and the tag.

---

### Task 14: Adopt it on the Timber Frame Analyzer, with Jason

This task is done with Jason, in a session opened in `C:\Software Development\nsb-truss-solver-app`. Nothing in it is automatic.

**What is true there on 2026-12-09** (check again before acting): repo `jasonrobertfox/japanese-carpentry-learn-build`; `main` and `release` at `a46a367`, which is 0.52.0; no tags; only GitHub's default labels; open issues #1, #2, #3; one feature under way on `claude/app-rename-branding-8df68c`; a release manager session already open; work that is not committed in the main checkout, which is not ours; the branch `release` named in `.github/workflows/ci.yml` (line 11), `.github/workflows/deploy.yml` (lines 23, 73, 135, 187, 219 and its comments), `DEPLOYMENT.md` and `NOTES.md`; a second clone of the same repo at `C:\Software Development\japanese-carpentry-learn-build`.

- [ ] **Step 1:** Say "integrate our best practices toolkit and bring this project up to standard". Expected: the audit's table and the proposed settings: `level` `managed`, `keepEfforts` `["Joinery Library"]`, `branches.production` `"production"`, `commands.check` `"npm run typecheck && npm run lint && npm test"`, `guard.commands` `[]`.
- [ ] **Step 2:** On Jason's yes, the in-repo changes on `chore/<issue>-adopt-toolkit`: the settings file, the `CLAUDE.md` section (the repo has no `CLAUDE.md`; it is made), the workflow and doc edits for `production`, and the memory note in both project memory folders cut to a pointer. Run the project's check command; expected: green.
- [ ] **Step 3:** One at a time, on his yes: the five labels; the tag `v0.52.0` on `a46a367`; the milestone `v0.53.0`, with #2 and #3 in it labelled `building` (the app rename) and #1 left for him to place.
- [ ] **Step 4:** The release manager session takes the role with `/devkit:release-manager`. In a second session, ask for `git push origin main`; expected: stopped, naming the release manager.
- [ ] **Step 5:** The adopt branch is handed over and shipped by the release manager like any change. Only then, on Jason's yes: push `production` at the shipped commit, watch one green deploy from it, and delete `release` on GitHub and here.
- [ ] **Step 6:** Tell Jason about the second clone and ask whether it should go; do not remove it.
- [ ] **Step 7:** Note in the toolkit's `CHANGELOG.md` what the first adoption showed was wrong or missing, and fix it with `/devkit:improve-toolkit`.

---

### Task 15: Light and full shipping (runs after Task 9, before Task 10)

**Files:**
- Modify: `plugins/devkit/scripts/lib/settings.mjs`, `plugins/devkit/templates/dev-toolkit.json`, `plugins/devkit/scripts/audit.mjs`, `plugins/devkit/hooks/session-start.mjs`, `plugins/devkit/STANDARD.md`, `plugins/devkit/templates/claude-md-section.md` (only if it says anything about how heavy a ship is), and their tests `test/settings.test.mjs`, `test/audit.test.mjs`, `test/session-start.test.mjs`, `test/skills.test.mjs`.

**Interfaces:**
- Produces: `Settings.shipping: 'light' | 'full'` (default `'light'`). `validateSettings`: `shipping`, when present, must be one of the two; when it is `full`, `commands.ship` and `commands.rollback` are required. The audit's `milestone` check is ok when `shipping` is `light`, or an open milestone named `vX.Y.Z` exists (the level no longer decides it). The start line names both, e.g. "managed, ships light". `STANDARD.md` gains a section "Shipping" with the light steps and the full steps as numbered lists, which `hand-over` and `release-manager` point at; a section "Checking" with the rules of the spec's "Checks run once" (naming `scripts/check.mjs`); and, under sessions, the rules of the spec's "Batches, overlap and one-way hand-over" (naming `scripts/overlap.mjs`); its "two levels" section says the level decides who ships and `shipping` decides how heavy.

- [ ] **Step 1: Write the failing tests:** `readSettings` fills `shipping: 'light'`; `validateSettings` rejects `shipping: 'heavy'`; `full` without `commands.rollback` is a problem naming `commands.rollback`; `full` with both commands passes; `validateSettings({})` still returns 5 problems; the template still validates and says `"shipping": "light"`. Audit: a managed, light project with no milestone passes `milestone`; a basics, full project with no milestone fails it; still thirteen. Start line: "ships light" / "ships full" appears with the level, still at most six lines. `STANDARD.md`: has a "Shipping" section naming `light`, `full`, `commands.check`, `commands.ship`, `commands.rollback`, `/code-review`, `/security-review`; still under 140 lines (the limit rises from 120).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS; `claude plugin validate` clean.
- [ ] **Step 5:** Commit: "Two weights of shipping: light by default, full where others use the app".

---

### Task 16: A check that runs once, and the overlap report (runs alongside Task 15; its own files only)

**Files:**
- Create: `plugins/devkit/scripts/check.mjs`, `plugins/devkit/scripts/overlap.mjs`, `test/check.test.mjs`, `test/overlap.test.mjs`

**Interfaces:**
- Consumes: `readSettings`, `run`, `isMain`, `tempRepo`.
- Produces:
  - `codeId(projectDir): string` — an id for the code exactly as it stands: every tracked file with its uncommitted changes and every untracked file that is not ignored. Computed without touching the real index (for example `git add -A` and `git write-tree` under a throwaway `GIT_INDEX_FILE`). Two worktrees holding the same files give the same id.
  - `check(projectDir, { dataDir, again?: boolean, runCommand }): { ran: boolean, ok: boolean, seconds: number, at: string, codeId: string }` — `runCommand(command, cwd): { ok: boolean }` is injected so tests do not run a shell. Receipts live in `<dataDir>/checks/<owner>__<name>.json`, keyed by code id and command, the last 50 kept.
  - Command line: `node check.mjs --cwd <dir> --data <dir> [--again] [--status]`. Runs `commands.check` through the shell with its output shown, exits with its result. `--status` only reports whether this code has a receipt.
  - `overlap(projectDir, { paths?: string[] }): { branch: string, worktree: string | null, files: string[], shared: string[] }[]` — every other local or remote-tracking branch holding commits `origin/<main>` lacks (never the main, production or `release/v*` branches), the files it changes since its merge base with `origin/<main>`, and which of them this branch (its commits and its uncommitted changes) or the given `paths` (a file, or a folder prefix) also touch. Local refs only.
  - Command line: `node overlap.mjs --cwd <dir> [--paths <a> <b> …] [--json]`. Prints one block per branch that shares files, or "No other unfinished branch touches these files." Always exits 0.

- [ ] **Step 1: Write the failing tests.** Check: first call runs and records (`ran: true`); second call on the same code does not run (`ran: false, ok: true`) and `runCommand` was called once; editing a tracked file, or adding an untracked file, changes the id and runs again; an ignored file does not; a failing run leaves a failure receipt, the next call on the same code returns `ran: false, ok: false` without running, and with `again: true` runs; a different `commands.check` runs again; a second worktree of the same repo at the same commit reuses the receipt; the real index is untouched (`git status --porcelain` and `git diff --cached --name-only` unchanged, a staged file still staged); no settings file is a plain error. Command line as a process with a real tiny command (`node -e "process.exit(0)"`), in a folder with a space: exit 0 and the second run says it was not run again; with `node -e "process.exit(3)"`: exit non-zero. Overlap: two branches touching one shared file and one each → shared lists the one file; a branch with no commits beyond main is not listed; uncommitted changes on this branch count; `--paths src/` matches files under it; main, production and `release/v0.1.0` are never listed; no `origin/main` ref falls back to the local main branch.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: "A check that runs once on the same code, and a report of branches touching the same files".

---

### Task 17: The board of work in flight (runs after Tasks 15 and 16)

**Files:**
- Create: `plugins/devkit/scripts/lib/work.mjs`, `plugins/devkit/scripts/work.mjs`, `test/work.test.mjs`
- Modify: `plugins/devkit/hooks/session-start.mjs`, `test/session-start.test.mjs`, `plugins/devkit/STANDARD.md`, `test/skills.test.mjs`

**Interfaces:**
- Consumes: `readSettings`, `run`, `isMain`, `overlap(projectDir, { paths })` from Task 16, `tempRepo`.
- Produces:
  - `readWork(dataDir, repo): Entry[]` where `Entry = { branch, sessionId, title, issues: number[], paths: string[], state: 'building' | 'handed-over', since: string }`. File: `<dataDir>/work/<owner>__<name>.json`. Unreadable or corrupt counts as empty. Writes are atomic.
  - `claim(dataDir, repo, { branch, sessionId, title, issues, paths }): Entry` (replaces an entry for the same branch, keeps its `since`), `setState(dataDir, repo, branch, state): Entry` (throws plainly when the branch has no entry), `drop(dataDir, repo, branch): void`.
  - `board(projectDir, dataDir): Row[]` — each entry whose branch still exists and is not merged into the main ref, with `files` (what the branch has changed, from `overlap`'s reading) and `overlapsWith: string[]` (other entries whose claimed paths or changed files share a file or a folder prefix with this one's). Entries whose branch is gone or merged are removed from the file as a side effect.
  - Command line: `node work.mjs claim <branch> --session <id> --title "<t>" [--issues 12,13] [--paths <a> <b> …] --cwd <dir> --data <dir>`, `hand-over <branch>`, `drop <branch>`, `list [--json]`. `list` prints one line per row: branch, state, issues, area, the count of files changed, and `overlaps with <branch>` where it does; or "No work in flight." Bad arguments exit non-zero with a plain message.
  - `startLine` gains `work?: { branch, paths, state }[]`: one more line, "In flight: feat/12-bills (src/bills), fix/14-login (handed over)", at most three then "+N more", left out when empty and never listing the session's own branch. The line limit rises from six to seven. The hook reads the file only: no git beyond what it already runs, no network.
  - `STANDARD.md`, under sessions: claim your area at start with `work.mjs claim`; read the board before touching a file outside your area; the release manager acts only on handed-over work and never checks work in progress; in a full project it starts when the owner says the batch is closed. Its line cap stays 160.

- [ ] **Step 1: Write the failing tests.** claim then readWork returns the entry; a second claim for the same branch replaces it and keeps `since`; setState to `handed-over`; setState on an unknown branch throws a plain message; drop removes it; a corrupt file reads as empty and the next claim rewrites it; two projects do not share a file. board: an entry whose branch was deleted is gone from the result and from the file; an entry whose branch is merged into main likewise; an entry with no commits yet is still listed, with `files: []`; two entries claiming `src/bills` and `src/bills/list.js` overlap; an entry's changed file inside another's claimed folder overlaps; unrelated areas do not. Command line as a process in a folder with a space: claim, list shows it, hand-over, list shows "handed over", drop, list says "No work in flight."; a missing `--session` exits non-zero without a stack trace. startLine: the "In flight:" line with two entries; four entries print three and "+1 more"; the session's own branch is left out; empty work adds no line; at most seven lines. STANDARD.md names `work.mjs` and says "handed over" and "work in progress"; still at most 160 lines.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS; `claude plugin validate` clean.
- [ ] **Step 5:** Commit: "A board of work in flight that every session reads at start".

---

### Task 18: Setting up a batch of work in one step (runs after Task 17)

**Files:**
- Create: `plugins/devkit/scripts/start-work.mjs`, `plugins/devkit/templates/work-brief.md`, `test/start-work.test.mjs`

**Interfaces:**
- Consumes: `readSettings`, `branchName`, `sessionTitle`, `claim` and `board` from Task 17, `overlap` from Task 16, `setStatus` from Task 4, `run`, `isMain`, `tempRepo`, `fakeExec`.
- Produces:
  - `planWork(projectDir, dataDir, { type, issue, title, issues?, paths?, exec }): { branch, worktree, sessionTitle, brief, clashes: { branch: string, shared: string[] }[] }` — changes nothing. `worktree` is `<main checkout root>/.claude/worktrees/<branch with / as ->`. `clashes` lists board entries and unfinished branches that share files or folders with `paths`. Refuses plainly: a branch or worktree of that name already exists; the type is not feat, fix or chore; the issue is not a positive whole number.
  - `startWork(plan, { projectDir, dataDir, exec, force?: boolean }): { branch, worktree, sessionTitle, brief }` — refuses when `plan.clashes` is not empty unless `force`; then `git fetch origin <main>` (a failed fetch is reported and it carries on from the local ref), `git worktree add <worktree> -b <branch> origin/<main>`, the board entry (state `building`, no session id yet), and each issue's status label set to `building` (a label failure is reported, not fatal). If the worktree step fails nothing else is done.
  - `templates/work-brief.md` with placeholders `{{title}}`, `{{branch}}`, `{{issues}}`, `{{paths}}`, `{{check}}`: the first message of a work session. It says: the issues this session answers; the area it owns and that it touches nothing outside it without one message to the release manager first; every commit ends `Reports: #n`; while building, run only the focused tests for what it changes; when the work is done, show it to the owner, and on his OK use the `hand-over` skill; it never pushes the main or production branch and never merges a pull request. Under 30 lines.
  - Command line: `node start-work.mjs --type <feat|fix|chore> --issue <n> --title "<t>" [--issues 12,13] [--paths <a> <b> …] [--force] [--dry-run] [--json] --cwd <dir> --data <dir>`. Prints the worktree folder, the branch, the session title, then the brief. With clashes and no `--force`: prints them and exits 2, having made nothing.

- [ ] **Step 1: Write the failing tests.** In a temp repo with a fake `gh`: planWork gives `feat/12-bills-list`, the worktree path under the main checkout's root (also when run from inside another worktree), the title `#12 Bills list`, a brief naming the issues, the paths and the check command, with no `{{` left; it makes nothing. startWork makes the worktree on the new branch at the main ref, the board entry with state `building`, and calls the label change for each issue; the main checkout's branch and status are unchanged. A clash (another board entry claiming the same folder) refuses and makes nothing; with force it proceeds. An existing branch refuses. A failing label call still returns, with the failure named. A failing fetch still makes the worktree from the local ref. Command line as a process in a folder with a space: `--dry-run` prints the plan and makes nothing; a clash exits 2. The brief template is under 30 lines and never says "git push origin main".
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS; `claude plugin validate` clean.
- [ ] **Step 5:** Commit: "One step sets up a batch of work: branch, worktree, board entry, brief".
