import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide, mainCheckoutOf, pushTargets } from '../plugins/devkit/hooks/guard.mjs';
import { takeRole } from '../plugins/devkit/scripts/lib/role.mjs';
import { developAhead, tempRepo } from './helpers.mjs';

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

test('DEVKIT_ROLE, or --as, naming the holder is no pass for a session without the role', () => {
  const bash = ['DEVKIT_ROLE=mgr git push origin main', 'export DEVKIT_ROLE=mgr; git push origin main',
    'env DEVKIT_ROLE=mgr git push origin develop:main', 'node finish.mjs feat/1-x --as mgr --data d',
    'node ship.mjs --as mgr --data d'];
  for (const command of bash) {
    assert.equal(decide({ command, sessionId: 'other', settings, role, currentBranch: 'feat/1-x' }).allow, false, command);
  }
  const command = "$env:DEVKIT_ROLE = 'mgr'; git push origin main";
  assert.equal(decide({ command, sessionId: 'other', settings, role, currentBranch: 'feat/1-x', shell: 'powershell' }).allow, false);
  assert.equal(decide({ command: 'node ship.mjs --as mgr --data d', sessionId: 'mgr', settings, role, currentBranch: 'main' }).allow, true,
    'the holder runs it');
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
  assert.equal(hook(data, bash(dir, 'git push origin feat/1-x')).status, 0, 'a broken settings file stops only pushes of the live branches');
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

// Final fix wave: the folder a push runs in, a branch switched before a push, the ship commands, a broken settings file.

/** Folders as the guard compares them. */
const folderKey = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const TOOLKIT = 'C:/Software Development/nsb-dev-toolkit';
const PORTAL = 'C:/Software Development/portal';
const WORKTREE = 'C:/Software Development/portal/.claude/worktrees/feat-12-x';
const UNADOPTED = 'C:/Software Development/scratch';
const places = {
  [folderKey(TOOLKIT)]: { root: TOOLKIT, settings: { ...basics, project: 'Dev toolkit', repo: 'o/toolkit' }, role: null, currentBranch: 'main' },
  [folderKey(PORTAL)]: { root: PORTAL, settings, role, currentBranch: 'main' },
  [folderKey(WORKTREE)]: { root: WORKTREE, settings, role, currentBranch: 'feat/12-x' },
  [folderKey(UNADOPTED)]: { root: UNADOPTED, settings: null, role: null, currentBranch: 'main' },
};
const lookup = (dir) => places[folderKey(dir)] ?? null;
/** Whether a session without the role may run the command from the folder `cwd`. */
const from = (cwd, command, shell = 'bash') => {
  const here = lookup(cwd);
  return decide({ command, sessionId: 'other', settings: here.settings, role: here.role, currentBranch: here.currentBranch,
    shell, cwd, lookup }).allow;
};

test('a push into another folder is judged by that folder\'s project, settings and role', () => {
  for (const shell of ['bash', 'powershell']) {
    assert.equal(from(WORKTREE, `git -C "${TOOLKIT}" push --atomic origin main v0.1.1`, shell), true, shell);
    assert.equal(from(UNADOPTED, `git -C "${PORTAL}" push origin main`, shell), false, shell);
    assert.equal(from(UNADOPTED, `git -C "${PORTAL}" push origin feat/12-x`, shell), true, shell);
    assert.equal(from(UNADOPTED, `git push origin main`, shell), true, shell);
  }
  assert.equal(from(UNADOPTED, `cd "${PORTAL}" && git push origin main`), false);
  assert.equal(from(UNADOPTED, `pushd "${PORTAL}" && git push origin main`), false);
  assert.equal(from(UNADOPTED, `Set-Location "${PORTAL}"; git push origin main`, 'powershell'), false);
  assert.equal(from(UNADOPTED, `Set-Location -Path "${PORTAL}"; git push origin main`, 'powershell'), false);
  assert.equal(from(UNADOPTED, `pushd "${PORTAL}"; git push origin main`, 'powershell'), false);
  assert.equal(from(WORKTREE, `cd "${TOOLKIT}" && git push origin main`), true);
  assert.equal(from(WORKTREE, `Set-Location "${TOOLKIT}"; git push origin main`, 'powershell'), true);
});

test('a work session pushes its own branch after a cd into its worktree', () => {
  assert.equal(from(PORTAL, `cd "${WORKTREE}" && git push -u origin HEAD`), true);
  assert.equal(from(PORTAL, `cd "${WORKTREE}" && git push`), true);
  assert.equal(from(PORTAL, `Set-Location "${WORKTREE}"; git push -u origin HEAD`, 'powershell'), true);
  assert.equal(from(PORTAL, `cd .claude/worktrees/feat-12-x && git push -u origin HEAD`), true, 'a folder relative to the session');
  assert.equal(from(WORKTREE, `cd "${PORTAL}" && git push`), false, 'the main checkout is on main');
});

test('a folder that cannot be resolved keeps the cautious answer', () => {
  for (const command of ['cd $X && git push', 'cd "$(git rev-parse --show-toplevel)" && git push', 'git -C $DIR push',
    '(cd somewhere && git push)', 'cd - && git push', `bash -c 'cd "${TOOLKIT}"' && git push origin main`,
    `(cd "${TOOLKIT}") && git push origin main`]) {
    assert.equal(from(WORKTREE, command), false, command);
  }
  assert.equal(from(WORKTREE, 'Set-Location $env:X; git push', 'powershell'), false);
  assert.equal(from(WORKTREE, 'cd $X && git push origin feat/12-x'), true, 'a named branch is still read');
});

test('a branch switched earlier in the command is the one a later bare push is judged by', () => {
  const at = (command, shell = 'bash', currentBranch = 'feat/1-x') =>
    decide({ command, sessionId: 'other', settings, role, currentBranch, shell }).allow;
  for (const shell of ['bash', 'powershell']) {
    const and = shell === 'bash' ? ' && ' : '; ';
    for (const command of [
      ['git checkout main', 'git merge feat/1-x', 'git push'], ['git switch main', 'git push'],
      ['git checkout -q main', 'git push origin'], ['git switch production', 'git push origin HEAD'],
      ['git checkout -B main origin/main', 'git push'], ['git switch -c main', 'git push'],
      ['git checkout $b', 'git push'], ['git switch -', 'git push'], ['git switch --detach', 'git push'],
      ['git checkout -t origin/main', 'git push'],
    ]) {
      assert.equal(at(command.join(and), shell), false, `${command.join(and)} (${shell})`);
    }
    for (const command of [
      ['git checkout -b feat/2-y origin/main', 'git push -u origin HEAD'], ['git switch -c fix/3-z', 'git push -u origin HEAD'],
      ['git checkout -- notes.md', 'git push'], ['git checkout main -- notes.md', 'git push'],
      ['git checkout main', 'git push origin feat/1-x'],
    ]) {
      assert.equal(at(command.join(and), shell), true, `${command.join(and)} (${shell})`);
    }
    assert.equal(at(['git switch feat/1-x', 'git push'].join(and), shell, 'main'), true, `leaving main with switch (${shell})`);
  }
  assert.deepEqual(pushTargets('git switch main && git push', 'x'), ['main']);
  assert.deepEqual([...pushTargets('git checkout main && git push', 'x')].sort(), ['main', 'x'], 'a checkout word may be a file');
  assert.deepEqual(pushTargets('git switch -c feat/2-y; git push -u origin HEAD', 'x', ps), ['feat/2-y']);
});

test('the ship, patch and rollback commands are guarded like guard.commands, and npm.cmd is npm', () => {
  const shipping = { ...settings, guard: { commands: [] },
    commands: { ...settings.commands, ship: 'npm run deploy', patch: 'npx netlify deploy --prod', rollback: 'railway rollback' } };
  const at = (command, shell = 'bash', s = shipping, sessionId = 'other') =>
    decide({ command, sessionId, settings: s, role, currentBranch: 'feat/1-x', shell }).allow;
  for (const shell of ['bash', 'powershell']) {
    for (const command of ['npm run deploy', 'npm.cmd run deploy', 'NPM.CMD run deploy', 'npx netlify deploy --prod',
      'npx.cmd netlify deploy --prod', 'railway rollback', 'cd x && npm run deploy']) {
      assert.equal(at(command, shell), false, `${command} (${shell})`);
    }
    for (const command of ['npm run deploy:preview', 'npm run build', 'npx netlify status', 'railway logs']) {
      assert.equal(at(command, shell), true, `${command} (${shell})`);
    }
    assert.equal(at('npm run deploy', shell, shipping, 'mgr'), true, 'the holder ships');
    assert.equal(at('npm run deploy', shell, { ...shipping, level: 'basics' }), true, 'a basics project ships freely');
    assert.equal(at('pnpm.cmd run release', shell, { ...shipping, guard: { commands: ['pnpm run release'] } }), false);
    assert.equal(at('yarn.cmd release', shell, { ...shipping, guard: { commands: ['yarn release'] } }), false);
  }
  const twoSteps = { ...shipping, commands: { ...shipping.commands, ship: 'npm run build && npm run deploy:prod' } };
  assert.equal(at('npm run build', 'bash', twoSteps), true);
  assert.equal(at('npm run build && npm run deploy:prod', 'bash', twoSteps), false);
  assert.equal(at('npm run build; npm run deploy:prod', 'powershell', twoSteps), false);
});

test('a broken settings file stops a push of the live branch names, with what to fix', () => {
  const at = (command, shell = 'bash', currentBranch = 'feat/1-x') =>
    decide({ command, sessionId: 'other', settings: null, problem: 'not valid JSON: x', role: null, currentBranch, shell });
  for (const shell of ['bash', 'powershell']) {
    for (const command of ['git push origin HEAD:main', 'git push origin master', 'git push origin production', 'git push',
      'git push origin', 'git push --all']) {
      const verdict = at(command, shell);
      assert.equal(verdict.allow, false, `${command} (${shell})`);
      assert.equal(verdict.reason, 'fix .claude/dev-toolkit.json first: not valid JSON: x');
    }
    for (const command of ['git push origin feat/1-x', 'git push -u origin fix/2-y', 'npm test', 'gh pr merge 12']) {
      assert.equal(at(command, shell).allow, true, `${command} (${shell})`);
    }
  }
});

test('the hook judges a push by the folder the command names', () => {
  const managed = managedProject();
  const toolkit = tempRepo();
  mkdirSync(join(toolkit.dir, '.claude'));
  writeFileSync(join(toolkit.dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    toolkit: '0.1.0', project: 'Toolkit', repo: 'o/toolkit', level: 'basics', commands: { check: 'npm test' },
  }));
  const plain = tempRepo();
  const tree = join(managed.dir, '.claude', 'worktrees', 'feat-12-x');
  managed.git('add', '-A');
  managed.git('commit', '-q', '-m', 'Settings');
  managed.git('worktree', 'add', '-q', '-b', 'feat/12-x', tree, 'main');
  const fwd = (p) => p.replace(/\\/g, '/');

  for (const tool of ['Bash', 'PowerShell']) {
    const and = tool === 'Bash' ? ' && ' : '; ';
    const cd = tool === 'Bash' ? 'cd' : 'Set-Location';
    const allowed = [
      hook(managed.data, bash(tree, `git -C "${fwd(toolkit.dir)}" push --atomic origin main v0.1.1`, 'other', tool)),
      hook(managed.data, bash(managed.dir, `${cd} "${fwd(tree)}"${and}git push -u origin HEAD`, 'other', tool)),
    ];
    for (const result of allowed) assert.equal(result.status, 0, `${tool}: ${result.stderr}`);
    const refused = hook(managed.data, bash(plain.dir, `git -C "${fwd(managed.dir)}" push origin main`, 'other', tool));
    assert.equal(refused.status, 2, tool);
    assert.match(refused.stderr, /No session holds the release manager role for Portal/);
    const switched = hook(managed.data, bash(tree, `git switch main${and}git push`, 'other', tool));
    assert.equal(switched.status, 2, tool);
  }
});

test('the hook stops a live push when the settings file is broken, and allows everything when it is missing', () => {
  const { dir, data } = managedProject();
  writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), '{ broken');
  for (const tool of ['Bash', 'PowerShell']) {
    const result = hook(data, bash(dir, 'git push origin HEAD:main', 'other', tool));
    assert.equal(result.status, 2, tool);
    assert.match(result.stderr, /^fix \.claude\/dev-toolkit\.json first: not valid JSON/);
    assert.equal(hook(data, bash(dir, 'git push origin feat/1-x', 'other', tool)).status, 0, tool);
  }
  writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), JSON.stringify({ toolkit: '0.1.0', project: 'Portal', repo: 'o/n', level: 'sometimes' }));
  const invalid = hook(data, bash(dir, 'git push'));
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /fix \.claude\/dev-toolkit\.json first: .*level is required/);
  rmSync(join(dir, '.claude', 'dev-toolkit.json'));
  assert.equal(hook(data, bash(dir, 'git push origin main')).status, 0);
});

