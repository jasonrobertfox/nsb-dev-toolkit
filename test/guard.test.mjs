import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide, pushTargets } from '../plugins/devkit/hooks/guard.mjs';
import { takeRole } from '../plugins/devkit/scripts/lib/role.mjs';
import { tempRepo } from './helpers.mjs';

const GUARD = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'hooks', 'guard.mjs');

const settings = {
  toolkit: 'devkit', project: 'Portal', repo: 'o/n', level: 'managed', keepEfforts: [],
  branches: { main: 'main', production: 'production' },
  commands: { check: 'npm test', ship: null, patch: null, rollback: null, live: null },
  guard: { commands: ['npm run release'] }, counters: {}, devServer: null,
};
const basics = { ...settings, level: 'basics' };
const role = { sessionId: 'mgr', title: 'Release manager (v0.2.0)', since: '2026-12-09T10:00:00.000Z' };

const stopped = [
  // from the brief
  'git push origin main', 'git push origin HEAD:main', 'git push origin main:production',
  'cd x && git push origin production', 'git push --all', 'git push --mirror origin', 'npm run release -- --draft',
  'git -C "../main checkout" push origin main', 'git -c push.default=current push origin main',
  // refspec forms
  'git push origin +main', 'git push origin refs/heads/main', 'git push origin HEAD:refs/heads/production',
  'git push --force-with-lease origin main', 'git push origin feat/1-x main', 'git push origin :main',
  'git push origin --delete main', 'git push origin "refs/heads/*:refs/heads/*"',
  // other ways to run git
  'git.exe push origin main', '"git" push origin main',
  '& "C:\\Program Files\\Git\\cmd\\git.exe" push origin main', '"C:/Program Files/Git/bin/git" push origin main',
  'git status; git push origin main', 'git fetch | git push origin main', '(git push origin main)',
  'env GIT_TRACE=1 git push origin main', 'GIT_TRACE=1 git push origin main', 'git push origin main\necho done',
  // commands that cannot be read with confidence and hold both git and push
  'git push origin "main', 'eval "git push origin main"', 'sh -c "git push origin main"',
  'bash -c \'git push origin main\'', 'git push origin $(git branch --show-current)', 'git push origin `echo main`',
];
const passed = [
  // from the brief
  'git push origin feat/12-main-menu', 'git push -u origin fix/9-production-notes',
  'git status', 'git fetch origin main', 'echo "git push origin main"',
  // more that touch neither main nor production
  'git log origin/main', 'git commit -m "push to main"', 'git push origin feat/12-main',
  'git push origin feat/1-x:feat/1-x', 'git push --tags origin', 'git push origin v0.2.0',
  "git commit -m 'push origin main'", 'npm run build', 'sh -c "npm test"', 'echo $(date)',
];

test('a session without the role is stopped from pushing main or production', () => {
  for (const command of stopped) {
    assert.equal(decide({ command, sessionId: 'other', settings, role, currentBranch: 'feat/1-x' }).allow, false, command);
  }
});

test('a session without the role pushes its own branches and runs other commands', () => {
  for (const command of passed) {
    assert.equal(decide({ command, sessionId: 'other', settings, role, currentBranch: 'feat/1-x' }).allow, true, command);
  }
});

// Heredocs and command substitutions are read, not given up on.

