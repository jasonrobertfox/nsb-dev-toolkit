import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderChildren, RenderSurface } from 'claude-code'

import type { Builder, Holder, Item, Job, Lane, Need, Plan, Progress, Project, Roles, SavedLink, Standing, TaskState, View, Waiting } from '../types'

const PANE = 'standing'
const TITLE = 'Development standing'
// One reading serves every open session: a session reads the projects again
// only when the reading the sessions share is older than this.
const FRESH_MS = 60_000
const CHECK_MS = 30_000
// When a turn of this session ends, a reading older than this is taken again.
const AFTER_TURN_MS = 15_000
// Change the name when the kept reading gains a field the panel needs (here,
// each project's roles, builders and jobs): a session still running an earlier
// version keeps writing the old shape under the old name, and would overwrite this one.
const STORE_KEY = 'standing-6'
// Where the toolkit is cloned, for when this panel is not installed from it.
const TOOLKIT = 'C:/Software Development/nsb-dev-toolkit'
const SCRIPT = 'plugins/devkit/scripts/dashboard.mjs'
// The devkit plugin's data folder under Claude's own folder: it holds the
// toolkit's board of work in flight, which names the issues each session works on.
const DEVKIT_DATA = 'plugins/data/devkit-nsb'

// Each session waiting on the person keeps one record under its own key, so
// sessions writing at once never touch each other's. A record not written
// again for this long is a session that crashed or closed.
const WAIT_PREFIX = 'waiting:'
const WAIT_STALE_MS = 120_000
const CUT = 80

// Each session working on an issue saves its link in the app under this
// prefix, so the issue's card can open it. Kept until a later session of the
// same issue replaces it.
const LINK_PREFIX = 'issue:'
// ...and under its own session id, so a role's row or a builder's card opens it wherever its folder is.
const SESSION_PREFIX = 'session:'
const HOST_ID = /^local_[0-9a-f-]+$/i
const SESSION_LINK = /^claude:\/\/claude\.ai\/epitaxy\/local_[0-9a-f-]+$/i

const EMPTY: View = { standing: null, isReading: false, problem: null, waiting: [], links: {} }
// Change the tag when View's fields change, or what they may hold (here, outside words
// cleaned of control characters): it declines what an earlier version stored, which outlives a reload.
const view = atom({ plugin: 'devkit-panel', key: 'view' } as const, EMPTY, {
  shape: 'view-10',
})

const WAIT_WORDS: Record<string, string> = {
  'permission prompt': 'Waiting on your approval',
  'sandbox request': 'Waiting on your approval',
  'worker request': 'Waiting on your approval for a worker',
  'input needed': 'Waiting on your answer',
  answer: 'Waiting on your answer',
  'goal proposal': 'Waiting on your yes to a goal',
  'dialog open': 'Waiting on an open dialog',
}

// The pieces still out: building, or waiting on his look. A finished piece has no card, only a count.
const STATUS_WORDS: Record<string, string> = {
  building: 'building',
  'to-look': 'waiting on you',
}
// The bar is a picture, so its colours are fixed ones that read on a light
// and on a dark window alike. Finished is the green of the ◆ count and of a lane's done tasks.
const STATUS_FILL: Record<string, string> = {
  finished: '#2f9566',
  'to-look': '#d99a26',
  building: '#8a96a8',
}
// Each status as an icon, so a narrow panel has no word to push off its edge.
const STATUS_ICON: Record<string, { glyph: string; color?: string; dim?: boolean }> = {
  'to-look': { glyph: '●', color: 'warning' },
  building: { glyph: '◔', dim: true },
}
const STATUS_GLYPH: Record<string, string> = {
  'to-look': '▣',
  building: '□',
}
// A status as the dashboard gives it: finished, waiting on his look, else building.
const statusOf = (label: string) => (label === 'finished' || label === 'to-look' ? label : 'building')
// A lane's bar, a picture too: a task done in the project bar's green, one
// begun in a blue that reads on a light and a dark window, the rest in the building grey.
const TASK_FILL: Record<TaskState, string> = {
  done: STATUS_FILL.finished as string,
  started: '#378add',
  todo: STATUS_FILL.building as string,
}
const TASK_STATES: readonly string[] = ['done', 'started', 'todo']
// In a terminal, as the project bar's glyphs.
const TASK_GLYPH: Record<TaskState, string> = { done: '■', started: '▣', todo: '□' }
// A lane longer than this is drawn as one bar filled in proportion; in a terminal, in this many cells.
const LANE_SEGMENTS = 12
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const READY = /ready to ship/i
// A minor release, the one kind that waits on his yes to ship.
const MINOR = /^v\d+\.\d+\.0$/

const words = (status: string) => STATUS_WORDS[status] ?? status