// Guard round: a cd in a pipeline or the background, a checkout that may name a file, Push-Location, the main checkout's settings.

test('a cd that ends at a pipe or a lone &, or follows a pipe, does not move the folder', () => {
  const basicsDir = `"${TOOLKIT}"`;
  for (const command of [`cd ${basicsDir} | git push origin main`, `cd ${basicsDir} & git push origin main`,
    `echo x | cd ${basicsDir} && git push origin main`, `pushd ${basicsDir} | git push origin main`]) {
    assert.equal(from(WORKTREE, command), false, command);
  }
  assert.equal(from(WORKTREE, `Set-Location ${basicsDir} | Out-Null; git push origin main`, 'powershell'), true,
    'in PowerShell a Set-Location in a pipeline moves the session');
  assert.equal(from(WORKTREE, `cd ${basicsDir} && git push origin main`), true, 'cd x && still moves');
  assert.equal(from(WORKTREE, `cd ${basicsDir}; git push origin main`), true, 'cd x; still moves');
});

test('a checkout of one word may be a file: a later bare push counts as that word and the branch before', () => {
  const at = (command, shell, currentBranch) => decide({ command, sessionId: 'other', settings, role, currentBranch, shell }).allow;
  for (const shell of ['bash', 'powershell']) {
    const and = shell === 'bash' ? ' && ' : '; ';
    assert.equal(at(`git checkout .${and}git push`, shell, 'main'), false, `checkout . (${shell})`);
    assert.equal(at(`git checkout package-lock.json${and}git push`, shell, 'main'), false, `checkout a file (${shell})`);
    assert.equal(at(`git checkout feat/1-x${and}git push`, shell, 'feat/2-y'), true, `between work branches (${shell})`);
    assert.equal(at(`git checkout main${and}git push`, shell, 'feat/2-y'), false, `to main (${shell})`);
    assert.equal(at(`git switch feat/1-x${and}git push`, shell, 'main'), true, `switch is a branch (${shell})`);
    assert.equal(at(`git checkout -b feat/3-z${and}git push -u origin HEAD`, shell, 'main'), true, `checkout -b is a branch (${shell})`);
    assert.equal(at(`git checkout -t origin/feat/4-w${and}git push`, shell, 'main'), true, `checkout -t is a branch (${shell})`);
  }
});

