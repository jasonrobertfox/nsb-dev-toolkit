import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shellCommands } from '../plugins/devkit/scripts/lib/shell.mjs';

const names = (text) => shellCommands(text).map((c) => c.words.join(' '));

test('if, then, else, fi and the tests and prints between them are shell syntax, not commands', () => {
  assert.deepEqual(names(`already=false
if [ "$REF_NAME" = "production" ] && [ "$EVENT_NAME" = "push" ]; then
  echo "::notice title=Checks run here::the checks; then deploy"
elif test -n "$X"; then
  printf '%s\\n' "npm test | lint" >> "$GITHUB_OUTPUT"
else
  npm run deploy -- --prod
fi
exit 0`), ['npm run deploy -- --prod']);
});

test('case patterns, one line or many, are not commands', () => {
  assert.deepEqual(names(`case "$passed" in ''|*[!0-9]*) passed=0 ;; esac
case "$stage" in
  production|live)
    npx netlify-cli deploy --prod
    ;;
  (staging) node scripts/preview.ts ;;
  *) ;;
esac
if [ -n "$X" ]; then case "$X" in e2e|lint) npm run deploy ;; esac; fi`), ['npx netlify-cli deploy --prod', 'node scripts/preview.ts', 'npm run deploy']);
});

test('command substitutions are read for what they run, and assignments alone run nothing', () => {
  assert.deepEqual(names(`passed=$(gh run list --repo "$REPO" \\
  --json databaseId --jq "[.[] | select(.headSha == \\"$SHA\\")] | length" || echo 0)
running=\`curl -fsS "$API/api/health" | jq -r '.build.sha // empty'\`
railway="$RAILWAY_LIVE"; api="$API_LIVE"; stage=production
TOKEN=private node scripts/upload.ts --token=private`), [
    'gh run list --repo $REPO --json databaseId --jq [.[] | select(.headSha == "$SHA")] | length',
    'curl -fsS $API/api/health', 'jq -r .build.sha // empty',
    'node scripts/upload.ts --token=private',
  ]);
});

test('loops keep their body and drop their own words, sleep, break and redirections', () => {
  assert.deepEqual(names(`for i in $(seq 1 60); do
  [ "$running" = "$SHA" ] && break
  sleep 10
done
while ! curl -fs "$URL" 2>&1 >/dev/null; do sleep 5; done
sed -i "s|A|$API|" netlify.toml # a comment; npm test
cat <<EOF > notes.txt
npm test
EOF
grep -q A netlify.toml`), ['seq 1 60', 'curl -fs $URL', 'sed -i s|A|$API| netlify.toml', 'cat', 'grep -q A netlify.toml']);
});

test('a command after || is an alternative, and [[ ]] keeps its own && and ||', () => {
  const commands = shellCommands('npm test && npm run build || npm run fallback; [[ -n "$a" && -z "$b" ]] || npm run lint');
  assert.deepEqual(commands.map((c) => [c.words.join(' '), c.alternative]), [
    ['npm test', false], ['npm run build', false], ['npm run fallback', true], ['npm run lint', true],
  ]);
});