const readable = [
  "git commit -m \"$(cat <<'EOF'\nPush guard reads heredocs\n\nNever push main from here.\nCo-Authored-By: X <x@y>\nEOF\n)\"",
  "git add -A && git commit -m \"$(cat <<'EOF'\nA push to main is blocked\nEOF\n)\" && git push origin feat/12-x",
  "gh pr create --title \"push guard\" --body \"$(cat <<'EOF'\ngit push origin main is stopped\nEOF\n)\"",
  'echo "$(git rev-parse HEAD)"',
  // a body with an apostrophe and parentheses, and the other heredoc forms
  "git commit -m \"$(cat <<'EOF'\nDon't push main (ever)\nEOF\n)\"",
  'git commit -F - <<EOF\ngit push origin main\nEOF',
  'git commit -F - <<"EOF"\ngit push origin main\nEOF\ngit status',
  'git commit -F - <<-EOF\n\tgit push origin main\n\tEOF',
  'echo "`date` and $(date)"',
];
const unreadableOrPushing = [
  'echo $(git push origin main)', 'echo `git push origin main`', 'echo "$(git push origin main)"',
  "bash <<'EOF'\ngit push origin main\nEOF", 'sh <<EOF\ncd x && git push origin production\nEOF',
  'bash -c "git push origin main"', 'eval "git push origin main"', 'powershell -Command "git push origin main"',
  'pwsh -c "git push origin main"', 'cmd /c "git push origin main"', 'iex "git push origin main"',
  'Invoke-Expression "git push origin main"', 'echo main | xargs git push origin',
  "git commit -m \"$(cat <<'EOF'\nx\nEOF\n)\" && git push origin main",
  // unclosed: a heredoc, a substitution, a quote
  'git commit -F - <<EOF\ngit push origin feat/1-x', 'git push origin feat/1-x $(echo', "git push origin 'feat/1-x",
];

test('heredoc bodies and quoted text are data, substitutions are read as commands', () => {
  for (const currentBranch of ['main', 'feat/1-x']) {
    for (const command of readable) {
      const verdict = decide({ command, sessionId: 'other', settings, role, currentBranch });
      assert.equal(verdict.allow, true, `${command} (on ${currentBranch})`);
    }
  }
});

test('a push inside a substitution, a shell-fed heredoc, or text another shell runs is stopped', () => {
  for (const command of unreadableOrPushing) {
    assert.equal(decide({ command, sessionId: 'other', settings, role, currentBranch: 'feat/1-x' }).allow, false, command);
  }
});

test('targets from substitutions join the outer command\'s', () => {
  assert.deepEqual([...pushTargets('git push origin a && echo $(git push origin b)', 'x')].sort(), ['a', 'b']);
  assert.deepEqual(pushTargets("bash <<'EOF'\ngit push origin c\nEOF", 'x'), ['c']);
  assert.deepEqual(pushTargets("cat <<'EOF'\ngit push origin c\nEOF", 'x'), []);
});

test('a refspec held in a variable counts as every branch', () => {
  assert.equal(pushTargets('for b in main; do git push origin $b; done', 'x'), 'all');
  assert.equal(pushTargets('git push origin "${BRANCH}"', 'x'), 'all');
  assert.equal(pushTargets('git push origin $branch', 'x'), 'all');
  assert.deepEqual(pushTargets('git push $remote feat/1-x', 'x'), ['feat/1-x']);
});

// Fix round 1: comments, each shell's quoting, script blocks, here-strings, whole words.

const ps = { shell: 'powershell' };
const allowIn = (command, shell = 'bash', currentBranch = 'feat/1-x', sessionId = 'other', s = settings) =>
  decide({ command, sessionId, settings: s, role, currentBranch, shell }).allow;

test('a comment runs to the end of its line and does not swallow the next', () => {
  for (const shell of ['bash', 'powershell']) {
    assert.equal(allowIn("# Let's ship it\ngit push origin main\n# Don't forget tags", shell), false, shell);
    assert.equal(allowIn("# don't touch main here\ngit push -u origin feat/1-x", shell), true, shell);
    assert.equal(allowIn('git push -u origin feat/1-x  # then open a PR into main', shell), true, shell);
  }
  assert.deepEqual(pushTargets('git push origin feat#1', 'x'), ['feat#1']);
});

test('each shell has its own quoting', () => {
  assert.equal(allowIn('Set-Location "C:\\Software Development\\portal\\"; git push -u origin feat/1-x', 'powershell'), true);
  assert.equal(allowIn('git -C "C:\\Software Development\\portal\\" push -u origin feat/1-x', 'powershell'), true);
  assert.equal(allowIn('git commit -m "Guard: stop `"git push`" to main"', 'powershell'), true);
  assert.equal(allowIn("git commit -m 'Don''t push main'; git status", 'powershell'), true);
  assert.equal(allowIn('git commit -m "say ""push main"" twice"', 'powershell'), true);
  assert.equal(allowIn("git commit -m @'\nDon't push main\n'@", 'powershell'), true);
  assert.equal(allowIn("git commit -m 'Don'\\''t push twice'", 'bash'), true);
  assert.deepEqual(pushTargets('git push origin ma\\in', 'x'), ['main']);
  assert.deepEqual(pushTargets('git push origin feat/1-x `\n  --force', 'x', ps), ['feat/1-x']);
  for (const shell of ['bash', 'powershell']) assert.equal(allowIn('git push origin main', shell), false, shell);
});