test('Push-Location and Pop-Location are followed like pushd and popd', () => {
  for (const command of [`Push-Location '${PORTAL}'; git push origin main`, `push-location "${PORTAL}"; git push origin main`,
    `Push-Location -Path "${PORTAL.replace(/\//g, '\\')}"; git push origin main`]) {
    assert.equal(from(UNADOPTED, command, 'powershell'), false, command);
  }
  assert.equal(from(UNADOPTED, `Push-Location "${PORTAL}"; Pop-Location; git push origin main`, 'powershell'), true,
    'Pop-Location returns to the folder Push-Location left');
  assert.equal(from(PORTAL, `pushd "${UNADOPTED}" && popd && git push origin main`), false, 'popd returns to the managed folder');
  assert.equal(from(WORKTREE, `pushd "${TOOLKIT}" && popd && git push`), true, 'popd returns to the worktree and its own branch');
  assert.equal(from(WORKTREE, `Push-Location "${TOOLKIT}"; Pop-Location; git push`, 'powershell'), true, 'the same in PowerShell');
  assert.equal(from(WORKTREE, 'Pop-Location; git push', 'powershell'), false, 'a Pop-Location with nothing pushed: unknown, so a bare push is every branch');
  assert.equal(from(WORKTREE, 'popd && git push -u origin feat/12-x'), true, 'an unknown folder still pushes a named work branch');
});

