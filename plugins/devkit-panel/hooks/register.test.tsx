import type { On, RenderSurface } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'devkit-panel',
  component: 'Pane',
  requestId: 'standing',
  props: {
    title: 'Development standing',
    isFocused: false,
    bodyColumns: 48,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const READING = {
  root: 'C:/Software Development',
  at: '2026-12-09T15:04:00.000Z',
  projects: [
    {
      project: 'NSB portal',
      repo: 'o/portal',
      folder: 'C:\\Software Development\\nsb-portal',
      next: 'v0.48.0',
      live: { version: 'v0.47.0', date: '2026-12-09' },
      // Every open issue at the roadmap's status, as the dashboard's reading gives them.
      items: [
        { number: 143, title: 'Work in hand', status: 'waiting on you', url: 'https://evil.example/143', pullRequest: null },
        { number: 151, title: 'Crew calendar', status: 'building', url: 'https://github.com/o/portal/issues/151', pullRequest: null },
        { number: 147, title: 'Waiting sheets', status: 'merged', url: 'https://github.com/o/portal/issues/147', pullRequest: null },
        { number: 150, title: 'Crew rota', status: 'not started', url: 'https://github.com/o/portal/issues/150', pullRequest: null },
      ],
      progress: { total: 2, building: 1, waiting: 1, stale: 0, merged: 1 },
      problems: [],
    },
    {
      project: 'Timber Frame Analyzer',
      folder: 'C:/Software Development/timber-frame',
      next: 'v0.53.0',
      live: null,
      items: [{ number: 12, title: 'App rename', status: 'building', url: 'https://github.com/o/timber/issues/12', pullRequest: null }],
      progress: { total: 1, building: 1, waiting: 0, stale: 0, merged: 0 },
      problems: ['could not read GitHub issues'],
    },
  ],
  needsYou: [
    { project: 'NSB portal', number: 143, title: 'Work in hand', why: 'waiting on you', url: 'https://github.com/o/portal/issues/143' },
    { project: 'Timber Frame Analyzer', number: null, title: 'v0.53.0', why: 'everything is merged: ready to ship on your yes', url: null },
  ],
}

test('the panel shows each next release, its progress and what needs you', async ($, on) => {
  // Nothing sits beneath the plugin: each hook here stands for the engine.
  let runs = 0
  on('command.register', () => ({ value: { command: 'standing' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  const time = mock.clock(on)
  mock.store(on)
  on('fs.stat', () => ({ value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false } }))
  on('process.run', (_, e) => {
    runs += 1
    expect(e.argv.at(-1)).toBe('--json')

    return {
      value: {
        exitCode: 0,
        stdout: JSON.stringify(READING),
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })

    expect(await ui.find({ type: 'Text', text: /v0\.48\.0/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '1 building · 1 waiting on you' })).toBeDefined()
    // Timber's one piece is still out, so its release is not called ready, whatever the reading says.
    expect(await ui.find({ type: 'Text', text: /ready to ship|back/ })).toBeUndefined()
    // One issue merged: the line under the name counts it, between the next release and what is live.
    expect(await ui.find({ type: 'Text', text: 'v0.48.0 next ·' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '1 merged' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '· live v0.47.0' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Later:/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /Problem: could not read GitHub issues/ })).toBeDefined()
    // An issue's number is plain words in its card: the card is the click, and no link is drawn.
    expect(await ui.find({ type: 'Text', text: /^#143$/ })).toBeDefined()
    expect(await ui.find({ type: 'Link' })).toBeUndefined()
    // A stage is an icon, not a word: only the item waiting on his look has the dot.
    expect(await ui.find({ type: 'Text', text: /^(waiting on you|in release|handed over|building|finished|merged|not started)$/ })).toBeUndefined()
    expect(await ui.findAll({ type: 'Text', text: '●' })).toHaveLength(1)
    expect((await ui.find({ type: 'Text', text: '◔' }))?.props.dimColor).toBe(true)
    expect((await ui.find({ type: 'Text', text: '○' }))?.props.dimColor).toBe(true)
    // No section at the top, and with no session waiting no session row.
    expect(await ui.find({ type: 'Text', text: /Needs you|Nothing is waiting/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: 'Other sessions' })).toBeUndefined()
    // One line for each open issue, each one Button, labelled with its number, title and stage, in the order of the stages.
    const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? ''))
    expect(labels.filter(label => label.startsWith('#'))).toEqual([
      '#143 Work in hand, waiting on you',
      '#151 Crew calendar, building',
      '#147 Waiting sheets, merged',
      '#150 Crew rota, not started',
      '#12 App rename, building',
    ])
    // A merged or not started issue is one dim line.
    expect((await ui.find({ type: 'Text', text: 'Waiting sheets' }))?.props.dimColor).toBe(true)
    expect((await ui.find({ type: 'Text', text: 'Crew rota' }))?.props.dimColor).toBe(true)

    // Each issue still out is a card (a border, but not in a terminal), outlined, never filled.
    const boxes = await ui.findAll({ type: 'Box' })
    const cards = boxes.filter(b => b.props.borderStyle === 'round')
    expect(cards).toHaveLength(surface === 'terminal' ? 0 : 3)
    expect(boxes.filter(b => b.props.backgroundColor !== undefined)).toHaveLength(0)
    // No ✓; one ◆ for the merged count on the line under the name, and one for the merged issue's line.
    expect(await ui.find({ type: 'Text', text: '✓' })).toBeUndefined()
    expect(await ui.findAll({ type: 'Text', text: '◆' })).toHaveLength(2)
    // Nothing wraps: the header, the live line, the caption and each title stay on one line, cut at the edge.
    for (const line of ['NSB portal', /^v0\.48\.0 next/, '1 building · 1 waiting on you', /^Problem:/,
      'Work in hand', 'Crew calendar', 'App rename']) {
      expect((await ui.find({ type: 'Text', text: line }))?.props.wrap).toBe('truncate-end')
    }
    await ui.unmount()
  }
  expect(runs).toBeGreaterThan(0)
})

const READ_AT = Date.parse(READING.at)
/** A session's folder in no project of the reading: the panel draws every project in full. */
const NOWHERE = 'D:/elsewhere/notes'

test('a project in progress leads with its name, big, then its next release and live version on one dim line', async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000, {}, NOWHERE)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    for (const name of ['NSB portal', 'Timber Frame Analyzer']) {
      const heading = await ui.find({ type: 'Text', text: name })
      expect(heading?.props.size).toBe('heading')
      expect(heading?.props.weight).toBe('semibold')
      expect(heading?.props.wrap).toBe('truncate-end')
    }
    for (const line of ['v0.48.0 next ·', '1 merged', '· live v0.47.0', 'v0.53.0 next · nothing shipped yet']) {
      const under = await ui.find({ type: 'Text', text: line })
      expect(under?.props.dimColor).toBe(true)
      expect(under?.props.size).toBe('footnote')
    }
    // The next release no longer leads at heading size.
    expect((await ui.findAll({ type: 'Text' })).filter(t => t.props.size === 'heading').map(t => t.text)).toEqual([
      'NSB portal',
      'Timber Frame Analyzer',
    ])
    if (surface !== 'terminal') {
      // Each bar is read aloud starting with its project's name.
      const alts = (await ui.findAll({ type: 'Svg' })).map(svg => String(svg.props.alt))
      expect(alts).toContain('NSB portal: 1 building · 1 waiting on you')
      expect(alts).toContain('Timber Frame Analyzer: 1 building')
    }
    await ui.unmount()
  }
})

/** READING with Timber's one piece merged; `ready` gives it standing's ready-to-ship entry. */
const mergedTimber = (ready: boolean) => ({
  ...READING,
  projects: [
    READING.projects[0],
    {
      ...READING.projects[1],
      repo: 'o/timber',
      items: [{ number: 12, title: 'App rename', status: 'merged', url: 'https://github.com/o/timber/issues/12', pullRequest: null }],
      problems: [],
    },
  ],
  needsYou: ready ? READING.needsYou : READING.needsYou.slice(0, 1),
})

test('with some merged the line reads next, the merged count in green, then what is live; none merged is as today', async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000, {}, NOWHERE)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const diamond = await ui.find({ type: 'Text', text: '◆' })
    expect(diamond?.props.color).toBe('#2f9566')
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    const at = texts.indexOf('v0.48.0 next ·')
    expect(texts.slice(at, at + 4)).toEqual(['v0.48.0 next ·', '◆', '1 merged', '· live v0.47.0'])
    for (const text of ['v0.48.0 next ·', '1 merged', '· live v0.47.0']) {
      const found = await ui.find({ type: 'Text', text })
      expect(found?.props.dimColor).toBe(true)
      expect(found?.props.size).toBe('footnote')
      expect(found?.props.wrap).toBe('truncate-end')
    }
    // Timber has none merged: its line is as it was, date and all. The other ◆ is #147's line.
    expect(await ui.find({ type: 'Text', text: 'v0.53.0 next · nothing shipped yet' })).toBeDefined()
    expect(await ui.findAll({ type: 'Text', text: '◆' })).toHaveLength(2)
    await ui.unmount()
  }
})

test("the merged count opens the project's merged issues on GitHub; with no repo it is words only", async ($, on) => {
  mock.env(on, { OS: 'Windows_NT' })
  const reading = mergedTimber(true)
  const noRepo = { ...reading, projects: [{ ...reading.projects[0], repo: undefined }, reading.projects[1]] }
  const { time, opened } = sessions(on, READ_AT + 5_000, { 'standing-10': { at: READING.at, standing: noRepo } }, NOWHERE)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const counts = (await ui.findAll({ type: 'Button' })).filter(b => /merged in/.test(String(b.props.label)))
  expect(counts.map(b => String(b.props.label))).toEqual(['1 merged in Timber Frame Analyzer, on GitHub'])
  await ui.press({ key: 'merged-1' })
  expect(opened).toEqual([['explorer.exe', 'https://github.com/o/timber/issues?q=is%3Aissue+is%3Aopen+label%3Afinished']])
  // NSB portal's reading names no repo: its count is there, but nothing to press.
  expect(await ui.findAll({ type: 'Text', text: '1 merged' })).toHaveLength(2)
  await ui.unmount()
})