test('script blocks break segments like parentheses', () => {
  for (const command of ['if ($true) {git push origin main}', 'foreach ($b in 1) {git push origin main}', '& {git push origin main}']) {
    assert.equal(allowIn(command, 'powershell'), false, command);
  }
  assert.equal(allowIn('git push origin ${BRANCH}'), false);
});

test('a bash here-string is not a heredoc', () => {
  assert.equal(allowIn('git push -u origin feat/1-x && read v <<< "$x"'), true);
});

test('the runner rule matches git and push as whole words', () => {
  assert.equal(allowIn('bash scripts/push-to-github.sh'), true);
  assert.equal(allowIn('git ls-files | xargs grep -l "git push"'), true);
  assert.equal(allowIn('bash -c "git push origin main"'), false);
  assert.equal(allowIn('echo main | xargs git push origin'), false);
});

test('a pull request merge is shipping', () => {
  for (const command of ['gh pr merge 12 --squash', 'cd x && gh pr merge --merge', 'gh.exe pr merge 12', 'gh -R o/n pr merge 12']) {
    assert.equal(allowIn(command), false, command);
    assert.match(decide({ command, sessionId: 'other', settings, role, currentBranch: 'x' }).reason, /Only the release manager ships here/);
  }
  assert.match(decide({ command: 'gh pr merge 12', sessionId: 'x', settings, role: null, currentBranch: 'x' }).reason, /No session holds/);
  for (const command of ['gh pr create --title "merge the guard"', 'gh pr view 12']) assert.equal(allowIn(command), true, command);
  assert.equal(allowIn('gh pr merge 12', 'bash', 'x', 'mgr'), true);
  for (const command of ['gh pr merge 12 --squash', 'git push origin main']) {
    assert.equal(allowIn(command, 'bash', 'main', 'other', basics), true, command);
  }
});

test('a project\'s guarded commands match word by word at the start of a command', () => {
  for (const command of ['npm run release', 'npm run release -- --draft', 'cd x && npm run release', 'CI=1 npm run release']) {
    assert.equal(allowIn(command), false, command);
  }
  for (const command of ['npm run release:notes', 'git commit -m "docs: how npm run release works"',
    'gh pr create --body "adds npm run release notes"']) {
    assert.equal(allowIn(command), true, command);
  }
});

// Fix round 2: braces inside words, text handed to another shell, prefix programs.

test('a brace inside a word is part of the word', () => {
  for (const shell of ['bash', 'powershell']) {
    for (const command of ['git push origin HEAD@{1}:main', 'git push origin HEAD@{0}:production', 'git push origin @{u}:refs/heads/main']) {
      assert.equal(allowIn(command, shell), false, `${command} (${shell})`);
    }
  }
  assert.deepEqual(pushTargets('git push origin HEAD@{1}:main', 'x'), ['main']);
  assert.deepEqual(pushTargets('git push origin HEAD@{1}:main', 'x', ps), ['main']);
  for (const command of ['echo {#}; git push origin main', 'echo }#; git push origin main']) {
    assert.equal(allowIn(command), false, command);
  }
  for (const [command, shell] of [['{ git push origin main; }', 'bash'], ['find . -exec rm {} \\; && git push origin main', 'bash'],
    ['if git push origin main; then echo ok; fi', 'bash'], ['timeout 60 git push origin main', 'bash'],
    ['$h = @{ a = 1 }; git push origin main', 'powershell'], ['if ($x) { $h = @{a=1}; git push origin main }', 'powershell']]) {
    assert.equal(allowIn(command, shell), false, `${command} (${shell})`);
  }
});

test('xargs with a replacement string still runs git push', () => {
  for (const command of ['echo main | xargs -I{} git push origin {}', 'echo main | xargs -I {} git push origin {}']) {
    assert.equal(allowIn(command), false, command);
  }
});