/** A repo with a bare origin, whose main checkout gets `mainSettings` (or none) after `before` runs on the first commit. */
function projectWithWorktree({ mainSettings, treeSettings }) {
  const repo = tempRepo();
  const origin = mkdtempSync(join(tmpdir(), 'devkit origin '));
  dataDirs.push(origin);
  repo.git('init', '-q', '--bare', '-b', 'main', origin);
  repo.git('remote', 'add', 'origin', origin);
  const tree = join(repo.dir, '.claude', 'worktrees', 'feat-2-old');
  repo.git('worktree', 'add', '-q', '-b', 'feat/2-old', tree, 'main');
  const settingsFile = (dir, value) => {
    mkdirSync(join(dir, '.claude'), { recursive: true });
    writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), typeof value === 'string' ? value : JSON.stringify(value));
  };
  if (treeSettings !== undefined) settingsFile(tree, treeSettings);
  if (mainSettings !== undefined) settingsFile(repo.dir, mainSettings);
  const data = mkdtempSync(join(tmpdir(), 'devkit data '));
  dataDirs.push(data);
  return { ...repo, tree, data };
}
const managedFile = { toolkit: '0.1.0', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test', ship: 'npm run deploy' } };
const basicsFile = { ...managedFile, level: 'basics' };

test('a worktree from before the project became managed is judged by the main checkout\'s settings', () => {
  const p = projectWithWorktree({ mainSettings: managedFile });
  for (const tool of ['Bash', 'PowerShell']) {
    for (const command of ['git push origin main', 'git push origin HEAD:main', 'npm run deploy', 'gh pr merge 12']) {
      const result = hook(p.data, bash(p.tree, command, 'other', tool));
      assert.equal(result.status, 2, `${command} (${tool})`);
      assert.match(result.stderr, /No session holds the release manager role for Portal/);
    }
    assert.equal(hook(p.data, bash(p.tree, 'git push -u origin HEAD', 'other', tool)).status, 0, tool);
    assert.equal(hook(p.data, bash(p.tree, 'git status', 'other', tool)).status, 0, tool);
    assert.equal(hook(p.data, bash(p.dir, `git -C "${p.tree.replace(/\\/g, '/')}" push origin main`, 'other', tool)).status, 2, tool);
  }
  const basicsTree = projectWithWorktree({ mainSettings: managedFile, treeSettings: basicsFile });
  assert.equal(hook(basicsTree.data, bash(basicsTree.tree, 'git push origin main')).status, 2, 'a worktree whose own copy says basics');
});

test('the adopt worktree may still push main, and the release manager pushes from the main checkout', () => {
  const adopting = projectWithWorktree({ treeSettings: basicsFile });
  assert.equal(hook(adopting.data, bash(adopting.tree, 'git push origin main')).status, 0, 'own settings basics, main checkout has none');

  const p = projectWithWorktree({ mainSettings: managedFile });
  takeRole(p.data, 'o/n', { sessionId: 'mgr', title: 'Release manager (v0.2.0)' });
  for (const tool of ['Bash', 'PowerShell']) {
    const and = tool === 'Bash' ? ' && ' : '; ';
    const cd = tool === 'Bash' ? 'cd' : 'Set-Location';
    assert.equal(hook(p.data, bash(p.dir, 'git push --atomic origin main v0.2.0', 'mgr', tool)).status, 0, tool);
    assert.equal(hook(p.data, bash(p.tree, `${cd} "${p.dir.replace(/\\/g, '/')}"${and}git push origin main v0.2.0`, 'mgr', tool)).status, 0, tool);
    assert.equal(hook(p.data, bash(p.tree, 'git push origin main', 'mgr', tool)).status, 0, `the holder in an old worktree (${tool})`);
  }
});

test('a broken settings file in the main checkout stops a live push from an old worktree', () => {
  const p = projectWithWorktree({ mainSettings: '{ broken' });
  const result = hook(p.data, bash(p.tree, 'git push origin HEAD:main'));
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^fix \.claude\/dev-toolkit\.json first: /);
  assert.equal(hook(p.data, bash(p.tree, 'git push -u origin feat/2-old')).status, 0);
});