test('nothing out and some merged, ready: the line says ready to ship on your yes, with no bar and no cards', async ($, on) => {
  const reading = mergedTimber(true)
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-10': { at: READING.at, standing: reading } }, NOWHERE)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    const at = texts.indexOf('v0.53.0 ·')
    expect(texts.slice(at, at + 4)).toEqual(['v0.53.0 ·', '◆', '1 merged', '· ready to ship on your yes'])
    const ready = await ui.find({ type: 'Text', text: '· ready to ship on your yes' })
    expect(ready?.props.color).toBe('success')
    expect(ready?.props.weight).toBe('semibold')
    // In progress, not quiet: a heading, and no bar, caption or card; the merged issue is its one dim line.
    expect(await ui.find({ type: 'Text', text: 'Timber Frame Analyzer' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'Nothing in progress' })).toBeUndefined()
    expect((await ui.find({ type: 'Text', text: 'App rename' }))?.props.dimColor).toBe(true)
    expect(await ui.find({ type: 'Text', text: /^1 building$/ })).toBeUndefined()
    if (surface === 'desktop') {
      expect((await ui.findAll({ type: 'Svg' })).map(svg => String(svg.props.alt)).filter(a => a.startsWith('Timber'))).toEqual([])
    }
    await ui.unmount()
  }
})

test('merged but not called ready (some issues unread): the line keeps next and what is live, and stays in progress', async ($, on) => {
  const reading = mergedTimber(false)
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-10': { at: READING.at, standing: reading } }, NOWHERE)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  const at = texts.indexOf('v0.53.0 next ·')
  expect(texts.slice(at, at + 4)).toEqual(['v0.53.0 next ·', '◆', '1 merged', '· nothing shipped yet'])
  expect(await ui.find({ type: 'Text', text: /ready to ship/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'Nothing in progress' })).toBeUndefined()
  await ui.unmount()
})