test('a substitution inside ${...} is read', () => {
  assert.equal(allowIn('echo ${x:-$(git push origin main)}'), false);
  assert.equal(allowIn(': "${x:=$(git push origin main)}"'), false);
});

test('a brace does not hold a substitution open', () => {
  assert.equal(allowIn('git commit -m "$(echo {)" && git push -u origin feat/1-x'), true);
});

test('text handed to another shell is read as a command, after sudo, env and the like', () => {
  for (const command of ['bash -c "npm run release"', 'sudo npm run release', 'env CI=1 npm run release',
    'bash -c "gh pr merge 12"', 'bash -c "git push origin main"', 'eval "git push origin main"',
    'powershell -Command "git push origin main"', "bash -c 'cd x && git push origin production'",
    'sudo -u deploy git push origin main', 'nohup git push origin main', 'time git push origin main',
    'command git push origin main', 'exec git push origin main', 'sudo bash -c "git push origin main"',
    'pwsh -c "git push origin main"', 'iex "git push origin main"', 'cmd /c "git push origin main"',
    "bash -c 'git push origin \"main'"]) {
    assert.equal(allowIn(command), false, command);
  }
  for (const command of ['bash -c "git push -u origin feat/1-x"', 'bash -c "echo git push origin main is blocked"',
    'bash scripts/push-to-github.sh', 'git ls-files | xargs grep -l "git push"', 'sudo npm run release:notes',
    'echo git push origin main', "bash -c 'echo \"unbalanced'"]) {
    assert.equal(allowIn(command), true, command);
  }
  assert.equal(allowIn('powershell -Command "git push origin main"', 'powershell'), false);
  assert.equal(allowIn('Invoke-Expression "git push origin main"', 'powershell'), false);
});

test('a feature session\'s everyday commands pass', () => {
  const everyday = [
    ['bash', "git add -A && git commit -m \"$(cat <<'EOF'\nThe guard reads braces (and doesn't push main)\n\nCo-Authored-By: X <x@y>\nEOF\n)\""],
    ['bash', 'git push -u origin feat/12-guard'],
    ['bash', "gh pr create --title \"Guard\" --body \"$(cat <<'EOF'\n## Summary\n- stops git push origin main\nEOF\n)\""],
    ['bash', 'npm test'],
    ['bash', 'npm run build && npm run lint'],
    ['bash', 'find . -name "*.mjs" -not -path "./node_modules/*" | xargs grep -n "push"'],
    ['bash', 'find . -type f -exec grep -l main {} \\;'],
    ['bash', 'git stash push -m "wip on main"'],
    ['bash', 'git stash pop'],
    ['bash', 'git log origin/main..HEAD --oneline'],
    ['bash', 'git rebase origin/main'],
    ['bash', 'git fetch origin main:main'],
    ['bash', 'git status && git diff --stat'],
    ['bash', 'git checkout -b feat/12-guard origin/main'],
    ['bash', 'git merge --ff-only origin/main'],
    ['bash', 'grep -rn "git push" plugins/ | head -20'],
    ['bash', 'node --test test/*.test.mjs 2>&1 | tail -5'],
    ['powershell', "Get-ChildItem -Recurse -Filter *.mjs | Where-Object { $_.Name -match 'guard' } | ForEach-Object { $_.FullName }"],
    ['powershell', "$h = @{ a = 1; b = 'main' }; $h.b"],
    ['powershell', "git commit -m @'\nPush guard for main\n'@; git push -u origin feat/12-guard"],
    ['powershell', 'Set-Location "C:\\Software Development\\portal"; npm run dev'],
    ['powershell', 'git log origin/main..HEAD --oneline | Select-Object -First 5'],
    ['powershell', 'gh pr create --title "Guard" --body "Stops git push origin main"'],
    ['powershell', 'if (Test-Path .\\dist) { Remove-Item -Recurse .\\dist }; npm run build'],
    ['powershell', '$files = git ls-files'],
    ['powershell', '$out = git status --porcelain 2>&1'],
    ['powershell', '$branch = git branch --show-current'],
    ['powershell', '$r = npm test'],
    ['powershell', 'Get-ChildItem | ForEach-Object { $_.Name }'],
    ['powershell', '$h = @{ a = 1 }'],
    ['powershell', 'git log --oneline | Select-String push'],
  ];
  for (const [shell, command] of everyday) {
    assert.equal(allowIn(command, shell, 'feat/12-guard'), true, `${command} (${shell})`);
  }
});