test('a folder that is not a repo, or a worktree whose main checkout cannot be read, behaves as before and never throws', () => {
  const plain = mkdtempSync(join(tmpdir(), 'devkit plain '));
  dataDirs.push(plain);
  const data = mkdtempSync(join(tmpdir(), 'devkit data '));
  dataDirs.push(data);
  for (const tool of ['Bash', 'PowerShell']) {
    for (const command of ['git push origin main', 'npm test', 'git status']) {
      const result = hook(data, bash(plain, command, 'other', tool));
      assert.equal(result.status, 0, `${command} (${tool})`);
      assert.equal(result.stderr, '');
    }
  }
  assert.equal(mainCheckoutOf(plain), null);
  const p = projectWithWorktree({ treeSettings: basicsFile });
  assert.equal(mainCheckoutOf(p.tree).toLowerCase(), realpathSync.native(p.dir).toLowerCase(), 'a linked worktree names its main checkout');
  assert.equal(mainCheckoutOf(p.dir), p.dir);
  const gitFile = readFileSync(join(p.tree, '.git'), 'utf8');
  const gitDir = /^gitdir: (.+)$/m.exec(gitFile)[1].trim();
  rmSync(join(gitDir, 'commondir'), { force: true });
  const result = hook(p.data, bash(p.tree, 'git push origin main'));
  assert.equal(result.status, 0, result.stderr);
});

// Guard round 2: PowerShell pipelines move the session, &> is a redirection, |& is a pipe, both copies' guarded commands.

test('in PowerShell a folder change in a pipeline is followed, and one whose folder comes down the pipe is unknown', () => {
  for (const command of [`Set-Location "${PORTAL}" | Out-Null; git push origin main`, `Set-Location "${PORTAL}" | git push origin main`,
    `Push-Location "${PORTAL}" | Out-Null; git push origin main`]) {
    assert.equal(from(UNADOPTED, command, 'powershell'), false, command);
  }
  // An accepted gap: a folder that arrives through the pipe cannot be told, and is judged by the session's own folder.
  assert.equal(from(UNADOPTED, `"${PORTAL}" | Set-Location; git push origin main`, 'powershell'), true);
  assert.equal(from(WORKTREE, `"${TOOLKIT}" | Set-Location; git push origin main`, 'powershell'), false, 'from a managed folder: cautious');
});

test('a folder that cannot be told is judged by the session\'s own: nothing changes in a project that is not managed', () => {
  const lines = ['cd "$DIR" && git push origin main', '(cd web && npm run build) && git push origin main'];
  const basicsHere = { ...places[folderKey(TOOLKIT)] };
  for (const command of lines) {
    assert.equal(from(UNADOPTED, command), true, `unadopted: ${command}`);
    assert.equal(from(TOOLKIT, command), true, `basics: ${command}`);
    assert.equal(basicsHere.settings.level, 'basics');
    assert.equal(from(WORKTREE, command), false, `managed worktree without the role: ${command}`);
  }
});

test('bash &> and &>> are redirections, not a background &', () => {
  for (const redirect of ['&>/dev/null', '&>> log.txt']) {
    assert.equal(from(UNADOPTED, `cd "${PORTAL}" ${redirect} && git push origin main`), false, redirect);
    assert.equal(from(UNADOPTED, `cd "${PORTAL}" ${redirect}; git push origin main`), false, redirect);
    assert.equal(from(WORKTREE, `cd "${TOOLKIT}" ${redirect} && git push origin main`), true, `${redirect}: the cd is followed`);
  }
  assert.deepEqual(pushTargets('git push origin feat/1-x &>/dev/null', 'x'), ['feat/1-x']);
  assert.equal(from(WORKTREE, `cd "${TOOLKIT}" 2>&1 && git push origin main`), true, '2>&1 is a redirection');
});

test('bash |& is a pipe', () => {
  assert.equal(from(WORKTREE, `echo x |& cd "${TOOLKIT}"; git push origin main`), false);
  assert.equal(from(WORKTREE, `cd "${TOOLKIT}" |& cat; git push origin main`), false);
});

test('when both copies of the settings say managed, the guarded commands of both are guarded', () => {
  const p = projectWithWorktree({
    mainSettings: { ...managedFile, guard: { commands: ['npm run release'] } },
    treeSettings: { ...managedFile, branches: { main: 'trunk' }, guard: { commands: ['npm run special'] }, commands: { check: 'npm test', ship: 'npm run ship-old' } },
  });
  for (const command of ['npm run special', 'npm run ship-old', 'npm run release', 'npm run deploy', 'git push origin main']) {
    assert.equal(hook(p.data, bash(p.tree, command)).status, 2, command);
  }
  assert.equal(hook(p.data, bash(p.tree, 'git push origin trunk')).status, 2, 'a branch either copy names as live is stopped');
});

test('the pushes the sessions need still pass', () => {
  const as = (sessionId, cwd, command, shell = 'bash') => {
    const here = lookup(cwd);
    return decide({ command, sessionId, settings: here.settings, role: here.role, currentBranch: here.currentBranch, shell, cwd, lookup }).allow;
  };
  assert.equal(as('other', WORKTREE, 'git push -u origin HEAD'), true);
  assert.equal(as('other', PORTAL, `cd "${WORKTREE}" && git push -u origin HEAD`), true);
  assert.equal(as('other', PORTAL, `Set-Location "${WORKTREE}"; git push -u origin HEAD`, 'powershell'), true);
  assert.equal(as('mgr', PORTAL, 'git push --atomic origin main v0.2.0'), true);
  assert.equal(as('mgr', WORKTREE, `cd "${PORTAL}" && git push --atomic origin main v0.2.0`), true);
  assert.equal(as('other', WORKTREE, `git -C "${TOOLKIT}" push --atomic origin main v0.1.1`), true);
  assert.equal(as('other', WORKTREE, 'git push origin --delete feat/1-x'), true);
  const p = projectWithWorktree({ mainSettings: managedFile });
  takeRole(p.data, 'o/n', { sessionId: 'mgr', title: 'Release manager (v0.2.0)' });
  assert.equal(hook(p.data, bash(p.tree, 'git push -u origin HEAD')).status, 0);
  assert.equal(hook(p.data, bash(p.dir, `cd "${p.tree.replace(/\\/g, '/')}" && git push -u origin HEAD`)).status, 0);
  assert.equal(hook(p.data, bash(p.dir, `Set-Location "${p.tree.replace(/\\/g, '/')}"; git push -u origin HEAD`, 'other', 'PowerShell')).status, 0);
  assert.equal(hook(p.data, bash(p.dir, 'git push --atomic origin main v0.2.0', 'mgr')).status, 0);
  assert.equal(hook(p.data, bash(p.tree, `cd "${p.dir.replace(/\\/g, '/')}" && git push --atomic origin main v0.2.0`, 'mgr')).status, 0);
  assert.equal(hook(p.data, bash(p.tree, 'git push origin --delete feat/1-x')).status, 0);
});