// A terminal's escape sequence, taken out whole: CSI (`ESC [` … a final
// letter), OSC (`ESC ]` … BEL or `ESC \`), or any other `ESC` and the one character after it.
const ESCAPE = /\x1b\[[0-?]*[ -\/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[\s\S]?|\x9b[0-?]*[ -\/]*[@-~]/g
const BREAK = /[\t\n\v\f\r]/g
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g

/**
 * Words from outside the panel as it may draw them: its escape sequences taken
 * out, a tab or line break as a space, and any other control character gone.
 * A Pane refuses a Text holding one, so outside words never reach a Text without this.
 */
function clean(words: string) {
  return words.replace(ESCAPE, '').replace(BREAK, ' ').replace(CONTROL, '')
}

/**
 * The one way the panel reads a string from outside it (the dashboard's
 * reading, an error, another session's record): cleaned, or `fallback` when it is not a string.
 */
const text = (value: unknown, fallback = '') => (typeof value === 'string' ? clean(value) : fallback)
const count = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
// Only a GitHub address becomes a link; anything else is shown as words.
const github = (value: unknown) =>
  typeof value === 'string' && value.startsWith('https://github.com/') ? value : null

/**
 * A role's or a builder's title without the project's acronym, which the
 * project's name above it already says: "Devkit Builder #35 · side panel" as
 * "Builder #35 · side panel". Any other title as it is.
 */
function shortTitle(title: string) {
  const found = /^\S+ ((?:Architect|Builder|Integrator)\b.*)$/.exec(title)

  return found?.[1] ?? title
}

/**
 * The roles a project's rows show: the Architect, else the release role's
 * holder (a project not moved yet has only its release manager); and the
 * Integrator, while a session other than the Architect holds the release role.
 */
function rolesShown(roles: Roles): { architect: Holder | null; integrator: Holder | null } {
  const { architect, release } = roles
  const integrator = architect !== null && release !== null && release.sessionId !== architect.sessionId ? release : null

  return { architect: architect ?? release, integrator }
}

// A log path the panel may show in its folder: absolute, with no quote and no control character.
const LOG_PATH = /^(?:[a-z]:[\\/]|\/)[^"\u0000-\u001f\u007f-\u009f]*$/i

/** "2026-12-09" as "9 Dec", read as written, not moved by a time zone. */
function shortDay(date: string) {
  const found = /^(\d{4})-(\d{2})-(\d{2})/.exec(date)
  const month = found ? MONTHS[Number(found[2]) - 1] : undefined
  return found && month ? `${Number(found[3])} ${month}` : date
}

/** What is live of a project: "live v0.47.0 · 9 Dec", or "nothing shipped yet". */
const liveWords = (p: Project) => (p.live === null ? 'nothing shipped yet' : `live ${p.live.version} · ${shortDay(p.live.date)}`)

/** The time of day a reading was taken, in this computer's own time. */
function clock(iso: string) {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(at.getHours())}:${two(at.getMinutes())}`
}

/** What the dashboard script printed, kept to the fields the panel draws. */
function pick(raw: unknown): Standing {
  const d = (raw ?? {}) as Record<string, unknown>
  const list = (value: unknown) => (Array.isArray(value) ? (value as Record<string, unknown>[]) : [])
  const projects: Project[] = list(d.projects).map(p => {
    const live = p.live as Record<string, unknown> | null | undefined
    const read: Item[] = list(p.items).map(i => ({
      number: count(i.number),
      title: text(i.title),
      status: statusOf(text(i.status, 'building')),
      url: github(i.url),
    }))
    // Only the pieces still out are drawn; the finished ones are counted.
    const items = read.filter(i => i.status !== 'finished')
    const finished = read.length - items.length
    const repo = typeof p.repo === 'string' && /^[\w.-]+\/[\w.-]+$/.test(p.repo) ? p.repo : null
    const open = new Set(items.map(i => i.number))
    // Each plan's open issues and its lanes, each lane's name a session's words; anything else is left out.
    const plans: Plan[] = list(p.plans)
      .filter(plan => plan !== null && typeof plan === 'object')
      .map(plan => ({
        issues: [...new Set((Array.isArray(plan.issues) ? plan.issues : []).map(count))].filter(n => open.has(n)),
        lanes: list(plan.lanes)
          .filter(one => one !== null && typeof one === 'object' && Array.isArray(one.tasks) && one.tasks.length > 0)
          .map(one => ({
            name: typeof one.name === 'string' && cut(one.name) !== '' ? cut(one.name) : null,
            tasks: (one.tasks as unknown[]).map(state =>
              typeof state === 'string' && TASK_STATES.includes(state) ? (state as TaskState) : 'todo',
            ),
          })),
      }))
      .filter(plan => plan.issues.length > 0 && plan.lanes.length > 0)
    const holder = (value: unknown): Holder | null => {
      const h = (value ?? null) as Record<string, unknown> | null
      const sessionId = h !== null && typeof h === 'object' ? text(h.sessionId) : ''
      return sessionId !== '' ? { sessionId, title: cut(h?.title) || sessionId.slice(0, 8) } : null
    }
    const rolesRead = (p.roles ?? {}) as Record<string, unknown>
    const roles: Roles = { architect: holder(rolesRead.architect), release: holder(rolesRead.release) }
    // Only a builder holding an issue still out has a card to lead.
    const builders: Builder[] = list(p.builders)
      .filter(b => b !== null && typeof b === 'object' && typeof b.branch === 'string')
      .map(b => ({
        branch: text(b.branch),
        title: cut(b.title),
        sessionId: text(b.sessionId) || null,
        issues: [...new Set((Array.isArray(b.issues) ? b.issues : []).map(count))].filter(n => open.has(n)),
      }))
      .filter(b => b.issues.length > 0)
    const jobs: Job[] = list(p.jobs)
      .filter(j => j !== null && typeof j === 'object' && typeof j.agent === 'string' && typeof j.task === 'string')
      .map(j => ({
        branch: text(j.branch),
        issues: (Array.isArray(j.issues) ? j.issues : []).map(count).filter(n => n > 0),
        agent: cut(j.agent),
        task: cut(j.task),
        since: text(j.since),
        log: typeof j.log === 'string' && LOG_PATH.test(j.log) ? j.log.slice(0, 1_000) : null,
      }))
    const progress: Progress = {
      total: items.length,
      building: items.filter(i => i.status === 'building').length,
      waiting: items.filter(i => i.status === 'to-look').length,
      finished,
    }

    return {
      project: text(p.project, 'A project'),
      folder: text(p.folder) || null,
      next: text(p.next) !== '' && text(p.next) !== 'unknown' ? text(p.next) : null,
      live: live ? { version: text(live.version), date: text(live.date) } : null,
      items,
      progress,
      finishedAt: repo === null ? null : `https://github.com/${repo}/issues?q=is%3Aissue+is%3Aopen+label%3Afinished`,
      later: count(p.later),
      problems: (Array.isArray(p.problems) ? p.problems : []).map(one => text(one)).filter(Boolean),
      plans,
      roles,
      builders,
      jobs,
    }
  })
  const needsYou: Need[] = list(d.needsYou).map(n => ({
    project: text(n.project),
    number: typeof n.number === 'number' ? n.number : null,
    title: text(n.title),
    why: text(n.why),
    url: github(n.url),
  }))

  return { at: text(d.at, new Date().toISOString()), projects, needsYou }
}

/** The caption under a project's bar, also its words for a screen reader; an item asking him counts as waiting. */
function caption(p: Project, asking: ReadonlySet<number>) {
  const waiting = p.items.filter(i => asking.has(i.number) || i.status === 'to-look').length
  const building = p.items.length - waiting

  return [building > 0 ? `${building} building` : '', waiting > 0 ? `${waiting} ${words('to-look')}` : '']
    .filter(Boolean)
    .join(' · ')
}