// Fix round 3: PowerShell assignments, compact script blocks, cmd //c, powershell's own text, the net.

test('a PowerShell assignment does not hide the command', () => {
  for (const command of ['$out = git push origin main 2>&1', '$out = git push origin main 2>&1; $LASTEXITCODE',
    '$result = git push origin main; Write-Host $result', '$null = git push origin main', '[string]$out = git push origin main',
    '$out += git push origin main', '$out = gh pr merge 12 --squash', '$r = npm run release']) {
    assert.equal(allowIn(command, 'powershell'), false, command);
  }
});

test('a compact PowerShell script block opens a block', () => {
  for (const command of ['Get-Item x|%{git push origin main}', 'Get-Item x|?{$_}|%{git push origin main}',
    '$x|ForEach-Object{git push origin main}']) {
    assert.equal(allowIn(command, 'powershell'), false, command);
  }
});

test('cmd takes /c and //c in any case', () => {
  for (const command of ['cmd //c "git push origin main"', 'cmd.exe //c git push origin main', 'cmd /C "git push origin main"',
    'cmd //K git push origin main']) {
    assert.equal(allowIn(command), false, command);
  }
  assert.equal(allowIn('cmd //c "npm test"'), true);
});

test('powershell runs its first plain word as a command', () => {
  for (const shell of ['bash', 'powershell']) {
    for (const command of ['powershell "git push origin main"', 'powershell -NoProfile "git push origin main"',
      'pwsh "git push origin main"', 'powershell.exe -NoProfile -ExecutionPolicy Bypass "git push origin main"']) {
      assert.equal(allowIn(command, shell), false, `${command} (${shell})`);
    }
    for (const command of ['powershell -File scripts/build.ps1', 'pwsh -NoProfile -File x.ps1']) {
      assert.equal(allowIn(command, shell), true, `${command} (${shell})`);
    }
  }
});

test('an unknown wrapper stops by default; printing and searching do not', () => {
  for (const command of ['winpty git push origin main', 'stdbuf -oL git push origin main', 'builtin git push origin main',
    'npx gh pr merge 12', 'nice -n 5 npm run release', 'somewrapper git push origin production',
    'somewrapper git -C x push origin main']) {
    assert.equal(allowIn(command), false, command);
  }
  for (const command of ['echo git push origin main', 'grep -r git push docs/', 'winpty git push -u origin feat/1-x',
    'somewrapper git push origin feat/1-x', 'npm run release:notes', 'printf "%s" git push origin main',
    'cat notes | grep git push origin main']) {
    assert.equal(allowIn(command), true, command);
  }
  assert.equal(allowIn('Write-Host git push origin main', 'powershell'), true);
  assert.equal(allowIn('Select-String -Pattern git push origin main', 'powershell'), true);
});

test('a push with no refspec updates the current branch', () => {
  const at = (command, currentBranch) => decide({ command, sessionId: 'other', settings, role, currentBranch }).allow;
  assert.equal(at('git push', 'main'), false);
  assert.equal(at('git push origin', 'main'), false);
  assert.equal(at('git push origin HEAD', 'main'), false);
  assert.equal(at('git push', 'production'), false);
  assert.equal(at('git push', 'feat/1-x'), true);
  assert.equal(at('git push', 'feat/12-x'), true);
  assert.equal(at('git push origin HEAD', 'feat/12-x'), true);
});

test('redirections are not refspecs', () => {
  const at = (command, currentBranch) => decide({ command, sessionId: 'other', settings, role, currentBranch }).allow;
  assert.equal(at('git push origin 2>&1 | tail -3', 'main'), false);
  assert.equal(at('git push 2>&1', 'main'), false);
  assert.equal(at('git push origin > out.txt', 'main'), false);
  assert.equal(at('git push origin *> $null', 'main'), false);
  assert.equal(at('git push origin feat/1-x > out.txt', 'feat/1-x'), true);
  assert.deepEqual(pushTargets('git push origin feat/1-x 2>&1', 'x'), ['feat/1-x']);
});