// Guard round 4: a folder change a pipe starts never moves the session, in either shell; popd with an argument.

test('in PowerShell a Set-Location or Push-Location after a pipe does not move the session', () => {
  for (const command of [`@() | Push-Location "${TOOLKIT}"; git push origin main`, `"x" | Set-Location "${TOOLKIT}"; git push origin main`,
    `git status | Set-Location "${TOOLKIT}"; git push origin main`]) {
    assert.equal(from(WORKTREE, command, 'powershell'), false, command);
  }
  for (const command of [`Set-Location "${PORTAL}" | Out-Null; git push origin main`, `Set-Location "${PORTAL}" | git push origin main`,
    `Push-Location "${PORTAL}" | Out-Null; git push origin main`]) {
    assert.equal(from(UNADOPTED, command, 'powershell'), false, command);
  }
  assert.equal(from(WORKTREE, `Set-Location "${TOOLKIT}" | Out-Null; git push origin main`, 'powershell'), true, 'a pipe that a Set-Location starts');
  assert.equal(from(UNADOPTED, `"x" | Set-Location "${PORTAL}"; git push origin main`, 'powershell'), true, 'the push runs in the unadopted folder');
});

test('a popd or Pop-Location with an argument makes the folder unknown', () => {
  for (const pop of ['popd -n', 'popd +1']) {
    assert.equal(from(WORKTREE, `pushd "${TOOLKIT}"; ${pop}; git push origin main`), false, pop);
    assert.equal(from(WORKTREE, `pushd "${TOOLKIT}"; ${pop}; git push`), false, `${pop}: unknown, so a bare push is every branch`);
  }
  assert.equal(from(WORKTREE, `Push-Location "${TOOLKIT}"; Pop-Location -StackName x; git push`, 'powershell'), false);
  assert.equal(from(WORKTREE, `pushd "${TOOLKIT}"; popd; git push origin main`), false, 'a plain popd goes back to the worktree');
  assert.equal(from(WORKTREE, `pushd "${TOOLKIT}"; git push origin main`), true);
});

// develop

const withDevelop = { ...settings, branches: { main: 'main', develop: 'develop', production: 'production' } };

test('a work session is stopped pushing develop, and the release manager is not', () => {
  for (const shell of ['bash', 'powershell']) {
    for (const command of ['git push origin develop', 'git push origin HEAD:develop', 'git push -u origin develop', 'git push origin refs/heads/develop']) {
      assert.equal(allowIn(command, shell, 'feat/1-x', 'other', withDevelop), false, `${command} (${shell})`);
      assert.equal(allowIn(command, shell, 'develop', 'mgr', withDevelop), true, `the release manager: ${command} (${shell})`);
    }
    assert.equal(allowIn('git push -u origin feat/1-x', shell, 'feat/1-x', 'other', withDevelop), true, shell);
  }
  assert.equal(allowIn('git push', 'bash', 'develop', 'other', withDevelop), false, 'a bare push from develop');
});

const developFile = { ...managedFile, branches: { main: 'main', develop: 'develop' } };

test('a worktree cut before develop was named cannot push it: the main checkout names it', () => {
  const p = projectWithWorktree({ mainSettings: developFile, treeSettings: managedFile });
  assert.equal(hook(p.data, bash(p.tree, 'git push origin develop')).status, 2);
  assert.equal(hook(p.data, bash(p.tree, 'git push -u origin HEAD')).status, 0);
});

test('nor the other way round: a worktree whose own copy names develop, with the main checkout\'s naming none', () => {
  const p = projectWithWorktree({ mainSettings: managedFile, treeSettings: developFile });
  assert.equal(hook(p.data, bash(p.tree, 'git push origin develop')).status, 2);
});

test('a broken settings file stops a push of develop too', () => {
  const p = projectWithWorktree({ mainSettings: '{ broken' });
  const result = hook(p.data, bash(p.tree, 'git push origin develop'));
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^fix \.claude\/dev-toolkit\.json first: /);
});