/** The bar as a picture: one segment for each piece of work, in list order. */
function barPicture(items: readonly Item[]) {
  const wide = 1200
  const tall = 8
  if (items.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${tall}" width="${wide}" height="${tall}" preserveAspectRatio="none"><rect width="${wide}" height="${tall}" rx="2" fill="#8a96a8" fill-opacity="0.3"/></svg>`
  }
  const gap = items.length > 40 ? 0 : 4
  const each = (wide - gap * (items.length - 1)) / items.length
  const parts = items.map((item, at) => {
    const fill = STATUS_FILL[item.status] ?? STATUS_FILL.building
    return `<rect x="${(at * (each + gap)).toFixed(2)}" width="${each.toFixed(2)}" height="${tall}" fill="${fill}"/>`
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${tall}" width="${wide}" height="${tall}" preserveAspectRatio="none">${parts.join('')}</svg>`
}

/** The rule between projects as a picture: one thin line in the building grey, faint on a light or a dark window. */
const RULE_PICTURE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1" width="1200" height="1" preserveAspectRatio="none"><rect width="1200" height="1" fill="#8a96a8" fill-opacity="0.4"/></svg>'

/** The bar as characters, for a surface that draws no picture. */
function barGlyphs(items: readonly Item[]) {
  return items.map(item => STATUS_GLYPH[item.status] ?? '□').join('')
}

/** How many of a lane's tasks are done. */
const doneIn = (lane: Lane) => lane.tasks.filter(state => state === 'done').length

/**
 * A lane's name as shown: its own, else nothing when it is the plan's only
 * lane, else "Other" beside named ones.
 */
const laneName = (lane: Lane, lanes: readonly Lane[]) => lane.name ?? (lanes.length === 1 ? null : 'Other')

/** A lane in words, for a reader that cannot see its bar: "Panel card 1 of 4". */
function laneWords(lane: Lane, lanes: readonly Lane[]) {
  const name = laneName(lane, lanes)

  return `${name === null ? '' : `${name} `}${doneIn(lane)} of ${lane.tasks.length}`
}

/**
 * A long lane in 12 cells: how many are done, started and to do, in
 * proportion, never a cell less than one for a state that has a task and
 * never all done before the lane is.
 */
function laneCells(tasks: readonly TaskState[]): Record<TaskState, number> {
  const n = tasks.length
  const of = (state: TaskState) => tasks.filter(one => one === state).length
  const [done, started, todo] = [of('done'), of('started'), of('todo')]
  const share = (k: number) => (k === 0 ? 0 : Math.max(1, Math.round((k * LANE_SEGMENTS) / n)))
  const d = Math.min(share(done), LANE_SEGMENTS - (started + todo > 0 ? 1 : 0))
  const s = Math.min(share(started), LANE_SEGMENTS - d - (todo > 0 ? 1 : 0))

  return { done: d, started: s, todo: LANE_SEGMENTS - d - s }
}

/** A lane's bar as a picture: one segment for each task, in plan order; a long lane one bar filled in proportion. */
function lanePicture(tasks: readonly TaskState[]) {
  const wide = 1200
  const tall = 6
  const gap = 12
  const rect = (x: number, width: number, state: TaskState) =>
    `<rect x="${x.toFixed(2)}" width="${width.toFixed(2)}" height="${tall}" rx="2" fill="${TASK_FILL[state]}"/>`
  let parts: string[]
  if (tasks.length > LANE_SEGMENTS) {
    let x = 0
    parts = (['done', 'started', 'todo'] as const).flatMap(state => {
      const width = (wide * tasks.filter(one => one === state).length) / tasks.length
      const part = width === 0 ? [] : [rect(x, width, state)]
      x += width
      return part
    })
  } else {
    const each = (wide - gap * (tasks.length - 1)) / tasks.length
    parts = tasks.map((state, at) => rect(at * (each + gap), each, state))
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${tall}" width="${wide}" height="${tall}" preserveAspectRatio="none">${parts.join('')}</svg>`
}

/** A lane's bar as characters, as the project bar's: one for each task, a long lane 12 in proportion. */
function laneGlyphs(tasks: readonly TaskState[]) {
  if (tasks.length <= LANE_SEGMENTS) return tasks.map(state => TASK_GLYPH[state]).join('')
  const cells = laneCells(tasks)

  return (['done', 'started', 'todo'] as const).map(state => TASK_GLYPH[state].repeat(cells[state])).join('')
}

let isBusy = false

async function findScript($: EngineInterface) {
  for (const path of [`${$.plugin.root}/../devkit/scripts/dashboard.mjs`, `${TOOLKIT}/${SCRIPT}`]) {
    try {
      await $.fs.stat(path)
      return path
    } catch {
      // not there: try the next place
    }
  }
  throw new Error(`The toolkit's dashboard script was not found under ${TOOLKIT}.`)
}

/**
 * The folder the dashboard script reads the toolkit's board from: the devkit
 * plugin's data folder, under CLAUDE_CONFIG_DIR or else the home folder's
 * .claude. With no board there, this plugin's own folder, where none is
 * found: every issue is then its own card, unless issues share a saved link.
 */
async function dataFolder($: EngineInterface) {
  const config = await $.env.get('CLAUDE_CONFIG_DIR').catch(() => undefined)
  const home = (await $.env.get('USERPROFILE').catch(() => undefined)) || (await $.env.get('HOME').catch(() => undefined))
  for (const base of [config, home ? `${home}/.claude` : undefined]) {
    if (!base) continue
    const folder = `${base.replace(/[\\/]+$/, '')}/${DEVKIT_DATA}`
    try {
      await $.fs.stat(`${folder}/work`)
      return folder
    } catch {
      // no board there: try the next place
    }
  }

  return $.plugin.root
}

/**
 * Shows the reading the sessions share, taking a new one when it is older
 * than `maxAgeMs` (0 always takes a new one).
 */
async function refresh($: EngineInterface, maxAgeMs = FRESH_MS) {
  if (isBusy) return
  isBusy = true
  try {
    const kept = (await $.store.get(STORE_KEY)) as { at?: string; standing?: Standing } | undefined
    const age = kept?.at ? (await $.clock.now()) - Date.parse(kept.at) : Number.POSITIVE_INFINITY
    if (kept?.standing && age >= 0 && age < maxAgeMs) {
      // Picked again: another session may have kept it, and nothing it lacks is drawn.
      const standing = pick(kept.standing)
      await update($, view, v => ({ ...v, standing, isReading: false, problem: null }))
      return
    }
    await update($, view, v => ({ ...v, isReading: true }))
    const script = await findScript($)
    // With --json the script only reads: the data folder is where it finds the board.
    const ran = await $.process.run(['node', script, '--data', await dataFolder($), '--json'], {
      timeoutMs: 120_000,
    })
    if (ran.exitCode !== 0) {
      throw new Error((ran.stderr.trim().split('\n').pop() ?? '').slice(0, 200) || 'The dashboard script failed.')
    }
    const standing = pick(JSON.parse(ran.stdout))
    await $.store.set(STORE_KEY, { at: standing.at, standing })
    await update($, view, v => ({ ...v, standing, isReading: false, problem: null }))
  } catch (err) {
    const problem = text(err instanceof Error ? err.message : String(err)).slice(0, 200)
    await update($, view, v => ({ ...v, isReading: false, problem }))
  } finally {
    isBusy = false
  }
}

/** Words from another session, as one short line of text. */
function cut(value: unknown) {
  const line = text(value).replace(/\s+/g, ' ').trim()
  return line.length > CUT ? `${line.slice(0, CUT - 1)}…` : line
}

/**
 * Words cut to `room` characters, ending in … when cut, so a narrow panel shows
 * where a line was shortened. With no room known, the words as they are: the
 * Text's own cut at its edge still applies.
 */
function fit(words: string, room: number | null) {
  if (room === null || words.length <= room) return words

  return `${words.slice(0, Math.max(1, room - 1)).trimEnd()}…`
}

/** A folder's worktree name, if it is in `<project>/.claude/worktrees/<name>`, and the folder name to show for its project. */
function place(folder: string) {
  const parts = folder.split(/[\\/]+/).filter(Boolean)
  const at = parts.findIndex((part, i) => part === '.claude' && parts[i + 1] === 'worktrees' && i + 2 < parts.length)
  if (at > 0) return { worktree: parts[at + 2] ?? null, project: parts[at - 1] ?? '' }

  return { worktree: null, project: parts.at(-1) ?? folder }
}

/** A folder spelled one way: each backslash as `/`, no trailing `/`, lower case. */
const same = (folder: string) => folder.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()

/** The project whose folder holds `folder` (the deepest, if several do), or null. */
function projectOf(folder: string, projects: readonly Project[]) {
  const at = same(folder)
  let found: Project | null = null
  for (const p of projects) {
    const home = typeof p.folder === 'string' && p.folder !== '' ? same(p.folder) : null
    if (home === null || !(at === home || at.startsWith(`${home}/`))) continue
    if (found === null || home.length > same(found.folder ?? '').length) found = p
  }

  return found
}

const WORKTREE = /^[a-z]+-(\d+)(?:-(.+))?$/i
// The Integrator's own checkout, `.claude/worktrees/integrate`.
const INTEGRATE = 'integrate'

/**
 * How a waiting session reads: its project in the reading (null for none),
 * the item of it the session works on (null for none), its name within the
 * project, its name outside any, and its question or what it waits on.
 */
function describe(w: Waiting, projects: readonly Project[]) {
  const where = place(w.folder)
  const says = w.ask ?? WAIT_WORDS[w.waitingFor] ?? 'Waiting on you'
  // A session a project's role record names is that role's row, wherever its folder is.
  for (const p of projects) {
    const shown = rolesShown(p.roles)
    const role = shown.architect?.sessionId === w.id ? 'architect' : shown.integrator?.sessionId === w.id ? 'integrator' : null
    if (role !== null) return { project: p, role, number: null, name: '', otherName: '', says } as const
    // A builder's session marks its card: its lead issue still out.
    const builder = p.builders.find(b => b.sessionId === w.id)
    const lead = builder?.issues.find(n => p.items.some(i => i.number === n))
    if (lead !== undefined) return { project: p, role: null, number: lead, name: '', otherName: '', says }
  }
  const project = projectOf(w.folder, projects)
  const found = where.worktree === null ? null : WORKTREE.exec(where.worktree)
  const number = found ? Number(found[1]) : null
  const item = number === null ? undefined : project?.items.find(i => i.number === number)
  // Any other session by its role's checkout, its own title, its worktree's name, or the project folder's.
  let name = w.title === null ? where.project : shortTitle(w.title)
  if (where.worktree === INTEGRATE) name = 'Integrator'
  else if (where.worktree !== null && w.title === null) {
    name = found ? `#${number} ${(found[2] ?? '').replace(/-/g, ' ')}`.trim() : where.worktree
  }

  return {
    project,
    role: null,
    number: item === undefined ? null : item.number,
    name: cut(name),
    otherName: cut(where.worktree ?? where.project),
    says,
  }
}

// Two sources say this session waits on the person, kept apart so that one
// ending never wipes what the other holds:
// - `session.state`: a prompt waits during a turn (null: it does not);
// - the end of a turn that asked him something: `wrap_up`'s `ask`, noted while
//   the turn runs (`turnAsk`) and held from its end until the next turn starts
//   (`heldAsk`).
// `asking` counts the main loop's AskUserQuestion calls in flight.
let stateWaits: string | null = null
let turnAsk: string | null = null
let heldAsk: string | null = null
let asking = 0
// The session's title as the settings hooks' input last gave it.
let title: string | null = null

/** What this session waits on now, from both sources; null when nothing. */
function current(): { waitingFor: string; ask: string | null } | null {
  if (stateWaits !== null) return { waitingFor: stateWaits, ask: heldAsk }
  if (heldAsk !== null) return { waitingFor: 'answer', ask: heldAsk }
  if (asking > 0) return { waitingFor: 'answer', ask: null }

  return null
}

// One write at a time, each from the state as it stands when it runs, so an
// earlier write never lands after a later one.
let writes: Promise<void> = Promise.resolve()

/** Writes this session's record while it waits, or removes it; then reads them all. */
function noteSelf($: EngineInterface) {
  writes = writes.then(() => writeSelf($))

  return writes
}

async function writeSelf($: EngineInterface) {
  try {
    const id = await $.session.id()
    const now = current()
    if (now === null) {
      await $.store.delete(WAIT_PREFIX + id)
    } else {
      await $.store.set(WAIT_PREFIX + id, {
        id,
        cwd: await $.session.root(),
        title,
        waitingFor: now.waitingFor,
        ask: now.ask,
        seenAt: await $.clock.now(),
      })
    }
  } catch {
    // the store was busy: the next tick writes it again
  }
  await readWaiting($)
}

/** The question a `wrap_up` call puts to the person, or null. */
function askOf(e: Record<string, unknown>) {
  return typeof e.ask === 'string' && e.ask.trim() !== '' ? e.ask : null
}

/** Reads every waiting session's record into the view, this one's too, removing the stale ones; and every saved session link. */
async function readWaiting($: EngineInterface) {
  try {
    const now = await $.clock.now()
    const found: Waiting[] = []
    const links: Record<string, SavedLink> = {}
    for (const key of await $.store.keys()) {
      if (key.startsWith(LINK_PREFIX) || key.startsWith(SESSION_PREFIX)) {
        const saved = ((await $.store.get(key)) ?? {}) as Record<string, unknown>
        // Only a link to a session in the app is kept: anything else is not opened.
        if (typeof saved.link === 'string' && SESSION_LINK.test(saved.link)) {
          // An issue's link by its key alone; a session's by its whole key.
          links[key.startsWith(LINK_PREFIX) ? key.slice(LINK_PREFIX.length) : key] = { link: saved.link, title: cut(saved.title) || null }
        }
        continue
      }
      if (!key.startsWith(WAIT_PREFIX)) continue
      const r = ((await $.store.get(key)) ?? {}) as Record<string, unknown>
      const seen = (record: Record<string, unknown>) => (typeof record.seenAt === 'number' ? record.seenAt : 0)
      if (!(now - seen(r) <= WAIT_STALE_MS)) {
        // Removed only while still stale: a session writing it again keeps it.
        try {
          const held = await $.store.get(key, { isVersioned: true })
          const again = (held.value ?? {}) as Record<string, unknown>
          if (!(now - seen(again) <= WAIT_STALE_MS)) await $.store.delete(key, { ifVersion: held.version })
        } catch {
          // the store was busy: a later reader removes it
        }
        continue
      }
      found.push({
        id: text(r.id, key.slice(WAIT_PREFIX.length)),
        folder: text(r.cwd).slice(0, 1_000),
        title: cut(r.title) || null,
        waitingFor: text(r.waitingFor),
        ask: cut(r.ask) || null,
      })
    }
    found.sort((a, b) => a.folder.localeCompare(b.folder) || a.id.localeCompare(b.id))
    await update($, view, v => ({ ...v, waiting: found, links }))
  } catch {
    // the store could not be read: keep what is shown until the next tick
  }
}

/**
 * A row marked as waiting on the person: a filled dot, then `first`, then a
 * dim line of `says`. A session's words are text only, never a link, and
 * already cut short.
 */
function markedRow({ Box, Text }: Elements[RenderSurface], first: RenderChildren, says: string) {
  return (
    <Box flexDirection="row" gap={1}>
      <Text color="warning">●</Text>
      <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
        {first}
        <Text dimColor size="footnote" wrap="truncate-end">
          {says}
        </Text>
      </Box>
    </Box>
  )
}

/**
 * An issue's row as a small card, so the rows are told apart at a glance: a
 * subtle outline beside the chat. A terminal draws no border, which would make
 * each row three lines tall: there it is its lines alone.
 */
function card({ Box }: Elements[RenderSurface], surface: string, row: RenderChildren) {
  if (surface === 'terminal') return <Box flexDirection="column">{row}</Box>

  return (
    <Box flexDirection="column" borderStyle="round" borderColor="subtle" paddingX={1}>
      {row}
    </Box>
  )
}

/** The key a session's link is saved under for an issue: the project's folder and the issue's number. */
const linkKey = (projectFolder: string, number: number) => `${same(projectFolder)}#${number}`

// How far along each status still out is, as the toolkit's labels order them; any other counts as building.
const STAGES = ['building', 'to-look']
const stage = (status: string) => Math.max(0, STAGES.indexOf(status))

/** What one card of a project draws: one issue, or the issues of one session, led by its title. */
type Piece = {
  /** Its issues: the lead, then the rest in the reading's order. */
  items: Item[]
  /** The title it leads with: its builder's, without the acronym, else the one saved with a shared link; null for one issue's card. */
  name: string | null
  /** The builder on the board building it; null for none. */
  builder: Builder | null
  /** The issue that leads it: its builder's first, else its first in the list. */
  lead: Item
  /** The status it is at: its least far along issue's. */
  status: string
  /** Where a click goes: the session's saved link, else the lead issue on GitHub; null for nowhere. */
  address: string | null
  /** The lanes of the plan it is built from: the first plan naming its lead, else any of its issues; none for no plan. */
  lanes: Lane[]
}

/**
 * A project's issues as drawn, each in its place in the list: a card for
 * each, except that one session's several are one card. A session's several
 * are those its builder's entry on the toolkit's board names, and those whose
 * saved session links are the same. A builder's card leads with its title, any
 * other with the title saved with the link; it sits where its least far along issue would.
 */
function piecesOf(p: Project, links: Readonly<Record<string, SavedLink>>): Piece[] {
  const saved = (n: number) => (p.folder === null ? undefined : links[linkKey(p.folder, n)])
  // Each issue points to another of its group, the group's first at its end.
  const up = new Map(p.items.map(item => [item.number, item.number]))
  const top = (n: number) => {
    let at = n
    for (let next = up.get(at); next !== undefined && next !== at; next = up.get(at)) at = next
    return at
  }
  const join = (a: number, b: number) => {
    const [ta, tb] = [top(a), top(b)]
    if (ta !== tb) up.set(tb, ta)
  }
  for (const builder of p.builders) {
    const own = builder.issues.filter(n => up.has(n))
    for (const n of own.slice(1)) join(own[0] ?? n, n)
  }
  const firstWith = new Map<string, number>()
  for (const item of p.items) {
    const link = saved(item.number)?.link
    if (link === undefined) continue
    const first = firstWith.get(link)
    if (first === undefined) firstWith.set(link, item.number)
    else join(first, item.number)
  }

  const groups = new Map<number, Item[]>()
  for (const item of p.items) groups.set(top(item.number), [...(groups.get(top(item.number)) ?? []), item])
  const place = new Map(p.items.map((item, at) => [item, at]))
  const lanesFor = (lead: Item, items: readonly Item[]) =>
    (p.plans.find(plan => plan.issues.includes(lead.number)) ??
      p.plans.find(plan => items.some(i => plan.issues.includes(i.number))))?.lanes ?? []
  const pieces = [...groups.values()].map((items): Piece => {
    const only = items[0] as Item
    const numbers = new Set(items.map(i => i.number))
    const builder = p.builders.find(b => b.issues.some(n => numbers.has(n))) ?? null
    if (items.length === 1 && builder === null) {
      return {
        items,
        name: null,
        builder,
        lead: only,
        status: only.status,
        address: saved(only.number)?.link ?? only.url,
        lanes: lanesFor(only, items),
      }
    }
    const lead = items.find(i => i.number === builder?.issues.find(n => numbers.has(n))) ?? only
    const link = [lead, ...items].map(i => saved(i.number)).find(one => one !== undefined)
    // The builder's own session first, wherever its folder is.
    const own = builder?.sessionId == null ? undefined : links[SESSION_PREFIX + builder.sessionId]
    const least = Math.min(...items.map(i => stage(i.status)))

    return {
      // The lead first, as the title is its session's; then the rest in the list's order.
      items: [lead, ...items.filter(i => i !== lead)],
      name: builder === null ? link?.title || 'One session' : shortTitle(builder.title) || `#${lead.number}`,
      builder,
      lead,
      status: STAGES[least] ?? 'building',
      address: own?.link ?? link?.link ?? lead.url,
      lanes: lanesFor(lead, items),
    }
  })
  const first = (piece: Piece) => Math.min(...piece.items.map(i => place.get(i) ?? 0))

  return pieces.sort((a, b) => stage(b.status) - stage(a.status) || first(a) - first(b))
}

/**
 * The key for the issue a folder works on, when it is a worktree named for one
 * (`<project>/.claude/worktrees/feat-7-look`); null for any other folder.
 */
function issueKeyOf(folder: string) {
  const at = same(folder)
  const mark = '/.claude/worktrees/'
  const cut = at.indexOf(mark)
  if (cut <= 0) return null
  const found = WORKTREE.exec(at.slice(cut + mark.length).split('/')[0] ?? '')

  return found ? linkKey(at.slice(0, cut), Number(found[1])) : null
}

// The issue this session last saved its link under, and the title saved with
// it, so each check writes it only when the session moves or is named.
let savedKey: string | null = null
let savedTitle: string | null = null
// Whether this session's link is saved under its own id, and with which title.
let savedSelf: string | null | undefined

/**
 * Saves this session's link in the app under the issue its worktree works on,
 * with the session's title, so that issue's card opens it. A session often
 * starts in the project's folder and moves into the worktree later, so each
 * check looks again: first where it runs now, then where it started.
 */
async function saveLink($: EngineInterface) {
  try {
    const id = await $.env.get('CLAUDE_CODE_HOST_SESSION_ID')
    if (id === undefined || !HOST_ID.test(id)) return
    if (savedSelf !== title) {
      const named = title
      await $.store.set(SESSION_PREFIX + (await $.session.id()), { link: `claude://claude.ai/epitaxy/${id}`, title: named, seenAt: await $.clock.now() })
      savedSelf = named
    }
    const key = issueKeyOf(await $.session.cwd()) ?? issueKeyOf(await $.session.root())
    if (key === null || (key === savedKey && title === savedTitle)) return
    const named = title
    await $.store.set(LINK_PREFIX + key, { link: `claude://claude.ai/epitaxy/${id}`, title: named, seenAt: await $.clock.now() })
    savedKey = key
    savedTitle = named
  } catch {
    // no link saved: the card opens the issue on GitHub instead
  }
}

/** Opens a session's link or an issue's GitHub page, as a click on a link outside the app would. */
async function openAddress($: EngineInterface, address: string) {
  // Only a session in the app or a GitHub page: the shared reading is written by other sessions too.
  if (!SESSION_LINK.test(address) && github(address) === null) return
  try {
    const os = await $.env.get('OS').catch(() => undefined)
    // explorer.exe reports 1 even when it opened the address, so its exit code says nothing.
    await $.process.run(os === 'Windows_NT' ? ['explorer.exe', address] : ['open', address], { timeoutMs: 10_000 })
  } catch {
    $.ui.toast('That could not be opened.')
  }
}

/**
 * Shows a job's log file selected in its folder: Explorer's /select, or
 * Finder's open -R. It never opens or runs the file, and does nothing for a
 * path that is not absolute or holds a quote.
 */
async function revealLog($: EngineInterface, file: string) {
  if (!LOG_PATH.test(file)) return
  try {
    const os = await $.env.get('OS').catch(() => undefined)
    // Explorer reads a path with backslashes; it reports 1 even when it showed the file.
    await $.process.run(os === 'Windows_NT' ? ['explorer.exe', `/select,${file.replace(/\//g, '\\')}`] : ['open', '-R', file], {
      timeoutMs: 10_000,
    })
  } catch {
    $.ui.toast('That log could not be shown.')
  }
}

/**
 * Opens the panel by itself where the session draws beside the chat, where it
 * is a sidebar. A terminal's main screen would put it in the conversation:
 * there it waits for /standing. A session with no surface (one started in the
 * background) has nothing to draw it in, so it is not opened there at all.
 */
async function openBeside($: EngineInterface, surfaces: readonly string[]) {
  if (surfaces.some(surface => surface !== 'terminal')) await $.ui.open({ id: PANE, title: TITLE })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'standing',
      description: 'Show where every project stands, in a panel beside the chat',
    })
    void openBeside($, await $.session.surfaces())
    void saveLink($).then(() => readWaiting($))
    $.clock.after(100, () => (void refresh($), void readWaiting($)))
    // While this session waits, each check also writes its record again, so
    // that one left by a crashed session goes stale.
    $.clock.every(CHECK_MS, () => (void refresh($), void saveLink($), void (current() === null ? readWaiting($) : noteSelf($))))

    return next(e)
  })

  // The desktop app may join after the start: the panel opens once it does.
  on('session.attach', ($, e, next) => {
    void openBeside($, [e.surface])

    return next(e)
  })

  // The session's title, where the settings hooks' input carries one.
  on('classic.SessionStart', ($, e, next) => {
    if (typeof e.session_title === 'string' && e.session_title.trim() !== '') title = e.session_title

    return next(e)
  })
  on('classic.UserPromptSubmit', ($, e, next) => {
    if (typeof e.session_title === 'string' && e.session_title.trim() !== '') title = e.session_title

    return next(e)
  })

  // Waiting on the person, the session records itself for the other sessions'
  // panels; once neither source says it waits, it removes its record.
  // Every hook here observes and passes the event on unchanged.
  on('session.state', ($, e, next) => {
    stateWaits = e.status === 'waiting' ? (e.waitingFor ?? 'unknown') : null
    void noteSelf($)

    return next(e)
  })

  // A turn that ends with a question for the person says so in the app's
  // wrap_up call; a later wrap_up of the same turn without one takes it back.
  on('tool.call', { tool: 'mcp__ccd_turn__wrap_up' }, ($, e, next) => {
    if (e.agentId === undefined) turnAsk = askOf(e as Record<string, unknown>)

    return next(e)
  })

  // A question asked mid-turn: waiting on his answer while the call is open.
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    asking += 1
    void noteSelf($)
    try {
      return await next(e)
    } finally {
      asking -= 1
      void noteSelf($)
    }
  })

  // A new main turn, typed by him or started by the app, ends the wait.
  on('turn.start', ($, e, next) => {
    if (e.agentId === undefined && (turnAsk !== null || heldAsk !== null)) {
      turnAsk = null
      heldAsk = null
      void noteSelf($)
    }

    return next(e)
  })

  on('session.end', async ($, e, next) => {
    stateWaits = null
    turnAsk = null
    heldAsk = null
    try {
      await $.store.delete(WAIT_PREFIX + e.sessionId)
    } catch {
      // gone stale in two minutes all the same
    }

    return next(e)
  })

  on('command.run', { command: 'standing' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })
    void refresh($, 0)

    return { text: 'The development standing panel is open.' }
  })

  // Work this session just did may have moved the figures: read them again
  // soon, without holding up the turn. A subagent's turn waits for the main one.
  on('turn.complete', ($, e, next) => {
    if (e.agentId === undefined) {
      void refresh($, AFTER_TURN_MS)
      // The turn may have moved the session into an issue's worktree.
      void saveLink($)
      // The turn ended asking him something: the session now waits on his answer.
      heldAsk = turnAsk
      turnAsk = null
      void noteSelf($)
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const v = await read($, view)
    const standing = v.standing
    const ui = $.ui.resolve(e)
    // How many characters a line has room for, from the pane's width; null when unknown.
    const columns = typeof e.props.bodyColumns === 'number' && e.props.bodyColumns > 0 ? e.props.bodyColumns : null
    const room = (taken: number) => (columns === null ? null : Math.max(8, columns - taken))
    /**
     * An issue's one line: its status icon, its number, and its title cut where
     * the card ends.
     */
    const issueLine = (item: Item, status: string) => {
      const icon = STATUS_ICON[status] ?? STATUS_ICON.building
      // The card's border and padding take 4, the icon and the number theirs, and 2 spare.
      const titleRoom = room(4 + 2 + String(item.number).length + 2 + 2)

      return (
        <Box flexDirection="row" gap={1} minWidth={0}>
          <Text color={icon?.color} dimColor={icon?.dim}>
            {icon?.glyph}
          </Text>
          <Text dimColor>#{item.number}</Text>
          <Box flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
            <Text wrap="truncate-end">
              {fit(item.title, titleRoom)}
            </Text>
          </Box>
        </Box>
      )
    }
    /** An issue's dim line under a builder's title: its number and its title, cut where the card ends. */
    const issueNote = (item: Item) => (
      <Box flexDirection="row" gap={1} minWidth={0} paddingLeft={2}>
        <Text dimColor size="footnote">
          #{item.number}
        </Text>
        <Box flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
          <Text dimColor size="footnote" wrap="truncate-end">
            {fit(item.title, room(4 + 2 + String(item.number).length + 2 + 2))}
          </Text>
        </Box>
      </Box>
    )
    // A lane's name takes the same width on every line, so each lane's bar starts at the same column.
    const nameWidth = columns === null ? 16 : Math.min(16, Math.max(6, Math.floor(columns / 3)))
    /** A lane's one line: its name (none for a plan's only, unnamed lane), its bar, and its count or ✓ when done. */
    const laneLine = (one: Lane, lanes: readonly Lane[]) => {
      const name = laneName(one, lanes)
      const done = doneIn(one)
      const isDone = done === one.tasks.length
      const { Svg } = ui

      return (
        <Box flexDirection="row" gap={1} minWidth={0} alignItems="center">
          {name !== null && (
            <Box width={nameWidth} flexShrink={0} overflow="hidden">
              <Text dimColor size="footnote" wrap="truncate-end">
                {fit(name, nameWidth)}
              </Text>
            </Box>
          )}
          <Box flexGrow={1} flexShrink={1} minWidth={0}>
            {e.surface === 'terminal' ? (
              <Text wrap="truncate-end">{laneGlyphs(one.tasks)}</Text>
            ) : (
              <Svg source={lanePicture(one.tasks)} alt={`${name === null ? '' : `${name}: `}${done} of ${one.tasks.length} done`} height={6} />
            )}
          </Box>
          <Text size="footnote" dimColor={!isDone} color={isDone ? TASK_FILL.done : undefined}>
            {isDone ? '✓' : `${done}/${one.tasks.length}`}
          </Text>
        </Box>
      )
    }
    /** A card's label for a screen reader, ending with its lanes in words. */
    const withLanes = (label: string, lanes: readonly Lane[]) =>
      [label, ...lanes.map(one => laneWords(one, lanes))].join(', ')
    const sessions = v.waiting.map(w => describe(w, standing?.projects ?? []))
    // By project: what a waiting session asks about each item, and the
    // sessions on no item. Sessions of no project are listed at the bottom.
    const onItem = new Map<Project, Map<number, string>>()
    const onProject = new Map<Project, typeof sessions>()
    // What a role's session waiting on him says, by project and role.
    const onRole = new Map<Project, Map<string, string>>()
    const elsewhere = sessions.filter(one => one.project === null)
    for (const one of sessions) {
      if (one.project === null) continue
      if (one.role !== null) {
        const asked = onRole.get(one.project) ?? new Map<string, string>()
        if (!asked.has(one.role)) asked.set(one.role, one.says)
        onRole.set(one.project, asked)
      } else if (one.number === null) {
        onProject.set(one.project, [...(onProject.get(one.project) ?? []), one])
      } else {
        const asked = onItem.get(one.project) ?? new Map<number, string>()
        if (!asked.has(one.number)) asked.set(one.number, one.says)
        onItem.set(one.project, asked)
      }
    }
    const askedIn = (p: Project) => onItem.get(p) ?? new Map<number, string>()
    const otherRows = elsewhere.map(one => markedRow(ui, <Text wrap="truncate-end">{one.otherName}</Text>, one.says))

    if (standing === null) {
      return (
        <Box flexDirection="column" gap={1}>
          <Text dimColor>{v.problem === null ? 'Reading your projects…' : 'The projects could not be read.'}</Text>
          {v.problem !== null && (
            <Text color="warning" wrap="truncate-end">
              {v.problem}
            </Text>
          )}
          {v.problem !== null && (
            <Button key="refresh" onPress={() => refresh($, 0)}>
              Try again
            </Button>
          )}
          {sessions.map(one => markedRow(ui, <Text wrap="truncate-end">{one.otherName}</Text>, one.says))}
        </Box>
      )
    }

    // Each project's cards: one for each issue, one bubble for a session's several.
    const pieces = new Map(standing.projects.map(p => [p, piecesOf(p, v.links)]))
    /** What a waiting session asks about a card: about its lead issue, else any of its others. */
    const questionOf = (p: Project, piece: Piece) =>
      [piece.lead, ...piece.items].map(i => askedIn(p).get(i.number)).find(says => says !== undefined)
    // Every issue of a card a session asks him about reads as waiting on him: a bubble's all.
    const askingIn = (p: Project) =>
      new Set(
        (pieces.get(p) ?? []).filter(piece => questionOf(p, piece) !== undefined).flatMap(piece => piece.items.map(i => i.number)),
      )
    const needs = standing.needsYou
    const waits = needs.length + sessions.length
    // The reading puts the active projects first; one with a session waiting on him moves above the rest.
    const hasSession = (p: Project) => onItem.has(p) || onProject.has(p) || onRole.has(p)
    const projects = [...standing.projects].sort((a, b) => Number(hasSession(b)) - Number(hasSession(a)))
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column">
          <Text weight="semibold" color={waits > 0 ? 'warning' : undefined} wrap="truncate-end">
            {waits === 0 ? 'Nothing is waiting on you' : `${waits} waiting on you`}
          </Text>
          {projects.map(p => (
            <Text dimColor wrap="truncate-end">
              {[
                p.next ?? p.project,
                [
                  p.progress.building > 0 ? `${p.progress.building} building` : '',
                  p.progress.waiting > 0 ? `${p.progress.waiting} on you` : '',
                  p.progress.finished > 0 ? `◆ ${p.progress.finished} finished` : '',
                ]
                  .filter(Boolean)
                  .join(' · '),
              ]
                .filter(Boolean)
                .join(' ')}
            </Text>
          ))}
        </Box>
      )
    }

    // In progress: a piece still out or finished, or a session of its own waiting on him. The rest are quiet.
    const inProgress = (p: Project) => p.items.length > 0 || p.progress.finished > 0 || hasSession(p)
    /**
     * Whether standing called this project's release ready to ship, with nothing
     * still out. Only a minor release waits on his yes: a patch ships when it is green.
     */
    const isReady = (p: Project) =>
      p.items.length === 0 &&
      MINOR.test(p.next ?? '') &&
      needs.some(n => n.project === p.project && n.number === null && READY.test(n.why))
    /**
     * The dim line under a project's name: its next release and what is live,
     * as today; with some finished, the ◆ count between them, which opens its
     * finished issues on GitHub; with nothing out and the release called ready, that.
     */
    const releaseLine = (p: Project, at: number) => {
      const dim = (words: string, more: Record<string, unknown> = {}) => (
        <Text dimColor size="footnote" wrap="truncate-end" {...more}>
          {words}
        </Text>
      )
      const n = p.progress.finished
      if (n === 0) return dim(`${p.next === null ? 'next release unknown' : `${p.next} next`} · ${liveWords(p)}`)
      const ready = isReady(p)
      const before = ready ? `${p.next ?? 'next release unknown'} ·` : `${p.next === null ? 'next release unknown' : `${p.next} next`} ·`
      const count = (
        <Box flexDirection="row" gap={1} flexShrink={0}>
          <Text color={STATUS_FILL.finished} size="footnote">
            ◆
          </Text>
          {dim(`${n} finished`)}
        </Box>
      )
      const address = p.finishedAt

      return (
        <Box flexDirection="row" gap={1} minWidth={0}>
          <Box flexShrink={1} minWidth={0} overflow="hidden">
            {dim(before)}
          </Box>
          {address === null ? (
            count
          ) : (
            <Button key={`finished-${at}`} plain label={`${n} finished in ${p.project}, on GitHub`} onPress={() => openAddress($, address)}>
              {count}
            </Button>
          )}
          <Box flexShrink={1} minWidth={0} overflow="hidden">
            {ready
              ? dim('· ready to ship on your yes', { dimColor: false, color: 'success', weight: 'semibold' })
              : dim(`· ${p.live === null ? 'nothing shipped yet' : `live ${p.live.version}`}`)}
          </Box>
        </Box>
      )
    }
    /**
     * The Architect's row and, while one runs, the Integrator's: a mark, the
     * title without the acronym, and the question when its session waits on
     * him. A row opens its session when its link is saved.
     */
    const roleRows = (p: Project, at: number) => {
      const shown = rolesShown(p.roles)
      const rows = [
        { kind: 'architect', holder: shown.architect, glyph: '◇', color: undefined },
        { kind: 'integrator', holder: shown.integrator, glyph: '⇄', color: TASK_FILL.started },
      ] as const

      return rows.map(({ kind, holder, glyph, color }) => {
        if (holder === null) return null
        const says = onRole.get(p)?.get(kind)
        const name = shortTitle(holder.title)
        const line = (
          <Box flexDirection="column" minWidth={0}>
            <Box flexDirection="row" gap={1} minWidth={0}>
              {says === undefined ? (
                <Text color={color} dimColor={color === undefined}>
                  {glyph}
                </Text>
              ) : (
                <Text color="warning">●</Text>
              )}
              <Box flexShrink={1} minWidth={0} overflow="hidden">
                <Text wrap="truncate-end">{fit(name, room(2 + 2))}</Text>
              </Box>
            </Box>
            {says !== undefined && (
              <Box paddingLeft={2} minWidth={0} overflow="hidden">
                <Text dimColor size="footnote" wrap="truncate-end">
                  {fit(says, room(2 + 2))}
                </Text>
              </Box>
            )}
          </Box>
        )
        const link = v.links[SESSION_PREFIX + holder.sessionId]?.link

        return link === undefined ? (
          line
        ) : (
          <Button key={`role-${at}-${kind}`} plain label={`${name}, open its session`} onPress={() => openAddress($, link)}>
            {line}
          </Button>
        )
      })
    }
    /** One card: an issue's, or a builder's with its issues; its question and lanes under them. */
    const drawPiece = (p: Project, at: number, piece: Piece) => {
      const says = questionOf(p, piece)
      // A card a session asks him about reads as waiting on him.
      const status = says === undefined ? piece.status : 'to-look'
      // The question a session asks about it goes under its first line, on one line too.
      const question =
        says === undefined ? null : (
          <Box paddingLeft={2} minWidth={0} overflow="hidden">
            <Text dimColor size="footnote" wrap="truncate-end">
              {fit(says, room(4 + 2 + 2))}
            </Text>
          </Box>
        )
      // The whole card is the click: the session working on it, else the (lead) issue on GitHub.
      const address = piece.address
      const press = () => (address === null ? undefined : openAddress($, address))
      // Under its issue lines, a line for each lane of its plan.
      const lanes = piece.lanes
      const laneLines = lanes.map(one => laneLine(one, lanes))

      if (piece.name === null) {
        const item = piece.lead
        const first = issueLine(item, status)

        return (
          <Button
            key={`card-${at}-${item.number}`}
            plain
            label={withLanes(`#${item.number} ${cut(item.title)}, ${words(status)}`, lanes)}
            onPress={press}
          >
            {card(
              ui,
              e.surface,
              question === null && laneLines.length === 0 ? (
                first
              ) : (
                <Box flexDirection="column" minWidth={0}>
                  {first}
                  {question}
                  {laneLines}
                </Box>
              ),
            )}
          </Button>
        )
      }

      // A builder's piece: its title, then a dim line for each of its issues, the question, its lanes.
      const icon = STATUS_ICON[status] ?? STATUS_ICON.building
      // The card's border and padding take 4, the icon 2, and 2 spare.
      const header = (
        <Box flexDirection="row" gap={1} minWidth={0}>
          <Text color={icon?.color} dimColor={icon?.dim}>
            {icon?.glyph}
          </Text>
          <Box flexShrink={1} minWidth={0} overflow="hidden">
            <Text weight="semibold" wrap="truncate-end">
              {fit(piece.name, room(4 + 2 + 2))}
            </Text>
          </Box>
        </Box>
      )

      return (
        <Button
          key={`card-${at}-${piece.lead.number}`}
          plain
          label={withLanes(
            `${piece.name}, ${piece.items.map(i => `#${i.number} ${cut(i.title)}`).join(', ')}, ${words(status)}`,
            lanes,
          )}
          onPress={press}
        >
          {card(
            ui,
            e.surface,
            <Box flexDirection="column" minWidth={0}>
              {header}
              {piece.items.map(item => issueNote(item))}
              {question}
              {laneLines}
            </Box>,
          )}
        </Button>
      )
    }
    /** The jobs running for a piece, each a line under its card: ▸ the agent, the task, its start, and its log to show. */
    const jobLines = (p: Project, at: number, piece: Piece) =>
      p.jobs
        .filter(job =>
          piece.builder !== null && job.branch !== '' ? job.branch === piece.builder.branch : piece.items.some(i => i.number === job.issues[0]),
        )
        .map((job, n) => {
          const when = clock(job.since)
          const said = [job.task, when, job.log === null ? '' : 'log'].filter(Boolean).join(' · ')
          const line = (
            <Box flexDirection="row" gap={1} minWidth={0} paddingLeft={2}>
              <Text color={TASK_FILL.started} size="footnote">
                {`▸ ${job.agent}`}
              </Text>
              <Box flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
                <Text dimColor size="footnote" wrap="truncate-end">
                  {fit(said, room(2 + 2 + job.agent.length + 1 + 2))}
                </Text>
              </Box>
            </Box>
          )
          const log = job.log

          return log === null ? (
            line
          ) : (
            <Button key={`job-${at}-${piece.lead.number}-${n}`} plain label={`${job.agent}: ${job.task}, show its log`} onPress={() => revealLog($, log)}>
              {line}
            </Button>
          )
        })
    const busy = projects.filter(inProgress)
    const still = projects.filter(p => !inProgress(p))
    /** The rule between projects: a thin line, or a line of ─ in a terminal. */
    const rule = () => (
      <Box marginTop={1} minWidth={0} overflow="hidden">
        {e.surface === 'terminal' ? (
          <Text dimColor wrap="truncate-end">
            {'─'.repeat(columns ?? 24)}
          </Text>
        ) : (
          <ui.Svg source={RULE_PICTURE} alt="" height={1} />
        )}
      </Box>
    )
    const bars = new Map(busy.map(p => {
      const asking = askingIn(p)
      const said = caption(p, asking)
      // An item a session is asking him about reads as waiting on him.
      const shown = p.items.map(item => (asking.has(item.number) ? { ...item, status: 'to-look' } : item))
      if (e.surface === 'terminal') {
        return [p, <Text>{shown.length === 0 ? '·' : barGlyphs(shown)}</Text>] as const
      }
      const { Svg } = $.ui.resolve(e)

      // Read aloud, the bar starts with its project's name.
      return [p, <Svg source={barPicture(shown)} alt={`${p.project}: ${said}`} height={8} />] as const
    }))

    return (
      <Box flexDirection="column" gap={1}>
        {projects.length === 0 && (
          <Text dimColor>No project uses the toolkit yet. Open one in Claude Code and run /devkit:adopt.</Text>
        )}

        {busy.map((p, at) => {
          const said = caption(p, askingIn(p))

          return (
            <Box flexDirection="column" marginTop={1}>
              {at > 0 && rule()}
              <Text size="heading" weight="semibold" wrap="truncate-end">
                {/* The heading's letters are wider: half again as many columns each. */}
                {fit(p.project, columns === null ? null : Math.max(8, Math.floor(columns / 1.5)))}
              </Text>
              {releaseLine(p, at)}
              {roleRows(p, at)}
              {(onProject.get(p) ?? []).map(one => (
                <Box marginTop={1}>{markedRow(ui, <Text wrap="truncate-end">{one.name}</Text>, one.says)}</Box>
              ))}
              {/* A project here only for a session waiting on him has no pieces: no bar to draw. */}
              {p.items.length > 0 && (
                <Box marginTop={1} flexDirection="column">
                  {bars.get(p)}
                  <Text size="footnote" dimColor wrap="truncate-end">
                    {said}
                  </Text>
                </Box>
              )}
              {p.items.length > 0 && (
                <Box flexDirection="column" gap="xs" marginTop={1}>
                  {(pieces.get(p) ?? []).flatMap(piece => [drawPiece(p, at, piece), ...jobLines(p, at, piece)])}
                </Box>
              )}
              {p.later > 0 && (
                <Text dimColor size="footnote">
                  Later: {p.later} not started
                </Text>
              )}
              {p.problems.map(problem => (
                <Text color="warning" size="footnote" wrap="truncate-end">
                  Problem: {problem}
                </Text>
              ))}
            </Box>
          )
        })}

        {still.length > 0 && (
          <Box flexDirection="column" marginTop={1}>
            {busy.length > 0 && rule()}
            <Text dimColor size="footnote">
              Nothing in progress
            </Text>
            {still.map(p => (
              <Box flexDirection="column" minWidth={0}>
                <Text dimColor size="footnote" wrap="truncate-end">
                  {fit(`${p.project} · ${p.live === null ? 'nothing shipped yet' : `live ${p.live.version}`}`, room(0))}
                </Text>
                {p.problems.map(problem => (
                  <Text color="warning" size="footnote" wrap="truncate-end">
                    Problem: {problem}
                  </Text>
                ))}
              </Box>
            ))}
          </Box>
        )}

        {otherRows.length > 0 && (
          <Box flexDirection="column" gap={1} marginTop={1}>
            <Text dimColor size="footnote">
              Other sessions
            </Text>
            {otherRows}
          </Box>
        )}

        <Box flexDirection="row" gap={2} marginTop={1} alignItems="center">
          <Text dimColor size="footnote">
            {v.isReading ? 'Reading…' : `Read ${clock(standing.at)}`}
          </Text>
          <Button key="refresh" plain onPress={() => refresh($, 0)}>
            Refresh
          </Button>
        </Box>
        {v.problem !== null && (
          <Text color="warning" size="footnote" wrap="truncate-end">
            The last reading failed: {v.problem}
          </Text>
        )}
      </Box>
    )
  })
}
