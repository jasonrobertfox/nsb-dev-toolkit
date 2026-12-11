/**
 * How far along a piece being built is, by the lanes of its plan. A lane is
 * one stream of the plan's tasks, named by a line `**Lane:** <name>` in each
 * task. Which tasks are done or started is read from the files superpowers
 * writes as a session builds the plan. It only reads.
 *
 * @typedef {'done' | 'started' | 'todo'} TaskState
 * @typedef {{ name: string | null, tasks: TaskState[] }} Lane
 * @typedef {{ id: string, lane: string | null }} PlanTask
 */

const CUT = 80;
const FENCE = /^```/;
// A Task heading as superpowers' task-brief reads it: `Task` and an id of
// letters and digits, dot-separated, holding a digit.
const HEADING = /^(#+)[ \t]+Task[ \t]+([A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*)/;
const LANE = /^\*\*Lane:\*\*(.*)$/;
const COMPLETE = /^Task ([A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*): complete\b/;

/** A session's words as one line of text, cut to 80 characters. */
function cut(words) {
  const line = words.replace(/\s+/g, ' ').trim();
  return line.length > CUT ? `${line.slice(0, CUT - 1)}…` : line;
}

/**
 * A plan's tasks in order, each with its lane's name, or null for none.
 * A deeper Task heading whose id extends the task's (Task 7a under Task 7) is part of it.
 * @param {string} text
 * @returns {PlanTask[]}
 */
export function planTasks(text) {
  const tasks = [];
  let task = null;
  let level = 0;
  let inFence = false;
  let hasLane = false;
  for (const line of text.split(/\r?\n/)) {
    if (FENCE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const heading = HEADING.exec(line);
    if (heading && /\d/.test(heading[2])) {
      const [, hashes, id] = heading;
      const isPart = task !== null && hashes.length > level && id.startsWith(task.id)
        && /^[A-Za-z.]/.test(id.slice(task.id.length));
      if (!isPart) {
        task = { id, lane: null };
        tasks.push(task);
        level = hashes.length;
        hasLane = false;
      }
      continue;
    }
    const lane = task !== null && !hasLane ? LANE.exec(line) : null;
    if (lane) {
      hasLane = true;
      task.lane = cut(lane[1]) || null;
    }
  }
  return tasks;
}

/**
 * The ids of the tasks a superpowers ledger records as complete.
 * @param {string} progress  the ledger's text
 * @returns {Set<string>}
 */
export function doneIds(progress) {
  const done = new Set();
  for (const line of progress.split(/\r?\n/)) {
    const found = COMPLETE.exec(line);
    if (found) done.add(found[1]);
  }
  return done;
}

/**
 * The plan's lanes, in the order their first task appears, each with its tasks' states in plan order.
 * @param {PlanTask[]} tasks
 * @param {Set<string>} done
 * @param {Set<string>} started  tasks with a brief written
 * @returns {Lane[]}
 */
export function lanesOf(tasks, done, started) {
  const lanes = new Map();
  for (const { id, lane } of tasks) {
    if (!lanes.has(lane)) lanes.set(lane, { name: lane, tasks: [] });
    lanes.get(lane).tasks.push(done.has(id) ? 'done' : started.has(id) ? 'started' : 'todo');
  }
  return [...lanes.values()];
}