test('a project refreshed onto develop, no copy on disk naming it: no work session pushes develop, from the main checkout or a worktree cut from main', () => {
  const before = projectWithWorktree({ mainSettings: managedFile, treeSettings: managedFile });
  assert.equal(hook(before.data, bash(before.tree, 'git push origin develop')).status, 0, 'with no develop on origin, as it was');

  const p = projectWithWorktree({});
  developAhead(p, { '.claude/dev-toolkit.json': developFile });
  for (const dir of [p.dir, p.tree]) {
    mkdirSync(join(dir, '.claude'), { recursive: true });
    writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), JSON.stringify(managedFile));
  }
  for (const tool of ['Bash', 'PowerShell']) {
    const fromTree = hook(p.data, bash(p.tree, 'git push origin develop', 'other', tool));
    assert.equal(fromTree.status, 2, `a worktree cut from main (${tool})`);
    assert.match(fromTree.stderr, /No session holds the release manager role for Portal/);
    assert.equal(hook(p.data, bash(p.dir, 'git push origin HEAD:develop', 'other', tool)).status, 2, `the main checkout (${tool})`);
  }
  assert.equal(hook(p.data, bash(p.tree, 'git push -u origin feat/2-old')).status, 0, 'its own branch still goes');
  takeRole(p.data, 'o/n', { sessionId: 'mgr', title: 'Release manager (v0.2.0)' });
  assert.equal(hook(p.data, bash(p.dir, 'git push origin develop', 'mgr')).status, 0, 'the release manager pushes develop');
});

test('a work session in a managed project is stopped running finish.mjs or ship.mjs', () => {
  const run = [
    'node "C:/Users/Jason Fox/.claude/plugins/devkit/scripts/finish.mjs" feat/12-bills --cwd . --data x',
    'node scripts/ship.mjs --cwd . --data x', 'node.exe ./ship.mjs --dry-run',
    'cd x && node "C:\\Program Files\\devkit\\scripts\\finish.mjs" feat/1-x --data y',
  ];
  for (const command of run) {
    assert.equal(decide({ command, sessionId: 'other', settings, role, currentBranch: 'feat/1-x' }).allow, false, command);
  }
  assert.equal(decide({ command: '& node "C:/devkit/scripts/ship.mjs" --data x', sessionId: 'other', settings, role, currentBranch: 'feat/1-x', shell: 'powershell' }).allow, false);
});

test('the release manager runs finish.mjs and ship.mjs, and a work session runs hand-over.mjs', () => {
  assert.equal(decide({ command: 'node "C:/devkit/scripts/ship.mjs" --data x', sessionId: 'mgr', settings, role, currentBranch: 'main' }).allow, true);
  assert.equal(decide({ command: 'node "C:/devkit/scripts/finish.mjs" feat/1-x --data x', sessionId: 'mgr', settings, role, currentBranch: 'main' }).allow, true);
  assert.equal(decide({ command: 'node "C:/devkit/scripts/hand-over.mjs" --test none --data x', sessionId: 'other', settings, role, currentBranch: 'feat/1-x' }).allow, true);
});

test('in a basics project anyone runs ship.mjs, and printing the command is not stopped', () => {
  assert.equal(decide({ command: 'node "C:/devkit/scripts/ship.mjs" --branch feat/1-x --data x', sessionId: 'other', settings: basics, role, currentBranch: 'feat/1-x' }).allow, true);
  assert.equal(decide({ command: 'echo node scripts/ship.mjs', sessionId: 'other', settings, role, currentBranch: 'feat/1-x' }).allow, true);
  assert.equal(decide({ command: 'cat scripts/finish.mjs', sessionId: 'other', settings, role, currentBranch: 'feat/1-x' }).allow, true);
});

test('a release script is seen after a node option that takes a value', async () => {
  const { runsReleaseScript } = await import('../plugins/devkit/hooks/guard.mjs');
  assert.equal(runsReleaseScript(['node', '-r', './x.mjs', 'plugins/devkit/scripts/ship.mjs', '--cwd', '.']), true);
  assert.equal(runsReleaseScript(['node', 'C:\\kit\\scripts\\finish.mjs', 'feat/1-a']), true);
  assert.equal(runsReleaseScript(['node', 'plugins/devkit/scripts/check.mjs', '--cwd', '.']), false);
  assert.equal(runsReleaseScript(['git', 'add', 'ship.mjs']), false);
});

test('a release script is judged by the project its --cwd names', () => {
  const managed = { settings, role, currentBranch: 'main' };
  const open = { settings: basics, role: null, currentBranch: 'main' };
  const lookup = (folder) => (/managed$/.test(folder) ? managed : open);
  const from = (here, sessionId, command) => decide({ command, sessionId, here, cwd: 'C:/here', lookup, currentBranch: 'main', settings: here.settings, role: here.role }).allow;
  // From a basics project, a session without the role cannot ship the managed one.
  assert.equal(from(open, 'other', 'node C:/devkit/scripts/ship.mjs --cwd C:/work/managed --data x'), false);
  assert.equal(from(open, 'other', 'cd C:/elsewhere && node C:/devkit/scripts/finish.mjs feat/1-x --cwd C:/work/managed --data x'), false);
  // Its release manager can, from wherever it sits, even a managed project whose role it lacks.
  assert.equal(from(open, 'mgr', 'node C:/devkit/scripts/ship.mjs --cwd C:/work/managed --data x'), true);
  const other = { settings, role: { ...role, sessionId: 'someone' }, currentBranch: 'feat/1-x' };
  assert.equal(from(other, 'mgr', 'node C:/devkit/scripts/ship.mjs --cwd C:/work/managed --data x'), true);
  // A --cwd that cannot be told is judged as the session's own project.
  assert.equal(from(other, 'mgr', 'node C:/devkit/scripts/ship.mjs --cwd "$WHERE" --data x'), false);
});

