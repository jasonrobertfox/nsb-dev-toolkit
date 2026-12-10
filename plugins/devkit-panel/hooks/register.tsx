import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register, RenderChildren, RenderSurface } from 'claude-code'

import type { Item, Need, Progress, Project, Standing, View, Waiting } from '../types'

const PANE = 'standing'
const TITLE = 'Development standing'
// One reading serves every open session: a session reads the projects again
// only when the reading the sessions share is older than this.
const FRESH_MS = 60_000
const CHECK_MS = 30_000
// When a turn of this session ends, a reading older than this is taken again.
const AFTER_TURN_MS = 15_000
// Change the name when the kept reading gains a field the panel needs (here,
// each project's folder): a session still running an earlier version keeps
// writing the old shape under the old name, and would overwrite this one.
const STORE_KEY = 'standing-2'
// Where the toolkit is cloned, for when this panel is not installed from it.
const TOOLKIT = 'C:/Software Development/nsb-dev-toolkit'
const SCRIPT = 'plugins/devkit/scripts/dashboard.mjs'

// Each session waiting on the person keeps one record under its own key, so
// sessions writing at once never touch each other's. A record not written
// again for this long is a session that crashed or closed.
const WAIT_PREFIX = 'waiting:'
const WAIT_STALE_MS = 120_000
const CUT = 80

