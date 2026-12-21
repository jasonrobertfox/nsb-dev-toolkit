import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderChildren, RenderSurface } from 'claude-code'

import type { Builder, Holder, Item, Job, Lane, Need, Plan, Progress, Project, SavedLink, Standing, TaskState, View, Waiting, Work } from '../types'

const PANE = 'standing'
const TITLE = 'Development standing'
// One reading serves every open session: a session reads the projects again
// only when the reading the sessions share is older than this.
const FRESH_MS = 60_000
const CHECK_MS = 30_000
// When a turn of this session ends, a reading older than this is taken again.
const AFTER_TURN_MS = 15_000
// Change the name when the kept reading gains a field the panel needs (here,
// each project's repository, to tell which project a thread is in): a session still running an earlier
// version keeps writing the old shape under the old name, and would overwrite this one.
const STORE_KEY = 'standing-10'
// Where the toolkit is cloned, for when this panel is not installed from it.
const TOOLKIT = 'C:/Software Development/nsb-dev-toolkit'
const SCRIPTS = 'plugins/devkit/scripts'
// One record per merged pull request whose after-steps a session has run, so each runs once.
const AFTER_PREFIX = 'after-merge:'
// The last lines saying what the after-steps did.
const AFTER_LINES = 3
// The devkit plugin's data folder under Claude's own folder: it holds the
// toolkit's board of work in flight, which names the issues each session works on.
const DEVKIT_DATA = 'plugins/data/devkit-nsb'

// Each session waiting on the person keeps one record under its own key, so
// sessions writing at once never touch each other's. A record not written
// again for this long is a session that crashed or closed.
const WAIT_PREFIX = 'waiting:'
const WAIT_STALE_MS = 120_000
const CUT = 80

// Each session saves its link in the app under its own id, so the Architect's row opens it wherever its folder is.
const SESSION_PREFIX = 'session:'
const HOST_ID = /^local_[0-9a-f-]+$/i
const SESSION_LINK = /^claude:\/\/claude\.ai\/epitaxy\/local_[0-9a-f-]+$/i