/** The engine beneath the plugin, with READING kept in the store; counts the readings. */
function engine(on: On, now: number) {
  const seen = { runs: 0 }
  on('command.register', () => ({ value: { command: 'standing' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  const time = mock.clock(on, { now })
  mock.store(on, { 'standing-10': { at: READING.at, standing: READING } })
  on('fs.stat', () => ({ value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false } }))
  on('process.run', () => {
    seen.runs += 1

    return {
      value: {
        exitCode: 0,
        stdout: JSON.stringify(READING),
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })

  return { seen, time }
}

test('a kept reading under a minute old is reused, and an older one is read again', async ($, on) => {
  const { seen, time } = engine(on, READ_AT + 30_000)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  expect(seen.runs).toBe(0)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /v0\.48\.0/ })).toBeDefined()
  await ui.unmount()

  // The next check comes when the kept reading is a minute old.
  await time.advance(30_000)
  expect(seen.runs).toBe(1)
})

test('the end of a turn asks for a new reading and still passes the turn on', async ($, on) => {
  const { seen, time } = engine(on, READ_AT + 5_000)
  const turn = { answer: 'Done.', durationMs: 1_000, isAborted: false, reason: 'answer' } as const

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  // A reading a few seconds old is kept.
  expect((await $.turn.complete({ ...turn, turnId: 't1' })).text).toBe('Done.')
  await time.advance(0)
  expect(seen.runs).toBe(0)

  // One older than fifteen seconds is read again.
  await time.advance(15_000)
  expect((await $.turn.complete({ ...turn, turnId: 't2' })).text).toBe('Done.')
  await time.advance(0)
  expect(seen.runs).toBe(1)
})

const SELF = 'self-session'
const BEAT = { status: 'waiting', waitingFor: 'permission prompt' } as const

/** The engine as `engine` has it, with this session's id and root, and a store the test can look into. */
function sessions(
  on: On,
  now: number,
  entries: Record<string, unknown> = {},
  root = 'C:/Software Development/nsb-portal/.claude/worktrees/crew-calendar',
  cwd = root,
) {
  const opened: string[][] = []
  const store = new Map<string, { value: unknown; version: number }>()
  for (const [key, value] of Object.entries({ 'standing-10': { at: READING.at, standing: READING }, ...entries })) {
    store.set(key, { value, version: 1 })
  }
  const version = (key: string) => store.get(key)?.version ?? 0
  on('store.keys', () => ({ value: [...store.keys()] }))
  on('store.get', (_, e) =>
    e.isVersioned ? { value: store.get(e.key)?.value, version: version(e.key) } : { value: store.get(e.key)?.value },
  )
  on('store.set', (_, e) => {
    const isSet = e.ifVersion === undefined || e.ifVersion === version(e.key)
    if (isSet) store.set(e.key, { value: JSON.parse(JSON.stringify(e.value)), version: version(e.key) + 1 })

    return { value: e.ifVersion === undefined ? undefined : { isSet, version: version(e.key) } }
  })
  on('store.delete', (_, e) => {
    const isDeleted = e.ifVersion === undefined || e.ifVersion === version(e.key)
    if (isDeleted) store.delete(e.key)

    return { value: e.ifVersion === undefined ? undefined : { isDeleted, version: version(e.key) } }
  })
  const opens: string[] = []
  // What the engine answers; a test may change it before the session starts:
  // where the session draws, the reading the script prints, its stderr when it fails,
  // the origin remote of the repository the session runs in (null: in none), whether
  // the engine never answers which repository it is, and how often it was asked.
  const given: {
    surfaces: readonly RenderSurface[]
    reading: unknown
    failure: string | null
    remote: string | null
    repoHangs: boolean
    repoAsks: number
  } = {
    surfaces: ['desktop'],
    reading: READING,
    failure: null,
    remote: null,
    repoHangs: false,
    repoAsks: 0,
  }
  on('command.register', () => ({ value: { command: 'standing' } }))
  on('ui.open', (_, e) => (opens.push(e.id), { value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: given.surfaces }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('classic.UserPromptSubmit', () => ({}))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('tool.call', () => ({ result: 'ok' }))
  on('session.id', () => ({ value: SELF }))
  on('session.root', () => ({ value: root }))
  on('session.cwd', () => ({ value: cwd }))
  // As the engine answers in a git folder: the main checkout's root and its origin remote.
  on('session.repo', () => {
    given.repoAsks += 1
    if (given.repoHangs) return new Promise<never>(() => {})

    return { value: given.remote === null ? null : { root, remote: given.remote, internal: false, name: null } }
  })
  const time = mock.clock(on, { now })
  on('fs.stat', () => ({ value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false } }))
  on('process.run', (_, e) => {
    // A card's press opens its address; anything else reads the projects.
    if (e.argv[0] === 'explorer.exe' || e.argv[0] === 'open') {
      opened.push([...e.argv])

      return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }

    const failed = given.failure !== null
    return {
      value: {
        exitCode: failed ? 1 : 0,
        stdout: failed ? '' : JSON.stringify(given.reading),
        stderr: given.failure ?? '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })

  return { time, opened, opens, given, kept: (key: string) => store.get(key)?.value as Record<string, unknown> | undefined }
}

test('a session records itself while it waits and removes itself when busy or idle', async ($, on) => {
  const { time, kept } = sessions(on, READ_AT + 5_000)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  for (const after of ['busy', 'idle'] as const) {
    expect((await $.session.state(BEAT)).status).toBe('waiting')
    await time.advance(0)
    const record = kept(`waiting:${SELF}`)
    expect(record?.waitingFor).toBe('permission prompt')
    expect(record?.cwd).toBe('C:/Software Development/nsb-portal/.claude/worktrees/crew-calendar')
    expect(record?.title).toBe(after === 'busy' ? null : 'Crew calendar')
    const first = record?.seenAt as number

    // While it waits, the next check writes the record again with a new time.
    await time.advance(30_000)
    expect(kept(`waiting:${SELF}`)?.seenAt as number).toBeGreaterThan(first)

    await $.session.state({ status: after })
    await time.advance(0)
    expect(kept(`waiting:${SELF}`)).toBeUndefined()
    // The settings hooks' input carries the session's title once it has one.
    await $.classic.UserPromptSubmit({ prompt: 'go on', session_title: 'Crew calendar' })
  }
})

const WRAP = 'mcp__ccd_turn__wrap_up'
const DONE = { answer: 'Done.', durationMs: 1_000, isAborted: false, reason: 'answer' } as const

test('a turn that ends asking him something leaves a record until the next turn starts', async ($, on) => {
  const { time, kept } = sessions(on, READ_AT + 5_000)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  await $.turn.start({ text: 'plan it', turnId: 't1' })
  // The call passes on unchanged.
  expect((await $.tool.call({ tool: WRAP, ask: 'Ship v0.48.0 now?' })).result).toBe('ok')
  await $.turn.complete({ ...DONE, turnId: 't1' })
  await time.advance(0)
  expect(kept(`waiting:${SELF}`)?.waitingFor).toBe('answer')
  expect(kept(`waiting:${SELF}`)?.ask).toBe('Ship v0.48.0 now?')

  // The engine calls the finished turn idle: the record stays.
  await $.session.state({ status: 'idle' })
  await time.advance(0)
  expect(kept(`waiting:${SELF}`)?.ask).toBe('Ship v0.48.0 now?')
  // And it is written again while it waits.
  const first = kept(`waiting:${SELF}`)?.seenAt as number
  await time.advance(30_000)
  expect(kept(`waiting:${SELF}`)?.seenAt as number).toBeGreaterThan(first)

  // His answer starts the next turn: the record goes.
  await $.turn.start({ text: 'yes', turnId: 't2' })
  await time.advance(0)
  expect(kept(`waiting:${SELF}`)).toBeUndefined()

  // A wrap_up with no ask, or one taken back by a later call, leaves none.
  await $.tool.call({ tool: WRAP, ask: 'Which one?' })
  await $.tool.call({ tool: WRAP })
  await $.turn.complete({ ...DONE, turnId: 't2' })
  await time.advance(0)
  expect(kept(`waiting:${SELF}`)).toBeUndefined()
})

test('each waiting session is drawn in its project, or under Other sessions; a stale one is not', async ($, on) => {
  const now = READ_AT + 5_000
  const at = (cwd: string, waitingFor: string, ask?: string) => ({ cwd, title: null, waitingFor, ask, seenAt: now - 1_000 })
  const portal = 'C:/Software Development/nsb-portal'
  const { time, kept } = sessions(on, now, {
    // A worktree for an item of the project: that item is marked, with the question.
    'waiting:a': at(
      'c:\\software development\\NSB-Portal\\.claude\\worktrees\\feat-151-crew-cal',
      'answer',
      `Ship v0.48.0 now, or wait for #151? ${'y'.repeat(200)}`,
    ),
    // An item already waiting on his look, that a session asks about too.
    'waiting:f': at(`${portal}/.claude/worktrees/feat-143-work`, 'answer', 'Does it look right?'),
    // A worktree whose number is not on the list: a row under the project's header.
    'waiting:b': at(`${portal}/.claude/worktrees/chore-3-stored-keys-take-the-new`, 'permission prompt'),
    // The project's main folder, with no title: named for the folder.
    'waiting:d': at(`${portal}/`, 'input needed'),
    // The release checkout ship.mjs works in: named for its folder, as any worktree.
    'waiting:g': at(`${portal}/.claude/worktrees/release`, 'permission prompt'),
    // A session in the project's folder with a title and no role record: named by its title, the acronym off.
    'waiting:h': { ...at(`${portal}`, 'answer', 'Which first?'), title: 'NP Architect · RC v0.48.0' },
    // A worktree named some other way.
    'waiting:c': at('C:/Software Development/timber-frame/.claude/worktrees/odd-name', 'something new'),
    // Folders under no project of the reading: Other sessions.
    'waiting:e': at('D:/elsewhere/sideline/.claude/worktrees/fix-9-tidy-up', 'input needed'),
    [`waiting:${SELF}`]: at('C:/x/me-myself', 'permission prompt'),
    'waiting:gone': { ...at('C:/x/old-one', 'input needed'), seenAt: now - 121_000 },
  }, NOWHERE)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const line = async (first: string | RegExp) => (await ui.find({ type: 'Text', text: first }))?.text
    expect(await line(/Needs you/)).toBeUndefined()
    // One mark for each waiting session.
    expect(await ui.findAll({ type: 'Text', text: '●' })).toHaveLength(9)

    // The items asked about: their own lines, the question under them, no status word.
    expect(await ui.find({ type: 'Text', text: '#151' })).toBeDefined()
    expect(await line('Crew calendar')).toBeDefined()
    expect(await line(/^(building|waiting on you)$/)).toBeUndefined()
    // A question under a card is cut with … to the card's room: 48 columns less 8.
    expect(await line(/^Ship v0\.48\.0 now/)).toMatch(/^.{39}…$/)
    expect(await line('Does it look right?')).toBeDefined()
    // ...amber in the bar, and counted once each under waiting.
    expect(await line('2 waiting on you')).toBeDefined()
    if (surface === 'terminal') expect(await line(/^[▣□]+$/)).toBe('▣▣')

    // Sessions of a project on no item of it, under its header.
    expect(await line('#3 stored keys take the new')).toBeDefined()
    expect(await line('Waiting on your approval')).toBeDefined()
    expect(await line('Main session')).toBeUndefined()
    expect(await line('nsb-portal')).toBeDefined()
    expect(await line('release')).toBeDefined()
    expect(await line('Integrator')).toBeUndefined()
    expect(await line('Architect · RC v0.48.0')).toBeDefined()
    expect(await line('Which first?')).toBeDefined()
    // ...between the header's lines and the bar's caption.
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    const where = (text: string | RegExp) => texts.findIndex(t => (typeof text === 'string' ? t === text : text.test(t)))
    expect(where('nsb-portal')).toBeGreaterThan(where(/^v0\.48\.0 next/))
    expect(where('nsb-portal')).toBeLessThan(where('2 waiting on you'))
    // Other sessions come after every project.
    expect(where('Other sessions')).toBeGreaterThan(where('App rename'))
    expect(await line('Waiting on your answer')).toBeDefined()
    expect(await line('odd-name')).toBeDefined()
    expect(await line('Waiting on you')).toBeDefined()

    // Sessions of no project, at the bottom.
    expect(await line('Other sessions')).toBeDefined()
    expect(await line('fix-9-tidy-up')).toBeDefined()
    expect(await line('me-myself')).toBeDefined()
    expect(await line(/old-one/)).toBeUndefined()
    // Words from a session are never a link.
    expect(await ui.find({ type: 'Link', text: /Ship|look right|tidy|myself/ })).toBeUndefined()
    await ui.unmount()
  }
  // The stale record is removed; the others stay.
  expect(kept('waiting:gone')).toBeUndefined()
  expect(kept('waiting:a')).toBeDefined()

  // Two from the reading and seven waiting sessions.
  const widget = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, placement: 'widget' } })
  expect((await widget.find({ type: 'Text' }))?.text).toBe('11 waiting on you')
  // Each project's line counts what is out and what is merged.
  const lines = (await widget.findAll({ type: 'Text' })).map(t => t.text)
  expect(lines).toContain('v0.48.0 1 building · 1 on you · ◆ 1 merged')
  expect(lines).toContain('v0.53.0 1 building')
  await widget.unmount()
})

test('a project with a session waiting on him is drawn above the others', async ($, on) => {
  const now = READ_AT + 5_000
  const { time } = sessions(on, now, {
    'waiting:t': { cwd: 'C:/Software Development/timber-frame', title: null, waitingFor: 'input needed', seenAt: now - 1_000 },
  }, NOWHERE)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  const timber = texts.findIndex(t => /v0\.53\.0/.test(t))
  const portal = texts.findIndex(t => /v0\.48\.0/.test(t))
  expect(timber).toBeGreaterThan(-1)
  expect(timber).toBeLessThan(portal)
  await ui.unmount()
})

const HOST = 'local_6aed6d0a-caa9-43bf-b870-abb4dcd94569'

test('a line opens its pull request where it has one, else its issue on GitHub; an address not GitHub\'s is never opened', async ($, on) => {
  const now = READ_AT + 5_000
  mock.env(on, { OS: 'Windows_NT' })
  const { time, opened } = sessions(on, now, {
    // A saved link under an issue is no longer read: a line opens GitHub only.
    'issue:c:/software development/nsb-portal#151': { link: `claude://claude.ai/epitaxy/${HOST}`, seenAt: now - 1_000 },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'line-0-151' })
  await ui.press({ key: 'line-0-147' })
  // An address that is not GitHub's is never opened: the line of #143 does nothing.
  await ui.press({ key: 'line-0-143' })
  expect(opened).toEqual([
    ['explorer.exe', 'https://github.com/o/portal/issues/151'],
    ['explorer.exe', 'https://github.com/o/portal/issues/147'],
  ])
  await ui.unmount()
})

/** READING with #143's pull request waiting on his "merge it". */
const withPullRequest = {
  ...READING,
  projects: READING.projects.map((p, at) =>
    at === 0 ? { ...p, items: p.items.map(i => (i.number === 143 ? { ...i, pullRequest: 61 } : i)) } : p,
  ),
}

test('an issue waiting on his "merge it" names its pull request under its line, and its line opens the pull request', async ($, on) => {
  mock.env(on, { OS: 'Windows_NT' })
  const { time, opened } = sessions(on, READ_AT + 5_000, { 'standing-10': { at: READING.at, standing: withPullRequest } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const card = (await ui.findAll({ type: 'Button' })).find(b => String(b.props.label).startsWith('#143 '))
    expect(String(card?.props.label)).toBe('#143 Work in hand, waiting on you, pull request #61')
    expect(card?.text).toMatch(/●.*#143.*Work in hand.*pull request #61 · waits on your merge/s)
    expect((await ui.find({ type: 'Text', text: /^pull request #61/ }))?.props.dimColor).toBe(true)
    await ui.unmount()
  }
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'line-0-143' })
  expect(opened).toEqual([['explorer.exe', 'https://github.com/o/portal/pull/61']])
  await ui.unmount()
})

test("an issue waiting on his merge opens the session holding it, where its \"Merge it\" button is, once that session saved its link; else its pull request", async ($, on) => {
  mock.env(on, { OS: 'Windows_NT' })
  const held = {
    ...READING,
    projects: READING.projects.map((p, at) =>
      at === 0 ? { ...p, items: p.items.map(i => (i.number === 143 ? { ...i, pullRequest: 61, session: 'b43' } : i)) } : p,
    ),
  }
  const { time, opened } = sessions(on, READ_AT + 5_000, {
    'standing-10': { at: READING.at, standing: held },
    'session:b43': { link: 'claude://claude.ai/epitaxy/local_0123abcd', title: 'Builder #143' },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const card = (await ui.findAll({ type: 'Button' })).find(b => String(b.props.label).startsWith('#143 '))
  expect(String(card?.props.label)).toBe('#143 Work in hand, waiting on you, pull request #61, open its session to merge')
  await ui.press({ key: 'line-0-143' })
  expect(opened).toEqual([['explorer.exe', 'claude://claude.ai/epitaxy/local_0123abcd']])
  await ui.unmount()
})

test('a pull request is named only for an issue waiting on him, and only where the repo is known', async ($, on) => {
  const [portal, timber] = READING.projects
  if (portal === undefined || timber === undefined) throw new Error('READING has two projects')
  const odd = {
    ...READING,
    projects: [
      { ...portal, items: portal.items.map(i => ({ ...i, pullRequest: 62 })) },
      { ...timber, items: [{ ...timber.items[0], status: 'waiting on you', pullRequest: 63 }] },
    ],
  }
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-10': { at: READING.at, standing: odd } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // Only #143 waits on him in a project with a repo; Timber names none.
  expect((await ui.findAll({ type: 'Text', text: /^pull request #/ })).map(t => t.text)).toEqual(['pull request #62 · waits on your merge'])
  await ui.unmount()
})

test('in a narrow panel a long title is cut with … to fit, and a wide one shows it whole', async ($, on) => {
  const now = READ_AT + 5_000
  const { time } = sessions(on, now)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  const narrow = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns: 24 } })
  expect(await narrow.find({ type: 'Text', text: 'Crew calen…' })).toBeDefined()
  expect(await narrow.find({ type: 'Text', text: 'Crew calendar' })).toBeUndefined()
  await narrow.unmount()
  const wide = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await wide.find({ type: 'Text', text: 'Crew calendar' })).toBeDefined()
  await wide.unmount()
})

test('a session with no desktop id saves no link', async ($, on) => {
  const now = READ_AT + 5_000
  mock.env(on, { CLAUDE_CODE_HOST_SESSION_ID: 'not-a-desktop-id' })
  const { time, kept } = sessions(on, now, {}, 'C:/Software Development/nsb-portal/.claude/worktrees/feat-151-crew-calendar')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  expect(kept(`session:${SELF}`)).toBeUndefined()
})

const CARPENTRY = 'C:/Software Development/carpentry'
const gh = (n: number) => `https://github.com/o/carpentry/issues/${n}`
const piece = (number: number, title: string, status: string) => ({ number, title, status, url: gh(number), pullRequest: null })

/** A reading with one project whose board has builders, some on several issues, at every stage. */
const BATCHED = {
  ...READING,
  projects: [
    {
      project: 'Japanese carpentry',
      repo: 'o/carpentry',
      folder: CARPENTRY,
      next: 'v0.9.0',
      live: { version: 'v0.8.0', date: '2026-12-08' },
      items: [
        piece(20, 'Feedback link', 'merged'),
        piece(9, 'Worker thread', 'building'),
        piece(15, 'Joinery cards', 'waiting on you'),
        piece(16, 'Old greys', 'building'),
        piece(8, 'Thumbnail cache', 'building'),
        piece(12, 'Architecture overhaul plan', 'building'),
        piece(13, 'Daimochi of two depths', 'stale'),
        piece(31, 'Someday', 'not started'),
      ],
      progress: { total: 6, building: 4, waiting: 1, stale: 1, merged: 1 },
      problems: [],
      builders: [
        { branch: 'fix/15-joinery-cards', title: 'JC Builder #15 · joinery cards', sessionId: 'b15', issues: [15, 16], state: 'building' },
        { branch: 'feat/12-architecture', title: 'JC Builder #12 · architecture overhaul plan', sessionId: 'b12', issues: [12, 9, 8], state: 'building' },
      ],
    },
  ],
  needsYou: [],
}

/** The engine with BATCHED kept in the store. */
const batched = (on: On, now: number, entries: Record<string, unknown> = {}, root?: string) =>
  sessions(on, now, { 'standing-10': { at: BATCHED.at, standing: BATCHED }, ...entries }, root)

test("every open issue is its own line, in the order of the stages, each its icon; a piece's other claimed issues ride on its lead's card", async ($, on) => {
  const { time } = batched(on, READ_AT + 5_000)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? '')).filter(l => l.startsWith('#'))
    expect(labels).toEqual([
      '#15 Joinery cards, waiting on you, with #16',
      '#12 Architecture overhaul plan, building, with #9 #8',
      '#13 Daimochi of two depths, stale',
      '#20 Feedback link, merged',
      '#31 Someday, not started',
    ])
    // The issues riding on a card are one dim line on it, never lines of their own.
    const with12 = await ui.find({ type: 'Text', text: 'with #9 #8' })
    expect(with12?.props.dimColor).toBe(true)
    expect(await ui.find({ type: 'Text', text: /Worker thread|Thumbnail cache|Old greys/ })).toBeUndefined()
    // No builder's title leads a card: the builders are only how a waiting session finds its issue.
    expect(await ui.find({ type: 'Text', text: /Builder/ })).toBeUndefined()
    for (const [glyph, n] of [['●', 1], ['◔', 1], ['◌', 1], ['○', 1]] as const) {
      expect(await ui.findAll({ type: 'Text', text: glyph })).toHaveLength(n)
    }
    // The ◆ of the merged count and of #20's line, both in the bar's green.
    expect((await ui.findAll({ type: 'Text', text: '◆' })).map(t => t.props.color)).toEqual(['#2f9566', '#2f9566'])
    // A card for each still out: three, with a border beside the chat; none in a terminal.
    const boxes = await ui.findAll({ type: 'Box' })
    expect(boxes.filter(b => b.props.borderStyle === 'round')).toHaveLength(surface === 'terminal' ? 0 : 3)
    expect(await ui.find({ type: 'Text', text: '1 building · 1 waiting on you · 1 stale' })).toBeDefined()
    if (surface === 'terminal') expect((await ui.find({ type: 'Text', text: /^[▣□·]+$/ }))?.text).toBe('▣□·')
    await ui.unmount()
  }
})

test('a status the roadmap does not name reads as not started', async ($, on) => {
  const old = {
    ...BATCHED,
    projects: BATCHED.projects.map(p => ({
      ...p,
      items: p.items.map(i => (i.number === 20 ? { ...i, status: 'in-release' } : i.number === 13 ? { ...i, status: 'to-look' } : i)),
    })),
  }
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-10': { at: old.at, standing: old } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? '')).filter(l => l.startsWith('#'))
  expect(labels).toContain('#20 Feedback link, not started')
  expect(labels).toContain('#13 Daimochi of two depths, not started')
  await ui.unmount()
})

test('a reading with no Architect, builders or jobs draws its lines and no role row', async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Architect|Integrator/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '#151' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /▸/ })).toBeUndefined()
  await ui.unmount()
})

test("a builder's session waiting on him: the ● at its lead issue's line, its question under it; only that issue counts as on you", async ($, on) => {
  const now = READ_AT + 5_000
  const { time } = batched(on, now, {
    'waiting:batch': {
      id: 'b12',
      cwd: 'C:/elsewhere/odd',
      title: 'JC Builder #12 · architecture overhaul plan',
      waitingFor: 'answer',
      ask: 'Split the worker out first?',
      seenAt: now - 1_000,
    },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.findAll({ type: 'Text', text: '●' })).toHaveLength(2)
    const card = (await ui.findAll({ type: 'Button' })).find(b => String(b.props.label).startsWith('#12 '))
    expect(card?.text).toMatch(/●.*#12.*Architecture overhaul plan.*Split the worker out first\?/s)
    expect(String(card?.props.label)).toBe('#12 Architecture overhaul plan, waiting on you, with #9 #8')
    expect((await ui.find({ type: 'Text', text: 'Split the worker out first?' }))?.props.wrap).toBe('truncate-end')
    expect(await ui.find({ type: 'Text', text: '2 waiting on you · 1 stale' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'Other sessions' })).toBeUndefined()
    await ui.unmount()
  }
})

test("the dashboard reads the board from the devkit plugin's data folder", async ($, on) => {
  const argv: string[][] = []
  mock.env(on, { USERPROFILE: 'C:\\Users\\Me' })
  on('command.register', () => ({ value: { command: 'standing' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  const time = mock.clock(on)
  mock.store(on)
  on('fs.stat', () => ({ value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false } }))
  on('process.run', (_, e) => {
    argv.push([...e.argv])

    return {
      value: { exitCode: 0, stdout: JSON.stringify(BATCHED), stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
    }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  expect(argv[0]?.slice(2)).toEqual(['--data', 'C:\\Users\\Me/.claude/plugins/data/devkit-nsb', '--json'])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Architecture overhaul plan' })).toBeDefined()
  await ui.unmount()
})

test('with no reading yet the panel says it is reading', async $ => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await ui.find({ type: 'Text' }))?.text).toBe('Reading your projects…')
  await ui.unmount()
})

const TOOLKIT_FOLDER = 'C:/Software Development/nsb-dev-toolkit'
const tk = (n: number) => `https://github.com/o/toolkit/issues/${n}`
const lane = (name: string | null, ...tasks: string[]) => ({ name, tasks })

/** A reading with one project whose pieces being built carry their plans' lanes, as in the mock-up. */
const LANED = {
  ...READING,
  projects: [
    {
      project: 'NSB dev toolkit',
      folder: TOOLKIT_FOLDER,
      next: 'v0.7.0',
      live: { version: 'v0.6.0', date: '2026-12-10' },
      items: [
        { number: 17, title: 'Keep effort named in settings', status: 'merged', url: tk(17), pullRequest: null },
        { number: 20, title: 'Looked at', status: 'waiting on you', url: tk(20), pullRequest: null },
        { number: 15, title: 'Progress lanes in the panel', status: 'building', url: tk(15), pullRequest: null },
        { number: 14, title: "Refresh keeps a project's own lines", status: 'building', url: tk(14), pullRequest: null },
        { number: 16, title: 'Audit names lines it would drop', status: 'building', url: tk(16), pullRequest: null },
        { number: 18, title: 'Plain plan', status: 'building', url: tk(18), pullRequest: null },
        { number: 19, title: 'Mixed plan', status: 'building', url: tk(19), pullRequest: null },
      ],
      progress: { total: 6, building: 5, waiting: 1, stale: 0, merged: 1 },
      problems: [],
      builders: [{ branch: 'fix/14-refresh', title: 'Refresh fixes', sessionId: 's14', issues: [14, 16], state: 'building' }],
      plans: [
        { branch: 'feat/15-lanes', issues: [15], lanes: [
          lane('Dashboard script', 'done', 'done', 'started'),
          lane('Panel card', 'done', 'started', 'todo', 'todo'),
          lane('Work brief', 'done'),
        ] },
        { branch: 'fix/14-refresh', issues: [14, 16], lanes: [lane('Refresh script', 'done', 'done', 'done'), lane('Audit and adopt', 'started', 'todo')] },
        { branch: 'feat/17-effort', issues: [17], lanes: [lane('Handed lane', 'done')] },
        { branch: 'feat/20-looked', issues: [20], lanes: [lane('Look lane', 'done', 'todo')] },
        { branch: 'feat/18-plain', issues: [18], lanes: [lane(null, 'done', 'done', 'done', 'started', 'todo', 'todo')] },
        { branch: 'feat/19-mixed', issues: [19], lanes: [lane('Named', 'done'), lane(null, 'todo', 'todo')] },
      ],
    },
  ],
  needsYou: [],
}

/** The engine with `reading` kept in the store, seen a few seconds after it was read. */
const laned = (on: On, reading: unknown = LANED, entries: Record<string, unknown> = {}) =>
  sessions(on, READ_AT + 5_000, { 'standing-10': { at: READING.at, standing: reading }, ...entries })

/** Every Text's words inside a Button whose label starts with `start`. */
async function cardTexts(ui: Awaited<ReturnType<any>>, start: string) {
  const card = (await ui.findAll({ type: 'Button' })).find((b: any) => String(b.props.label).startsWith(start))

  return String(card?.text ?? '')
}

test('a building card shows a line for each lane: its name, its bar and its count, ✓ when done', async ($, on) => {
  const { time } = laned(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  // Its issue line, then a line for each lane in the plan's order.
  expect(await cardTexts(ui, '#15 ')).toMatch(/#15.*Progress lanes in the panel.*Dashboard script.*2\/3.*Panel card.*1\/4.*Work brief.*✓/s)
  expect((await ui.find({ type: 'Text', text: 'Dashboard script' }))?.props.wrap).toBe('truncate-end')
  // A finished lane's ✓ is in the bar's green.
  const ticks = (await ui.findAll({ type: 'Text', text: '✓' })).filter(t => t.props.color === '#2f9566')
  expect(ticks.length).toBeGreaterThan(0)
  // Each lane is a picture, read aloud as its name and count.
  const alts = (await ui.findAll({ type: 'Svg' })).map(s => String(s.props.alt))
  expect(alts).toContain('Dashboard script: 2 of 3 done')
  expect(alts).toContain('Panel card: 1 of 4 done')
  // The card's label ends with its lanes in words.
  const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? ''))
  expect(labels).toContain('#15 Progress lanes in the panel, building, Dashboard script 2 of 3, Panel card 1 of 4, Work brief 1 of 1')
  await ui.unmount()
})

test('a lane picture is one segment per task in its colour: done green, started blue, to do grey', async ($, on) => {
  const { time } = laned(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  const picture = (await ui.findAll({ type: 'Svg' })).find(s => s.props.alt === 'Panel card: 1 of 4 done')
  const fills = [...String(picture?.props.source).matchAll(/fill="(#[0-9a-f]{6})"/g)].map(m => m[1])
  expect(fills).toEqual(['#2f9566', '#378add', '#8a96a8', '#8a96a8'])
  await ui.unmount()
})

test("a plan of several issues shows its lanes once, under the line of its first", async ($, on) => {
  const { time } = laned(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await cardTexts(ui, '#14 ')).toMatch(/#14.*Refresh script.*✓.*Audit and adopt.*0\/2/s)
  expect(await cardTexts(ui, '#16 ')).not.toMatch(/Refresh script/)
  expect(await ui.findAll({ type: 'Text', text: 'Refresh script' })).toHaveLength(1)
  const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? ''))
  expect(labels).toContain("#14 Refresh keeps a project's own lines, building, with #16, Refresh script 3 of 3, Audit and adopt 0 of 2")
  await ui.unmount()
})

test('one unnamed lane is drawn with no name; beside named lanes it is called Other', async ($, on) => {
  const { time } = laned(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  const plain = await cardTexts(ui, '#18 ')
  expect(plain).toMatch(/Plain plan.*3\/6/s)
  expect(plain).not.toMatch(/Other|Tasks/)
  expect(await cardTexts(ui, '#19 ')).toMatch(/Named.*✓.*Other.*0\/2/s)
  const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? ''))
  expect(labels).toContain('#18 Plain plan, building, 3 of 6')
  expect(labels).toContain('#19 Mixed plan, building, Named 1 of 1, Other 0 of 2')
  await ui.unmount()
})

test('a merged issue is one line with no lanes; one waiting on him, or one a session asks about, keeps them', async ($, on) => {
  const { time } = laned(on, LANED, {
    'waiting:x': {
      cwd: `${TOOLKIT_FOLDER}/.claude/worktrees/feat-15-progress-lanes`,
      title: null,
      waitingFor: 'answer',
      ask: 'Is the bar right?',
      seenAt: READ_AT + 4_000,
    },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await ui.find({ type: 'Text', text: 'Handed lane' })).toBeUndefined()
  expect(await cardTexts(ui, '#17 ')).toMatch(/^◆ #17 Keep effort named in settings$/)
  expect(await ui.find({ type: 'Text', text: 'Look lane' })).toBeDefined()
  expect(await cardTexts(ui, '#15 ')).toMatch(/Is the bar right\?.*Dashboard script/s)
  await ui.unmount()
})

test('a plans field that is not as expected draws the cards as one line each', async ($, on) => {
  const project = LANED.projects[0] as Record<string, unknown>
  const odd = {
    ...LANED,
    projects: [
      { ...project, plans: 'not a list' },
      {
        ...project,
        project: 'Odd plans',
        folder: 'C:/Software Development/odd',
        plans: [
          { issues: [15], lanes: [{ name: 'Empty', tasks: [] }, { name: 'Halves', tasks: ['half', 'done'] }, 'nope'] },
          { issues: [99], lanes: [lane('Not open', 'done')] },
          { issues: 'x', lanes: [lane('No issues', 'done')] },
          { issues: [18], lanes: 'none' },
          null,
        ],
      },
    ],
  }
  const { time } = laned(on, odd)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  for (const name of ['Empty', 'Not open', 'No issues', 'Dashboard script']) {
    expect(await ui.find({ type: 'Text', text: name })).toBeUndefined()
  }
  // An unknown task state counts as to do.
  expect((await ui.findAll({ type: 'Text', text: 'Halves' }))).toHaveLength(1)
  expect(await ui.find({ type: 'Text', text: '1/2' })).toBeDefined()
  await ui.unmount()
})

test("in a narrow panel a lane's name is cut with …, and every lane's bar starts at the same column", async ($, on) => {
  const { time } = laned(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns: 24 } })

  expect(await ui.find({ type: 'Text', text: 'Dashboa…' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '2/3' })).toBeDefined()
  const names = (await ui.findAll({ type: 'Box' })).filter(b => b.props.width !== undefined && /^(Dashboa…|Panel c…|Work br…)$/.test(String(b.text)))
  expect(names).toHaveLength(3)
  expect(new Set(names.map(b => b.props.width)).size).toBe(1)
  await ui.unmount()
})

/** LANED with #18's plan made long: 20 tasks, `done` done and `started` begun, the rest to do. */
function longLane(done: number, started: number) {
  const tasks = [
    ...Array<string>(done).fill('done'),
    ...Array<string>(started).fill('started'),
    ...Array<string>(20 - done - started).fill('todo'),
  ]
  const project = LANED.projects[0] as (typeof LANED.projects)[number]
  const plans = project.plans.map(plan => (plan.issues[0] === 18 ? { ...plan, lanes: [lane(null, ...tasks)] } : plan))

  return { ...LANED, projects: [{ ...project, plans }] }
}

test('a lane of more than 12 tasks is one bar filled in proportion', async ($, on) => {
  const { time } = laned(on, longLane(5, 2))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  const picture = (await ui.findAll({ type: 'Svg' })).find(s => s.props.alt === '5 of 20 done')
  const rects = [...String(picture?.props.source).matchAll(/<rect [^>]*width="([\d.]+)"[^>]*fill="(#[0-9a-f]{6})"/g)]
  expect(rects.map(r => r[2])).toEqual(['#2f9566', '#378add', '#8a96a8'])
  const widths = rects.map(r => Number(r[1]))
  expect(widths.map(w => Math.round((w / widths.reduce((a, b) => a + b, 0)) * 20))).toEqual([5, 2, 13])
  expect(await cardTexts(ui, '#18 ')).toMatch(/5\/20/)
  await ui.unmount()
})

test('in a terminal a lane is characters: ■ done, ▣ started, □ to do; a long one is 12 in proportion', async ($, on) => {
  const { time } = laned(on, longLane(5, 2))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })

  expect(await cardTexts(ui, '#15 ')).toMatch(/Dashboard script.*■■▣.*2\/3.*Panel card.*■▣□□.*1\/4.*Work brief.*■.*✓/s)
  expect(await ui.find({ type: 'Text', text: '■■■▣□□□□□□□□' })).toBeDefined()
  expect(await ui.findAll({ type: 'Svg' })).toHaveLength(0)
  await ui.unmount()
})

for (const [done, started, cells, says] of [
  [0, 1, '▣□□□□□□□□□□□', 'none done shows no ■'],
  [19, 0, '■■■■■■■■■■■□', 'one not finished never shows all ■'],
  [20, 0, '■■■■■■■■■■■■', 'one finished is all ■'],
] as const) {
  test(`a long lane in a terminal: ${says}`, async ($, on) => {
    const { time } = laned(on, longLane(done, started))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await time.advance(200)
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    expect(await ui.find({ type: 'Text', text: cells })).toBeDefined()
    await ui.unmount()
  })
}

const quiet = (project: string, folder: string, live: { version: string; date: string } | null, problems: string[] = []) => ({
  project,
  folder,
  next: null,
  live,
  items: [],
  progress: { total: 0, building: 0, waiting: 0, stale: 0, merged: 0 },
  problems,
})

/** A reading with one project in progress, two quiet ones and one with only a session waiting on him, as in the mock-up. */
const MIXED = {
  ...READING,
  projects: [
    READING.projects[0],
    quiet('Keep', 'C:/Software Development/keep', { version: 'v0.53.0', date: '2026-12-08' }, ['could not read GitHub issues']),
    quiet('Autogram', 'C:/Software Development/autogram', null),
    quiet('Wabi Sabi web', 'C:/Software Development/wabi-sabi-web', null),
  ],
  needsYou: [],
}

test('projects in progress are divided by a rule; the quiet ones are gathered at the bottom under Nothing in progress', async ($, on) => {
  const now = READ_AT + 5_000
  const at = (cwd: string) => ({ cwd, title: null, waitingFor: 'input needed', seenAt: now - 1_000 })
  const { time } = sessions(on, now, {
    'standing-10': { at: MIXED.at, standing: MIXED },
    'waiting:w': at('C:/Software Development/wabi-sabi-web'),
    'waiting:x': at('D:/elsewhere/sideline'),
  }, NOWHERE)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    const where = (text: string) => texts.indexOf(text)
    // In progress first, the one with a session waiting on him leading; then the quiet ones in the reading's order.
    const order = ['Wabi Sabi web', 'wabi-sabi-web', 'NSB portal', 'Nothing in progress', 'Keep · live v0.53.0',
      'Problem: could not read GitHub issues', 'Autogram · nothing shipped yet', 'Other sessions', 'sideline']
    for (const text of order) expect(where(text)).toBeGreaterThan(-1)
    expect(order.map(where)).toEqual(order.map(where).toSorted((a, b) => a - b))
    // A quiet project is one dim line, never a heading; an in-progress one with no pieces has no bar or caption.
    const headings = (await ui.findAll({ type: 'Text' })).filter(t => t.props.size === 'heading').map(t => t.text)
    expect(headings).toEqual(['Wabi Sabi web', 'NSB portal'])
    for (const line of ['Nothing in progress', 'Keep · live v0.53.0', 'Autogram · nothing shipped yet']) {
      const found = await ui.find({ type: 'Text', text: line })
      expect(found?.props.dimColor).toBe(true)
      expect(found?.props.size).toBe('footnote')
    }
    expect(texts.filter(t => t === 'Nothing in progress')).toHaveLength(1)
    // NSB portal's issue not started is its own dim line; there is no count of them.
    expect(await ui.find({ type: 'Text', text: 'Crew rota' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Later:/ })).toBeUndefined()
    // A rule above NSB portal and above the quiet group, none above the first project.
    if (surface === 'terminal') {
      const rules = (await ui.findAll({ type: 'Text' })).filter(t => /^─+$/.test(t.text))
      expect(rules.map(r => r.text)).toEqual(['─'.repeat(48), '─'.repeat(48)])
      expect(rules.every(r => r.props.dimColor === true && r.props.wrap === 'truncate-end')).toBe(true)
      expect(texts.indexOf('─'.repeat(48))).toBeGreaterThan(where('wabi-sabi-web'))
      expect(texts.indexOf('─'.repeat(48))).toBeLessThan(where('NSB portal'))
    } else {
      expect((await ui.findAll({ type: 'Svg' })).filter(svg => svg.props.alt === '')).toHaveLength(2)
    }
    await ui.unmount()
  }
})

test('with every project quiet there is no rule above the quiet group', async ($, on) => {
  const allQuiet = { ...MIXED, projects: MIXED.projects.slice(1) }
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-10': { at: MIXED.at, standing: allQuiet } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: 'Nothing in progress' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'Wabi Sabi web · nothing shipped yet' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^─+$/ })).toBeUndefined()
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    await ui.unmount()
  }
})

test('with no project quiet there is no Nothing in progress line, and a rule between the projects', async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000, {}, NOWHERE)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Nothing in progress' })).toBeUndefined()
  expect((await ui.findAll({ type: 'Svg' })).filter(svg => svg.props.alt === '')).toHaveLength(1)
  await ui.unmount()
})