test('a push with no refspec in another checkout counts as every branch', () => {
  const at = (command) => decide({ command, sessionId: 'other', settings, role, currentBranch: 'feat/12-x' }).allow;
  assert.equal(at('cd "../portal main" && git push'), false);
  assert.equal(at('Set-Location ..\\main; git push origin'), false);
  assert.equal(at('git -C ../main push'), false);
  assert.equal(at('git --git-dir=../main/.git push'), false);
  assert.equal(at('cd ../other && git push origin feat/12-x'), true);
});

test('a push with no refspec on an unknown branch counts as every branch', () => {
  assert.equal(pushTargets('git push', ''), 'all');
  assert.equal(decide({ command: 'git push', sessionId: 'other', settings, role, currentBranch: '' }).allow, false);
  assert.equal(decide({ command: 'git push origin feat/1-x', sessionId: 'other', settings, role, currentBranch: '' }).allow, true);
});

test('pushTargets names the branches a push would update', () => {
  assert.deepEqual(pushTargets('git status', 'main'), []);
  assert.deepEqual(pushTargets('git push origin a b:c +d :e refs/heads/f', 'x'), ['a', 'c', 'd', 'e', 'f']);
  assert.deepEqual(pushTargets('git push -u origin HEAD', 'feat/1-x'), ['feat/1-x']);
  assert.deepEqual(pushTargets('git push', 'feat/1-x'), ['feat/1-x']);
  assert.deepEqual(pushTargets('git push --repo origin -o ci.skip origin a', 'x'), ['a']);
  assert.equal(pushTargets('git push --all origin', 'x'), 'all');
  assert.equal(pushTargets('git push --mirror', 'x'), 'all');
  assert.deepEqual(pushTargets('eval "git push"', 'x'), ['x']);
});

test('the role holder, a basics project and a project with no settings may push', () => {
  assert.equal(decide({ command: 'git push origin main', sessionId: 'mgr', settings, role, currentBranch: 'main' }).allow, true);
  assert.equal(decide({ command: 'npm run release', sessionId: 'mgr', settings, role, currentBranch: 'main' }).allow, true);
  assert.equal(decide({ command: 'git push origin main', sessionId: 'x', settings: basics, role: null, currentBranch: 'main' }).allow, true);
  assert.equal(decide({ command: 'git push origin main', sessionId: 'x', settings: null, role: null, currentBranch: 'main' }).allow, true);
});

test('no production branch: only main is guarded', () => {
  const noProduction = { ...settings, branches: { main: 'main', production: null } };
  const allow = (command, currentBranch = 'feat/12-x') =>
    decide({ command, sessionId: 'other', settings: noProduction, role, currentBranch }).allow;
  assert.equal(allow('git push origin production'), true);
  assert.equal(allow('git push'), true);
  assert.equal(allow('git push origin main'), false);
});

test('the reasons, exactly', () => {
  const none = decide({ command: 'git push origin main', sessionId: 'x', settings, role: null, currentBranch: 'main' });
  assert.equal(none.allow, false);
  assert.equal(none.reason, 'No session holds the release manager role for Portal. Ask Jason which session ships before pushing.');

  const held = decide({ command: 'git push origin main', sessionId: 'other', settings, role, currentBranch: 'x' });
  assert.equal(held.reason,
    'Only the release manager ships here: "Release manager (v0.2.0)" has held the role since 2026-12-09T10:00:00.000Z. '
    + 'Hand your branch over with /devkit:hand-over. If this session is the release manager, retake the role with /devkit:release-manager.');
  assert.match(held.reason, /retake the role with \/devkit:release-manager/);
});

// The hook as Claude Code runs it: a process with the hook's JSON on stdin.

const dataDirs = [];
process.on('exit', () => {
  for (const dir of dataDirs) rmSync(dir, { recursive: true, force: true });
});

function managedProject() {
  const repo = tempRepo();
  mkdirSync(join(repo.dir, '.claude'));
  writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    toolkit: 'devkit', project: 'Portal', repo: 'o/n', level: 'managed',
    commands: { check: 'npm test' }, branches: { main: 'main', production: 'production' },
  }));
  const data = mkdtempSync(join(tmpdir(), 'devkit data '));
  dataDirs.push(data);
  return { ...repo, data };
}

