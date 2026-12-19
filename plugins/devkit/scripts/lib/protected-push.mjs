// A push of a protected branch (main, develop, production) or of a piece's
// branch (feat/, fix/, chore/), or its deletion, made by one of the toolkit's own scripts: it carries DEVKIT_PUSH, naming the script, and the
// push guard's git hook (hooks/pre-push.mjs) lets such a push go and refuses
// every other. A guard against mistakes, not a lock: anyone can set the
// variable, and the rules say never to by hand. There is no release role: any
// session may run the scripts that push (ship.mjs, refresh.mjs --pr, hand-over.mjs,
// and the branch deletes of finish.mjs and cleanup.mjs).

/**
 * The options a command that may push a protected branch runs with when one
 * of the toolkit's scripts runs it: the environment with DEVKIT_PUSH set to `script`.
 * @param {string} script  the script's file name, such as `ship.mjs`
 * @returns {{ env: NodeJS.ProcessEnv }}
 */
export function asToolkitPush(script) {
  return { env: { ...process.env, DEVKIT_PUSH: script } };
}