const ARCHITECT = { sessionId: 'a1', title: 'NP Architect · RC v0.48.0', since: '2026-12-16T09:00:00.000Z', agent: 'claude' }

/** READING with the portal's Architect, builders and jobs as given. */
function portalWith(more: Record<string, unknown>) {
  const reading = { ...READING, projects: READING.projects.map((p, at) => (at === 0 ? { ...p, ...more } : p)) }

  return { 'standing-10': { at: reading.at, standing: reading } }
}

test("a project shows its Architect's row under the release line, its acronym taken off", async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000, portalWith({ architect: ARCHITECT }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    const where = (text: string | RegExp) => texts.findIndex(t => (typeof text === 'string' ? t === text : text.test(t)))
    expect(where('Architect · RC v0.48.0')).toBeGreaterThan(where(/^v0\.48\.0 next/))
    expect(where('Architect · RC v0.48.0')).toBeLessThan(where('1 building · 1 waiting on you'))
    expect(await ui.find({ type: 'Text', text: /Integrator/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('a reading that still names roles and a release role draws only the Architect it names under architect', async ($, on) => {
  const old = { sessionId: 'r1', title: 'NP Integrator · v0.48.0' }
  const { time } = sessions(on, READ_AT + 5_000, portalWith({ architect: ARCHITECT, roles: { architect: old, release: old } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.findAll({ type: 'Text', text: 'Architect · RC v0.48.0' })).toHaveLength(1)
  expect(await ui.find({ type: 'Text', text: /Integrator/ })).toBeUndefined()
  await ui.unmount()
})

test("a role's row opens its session when its link is saved, and is words only when not", async ($, on) => {
  const now = READ_AT + 5_000
  mock.env(on, { OS: 'Windows_NT' })
  const { time, opened } = sessions(on, now, {
    ...portalWith({ architect: ARCHITECT }),
    'session:a1': { link: `claude://claude.ai/epitaxy/${HOST}`, title: null, seenAt: now - 1_000 },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'role-0-architect' })
  expect(opened).toEqual([['explorer.exe', `claude://claude.ai/epitaxy/${HOST}`]])
  await ui.unmount()
})

test("a session saves its link under its own id only, never under its worktree's issue", async ($, on) => {
  const now = READ_AT + 5_000
  mock.env(on, { CLAUDE_CODE_HOST_SESSION_ID: HOST })
  const { time, kept } = sessions(on, now, {}, 'C:/Software Development/nsb-portal/.claude/worktrees/feat-151-crew-calendar')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  expect(kept(`session:${SELF}`)?.link).toBe(`claude://claude.ai/epitaxy/${HOST}`)
  expect(kept(`session:${SELF}`)?.title).toBeNull()
  expect(kept('issue:c:/software development/nsb-portal#151')).toBeUndefined()
  // Once the session has a title, the next check saves it with the link.
  await $.classic.UserPromptSubmit({ prompt: 'go on', session_title: 'NP Architect · RC v0.48.0' })
  await time.advance(30_000)
  expect(kept(`session:${SELF}`)?.title).toBe('NP Architect · RC v0.48.0')
})

test("a role's session waiting on him puts the ● and its question under its row", async ($, on) => {
  const now = READ_AT + 5_000
  const { time } = sessions(on, now, {
    ...portalWith({ architect: ARCHITECT }),
    'waiting:a1': { id: 'a1', cwd: 'C:/Software Development/nsb-portal', title: null, waitingFor: 'answer', ask: 'Take #160 into v0.48.0?', seenAt: now - 1_000 },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  const at = texts.indexOf('Architect · RC v0.48.0')
  expect(texts[at - 1]).toBe('●')
  expect(texts[at + 1]).toBe('Take #160 into v0.48.0?')
  expect(await ui.find({ type: 'Text', text: 'Main session' })).toBeUndefined()
  await ui.unmount()
})

const CREW = { branch: 'feat/151-crew', title: 'NP Builder #151 · crew calendar', sessionId: 'b151', issues: [151], state: 'building' }
const job = (log: string | null, more: Record<string, unknown> = {}) => ({
  branch: 'feat/151-crew', issues: [151], agent: 'codex', task: 'Write the drill test', since: '2026-12-09T14:02:00.000Z', log, ref: null, ...more,
})

test("a running job is a line under its builder's lead issue: ▸ the agent, the task, its start and log", async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000, portalWith({ builders: [CREW], jobs: [job('C:/logs/codex-1.log')] }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    const agent = texts.indexOf('▸ codex')
    expect(agent).toBeGreaterThan(texts.indexOf('Crew calendar'))
    expect(agent).toBeLessThan(texts.indexOf('Waiting sheets'))
    expect(texts[agent + 1]).toMatch(/^Write the drill test · \d\d:\d\d · log$/)
    // Under the card, not in it: the card's own words do not hold it.
    const card = (await ui.findAll({ type: 'Button' })).find(b => String(b.props.label).startsWith('#151 '))
    expect(card?.text).not.toMatch(/codex/)
    await ui.unmount()
  }
})

test('a click on a job with a log shows the file selected in its folder, and never runs it', async ($, on) => {
  mock.env(on, { OS: 'Windows_NT' })
  const { time, opened } = sessions(on, READ_AT + 5_000, portalWith({ builders: [CREW], jobs: [job('C:/logs/codex 1.log')] }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'job-0-151-0' })
  expect(opened).toEqual([['explorer.exe', '/select,C:\\logs\\codex 1.log']])
  await ui.unmount()
})

test('on a Mac a job\'s log is shown in Finder with open -R', async ($, on) => {
  mock.env(on, { OS: 'Darwin' })
  const { time, opened } = sessions(on, READ_AT + 5_000, portalWith({ builders: [CREW], jobs: [job('/Users/me/logs/codex.log')] }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'job-0-151-0' })
  expect(opened).toEqual([['open', '-R', '/Users/me/logs/codex.log']])
  await ui.unmount()
})

test('a job with no log, a relative one or one with a quote shows no "log" and is no button', async ($, on) => {
  const jobs = [job(null), job('logs/codex.log', { task: 'Relative' }), job('C:/logs/"x".log', { task: 'Quoted' })]
  const { time } = sessions(on, READ_AT + 5_000, portalWith({ builders: [CREW], jobs }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.findAll({ type: 'Text', text: '▸ codex' })).toHaveLength(3)
  expect(await ui.find({ type: 'Text', text: /· log$/ })).toBeUndefined()
  expect((await ui.findAll({ type: 'Button' })).some(b => String(b.props.key).startsWith('job-'))).toBe(false)
  await ui.unmount()
})

test('a job whose branch and issue are on no line still out is not drawn', async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000, portalWith({ builders: [CREW], jobs: [job('C:/logs/x.log', { branch: 'feat/999-gone', issues: [999] })] }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /▸/ })).toBeUndefined()
  await ui.unmount()
})

test("a waiting session whose id is a builder's marks its lead issue's line, wherever its folder is", async ($, on) => {
  const now = READ_AT + 5_000
  const { time } = sessions(on, now, {
    ...portalWith({ builders: [CREW] }),
    'waiting:b151': { id: 'b151', cwd: 'C:/elsewhere/odd', title: null, waitingFor: 'answer', ask: 'Keep the old view?', seenAt: now - 1_000 },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const card = (await ui.findAll({ type: 'Button' })).find(b => String(b.props.label).startsWith('#151 '))
  expect(card?.text).toMatch(/●.*#151.*Crew calendar.*Keep the old view\?/s)
  expect(await ui.find({ type: 'Text', text: 'Other sessions' })).toBeUndefined()
  await ui.unmount()
})

test('a release called ready whose next version is a patch does not say ready to ship on your yes: a patch ships when green', async ($, on) => {
  const ready = mergedTimber(true)
  const patch = {
    ...ready,
    projects: [ready.projects[0], { ...ready.projects[1], next: 'v0.53.1' }],
    needsYou: ready.needsYou.map(n => (n.project === 'Timber Frame Analyzer' && n.number === null ? { ...n, title: 'v0.53.1' } : n)),
  }
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-10': { at: READING.at, standing: patch } }, NOWHERE)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /ready to ship/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'v0.53.1 next ·' })).toBeDefined()
  await ui.unmount()
})

// A background session has no surface: opening a pane there only leaves the engine's no-surface note.
for (const [says, surfaces, joins, opened] of [
  ['a background session, with no surface, does not open it', [], null, 0],
  ['a terminal does not open it: it waits for /standing', ['terminal'], null, 0],
  ['the desktop app opens it at the start', ['desktop'], null, 1],
  ['the desktop app joining later opens it then', [], 'desktop', 1],
  ['a terminal joining does not open it', ['terminal'], 'terminal', 0],
] as const) {
  test(`the panel opens itself only where the session has a surface: ${says}`, async ($, on) => {
    const { time, opens, given } = sessions(on, READ_AT + 5_000)
    given.surfaces = surfaces
    await $.session.start({ cwd: '/', surface: surfaces[0] ?? null, isInteractive: surfaces.length > 0 })
    await time.advance(200)
    if (joins !== null) await $.session.attach({ surface: joins, clientId: `${joins}:default` })
    await time.advance(0)
    expect(opens.filter(id => id === 'standing')).toHaveLength(opened)
  })
}

/** A clone of NSB portal outside its folder in the reading. */
const CLONE = 'D:/clones/portal'

// A thread the app runs outside every toolkit project (a scratch folder, a repository of no project) keeps it closed.
for (const [says, root, remote, joins, opened] of [
  ['a thread in no project, with no repository, does not open it', NOWHERE, null, null, 0],
  ['a thread in a repository no project names does not open it', NOWHERE, 'https://github.com/o/elsewhere.git', null, 0],
  ['the desktop app joining a thread in no project does not open it', NOWHERE, null, 'desktop', 0],
  ["a thread in a clone of a project, by the clone's repository, opens it", CLONE, 'https://github.com/o/portal.git', null, 1],
  ["a thread in a worktree of a project's folder opens it", 'C:/Software Development/timber-frame/.claude/worktrees/feat-12-app-rename', null, null, 1],
] as const) {
  test(`the panel opens itself only in a thread of a toolkit project: ${says}`, async ($, on) => {
    const { time, opens, given } = sessions(on, READ_AT + 5_000, {}, root)
    given.remote = remote
    given.surfaces = joins === null ? ['desktop'] : []
    await $.session.start({ cwd: '/', surface: joins === null ? 'desktop' : null, isInteractive: true })
    await time.advance(200)
    if (joins !== null) await $.session.attach({ surface: joins, clientId: `${joins}:default` })
    await time.advance(0)
    expect(opens.filter(id => id === 'standing')).toHaveLength(opened)
  })
}

test('with no reading kept yet, a thread of a project opens it once the reading names its project', async ($, on) => {
  const { time, opens } = sessions(on, READ_AT + 5_000, { 'standing-10': undefined })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  expect(opens.filter(id => id === 'standing')).toHaveLength(1)
})

test('/standing opens it by hand in a thread of no project, and draws every project in full', async ($, on) => {
  const { time, opens } = sessions(on, READ_AT + 5_000, {}, NOWHERE)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  expect(opens).toHaveLength(0)
  expect((await $.command.run({ command: 'standing', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })).text).toBe('The development standing panel is open.')
  expect(opens.filter(id => id === 'standing')).toHaveLength(1)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const headings = (await ui.findAll({ type: 'Text' })).filter(t => t.props.size === 'heading').map(t => t.text)
  expect(headings).toEqual(['NSB portal', 'Timber Frame Analyzer'])
  await ui.unmount()
})

// The project a thread is in, drawn in full: by its repository's origin first, then by its folder.
for (const [says, root, remote, home] of [
  ['a clone outside the project folder, by its https remote', CLONE, 'https://github.com/O/Portal.git', ['NSB portal']],
  ['by an ssh remote', CLONE, 'git@github.com:o/portal.git', ['NSB portal']],
  ['by an ssh:// remote with no .git', CLONE, 'ssh://git@github.com/o/portal', ['NSB portal']],
  ["the repository before the folder: a clone of the portal in Timber's folder", 'C:/Software Development/timber-frame/portal', 'https://github.com/o/portal.git', ['NSB portal']],
  ['a repository no project names: by the folder', 'C:/Software Development/timber-frame/.claude/worktrees/x', 'https://github.com/o/other.git', ['Timber Frame Analyzer']],
  ['a remote not on GitHub is not matched', CLONE, 'https://gitlab.com/o/portal.git', ['NSB portal', 'Timber Frame Analyzer']],
  ['neither: every project', NOWHERE, null, ['NSB portal', 'Timber Frame Analyzer']],
] as const) {
  test(`a thread's project is found by its repository, then its folder: ${says}`, async ($, on) => {
    const { time, given } = sessions(on, READ_AT + 5_000, {}, root)
    given.remote = remote
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    await time.advance(200)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const headings = (await ui.findAll({ type: 'Text' })).filter(t => t.props.size === 'heading').map(t => t.text)
    expect(headings).toEqual([...home])
    await ui.unmount()
  })
}

test('the repository is asked once for the folder, however often the panel draws or the session records itself', async ($, on) => {
  const { time, given } = sessions(on, READ_AT + 5_000, {}, CLONE)
  given.remote = 'https://github.com/o/portal.git'
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  for (let n = 0; n < 2; n += 1) {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    await ui.unmount()
  }
  await $.session.state(BEAT)
  await time.advance(60_000)
  expect(given.repoAsks).toBe(1)
})

test('a repository the engine never names is taken as none after 5 seconds, and the folder decides', async ($, on) => {
  const { time, opens, given } = sessions(on, READ_AT + 5_000)
  given.repoHangs = true
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  expect(opens).toHaveLength(0)
  await time.advance(5_000)
  expect(opens.filter(id => id === 'standing')).toHaveLength(1)
})

test("a waiting thread's record names its repository, and a thread in a clone is drawn in its project, not under Other sessions", async ($, on) => {
  const now = READ_AT + 5_000
  const { time, kept, given } = sessions(on, now, {
    'waiting:k': { cwd: 'E:/copies/portal-two', repo: 'O/Portal', title: 'Portal copy', waitingFor: 'answer', ask: 'Which first?', seenAt: now - 1_000 },
  }, CLONE)
  given.remote = 'git@github.com:o/portal.git'
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  await $.session.state(BEAT)
  await time.advance(0)
  expect(kept(`waiting:${SELF}`)?.repo).toBe('o/portal')

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  expect(texts).toContain('Portal copy')
  expect(texts).toContain('Which first?')
  expect(texts).not.toContain('Other sessions')
  await ui.unmount()
})

// Text from outside the panel with an escape sequence in it: the terminal's red, then its reset.
const dirty = (words: string) => `\x1b[31m${words}\x1b[0m`
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/
const LANED_ONE = LANED.projects[0] as (typeof LANED.projects)[number]

/** LANED's project with an escape sequence in every kind of string the reading carries. */
const DIRTY = {
  ...LANED,
  projects: [
    {
      ...LANED_ONE,
      project: dirty('NSB dev toolkit'),
      next: dirty('v0.7.0'),
      live: { version: dirty('v0.6.0'), date: '2026-12-10' },
      items: LANED_ONE.items.map(i => (i.number === 15 ? { ...i, title: dirty('Progress lanes in the panel') } : i)),
      problems: [dirty('could not read GitHub issues')],
      architect: { sessionId: 'arch', title: dirty('Devkit Architect · RC v0.7.0') },
      builders: LANED_ONE.builders.map(b => ({ ...b, title: dirty(b.title) })),
      jobs: [{ branch: 'fix/14-refresh', issues: [14], agent: dirty('codex'), task: dirty('Write the drill test'), since: READING.at, log: null }],
      plans: LANED_ONE.plans.map((plan, at) =>
        at === 0 ? { ...plan, lanes: plan.lanes.map((one, n) => (n === 0 ? { ...one, name: dirty(String(one.name)) } : one)) } : plan,
      ),
    },
  ],
  needsYou: [{ project: dirty('NSB dev toolkit'), number: 20, title: dirty('Looked at'), why: dirty('waiting on you'), url: tk(20) }],
}

/** Every string the mounted panel draws: each Text's words, each Button's label and each picture's alt. */
async function drawn(ui: Awaited<ReturnType<any>>) {
  return [
    ...(await ui.findAll({ type: 'Text' })).map((t: any) => String(t.text)),
    ...(await ui.findAll({ type: 'Button' })).map((b: any) => String(b.props.label ?? '')),
    ...(await ui.findAll({ type: 'Svg' })).map((svg: any) => String(svg.props.alt)),
  ]
}

test('no outside text reaches the panel with a control character in it', async ($, on) => {
  const now = READ_AT + 5_000
  // Kept by another session as the reading, as a waiting record and as a saved link; and printed by the script.
  const { time, given } = laned(on, DIRTY, {
    'waiting:other': { id: 'other', cwd: dirty('C:/elsewhere/odd'), title: dirty('Odd session'), waitingFor: 'answer', ask: dirty('Keep it?'), seenAt: now - 1_000 },
    'session:s14': { link: 'claude://claude.ai/epitaxy/local_0123abcd', title: dirty('Refresh fixes') },
  })
  given.reading = DIRTY
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  const check = async (surface: 'terminal' | 'desktop' | 'vscode' | 'mobile') => {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await drawn(ui)).filter(words => CONTROL.test(words))).toEqual([])
    // The words themselves are kept.
    expect(await ui.find({ type: 'Text', text: 'NSB dev toolkit' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^Problem: could not read GitHub issues$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Keep it\?/ })).toBeDefined()
    await ui.unmount()
  }
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) await check(surface)
  // A reading the script printed just now is cleaned the same way.
  await time.advance(60_000)
  await check('desktop')
})

test('an error message from a failed reading is drawn without its escape sequences', async ($, on) => {
  const { time, given } = sessions(on, READ_AT + 5_000, { 'standing-10': undefined })
  given.failure = `node:internal\n${dirty('Error: boom')}\n`
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'The projects could not be read.' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Error: boom' })).toBeDefined()
  expect((await drawn(ui)).filter(words => CONTROL.test(words))).toEqual([])
  await ui.unmount()
})

test('the lines sort: waiting on you first, looks then pull requests ready for "merge it", then building, then merged; oldest first within each', async ($, on) => {
  const mixed = {
    ...BATCHED,
    projects: [
      {
        ...BATCHED.projects[0],
        items: [
          { ...piece(40, 'Newer look', 'waiting on you') },
          { ...piece(33, 'Older pull request', 'waiting on you'), pullRequest: 70 },
          { ...piece(35, 'Old look', 'waiting on you') },
          { ...piece(22, 'Oldest pull request', 'waiting on you'), pullRequest: 71 },
          piece(50, 'Newer building', 'building'),
          piece(11, 'Older building', 'building'),
          piece(60, 'Newer merged', 'merged'),
          piece(19, 'Older merged', 'merged'),
        ],
        builders: [],
      },
    ],
  }
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-10': { at: mixed.at, standing: mixed } }, `${CARPENTRY}/.claude/worktrees/x`)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const order = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? '')).filter(l => l.startsWith('#')).map(l => /^#(\d+)/.exec(l)?.[1])
  expect(order).toEqual(['35', '40', '22', '33', '11', '50', '19', '60'])
  await ui.unmount()
})

test("only the session's own project is drawn in full; another is one line of what waits on him there, or nothing", async ($, on) => {
  const now = READ_AT + 5_000
  const timberAsks = { cwd: 'C:/Software Development/timber-frame/.claude/worktrees/feat-12-app-rename', title: null, waitingFor: 'answer', ask: 'Rename it?', seenAt: now - 1_000 }
  const { time } = sessions(on, now, { 'standing-10': { at: MIXED.at, standing: { ...MIXED, projects: [...MIXED.projects, READING.projects[1]] } }, 'waiting:t': timberAsks })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const headings = (await ui.findAll({ type: 'Text' })).filter(t => t.props.size === 'heading').map(t => t.text)
    expect(headings).toEqual(['NSB portal'])
    // Timber: its issue asked about. The quiet ones wait on nothing: no line at all.
    const away = await ui.find({ type: 'Text', text: 'Timber Frame Analyzer: 1 waiting on you' })
    expect(away?.props.color).toBe('warning')
    expect(await ui.find({ type: 'Text', text: /App rename|Rename it\?/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /Keep|Autogram|Wabi Sabi|Nothing in progress/ })).toBeUndefined()
    await ui.unmount()
  }
})

test("a session in no project's folder sees every project in full", async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000, {}, 'D:/elsewhere/notes')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const headings = (await ui.findAll({ type: 'Text' })).filter(t => t.props.size === 'heading').map(t => t.text)
  expect(headings).toEqual(['NSB portal', 'Timber Frame Analyzer'])
  await ui.unmount()
})

test("a building issue's line shows its progress: commits, the last one's age and subject, and its plan ticked of total", async ($, on) => {
  const at = new Date(READ_AT - 12 * 60_000).toISOString()
  const working = {
    ...READING,
    projects: READING.projects.map((p, n) =>
      n === 0
        ? {
            ...p,
            items: p.items.map(i => {
              if (i.number === 151) return { ...i, work: { commits: 29, at, subject: 'Refresh brings the sections up as one pull request.', plan: { done: 6, total: 8 } } }
              if (i.number === 143) return { ...i, pullRequest: 61, draft: true, checks: 'failing' }
              return i
            }),
          }
        : p,
    ),
  }
  const { time } = sessions(on, READ_AT, { 'standing-10': { at: READING.at, standing: working } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns: 120 } })
  const note = await ui.find({ type: 'Text', text: /^29 commits/ })
  expect(note?.text).toBe('29 commits · 12 min ago: Refresh brings the sections up as one pull request. · 6 of 8')
  expect(note?.props.dimColor).toBe(true)
  expect((await ui.findAll({ type: 'Button' })).find(b => String(b.props.label).startsWith('#151 '))?.props.label)
    .toBe('#151 Crew calendar, building, 29 commits, last 12 min ago, plan 6 of 8')
  expect(await ui.find({ type: 'Text', text: 'pull request #61 · draft · checks failing' })).toBeDefined()
  await ui.unmount()
})

test('progress words: one commit, a plan with none ticked, a commit just made, and none for a piece with no commits', async ($, on) => {
  const now = READ_AT
  const working = {
    ...READING,
    projects: READING.projects.map((p, n) =>
      n === 0
        ? { ...p, items: p.items.map(i => (i.number === 151 ? { ...i, work: { commits: 1, at: new Date(now - 10_000).toISOString(), subject: 'Start.', plan: { done: 0, total: 3 } } } : i)) }
        : { ...p, items: p.items.map(i => ({ ...i, work: { commits: 0, at: null, subject: null, plan: null } })) },
    ),
  }
  const { time } = sessions(on, now, { 'standing-10': { at: READING.at, standing: working } }, NOWHERE)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns: 120 } })
  expect(await ui.find({ type: 'Text', text: '1 commit · just now: Start. · 0 of 3' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^0 commits/ })).toBeUndefined()
  await ui.unmount()
})