const EMPTY: View = { standing: null, isReading: false, problem: null, waiting: [] }
// Change the tag when View's fields change: it declines what an earlier
// version stored, which outlives a reload.
const view = atom({ plugin: 'devkit-panel', key: 'view' } as const, EMPTY, {
  shape: 'view-4',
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

const STATUS_WORDS: Record<string, string> = {
  planned: 'planned',
  building: 'building',
  'to-look': 'waiting on you',
  'handed-over': 'handed over',
  'in-release': 'in release',
}
// The bar is a picture, so its colours are fixed ones that read on a light
// and on a dark window alike.
const STATUS_FILL: Record<string, string> = {
  'in-release': '#2f9566',
  'handed-over': '#7cc7a3',
  'to-look': '#d99a26',
  building: '#8a96a8',
}
// The words on a handed-over row, dark enough to read on its green.
const HANDED_OVER_INK = '#0f3d29'
const STATUS_GLYPH: Record<string, string> = {
  'in-release': '■',
  'handed-over': '■',
  'to-look': '▣',
  building: '□',
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const READY = /ready to ship/i

const words = (status: string) => STATUS_WORDS[status] ?? status
const text = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback)
const count = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
// Only a GitHub address becomes a link; anything else is shown as words.
const github = (value: unknown) =>
  typeof value === 'string' && value.startsWith('https://github.com/') ? value : null

/** "2026-12-09" as "9 Dec", read as written, not moved by a time zone. */
function shortDay(date: string) {
  const found = /^(\d{4})-(\d{2})-(\d{2})/.exec(date)
  const month = found ? MONTHS[Number(found[2]) - 1] : undefined
  return found && month ? `${Number(found[3])} ${month}` : date
}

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
    const items: Item[] = list(p.items).map(i => ({
      number: count(i.number),
      title: text(i.title),
      status: text(i.status, 'building'),
      url: github(i.url),
    }))
    const g = (p.progress ?? {}) as Record<string, unknown>
    const progress: Progress = {
      total: items.length,
      back: Math.min(items.length, count(g.back)),
      waiting: Math.min(items.length, count(g.waiting)),
      building: Math.min(items.length, count(g.building)),
    }

    return {
      project: text(p.project, 'A project'),
      folder: typeof p.folder === 'string' && p.folder !== '' ? p.folder : null,
      next: typeof p.next === 'string' && p.next !== 'unknown' ? p.next : null,
      live: live ? { version: text(live.version), date: text(live.date) } : null,
      items,
      progress,
      later: count(p.later),
      problems: (Array.isArray(p.problems) ? p.problems : []).map(one => text(one)).filter(Boolean),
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

/** The caption under a project's bar, and whether the release is ready; an item asking him counts as waiting. */
function caption(p: Project, needs: readonly Need[], asking: ReadonlySet<number>) {
  const isAsking = (item: Item) => asking.has(item.number)
  const { total, back, waiting, building } = p.items.some(isAsking)
    ? {
        total: p.items.length,
        back: p.items.filter(i => !isAsking(i) && (i.status === 'in-release' || i.status === 'handed-over')).length,
        waiting: p.items.filter(i => isAsking(i) || i.status === 'to-look').length,
        building: p.items.filter(i => !isAsking(i) && i.status === 'building').length,
      }
    : p.progress
  if (total === 0) return { words: 'Nothing in progress', isReady: false }
  const isReady = needs.some(n => n.project === p.project && n.number === null && READY.test(n.why))
  if (isReady) return { words: `All ${total} back: ready to ship on your yes`, isReady }
  const parts = [
    `${back} of ${total} back`,
    waiting > 0 ? `${waiting} waiting on you` : '',
    building > 0 ? `${building} building` : '',
  ]

  return { words: parts.filter(Boolean).join(' · '), isReady }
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

/** The bar as characters, for a surface that draws no picture. */
function barGlyphs(items: readonly Item[]) {
  return items.map(item => STATUS_GLYPH[item.status] ?? '□').join('')
}

const statusColor = (status: string) =>
  status === 'in-release' || status === 'handed-over' ? 'success' : status === 'to-look' ? 'warning' : 'inactive'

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
      const standing = kept.standing
      await update($, view, v => ({ ...v, standing, isReading: false, problem: null }))
      return
    }
    await update($, view, v => ({ ...v, isReading: true }))
    const script = await findScript($)
    const ran = await $.process.run(['node', script, '--data', $.plugin.root, '--json'], {
      timeoutMs: 120_000,
    })
    if (ran.exitCode !== 0) {
      throw new Error((ran.stderr.trim().split('\n').pop() ?? '').slice(0, 200) || 'The dashboard script failed.')
    }
    const standing = pick(JSON.parse(ran.stdout))
    await $.store.set(STORE_KEY, { at: standing.at, standing })
    await update($, view, v => ({ ...v, standing, isReading: false, problem: null }))
  } catch (err) {
    const problem = (err instanceof Error ? err.message : String(err)).slice(0, 200)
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

/**
 * How a waiting session reads: its project in the reading (null for none),
 * the item of it the session works on (null for none), its name within the
 * project, its name outside any, and its question or what it waits on.
 */
function describe(w: Waiting, projects: readonly Project[]) {
  const where = place(w.folder)
  const project = projectOf(w.folder, projects)
  const found = where.worktree === null ? null : WORKTREE.exec(where.worktree)
  const number = found ? Number(found[1]) : null
  const item = number === null ? undefined : project?.items.find(i => i.number === number)
  let name = 'Main session'
  if (where.worktree !== null) {
    name = found ? `#${number} ${(found[2] ?? '').replace(/-/g, ' ')}`.trim() : where.worktree
  }

  return {
    project,
    number: item === undefined ? null : item.number,
    name: cut(name),
    otherName: cut(where.worktree ?? where.project),
    says: w.ask ?? WAIT_WORDS[w.waitingFor] ?? 'Waiting on you',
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

/** Reads every waiting session's record into the view, this one's too, removing the stale ones. */
async function readWaiting($: EngineInterface) {
  try {
    const now = await $.clock.now()
    const found: Waiting[] = []
    for (const key of await $.store.keys()) {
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
    await update($, view, v => ({ ...v, waiting: found }))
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
      <Box flexDirection="column" flexGrow={1} flexShrink={1}>
        {first}
        <Text dimColor size="footnote">
          {says}
        </Text>
      </Box>
    </Box>
  )
}

/**
 * An issue's row as a small card, so the rows are told apart at a glance; a
 * handed-over one is filled with its bar segment's green. A terminal draws no
 * border, which would make each row three lines tall.
 */
function card({ Box }: Elements[RenderSurface], surface: string, status: string, row: RenderChildren) {
  const fill = status === 'handed-over' ? STATUS_FILL['handed-over'] : undefined
  if (surface === 'terminal') {
    return (
      <Box flexDirection="column" backgroundColor={fill}>
        {row}
      </Box>
    )
  }

  return (
    <Box flexDirection="column" borderStyle="round" borderColor={fill ?? 'subtle'} backgroundColor={fill} paddingX={1}>
      {row}
    </Box>
  )
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'standing',
      description: 'Show where every project stands, in a panel beside the chat',
    })
    // Beside the chat it is a sidebar, so it opens by itself. A terminal's
    // main screen would put it in the conversation: there it waits for /standing.
    if (e.surface !== 'terminal') void $.ui.open({ id: PANE, title: TITLE })
    $.clock.after(100, () => (void refresh($), void readWaiting($)))
    // While this session waits, each check also writes its record again, so
    // that one left by a crashed session goes stale.
    $.clock.every(CHECK_MS, () => (void refresh($), void (current() === null ? readWaiting($) : noteSelf($))))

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
      // The turn ended asking him something: the session now waits on his answer.
      heldAsk = turnAsk
      turnAsk = null
      void noteSelf($)
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Link, Button } = $.ui.resolve(e)
    const v = await read($, view)
    const standing = v.standing
    const ui = $.ui.resolve(e)
    const sessions = v.waiting.map(w => describe(w, standing?.projects ?? []))
    // By project: what a waiting session asks about each item, and the
    // sessions on no item. Sessions of no project are listed at the bottom.
    const onItem = new Map<Project, Map<number, string>>()
    const onProject = new Map<Project, typeof sessions>()
    const elsewhere = sessions.filter(one => one.project === null)
    for (const one of sessions) {
      if (one.project === null) continue
      if (one.number === null) {
        onProject.set(one.project, [...(onProject.get(one.project) ?? []), one])
      } else {
        const asked = onItem.get(one.project) ?? new Map<number, string>()
        if (!asked.has(one.number)) asked.set(one.number, one.says)
        onItem.set(one.project, asked)
      }
    }
    const askedIn = (p: Project) => onItem.get(p) ?? new Map<number, string>()
    const askingIn = (p: Project) => new Set(askedIn(p).keys())
    const otherRows = elsewhere.map(one => markedRow(ui, <Text>{one.otherName}</Text>, one.says))

    if (standing === null) {
      return (
        <Box flexDirection="column" gap={1}>
          <Text dimColor>{v.problem === null ? 'Reading your projects…' : 'The projects could not be read.'}</Text>
          {v.problem !== null && <Text color="warning">{v.problem}</Text>}
          {v.problem !== null && (
            <Button key="refresh" onPress={() => refresh($, 0)}>
              Try again
            </Button>
          )}
          {sessions.map(one => markedRow(ui, <Text>{one.otherName}</Text>, one.says))}
        </Box>
      )
    }

    const needs = standing.needsYou
    const waits = needs.length + sessions.length
    // The reading puts the active projects first; one with a session waiting on him moves above the rest.
    const hasSession = (p: Project) => onItem.has(p) || onProject.has(p)
    const projects = [...standing.projects].sort((a, b) => Number(hasSession(b)) - Number(hasSession(a)))
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column">
          <Text weight="semibold" color={waits > 0 ? 'warning' : undefined}>
            {waits === 0 ? 'Nothing is waiting on you' : `${waits} waiting on you`}
          </Text>
          {projects.map(p => (
            <Text dimColor wrap="truncate-end">
              {p.next ?? p.project} {p.progress.total > 0 ? `${p.progress.back}/${p.progress.total}` : ''}
            </Text>
          ))}
        </Box>
      )
    }

    const bars = projects.map(p => {
      const said = caption(p, needs, askingIn(p)).words
      // An item a session is asking him about reads as waiting on him.
      const shown = p.items.map(item => (askedIn(p).has(item.number) ? { ...item, status: 'to-look' } : item))
      if (e.surface === 'terminal') {
        return <Text>{shown.length === 0 ? '·' : barGlyphs(shown)}</Text>
      }
      const { Svg } = $.ui.resolve(e)

      return <Svg source={barPicture(shown)} alt={said} height={8} />
    })

    return (
      <Box flexDirection="column" gap={1}>
        {projects.length === 0 && (
          <Text dimColor>No project uses the toolkit yet. Open one in Claude Code and run /devkit:adopt.</Text>
        )}

        {projects.map((p, at) => {
          const said = caption(p, needs, askingIn(p))

          return (
            <Box flexDirection="column" marginTop={1}>
              <Text>
                <Text size="heading" weight="semibold">
                  {p.next ?? 'Next release unknown'}
                </Text>
                {'  '}
                {p.project}
              </Text>
              <Text dimColor size="footnote">
                {p.live === null ? 'Nothing shipped yet' : `Live ${p.live.version}, shipped ${shortDay(p.live.date)}`}
              </Text>
              {(onProject.get(p) ?? []).map(one => (
                <Box marginTop={1}>{markedRow(ui, <Text>{one.name}</Text>, one.says)}</Box>
              ))}
              <Box marginTop={1} flexDirection="column">
                {bars[at]}
                <Text
                  size="footnote"
                  dimColor={!said.isReady}
                  color={said.isReady ? 'success' : undefined}
                  weight={said.isReady ? 'semibold' : undefined}
                >
                  {said.words}
                </Text>
              </Box>
              {p.items.length > 0 && (
                <Box flexDirection="column" gap="xs" marginTop={1}>
                  {p.items.map(item => {
                    const says = askedIn(p).get(item.number)
                    // An item a session asks him about reads as waiting on him, not as handed over.
                    const status = says === undefined ? item.status : 'to-look'
                    const ink = status === 'handed-over' ? HANDED_OVER_INK : undefined
                    const number =
                      item.url === null ? (
                        <Text dimColor={ink === undefined} color={ink}>
                          #{item.number}
                        </Text>
                      ) : (
                        <Link href={item.url} label={`#${item.number}`} />
                      )
                    // The title stays on one line, cut where the card ends: the panel's width moves.
                    const title = (
                      <Box flexGrow={1} flexShrink={1}>
                        <Text wrap="truncate-end" color={ink}>
                          {item.title}
                        </Text>
                      </Box>
                    )
                    // An item a session asks him about: marked, with the question under it.
                    if (says !== undefined) {
                      const first = (
                        <Box flexDirection="row" gap={1}>
                          {number}
                          {title}
                        </Box>
                      )

                      return card(ui, e.surface, status, markedRow(ui, first, says))
                    }

                    return card(
                      ui,
                      e.surface,
                      status,
                      <Box flexDirection="row" gap={1}>
                        {number}
                        {title}
                        <Text size="footnote" color={ink ?? statusColor(status)}>
                          {words(status)}
                        </Text>
                      </Box>,
                    )
                  })}
                </Box>
              )}
              {p.later > 0 && (
                <Text dimColor size="footnote">
                  Later: {p.later} not started
                </Text>
              )}
              {p.problems.map(problem => (
                <Text color="warning" size="footnote">
                  Problem: {problem}
                </Text>
              ))}
            </Box>
          )
        })}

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
          <Text color="warning" size="footnote">
            The last reading failed: {v.problem}
          </Text>
        )}
      </Box>
    )
  })
}