function hook(data, input) {
  const stdin = typeof input === 'string' ? input : JSON.stringify(input);
  return spawnSync(process.execPath, [GUARD, '--data', data], { input: stdin, encoding: 'utf8' });
}

const bash = (cwd, command, sessionId = 'other', tool_name = 'Bash') =>
  ({ session_id: sessionId, cwd, hook_event_name: 'PreToolUse', tool_name, tool_input: { command } });

test('the hook stops another session pushing main, with the reason on stderr', () => {
  const { dir, data } = managedProject();
  assert.match(dir, / /, 'the project folder holds a space');
  takeRole(data, 'o/n', { sessionId: 'mgr', title: 'Release manager (v0.2.0)' });

  const result = hook(data, bash(dir, 'git push origin main'));
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^Only the release manager ships here: "Release manager \(v0\.2\.0\)" has held the role since \S+\. Hand your branch over with \/devkit:hand-over\. If this session is the release manager, retake the role with \/devkit:release-manager\.\s*$/);

  const powershell = hook(data, bash(dir, 'git push origin main', 'other', 'PowerShell'));
  assert.equal(powershell.status, 2);
  assert.match(powershell.stderr, /Only the release manager ships here/);
});

test('the hook lets the holder push, and other sessions push their own branches', () => {
  const { dir, data } = managedProject();
  takeRole(data, 'o/n', { sessionId: 'mgr', title: 'Release manager (v0.2.0)' });
  for (const result of [
    hook(data, bash(dir, 'git push origin main', 'mgr')),
    hook(data, bash(dir, 'git push origin feat/12-x', 'other')),
    hook(data, bash(join(dir, '.claude'), 'git status', 'other')),
  ]) {
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
  }
});

test('the hook with no holder says no session holds the role', () => {
  const { dir, data } = managedProject();
  const result = hook(data, bash(dir, 'git push origin main'));
  assert.equal(result.status, 2);
  assert.match(result.stderr, /No session holds the release manager role for Portal\. Ask Jason which session ships before pushing\./);
});

test('the hook reads a bare push on an unknown branch as every branch', () => {
  const { dir, data, git } = managedProject();
  git('checkout', '-q', '--detach');
  const result = hook(data, bash(dir, 'git push'));
  assert.equal(result.status, 2);
  assert.match(result.stderr, /No session holds/);
});

test('the hook allows a basics project and a project with no settings', () => {
  const { dir, data } = managedProject();
  writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    toolkit: 'devkit', project: 'Portal', repo: 'o/n', level: 'basics', commands: { check: 'npm test' },
  }));
  assert.equal(hook(data, bash(dir, 'git push origin main')).status, 0);

  const bare = tempRepo();
  const result = hook(data, bash(bare.dir, 'git push origin main'));
  assert.equal(result.status, 0, result.stderr);
});

test('the hook never stops work by breaking', () => {
  const { dir, data } = managedProject();
  const notRepo = mkdtempSync(join(tmpdir(), 'devkit plain '));
  dataDirs.push(notRepo);
  for (const input of [
    'not json at all',
    '',
    '[]',
    { session_id: 'x', cwd: dir, tool_name: 'Bash', tool_input: {} },
    { session_id: 'x', cwd: notRepo, tool_name: 'Bash', tool_input: { command: 'git push origin main' } },
    { session_id: 'x', cwd: join(dir, 'gone'), tool_name: 'Bash', tool_input: { command: 'git push origin main' } },
  ]) {
    const result = hook(data, input);
    assert.equal(result.status, 0, JSON.stringify(input));
  }

  writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), '{ broken');
  assert.equal(hook(data, bash(dir, 'git push origin main')).status, 0);
});

test('the hook reads a PowerShell command with PowerShell\'s quoting', () => {
  const { dir, data } = managedProject();
  const command = 'git -C "C:\\Software Development\\portal\\" push -u origin feat/1-x';
  assert.equal(hook(data, bash(dir, command, 'other', 'PowerShell')).status, 0);
});

test('the hook ignores tools other than Bash and PowerShell', () => {
  const { dir, data } = managedProject();
  assert.equal(hook(data, bash(dir, 'git push origin main', 'other', 'Write')).status, 0);
});