test("a question about an issue riding on a card is drawn on the lead's card", async ($, on) => {
  const now = READ_AT + 5_000
  const { time } = batched(on, now, {
    'waiting:w': { cwd: `${CARPENTRY}/.claude/worktrees/feat-9-worker`, title: null, waitingFor: 'answer', ask: 'Split the worker?', seenAt: now - 1_000 },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const card = (await ui.findAll({ type: 'Button' })).find(b => String(b.props.label).startsWith('#12 '))
  expect(card?.text).toMatch(/●.*#12.*with #9 #8.*Split the worker\?/s)
  await ui.unmount()
})

test("a piece merged outside its session has its after-steps run once, from the project's folder, and the panel says what they did", async ($, on) => {
  const merged = {
    ...READING,
    projects: [{ ...READING.projects[0], afterMerge: [{ branch: 'feat/143-work', pullRequest: 61 }] }, READING.projects[1]],
  }
  const runs: string[][] = []
  on('command.register', () => ({ value: { command: 'standing' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  const time = mock.clock(on)
  mock.store(on)
  on('fs.stat', () => ({ value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false } }))
  on('process.run', (_, e) => {
    runs.push([...e.argv])
    const after = e.argv.includes('--after-merge')
    const stdout = after
      ? 'Pull request #61, "Work in hand", was merged into develop: https://github.com/o/portal/pull/61\n  Merged: #143, labelled finished and off the board.\n'
      : JSON.stringify(merged)
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const after = runs.filter(argv => argv.includes('--after-merge'))
  expect(after).toHaveLength(1)
  expect(after[0]?.[1]).toMatch(/finish\.mjs$/)
  expect(after[0]?.slice(2, 5)).toEqual(['--after-merge', '--cwd', 'C:\\Software Development\\nsb-portal'])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'NSB portal: Merged: #143, labelled finished and off the board.' })).toBeDefined()
  await ui.unmount()

  // The next reading still names it (GitHub is read before the board moves): it is not run again.
  await time.advance(60_000)
  expect(runs.filter(argv => argv.includes('--after-merge'))).toHaveLength(1)
})