const EMPTY: View = { standing: null, isReading: false, problem: null, waiting: [], links: {}, afterMerge: [] }
// Change the tag when View's fields change, or what they may hold (here, the
// repository of each waiting session): it declines what an earlier version stored, which outlives a reload.
const view = atom({ plugin: 'devkit-panel', key: 'view' } as const, EMPTY, {
  shape: 'view-13',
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

// The stages of an open issue, as the roadmap's status gives them (roadmap.mjs's
// statusesOf, through the dashboard's reading), in the order the lines are drawn.
// Merged is on develop, shipping next. Live is not drawn: a
// shipped issue is closed, and the line under the project's name says what is live.
const STAGES = ['waiting on you', 'building', 'stale', 'merged', 'not started']
// The stages still out: each a card, in the bar. Merged and not started are one dim line each.
const OUT = ['waiting on you', 'building', 'stale']
// The bar is a picture, so its colours are fixed ones that read on a light
// and on a dark window alike. Merged is the green of the ◆ count and of a lane's done tasks.
const STATUS_FILL: Record<string, string> = {
  merged: '#2f9566',
  'waiting on you': '#d99a26',
  building: '#8a96a8',
  stale: '#b9c0cb',
}
// Each status as an icon, so a narrow panel has no word to push off its edge.
const STATUS_ICON: Record<string, { glyph: string; color?: string; dim?: boolean }> = {
  'waiting on you': { glyph: '●', color: 'warning' },
  building: { glyph: '◔', dim: true },
  stale: { glyph: '◌', dim: true },
  merged: { glyph: '◆', color: '#2f9566' },
  'not started': { glyph: '○', dim: true },
}
const STATUS_GLYPH: Record<string, string> = {
  'waiting on you': '▣',
  building: '□',
  stale: '·',
}
// A status as the reading gives it; anything the roadmap does not name is not started.
const statusOf = (status: string) => (STAGES.includes(status) ? status : 'not started')
const isOut = (item: Item) => OUT.includes(item.status)
// A lane's bar, a picture too: a task done in the project bar's green, one
// begun in a blue that reads on a light and a dark window, the rest in the building grey.
const TASK_FILL: Record<TaskState, string> = {
  done: STATUS_FILL.merged as string,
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

const stageOf = (status: string) => Math.max(0, STAGES.indexOf(status))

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
 * A session's title without the project's acronym, which the project's name
 * above it already says: "Devkit #35 · side panel" as "#35 · side panel", and
 * an older "Devkit Builder #35 · side panel" as "Builder #35 · side panel".
 * Any other title as it is.
 */
function shortTitle(title: string) {
  const found = /^\S+ ((?:Architect|Builder)\b.*|#\d+ · .*)$/.exec(title)

  return found?.[1] ?? title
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

/** A pull request's checks as the reading names them. */
const CHECKS = ['passing', 'failing', 'pending']

/** A building piece's progress as the reading gives it, kept to what is drawn; null for none. */
function workOf(value: unknown): Work | null {
  const w = (value ?? null) as Record<string, unknown> | null
  if (w === null || typeof w !== 'object') return null
  const plan = (w.plan ?? null) as Record<string, unknown> | null
  const total = plan === null || typeof plan !== 'object' ? 0 : count(plan.total)
  return {
    commits: count(w.commits),
    at: typeof w.at === 'string' && !Number.isNaN(Date.parse(w.at)) ? w.at : null,
    subject: cut(w.subject) || null,
    plan: total > 0 ? { done: Math.min(count(plan?.done), total), total } : null,
  }
}

/** How long ago a time was, in a few words: just now, 12 min ago, 3 h ago, 2 days ago. */
function ago(iso: string, now: number) {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h ago`
  return `${Math.floor(minutes / (24 * 60))} days ago`
}

/** A piece's progress in words, for its line and its label; null when it has no commits yet. */
function progressWords(work: Work | null, now: number) {
  if (work === null || work.commits === 0) return null
  const commits = `${work.commits} commit${work.commits === 1 ? '' : 's'}`
  const last = work.at === null ? null : ago(work.at, now)
  const plan = work.plan === null ? null : `${work.plan.done} of ${work.plan.total}`

  return {
    line: [commits, last === null ? null : `${last}${work.subject === null ? '' : `: ${work.subject}`}`, plan].filter(Boolean).join(' · '),
    label: [commits, last === null ? null : `last ${last}`, plan === null ? null : `plan ${plan}`].filter(Boolean).join(', '),
  }
}

/** What the dashboard script printed, kept to the fields the panel draws. */
function pick(raw: unknown): Standing {
  const d = (raw ?? {}) as Record<string, unknown>
  const list = (value: unknown) => (Array.isArray(value) ? (value as Record<string, unknown>[]) : [])
  const projects: Project[] = list(d.projects).map(p => {
    const live = p.live as Record<string, unknown> | null | undefined
    const repo = typeof p.repo === 'string' && OWNER_NAME.test(p.repo) ? p.repo : null
    const items: Item[] = list(p.items).map(i => {
      const status = statusOf(text(i.status))
      const pr = count(i.pullRequest)
      return {
        number: count(i.number),
        title: text(i.title),
        status,
        url: github(i.url),
        // Only one waiting on his merge is named, and only where the repo is known.
        pullRequest:
          status === 'waiting on you' && pr > 0 && repo !== null
            ? { number: pr, url: `https://github.com/${repo}/pull/${pr}`, draft: i.draft === true, checks: CHECKS.includes(text(i.checks)) ? text(i.checks) : null }
            : null,
        work: workOf(i.work),
        // The session holding it on the board, by its id: its saved link opens it, nothing else.
        session: typeof i.session === 'string' && /^[\w-]{1,80}$/.test(i.session) ? i.session : null,
      }
    })
    const out = items.filter(isOut)
    const open = new Set(out.map(i => i.number))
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
    const architect = holder(p.architect)
    // Only a builder holding an open issue is kept: a waiting session of it marks its lead, and its others ride on its lead's card.
    const builders: Builder[] = list(p.builders)
      .filter(b => b !== null && typeof b === 'object' && typeof b.branch === 'string')
      .map(b => ({
        branch: text(b.branch),
        sessionId: text(b.sessionId) || null,
        issues: [...new Set((Array.isArray(b.issues) ? b.issues : []).map(count))].filter(n => items.some(i => i.number === n)),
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
      total: out.length,
      building: out.filter(i => i.status === 'building').length,
      waiting: out.filter(i => i.status === 'waiting on you').length,
      stale: out.filter(i => i.status === 'stale').length,
      merged: items.filter(i => i.status === 'merged').length,
    }

    return {
      project: text(p.project, 'A project'),
      repo,
      folder: text(p.folder) || null,
      next: text(p.next) !== '' && text(p.next) !== 'unknown' ? text(p.next) : null,
      live: live ? { version: text(live.version), date: text(live.date) } : null,
      items,
      progress,
      mergedList: repo === null ? null : `https://github.com/${repo}/issues?q=is%3Aissue+is%3Aopen+label%3Afinished`,
      // The pieces merged outside their session, waiting on their after-steps.
      afterMerge: list(p.afterMerge)
        .filter(m => m !== null && typeof m === 'object' && count(m.pullRequest) > 0)
        .map(m => ({ branch: text(m.branch), pullRequest: count(m.pullRequest) })),
      problems: (Array.isArray(p.problems) ? p.problems : []).map(one => text(one)).filter(Boolean),
      plans,
      architect,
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
function caption(out: readonly Item[]) {
  const of = (status: string) => out.filter(i => i.status === status).length

  return [['building', of('building')], ['waiting on you', of('waiting on you')], ['stale', of('stale')]]
    .filter(([, n]) => (n as number) > 0)
    .map(([status, n]) => `${n} ${status}`)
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

// The reading under way, if any: one at a time, and a second ask waits for it.
let reading: Promise<void> | null = null

async function findScript($: EngineInterface, name: string) {
  for (const path of [`${$.plugin.root}/../devkit/scripts/${name}`, `${TOOLKIT}/${SCRIPTS}/${name}`]) {
    try {
      await $.fs.stat(path)
      return path
    } catch {
      // not there: try the next place
    }
  }
  throw new Error(`The toolkit's ${name} was not found under ${TOOLKIT}.`)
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
 * than `maxAgeMs` (0 always takes a new one). While one is under way, this
 * waits for it and takes no other.
 */
function refresh($: EngineInterface, maxAgeMs = FRESH_MS) {
  if (reading === null) {
    reading = takeReading($, maxAgeMs).finally(() => {
      reading = null
    })
  }

  return reading
}

async function takeReading($: EngineInterface, maxAgeMs: number) {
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
    const script = await findScript($, 'dashboard.mjs')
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
    await runAfterMerge($, standing)
  } catch (err) {
    const problem = text(err instanceof Error ? err.message : String(err)).slice(0, 200)
    await update($, view, v => ({ ...v, isReading: false, problem }))
  }
}

/**
 * Runs `finish.mjs --after-merge` in each project whose reading names a piece
 * merged outside its session, once per merged pull request across every
 * session (each is recorded before it runs), and keeps a line of what it did.
 */
async function runAfterMerge($: EngineInterface, standing: Standing) {
  const lines: string[] = []
  for (const p of standing.projects) {
    if (p.folder === null || p.afterMerge.length === 0) continue
    const fresh = []
    for (const piece of p.afterMerge) {
      const key = `${AFTER_PREFIX}${p.folder}#${piece.pullRequest}`
      if ((await $.store.get(key)) !== undefined) continue
      await $.store.set(key, { at: new Date(await $.clock.now()).toISOString() })
      fresh.push(piece)
    }
    if (fresh.length === 0) continue
    try {
      const script = await findScript($, 'finish.mjs')
      const ran = await $.process.run(['node', script, '--after-merge', '--cwd', p.folder, '--data', await dataFolder($)], {
        timeoutMs: 120_000,
      })
      const said = ran.stdout.split('\n').map(line => text(line).trim()).filter(line => line.startsWith('Merged:'))
      const trouble = text(ran.stderr.trim().split('\n')[0] ?? '')
      if (ran.exitCode !== 0) lines.push(`${p.project}: the after-steps of a merge failed: ${trouble || 'no reason given'}`)
      else lines.push(...said.map(line => `${p.project}: ${line}`), ...(trouble ? [`${p.project}: ${trouble}`] : []))
    } catch (err) {
      lines.push(`${p.project}: the after-steps of a merge could not run: ${text(err instanceof Error ? err.message : String(err))}`)
    }
  }
  if (lines.length > 0) await update($, view, v => ({ ...v, afterMerge: [...v.afterMerge, ...lines].slice(-AFTER_LINES) }))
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

// A repository on GitHub as its origin remote names it: https, ssh or git@ form, with or without .git.
const GITHUB_REMOTE = /^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i
const OWNER_NAME = /^[\w.-]+\/[\w.-]+$/

/** The `owner/name` of a GitHub remote, lower case; null for a remote not on GitHub, or none. */
function githubRepo(remote: string | null | undefined) {
  const found = typeof remote === 'string' ? GITHUB_REMOTE.exec(remote.trim()) : null

  return found ? `${found[1]}/${found[2]}`.toLowerCase() : null
}

/**
 * The project a session is in: the one whose repository its own is first (a
 * clone anywhere, a worktree), then the one whose folder holds its folder. Null for none.
 */
function homeOf(folder: string, repo: string | null, projects: readonly Project[]) {
  const named = repo === null ? [] : projects.filter(p => p.repo?.toLowerCase() === repo.toLowerCase())
  if (named.length > 0) return projectOf(folder, named) ?? named[0] ?? null

  return projectOf(folder, projects)
}

// The session's repository, read once for each folder it is in: every draw and
// every waiting record asks, and git may be slow there. One that has not
// answered in this long is taken as none, and the folder alone tells.
const REPO_WAIT_MS = 5_000
const repos = new Map<string, Promise<string | null>>()

/** This session's folder and its repository's `owner/name` on GitHub (null for none). */
async function whereSelf($: EngineInterface) {
  const folder = await $.session.root()
  let repo = repos.get(folder)
  if (repo === undefined) {
    repo = Promise.race([
      $.session.repo().then(
        found => githubRepo(found?.remote),
        () => null,
      ),
      new Promise<null>(resolve => $.clock.after(REPO_WAIT_MS, () => resolve(null))),
    ])
    repos.set(folder, repo)
  }

  return { folder, repo: await repo }
}

/** The project this session is in, by its repository then its folder; null for none, or when it cannot tell. */
async function homeOfSelf($: EngineInterface, projects: readonly Project[]) {
  try {
    const { folder, repo } = await whereSelf($)
    return homeOf(folder, repo, projects)
  } catch {
    return null
  }
}

const WORKTREE = /^[a-z]+-(\d+)(?:-(.+))?$/i

/**
 * How a waiting session reads: its project in the reading (null for none),
 * the item of it the session works on (null for none), its name within the
 * project, its name outside any, and its question or what it waits on.
 */
function describe(w: Waiting, projects: readonly Project[]) {
  const where = place(w.folder)
  const says = w.ask ?? WAIT_WORDS[w.waitingFor] ?? 'Waiting on you'
  // The session a project's Architect record names is the Architect's row, wherever its folder is.
  for (const p of projects) {
    const role = p.architect?.sessionId === w.id ? 'architect' : null
    if (role !== null) return { project: p, role, number: null, name: '', otherName: '', says } as const
    // A builder's session marks its lead issue still out.
    const builder = p.builders.find(b => b.sessionId === w.id)
    const lead = builder?.issues.find(n => p.items.some(i => i.number === n && isOut(i)))
    if (lead !== undefined) return { project: p, role: null, number: lead, name: '', otherName: '', says }
  }
  const project = homeOf(w.folder, w.repo, projects)
  const found = where.worktree === null ? null : WORKTREE.exec(where.worktree)
  const number = found ? Number(found[1]) : null
  const item = number === null ? undefined : project?.items.find(i => i.number === number)
  // Any other session by its own title, its worktree's name, or the project folder's.
  let name = w.title === null ? where.project : shortTitle(w.title)
  if (where.worktree !== null && w.title === null) {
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
      const { folder, repo } = await whereSelf($)
      await $.store.set(WAIT_PREFIX + id, {
        id,
        cwd: folder,
        repo,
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
      if (key.startsWith(SESSION_PREFIX)) {
        const saved = ((await $.store.get(key)) ?? {}) as Record<string, unknown>
        // Only a link to a session in the app is kept: anything else is not opened.
        if (typeof saved.link === 'string' && SESSION_LINK.test(saved.link)) links[key] = { link: saved.link, title: cut(saved.title) || null }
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
        repo: typeof r.repo === 'string' && OWNER_NAME.test(r.repo) ? r.repo : null,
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

// Whether this session's link is saved under its own id, and with which title.
let savedSelf: string | null | undefined

/**
 * Saves this session's link in the app under its own id, with the session's
 * title, so the Architect's row opens it when this session is the Architect.
 * Written again only when the title changes.
 */
async function saveLink($: EngineInterface) {
  try {
    const id = await $.env.get('CLAUDE_CODE_HOST_SESSION_ID')
    if (id === undefined || !HOST_ID.test(id) || savedSelf === title) return
    const named = title
    await $.store.set(SESSION_PREFIX + (await $.session.id()), { link: `claude://claude.ai/epitaxy/${id}`, title: named, seenAt: await $.clock.now() })
    savedSelf = named
  } catch {
    // no link saved: the row is words only
  }
}

/** Opens a session's link, or a pull request's or an issue's GitHub page, as a click on a link outside the app would. */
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
 * is a sidebar, and only in a thread of a toolkit project: one in no project
 * (a scratch thread, a repository no project names) waits for /standing, as a
 * terminal's main screen does, which would put it in the conversation. A
 * session with no surface (one started in the background) has nothing to draw
 * it in, so it is not opened there at all.
 */
async function openBeside($: EngineInterface, surfaces: readonly string[]) {
  if (!surfaces.some(surface => surface !== 'terminal')) return
  if ((await homeOfSelf($, await projectsKnown($))) !== null) await $.ui.open({ id: PANE, title: TITLE })
}

/** The projects of the reading the sessions share, whatever its age; with none kept, once a reading is taken. */
async function projectsKnown($: EngineInterface) {
  const kept = async () => {
    try {
      const found = (await $.store.get(STORE_KEY)) as { standing?: Standing } | undefined
      return found?.standing ? pick(found.standing).projects : null
    } catch {
      return null
    }
  }

  return (
    (await kept()) ??
    (await refresh($).then(kept, () => null)) ??
    // No reading could be taken: no project is known, and /standing shows why.
    []
  )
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
      // The turn may have named the session.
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
    // Now, for how long ago a piece's last commit was.
    const now = await $.clock.now().catch(() => Date.now())
    const ui = $.ui.resolve(e)
    /** A picture where the surface draws one; a terminal has no Svg, and draws its glyphs instead. */
    const picture = (source: string, alt: string, height: number) => {
      if (e.surface === 'terminal') return null
      const { Svg } = $.ui.resolve(e)
      return <Svg source={source} alt={alt} height={height} />
    }
    // How many characters a line has room for, from the pane's width; null when unknown.
    const columns = typeof e.props.bodyColumns === 'number' && e.props.bodyColumns > 0 ? e.props.bodyColumns : null
    const room = (taken: number) => (columns === null ? null : Math.max(8, columns - taken))
    /**
     * An issue's one line: its stage's icon, its number, and its title cut where
     * the card ends; dim for an issue not still out.
     */
    const issueLine = (item: Item) => {
      const icon = STATUS_ICON[item.status] ?? STATUS_ICON['not started']
      // The card's border and padding take 4, the icon and the number theirs, and 2 spare.
      const titleRoom = room(4 + 2 + String(item.number).length + 2 + 2)

      return (
        <Box flexDirection="row" gap={1} minWidth={0}>
          <Text color={icon?.color} dimColor={icon?.dim}>
            {icon?.glyph}
          </Text>
          <Text dimColor>#{item.number}</Text>
          <Box flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
            <Text wrap="truncate-end" dimColor={!isOut(item)}>
              {fit(item.title, titleRoom)}
            </Text>
          </Box>
        </Box>
      )
    }
    /** A dim line under an issue's line in its card: its pull request, or the question a session asks about it. */
    const note = (words: string) => (
      <Box paddingLeft={2} minWidth={0} overflow="hidden">
        <Text dimColor size="footnote" wrap="truncate-end">
          {fit(words, room(4 + 2 + 2))}
        </Text>
      </Box>
    )
    // A lane's name takes the same width on every line, so each lane's bar starts at the same column.
    const nameWidth = columns === null ? 16 : Math.min(16, Math.max(6, Math.floor(columns / 3)))
    /** A lane's one line: its name (none for a plan's only, unnamed lane), its bar, and its count or ✓ when done. */
    const laneLine = (one: Lane, lanes: readonly Lane[]) => {
      const name = laneName(one, lanes)
      const done = doneIn(one)
      const isDone = done === one.tasks.length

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
              picture(lanePicture(one.tasks), `${name === null ? '' : `${name}: `}${done} of ${one.tasks.length} done`, 6)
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
    /**
     * The issues a piece's board entry claims besides its lead, by the lead, where
     * the lead is still out: they ride on the lead's card as one dim line, never their own.
     */
    const foldedIn = (p: Project) => {
      const folded = new Map<number, number[]>()
      for (const b of p.builders) {
        const [lead, ...rest] = b.issues
        if (lead === undefined || !rest.length || !p.items.some(i => i.number === lead && isOut(i))) continue
        folded.set(lead, [...(folded.get(lead) ?? []), ...rest.filter(n => !folded.has(n))])
      }
      return folded
    }
    /** The lead whose card an issue rides on, or the issue itself. */
    const leadOf = (p: Project, n: number) => [...foldedIn(p)].find(([, rest]) => rest.includes(n))?.[0] ?? n
    /** What a waiting session asks about each line: a question about an issue that rides on a card goes to its lead. */
    const askedIn = (p: Project) => {
      const asked = new Map<number, string>()
      for (const [n, says] of onItem.get(p) ?? []) if (!asked.has(leadOf(p, n))) asked.set(leadOf(p, n), says)
      return asked
    }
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

    /**
     * A project's lines: every open issue, in the order of their stages, the
     * oldest (lowest number) first within each; among those waiting on him, his
     * looks before the pull requests ready for his merge. One a session
     * asks him about reads as waiting on him.
     */
    const linesOf = (p: Project) =>
      p.items
        .filter(item => leadOf(p, item.number) === item.number)
        .map(item => (askedIn(p).has(item.number) ? { ...item, status: 'waiting on you' } : item))
        .sort((a, b) =>
          stageOf(a.status) - stageOf(b.status) || Number(a.pullRequest !== null) - Number(b.pullRequest !== null) || a.number - b.number,
        )
    /** A project's issues still out, as drawn: building, waiting on him or stale. */
    const outIn = (p: Project) => linesOf(p).filter(isOut)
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
                  p.progress.merged > 0 ? `◆ ${p.progress.merged} merged` : '',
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

    // In progress: an issue still out or merged, or a session of its own waiting on him. The rest are quiet.
    const inProgress = (p: Project) => outIn(p).length > 0 || p.progress.merged > 0 || hasSession(p)
    /**
     * Whether standing called this project's release ready to ship, with nothing
     * still out. Only a minor release waits on his yes: a patch ships when it is green.
     */
    const isReady = (p: Project) =>
      outIn(p).length === 0 &&
      MINOR.test(p.next ?? '') &&
      needs.some(n => n.project === p.project && n.number === null && READY.test(n.why))
    /**
     * The dim line under a project's name: its next release and what is live,
     * as today; with some merged, the ◆ count between them, which opens its
     * merged (merged) issues on GitHub; with nothing out and the release called ready, that.
     */
    const releaseLine = (p: Project, at: number) => {
      const dim = (words: string, more: Record<string, unknown> = {}) => (
        <Text dimColor size="footnote" wrap="truncate-end" {...more}>
          {words}
        </Text>
      )
      const n = p.progress.merged
      if (n === 0) return dim(`${p.next === null ? 'next release unknown' : `${p.next} next`} · ${liveWords(p)}`)
      const ready = isReady(p)
      const before = ready ? `${p.next ?? 'next release unknown'} ·` : `${p.next === null ? 'next release unknown' : `${p.next} next`} ·`
      const count = (
        <Box flexDirection="row" gap={1} flexShrink={0}>
          <Text color={STATUS_FILL.merged} size="footnote">
            ◆
          </Text>
          {dim(`${n} merged`)}
        </Box>
      )
      const address = p.mergedList

      return (
        <Box flexDirection="row" gap={1} minWidth={0}>
          <Box flexShrink={1} minWidth={0} overflow="hidden">
            {dim(before)}
          </Box>
          {address === null ? (
            count
          ) : (
            <Button key={`merged-${at}`} plain label={`${n} merged in ${p.project}, on GitHub`} onPress={() => openAddress($, address)}>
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
     * The Architect's row: a mark, the title without the acronym, and the
     * question when its session waits on him. It opens its session when its
     * link is saved.
     */
    const roleRows = (p: Project, at: number) => {
      const rows = [{ kind: 'architect', holder: p.architect, glyph: '◇', color: undefined }] as const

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
    /** The lanes of the plan an issue leads: one whose first issue still out it is. */
    const lanesOf = (p: Project, item: Item) => (isOut(item) ? p.plans.find(plan => plan.issues[0] === item.number)?.lanes ?? [] : [])
    /**
     * One open issue's line. Still out, it is a card: its line, the issues that
     * ride on it ("with #43 #44"), then its pull
     * request waiting on his merge, the question a session asks about it and
     * its plan's lanes. Merged or not started, it is its one dim line. A click
     * opens the session holding a pull request waiting on his merge, where its
     * "Merge it" button is, once that session saved its link; else its pull request,
     * else the issue on GitHub.
     */
    const drawLine = (p: Project, at: number, item: Item) => {
      const pr = item.pullRequest
      const holder = pr !== null && item.session !== null ? v.links[SESSION_PREFIX + item.session]?.link : undefined
      const address = holder ?? pr?.url ?? item.url
      const press = () => (address === null ? undefined : openAddress($, address))
      const lanes = lanesOf(p, item)
      const progress = item.status === 'building' ? progressWords(item.work, now) : null
      const riding = foldedIn(p).get(item.number) ?? []
      const withThem = riding.length ? `with ${riding.map(n => `#${n}`).join(' ')}` : null
      const label = withLanes(
        [`#${item.number} ${cut(item.title)}, ${item.status}`, withThem, pr === null ? null : `pull request #${pr.number}`, progress?.label ?? null, holder === undefined ? null : 'open its session to merge']
          .filter(Boolean)
          .join(', '),
        lanes,
      )
      const first = issueLine(item)
      if (!isOut(item)) {
        return (
          <Button key={`line-${at}-${item.number}`} plain label={label} onPress={press}>
            {/* As far in as a card's line, with no border. */}
            <Box paddingLeft={e.surface === 'terminal' ? 0 : 2} minWidth={0}>
              {first}
            </Box>
          </Button>
        )
      }
      const says = askedIn(p).get(item.number)
      const under = [
        ...(withThem === null ? [] : [note(withThem)]),
        ...(pr === null
          ? []
          : [note([`pull request #${pr.number}`, pr.draft ? 'draft' : null, pr.checks === null ? null : `checks ${pr.checks}`, pr.draft ? null : 'waits on your merge']
              .filter(Boolean)
              .join(' · '))]),
        ...(progress === null ? [] : [note(progress.line)]),
        ...(says === undefined ? [] : [note(says)]),
        ...lanes.map(one => laneLine(one, lanes)),
      ]

      return (
        <Button key={`line-${at}-${item.number}`} plain label={label} onPress={press}>
          {card(
            ui,
            e.surface,
            under.length === 0 ? (
              first
            ) : (
              <Box flexDirection="column" minWidth={0}>
                {first}
                {under}
              </Box>
            ),
          )}
        </Button>
      )
    }
    /**
     * The jobs running for an issue still out, each a line under its card: ▸ the
     * agent, the task, its start, and its log to show. A job of a builder's branch
     * goes under the builder's lead issue, any other under its own first issue.
     */
    const jobLines = (p: Project, at: number, item: Item) =>
      p.jobs
        .filter(job => {
          const builder = job.branch === '' ? undefined : p.builders.find(b => b.branch === job.branch)
          return (builder === undefined ? job.issues[0] : builder.issues[0]) === item.number
        })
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
            <Button key={`job-${at}-${item.number}-${n}`} plain label={`${job.agent}: ${job.task}, show its log`} onPress={() => revealLog($, log)}>
              {line}
            </Button>
          )
        })
    // The project of the session the panel is open in, by its repository then its folder, is drawn in full;
    // every other one is one line of what waits on him there, or nothing. A session in no project sees them all.
    const home = await homeOfSelf($, standing.projects)
    /** How many things wait on him in a project: issues on his look or merge, sessions asking, a release to say yes to. */
    const waitsIn = (p: Project) =>
      outIn(p).filter(i => i.status === 'waiting on you').length + (onProject.get(p)?.length ?? 0) + (onRole.get(p)?.size ?? 0) + (isReady(p) ? 1 : 0)
    const full = home === null ? projects : [home]
    const away = home === null ? [] : projects.filter(p => p !== home && waitsIn(p) > 0)
    const busy = full.filter(p => p === home || inProgress(p))
    const still = full.filter(p => p !== home && !inProgress(p))
    /** The rule between projects: a thin line, or a line of ─ in a terminal. */
    const rule = () => (
      <Box marginTop={1} minWidth={0} overflow="hidden">
        {e.surface === 'terminal' ? (
          <Text dimColor wrap="truncate-end">
            {'─'.repeat(columns ?? 24)}
          </Text>
        ) : (
          picture(RULE_PICTURE, '', 1)
        )}
      </Box>
    )
    const bars = new Map(busy.map(p => {
      // An item a session is asking him about reads as waiting on him.
      const shown = outIn(p)
      const said = caption(shown)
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
          const said = caption(outIn(p))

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
              {/* A project with nothing still out has no bar to draw. */}
              {outIn(p).length > 0 && (
                <Box marginTop={1} flexDirection="column">
                  {bars.get(p)}
                  <Text size="footnote" dimColor wrap="truncate-end">
                    {said}
                  </Text>
                </Box>
              )}
              {p.items.length > 0 && (
                <Box flexDirection="column" gap="xs" marginTop={1}>
                  {linesOf(p).flatMap(item => [drawLine(p, at, item), ...(isOut(item) ? jobLines(p, at, item) : [])])}
                </Box>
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

        {away.length > 0 && (
          <Box flexDirection="column" marginTop={1}>
            {rule()}
            {away.map(p => (
              <Text color="warning" size="footnote" wrap="truncate-end">
                {fit(`${p.project}: ${waitsIn(p)} waiting on you`, room(0))}
              </Text>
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
        {v.afterMerge.map(line => (
          <Text dimColor size="footnote" wrap="truncate-end">
            {line}
          </Text>
        ))}
      </Box>
    )
  })
}