// A project that works as Architect, builders and Integrator: there is no release role.
const split = { ...settings, roles: 'split', acronym: 'P', branches: { main: 'main', develop: 'develop', production: 'production' } };
/** A role record an older toolkit left: it grants nothing now. */
const integrator = { sessionId: 'int', title: 'P Integrator · v0.2.0', since: '2026-12-17T10:00:00.000Z', agent: 'claude' };

test('in a split project no session pushes main, develop or production by hand, whatever role record is left', () => {
  for (const sessionId of ['int', 'arch', 'b1']) {
    for (const command of ['git push origin develop', 'git push origin main', 'git push origin HEAD:production',
      'DEVKIT_PUSH=ship.mjs git push origin main', 'DEVKIT_ROLE=int git push origin develop']) {
      const verdict = decide({ command, sessionId, settings: split, role: integrator, currentBranch: 'feat/1-x' });
      assert.equal(verdict.allow, false, `${sessionId}: ${command}`);
      assert.equal(verdict.reason, 'Portal has no release role: no session pushes main, develop or production by hand. '
        + 'A work session merges its own pull request with finish.mjs, on Jason\'s "merge it"; only ship.mjs pushes main. Push your own branch instead.');
    }
    assert.equal(decide({ command: 'git push origin feat/1-x', sessionId, settings: split, role: integrator, currentBranch: 'feat/1-x' }).allow, true);
  }
});

test('in a split project a raw gh pr merge is refused for every session, saying to run finish.mjs', () => {
  for (const sessionId of ['int', 'arch']) {
    for (const command of ['gh pr merge 12', 'gh pr merge 12 --squash', 'gh -R o/n pr merge 12 --merge']) {
      const verdict = decide({ command, sessionId, settings: split, role: integrator, currentBranch: 'feat/1-x' });
      assert.equal(verdict.allow, false, command);
      assert.equal(verdict.reason, 'In Portal a pull request is merged with finish.mjs, on Jason\'s "merge it", never with gh pr merge: '
        + 'finish.mjs checks what the branch brings, then merges it through GitHub.');
    }
  }
  assert.equal(decide({ command: 'gh pr create --title x', sessionId: 'b1', settings: split, role: null, currentBranch: 'feat/1-x' }).allow, true);
});

test('in a split project the project\'s guarded commands are refused when run by hand, saying they run inside ship.mjs', () => {
  const withShip = { ...split, commands: { ...split.commands, ship: 'npm run deploy' } };
  for (const command of ['npm run release', 'npm run deploy']) {
    const verdict = decide({ command, sessionId: 'int', settings: withShip, role: integrator, currentBranch: 'feat/1-x' });
    assert.equal(verdict.allow, false, command);
    assert.equal(verdict.reason, 'In Portal the project\'s guarded commands run inside ship.mjs, on Jason\'s yes, never by hand.');
  }
});

test('in a split project finish.mjs and ship.mjs run for any session, with --as or without', () => {
  for (const command of ['node "C:/devkit/scripts/finish.mjs" --cwd . --data d', 'node C:/devkit/scripts/finish.mjs 12 --as x --data d',
    'node "C:/devkit/scripts/ship.mjs" --data d', 'node ship.mjs --as int --data d', 'node "C:/devkit/scripts/hand-over.mjs" --test none --data d']) {
    for (const role of [null, integrator]) {
      assert.equal(decide({ command, sessionId: 'b1', settings: split, role, currentBranch: 'feat/1-x' }).allow, true, command);
    }
  }
  const lookup = (folder) => (/split$/.test(folder) ? { settings: split, role: null, currentBranch: 'main' } : { settings: basics, role: null, currentBranch: 'main' });
  const here = { settings: basics, role: null, currentBranch: 'main' };
  assert.equal(decide({ command: 'node C:/devkit/scripts/finish.mjs --cwd C:/work/split --data x', sessionId: 'b1', here, cwd: 'C:/here', lookup }).allow, true,
    'judged by the project its --cwd names');
});

test('a project moved on develop, its main checkout still basics: the hook guards it from the main checkout, for every session', () => {
  const repo = tempRepo();
  const data = mkdtempSync(join(tmpdir(), 'devkit data '));
  dataDirs.push(data);
  developAhead(repo, { '.claude/dev-toolkit.json': {
    project: 'Portal', repo: 'o/n', roles: 'split', commands: { check: 'npm test' }, branches: { develop: 'develop' },
  } });
  mkdirSync(join(repo.dir, '.claude'), { recursive: true });
  writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    project: 'Portal', repo: 'o/n', level: 'basics', commands: { check: 'npm test' },
  }));
  takeRole(data, 'o/n', { sessionId: 'int', title: 'P Integrator · v0.2.0' });
  for (const sessionId of ['arch', 'int']) {
    const stopped = hook(data, bash(repo.dir, 'git push origin main', sessionId));
    assert.equal(stopped.status, 2, sessionId);
    assert.match(stopped.stderr, /Portal has no release role.*finish\.mjs/s);
    assert.equal(hook(data, bash(repo.dir, 'gh pr merge 3', sessionId)).status, 2);
  }
  assert.equal(hook(data, bash(repo.dir, 'git push origin feat/1-x', 'arch')).status, 0, 'its own branch goes');
  assert.equal(hook(data, bash(repo.dir, 'node "C:/devkit/scripts/finish.mjs" --cwd . --data x', 'arch')).status, 0);
});
