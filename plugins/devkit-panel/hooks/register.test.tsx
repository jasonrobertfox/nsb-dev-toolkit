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
      items: [
        { number: 147, title: 'Waiting sheets', status: 'finished', url: 'https://github.com/o/portal/issues/147' },
        { number: 143, title: 'Work in hand', status: 'to-look', url: 'https://evil.example/143' },
        { number: 151, title: 'Crew calendar', status: 'building', url: 'https://github.com/o/portal/issues/151' },
      ],
      progress: { total: 3, building: 1, waiting: 1, finished: 1 },
      later: 3,
      problems: [],
    },
    {
      project: 'Timber Frame Analyzer',
      folder: 'C:/Software Development/timber-frame',
      next: 'v0.53.0',
      live: null,
      // An old label: handed-over reads as building.
      items: [{ number: 12, title: 'App rename', status: 'handed-over', url: 'https://github.com/o/timber/issues/12' }],
      progress: { total: 1, building: 0, waiting: 0, finished: 1 },
      later: 0,
      problems: ['could not read GitHub issues'],
    },
  ],
  needsYou: [
    { project: 'NSB portal', number: 143, title: 'Work in hand', why: 'waiting on you', url: 'https://github.com/o/portal/issues/143' },
    { project: 'Timber Frame Analyzer', number: null, title: 'v0.53.0', why: 'everything is finished: ready to ship on your yes', url: null },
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
    // One piece finished: the line under the name counts it, between the next release and what is live.
    expect(await ui.find({ type: 'Text', text: 'v0.48.0 next ·' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '1 finished' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '· live v0.47.0' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Later: 3 not started/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Problem: could not read GitHub issues/ })).toBeDefined()
    // An issue's number is plain words in its card: the card is the click, and no link is drawn.
    expect(await ui.find({ type: 'Text', text: /^#143$/ })).toBeDefined()
    expect(await ui.find({ type: 'Link' })).toBeUndefined()
    // A status is an icon, not a word: only the item waiting on his look has the dot.
    expect(await ui.find({ type: 'Text', text: /^(waiting on you|in release|handed over|building|finished)$/ })).toBeUndefined()
    expect(await ui.findAll({ type: 'Text', text: '●' })).toHaveLength(1)
    expect((await ui.find({ type: 'Text', text: '◔' }))?.props.dimColor).toBe(true)
    // No section at the top, and with no session waiting no session row.
    expect(await ui.find({ type: 'Text', text: /Needs you|Nothing is waiting/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: 'Other sessions' })).toBeUndefined()
    // Each card is one Button, labelled with its number, title and status.
    const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? ''))
    // A finished piece has no card: #147 is not drawn.
    expect(labels.filter(label => label.startsWith('#'))).toEqual([
      '#143 Work in hand, waiting on you',
      '#151 Crew calendar, building',
      '#12 App rename, building',
    ])
    expect(await ui.find({ type: 'Text', text: /Waiting sheets|^#147$/ })).toBeUndefined()

    // Each piece still out is a card (a border, but not in a terminal), outlined, never filled.
    const boxes = await ui.findAll({ type: 'Box' })
    const cards = boxes.filter(b => b.props.borderStyle === 'round')
    expect(cards).toHaveLength(surface === 'terminal' ? 0 : 3)
    expect(boxes.filter(b => b.props.backgroundColor !== undefined)).toHaveLength(0)
    // No card has a ◆ or a ✓: the one ◆ is the finished count on the line under the name.
    expect(await ui.find({ type: 'Text', text: '✓' })).toBeUndefined()
    expect(await ui.findAll({ type: 'Text', text: '◆' })).toHaveLength(1)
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

test('a project in progress leads with its name, big, then its next release and live version on one dim line', async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000)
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
    for (const line of ['v0.48.0 next ·', '1 finished', '· live v0.47.0', 'v0.53.0 next · nothing shipped yet']) {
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

/** READING with Timber's one piece finished; `ready` gives it standing's ready-to-ship entry. */
const finishedTimber = (ready: boolean) => ({
  ...READING,
  projects: [
    READING.projects[0],
    {
      ...READING.projects[1],
      repo: 'o/timber',
      items: [{ number: 12, title: 'App rename', status: 'finished', url: 'https://github.com/o/timber/issues/12' }],
      problems: [],
    },
  ],
  needsYou: ready ? READING.needsYou : READING.needsYou.slice(0, 1),
})

test('with some finished the line reads next, the finished count in green, then what is live; none finished is as today', async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const diamond = await ui.find({ type: 'Text', text: '◆' })
    expect(diamond?.props.color).toBe('#2f9566')
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    const at = texts.indexOf('v0.48.0 next ·')
    expect(texts.slice(at, at + 4)).toEqual(['v0.48.0 next ·', '◆', '1 finished', '· live v0.47.0'])
    for (const text of ['v0.48.0 next ·', '1 finished', '· live v0.47.0']) {
      const found = await ui.find({ type: 'Text', text })
      expect(found?.props.dimColor).toBe(true)
      expect(found?.props.size).toBe('footnote')
      expect(found?.props.wrap).toBe('truncate-end')
    }
    // Timber has none finished: its line is as it was, date and all.
    expect(await ui.find({ type: 'Text', text: 'v0.53.0 next · nothing shipped yet' })).toBeDefined()
    expect(await ui.findAll({ type: 'Text', text: '◆' })).toHaveLength(1)
    await ui.unmount()
  }
})

test("the finished count opens the project's finished issues on GitHub; with no repo it is words only", async ($, on) => {
  mock.env(on, { OS: 'Windows_NT' })
  const reading = finishedTimber(true)
  const noRepo = { ...reading, projects: [{ ...reading.projects[0], repo: undefined }, reading.projects[1]] }
  const { time, opened } = sessions(on, READ_AT + 5_000, { 'standing-6': { at: READING.at, standing: noRepo } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const counts = (await ui.findAll({ type: 'Button' })).filter(b => /finished/.test(String(b.props.label)))
  expect(counts.map(b => String(b.props.label))).toEqual(['1 finished in Timber Frame Analyzer, on GitHub'])
  await ui.press({ key: 'finished-1' })
  expect(opened).toEqual([['explorer.exe', 'https://github.com/o/timber/issues?q=is%3Aissue+is%3Aopen+label%3Afinished']])
  // NSB portal's reading names no repo: its count is there, but nothing to press.
  expect(await ui.find({ type: 'Text', text: '1 finished' })).toBeDefined()
  await ui.unmount()
})

test('nothing out and some finished, ready: the line says ready to ship on your yes, with no bar and no cards', async ($, on) => {
  const reading = finishedTimber(true)
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-6': { at: READING.at, standing: reading } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    const at = texts.indexOf('v0.53.0 ·')
    expect(texts.slice(at, at + 4)).toEqual(['v0.53.0 ·', '◆', '1 finished', '· ready to ship on your yes'])
    const ready = await ui.find({ type: 'Text', text: '· ready to ship on your yes' })
    expect(ready?.props.color).toBe('success')
    expect(ready?.props.weight).toBe('semibold')
    // In progress, not quiet: a heading, and no bar, caption or card.
    expect(await ui.find({ type: 'Text', text: 'Timber Frame Analyzer' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'Nothing in progress' })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /App rename/ })).toBeUndefined()
    if (surface === 'desktop') {
      expect((await ui.findAll({ type: 'Svg' })).map(svg => String(svg.props.alt)).filter(a => a.startsWith('Timber'))).toEqual([])
    }
    await ui.unmount()
  }
})

test('finished but not called ready (some issues unread): the line keeps next and what is live, and stays in progress', async ($, on) => {
  const reading = finishedTimber(false)
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-6': { at: READING.at, standing: reading } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  const at = texts.indexOf('v0.53.0 next ·')
  expect(texts.slice(at, at + 4)).toEqual(['v0.53.0 next ·', '◆', '1 finished', '· nothing shipped yet'])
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
  mock.store(on, { 'standing-6': { at: READING.at, standing: READING } })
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
  for (const [key, value] of Object.entries({ 'standing-6': { at: READING.at, standing: READING }, ...entries })) {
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
  // where the session draws, the reading the script prints, and its stderr when it fails.
  const given: { surfaces: readonly RenderSurface[]; reading: unknown; failure: string | null } = {
    surfaces: ['desktop'],
    reading: READING,
    failure: null,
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
    // The Integrator's checkout.
    'waiting:g': at(`${portal}/.claude/worktrees/integrate`, 'permission prompt'),
    // A session in the project's folder with a title and no role record: named by its title, the acronym off.
    'waiting:h': { ...at(`${portal}`, 'answer', 'Which first?'), title: 'NP Architect · RC v0.48.0' },
    // A worktree named some other way.
    'waiting:c': at('C:/Software Development/timber-frame/.claude/worktrees/odd-name', 'something new'),
    // Folders under no project of the reading: Other sessions.
    'waiting:e': at('D:/elsewhere/sideline/.claude/worktrees/fix-9-tidy-up', 'input needed'),
    [`waiting:${SELF}`]: at('C:/x/me-myself', 'permission prompt'),
    'waiting:gone': { ...at('C:/x/old-one', 'input needed'), seenAt: now - 121_000 },
  })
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
    expect(await line('Integrator')).toBeDefined()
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
  // Each project's line counts what is out and what is finished.
  const lines = (await widget.findAll({ type: 'Text' })).map(t => t.text)
  expect(lines).toContain('v0.48.0 1 building · 1 on you · ◆ 1 finished')
  expect(lines).toContain('v0.53.0 1 building')
  await widget.unmount()
})

test('a project with a session waiting on him is drawn above the others', async ($, on) => {
  const now = READ_AT + 5_000
  const { time } = sessions(on, now, {
    'waiting:t': { cwd: 'C:/Software Development/timber-frame', title: null, waitingFor: 'input needed', seenAt: now - 1_000 },
  })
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

test('a card with no saved session opens its issue on GitHub; a saved link that is not a session is never opened', async ($, on) => {
  const now = READ_AT + 5_000
  mock.env(on, { OS: 'Windows_NT' })
  const { time, opened } = sessions(on, now, {
    'issue:c:/software development/nsb-portal#151': { link: 'https://evil.example/151', seenAt: now - 1_000 },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'card-0-151' })
  // An address that is not GitHub's is never opened: the card of #143 does nothing.
  await ui.press({ key: 'card-0-143' })
  expect(opened).toEqual([['explorer.exe', 'https://github.com/o/portal/issues/151']])
  await ui.unmount()
})

test("a session in an issue's worktree saves its link, and that issue's card opens the session", async ($, on) => {
  const now = READ_AT + 5_000
  mock.env(on, { OS: 'Darwin', CLAUDE_CODE_HOST_SESSION_ID: HOST })
  const { time, opened, kept } = sessions(on, now, {}, 'C:\\Software Development\\NSB-Portal\\.claude\\worktrees\\feat-151-crew-calendar')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  expect(kept('issue:c:/software development/nsb-portal#151')?.link).toBe(`claude://claude.ai/epitaxy/${HOST}`)
  expect(kept('issue:c:/software development/nsb-portal#151')?.title).toBeNull()
  // Once the session has a title, the next check saves it with the link, for a bubble's name.
  await $.classic.UserPromptSubmit({ prompt: 'go on', session_title: '#151 crew calendar' })
  await time.advance(30_000)
  expect(kept('issue:c:/software development/nsb-portal#151')?.title).toBe('#151 crew calendar')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'card-0-151' })
  await ui.press({ key: 'card-1-12' })
  expect(opened).toEqual([
    ['open', `claude://claude.ai/epitaxy/${HOST}`],
    ['open', 'https://github.com/o/timber/issues/12'],
  ])
  await ui.unmount()
})

test("a session that moves into an issue's worktree after it starts saves its link at the next check", async ($, on) => {
  const now = READ_AT + 5_000
  mock.env(on, { CLAUDE_CODE_HOST_SESSION_ID: HOST })
  const portal = 'C:/Software Development/nsb-portal'
  const { time, kept } = sessions(on, now, {}, portal, `${portal}/.claude/worktrees/fix-147-waiting-sheets`)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  expect(kept('issue:c:/software development/nsb-portal#147')?.link).toBe(`claude://claude.ai/epitaxy/${HOST}`)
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

test('a session outside an issue worktree, or with no desktop id, saves no link', async ($, on) => {
  const now = READ_AT + 5_000
  mock.env(on, { CLAUDE_CODE_HOST_SESSION_ID: 'not-a-desktop-id' })
  const { time, kept } = sessions(on, now, {}, 'C:/Software Development/nsb-portal/.claude/worktrees/feat-151-crew-calendar')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  expect(kept('issue:c:/software development/nsb-portal#151')).toBeUndefined()
})

const CARPENTRY = 'C:/Software Development/carpentry'
const gh = (n: number) => `https://github.com/o/carpentry/issues/${n}`
const piece = (number: number, title: string, status: string) => ({ number, title, status, url: gh(number) })

/** A reading with one project whose board has builders, some on several issues. */
const BATCHED = {
  ...READING,
  projects: [
    {
      project: 'Japanese carpentry',
      folder: CARPENTRY,
      next: 'v0.9.0',
      live: { version: 'v0.8.0', date: '2026-12-08' },
      items: [
        piece(20, 'Feedback link', 'finished'),
        piece(9, 'Worker thread', 'building'),
        piece(15, 'Joinery cards', 'building'),
        piece(16, 'Old greys', 'building'),
        piece(8, 'Thumbnail cache', 'building'),
        piece(10, 'Joint figures', 'building'),
        piece(12, 'Architecture overhaul plan', 'building'),
        piece(13, 'Daimochi of two depths', 'building'),
        piece(30, 'Alone in its batch', 'building'),
      ],
      progress: { total: 9, building: 5, waiting: 0, finished: 4 },
      later: 0,
      problems: [],
      builders: [
        { branch: 'fix/15-joinery-cards', title: 'JC Builder #15 · joinery cards', sessionId: 'b15', issues: [15, 16], state: 'handed-over' },
        { branch: 'feat/12-architecture', title: 'JC Builder #12 · architecture overhaul plan', sessionId: 'b12', issues: [12, 9, 8, 10], state: 'building' },
        // Its other issue is not open: its card has one issue line.
        { branch: 'feat/30-alone', title: 'JC Builder #30 · alone', sessionId: 'b30', issues: [30, 99], state: 'building' },
      ],
    },
  ],
  needsYou: [],
}

/** The engine with BATCHED kept in the store. */
const batched = (on: On, now: number, entries: Record<string, unknown> = {}, root?: string) =>
  sessions(on, now, { 'standing-6': { at: BATCHED.at, standing: BATCHED }, ...entries }, root)

test("a piece with a builder leads with the builder's title in semibold, then a dim line for each of its issues; one with none keeps its one-line card", async ($, on) => {
  const { time } = batched(on, READ_AT + 5_000)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    // One button for each card, in the list's order: a builder's where its least far along issue would be.
    const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? '')).filter(l => /^(#|Builder)/.test(l))
    expect(labels).toEqual([
      'Builder #12 · architecture overhaul plan, #12 Architecture overhaul plan, #9 Worker thread, #8 Thumbnail cache, #10 Joint figures, building',
      'Builder #15 · joinery cards, #15 Joinery cards, #16 Old greys, building',
      '#13 Daimochi of two depths, building',
      'Builder #30 · alone, #30 Alone in its batch, building',
    ])
    // The header: the builder's title without the acronym, semibold, on one line; no count of issues.
    const header = await ui.find({ type: 'Text', text: 'Builder #12 · architecture overhaul plan' })
    expect(header?.props.wrap).toBe('truncate-end')
    expect(header?.props.weight).toBe('semibold')
    expect(await ui.find({ type: 'Text', text: /· \d+ issues/ })).toBeUndefined()
    // Then a dim line for each issue, the lead first.
    const card = (await ui.findAll({ type: 'Button' })).find(b => String(b.props.label).startsWith('Builder #12 '))
    expect(card?.text).toMatch(/◔.*Builder #12 · architecture overhaul plan.*#12.*Architecture overhaul plan.*#9.*Worker thread.*#8.*#10/s)
    const title = await ui.find({ type: 'Text', text: 'Worker thread' })
    expect(title?.props.wrap).toBe('truncate-end')
    expect(title?.props.dimColor).toBe(true)
    // One status icon for each card, at its header.
    expect(await ui.findAll({ type: 'Text', text: '◔' })).toHaveLength(4)
    // A card each: four, with a border beside the chat; none in a terminal. #20 is finished: no card.
    const boxes = await ui.findAll({ type: 'Box' })
    expect(boxes.filter(b => b.props.borderStyle === 'round')).toHaveLength(surface === 'terminal' ? 0 : 4)
    expect(await ui.find({ type: 'Text', text: 'Feedback link' })).toBeUndefined()
    await ui.unmount()
  }
})

/** BATCHED with the joinery session's issues moved on: both finished, or only #15. */
const moved = (finished: number[]) => ({
  ...BATCHED,
  projects: BATCHED.projects.map(p => ({
    ...p,
    items: p.items.map(i => (finished.includes(i.number) ? { ...i, status: 'finished' } : i)),
  })),
})

test("a builder with one issue still out leads that issue's card", async ($, on) => {
  const half = moved([15])
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-6': { at: half.at, standing: half } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? '')).filter(l => /^(#|Builder)/.test(l))
  expect(labels).toContain('Builder #15 · joinery cards, #16 Old greys, building')
  expect(labels.some(l => /Joinery cards/.test(l))).toBe(false)
  await ui.unmount()
})

test("a builder whose issues are all finished draws no card for it", async ($, on) => {
  const both = moved([15, 16])
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-6': { at: both.at, standing: both } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? '')).filter(l => /^(#|Builder)/.test(l))
  expect(labels.some(l => /joinery|Old greys|#15|#16/.test(l))).toBe(false)
  await ui.unmount()
})

test("a reading's status is taken as the dashboard gives it: in-release is no longer finished, and draws as building", async ($, on) => {
  const old = {
    ...BATCHED,
    projects: BATCHED.projects.map(p => ({
      ...p,
      items: p.items.map(i => (i.number === 20 ? { ...i, status: 'in-release' } : i)),
    })),
  }
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-6': { at: old.at, standing: old } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? '')).filter(l => l.startsWith('#'))
  expect(labels).toContain('#20 Feedback link, building')
  await ui.unmount()
})

test('a reading from an older dashboard, with no roles, builders or jobs, draws its cards and no role rows', async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Architect|Integrator/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '#151' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /▸/ })).toBeUndefined()
  await ui.unmount()
})

test("a builder's card opens the builder's session by its id, else a link saved under its issues, else its lead issue on GitHub", async ($, on) => {
  const now = READ_AT + 5_000
  const other = 'local_11111111-2222-3333-4444-555555555555'
  mock.env(on, { OS: 'Windows_NT' })
  const { time, opened } = batched(on, now, {
    // The joinery builder saved its link under its second issue only.
    [`issue:${CARPENTRY.toLowerCase()}#16`]: { link: `claude://claude.ai/epitaxy/${HOST}`, title: null, seenAt: now - 1_000 },
    // The architecture builder saved its link under its own id.
    'session:b12': { link: `claude://claude.ai/epitaxy/${other}`, title: null, seenAt: now - 1_000 },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'card-0-15' })
  await ui.press({ key: 'card-0-12' })
  await ui.press({ key: 'card-0-30' })
  // An issue with no builder is as it was.
  await ui.press({ key: 'card-0-13' })
  expect(opened).toEqual([
    ['explorer.exe', `claude://claude.ai/epitaxy/${HOST}`],
    ['explorer.exe', `claude://claude.ai/epitaxy/${other}`],
    ['explorer.exe', gh(30)],
    ['explorer.exe', gh(13)],
  ])
  await ui.unmount()
})

test("a builder's session waiting on him: the ● at its card's header, its question under the issue lines; its issues count as on you", async ($, on) => {
  const now = READ_AT + 5_000
  const { time } = batched(on, now, {
    'waiting:batch': {
      cwd: `${CARPENTRY}/.claude/worktrees/feat-12-architecture-overhaul-plan`,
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
    expect(await ui.findAll({ type: 'Text', text: '●' })).toHaveLength(1)
    const card = (await ui.findAll({ type: 'Button' })).find(b => String(b.props.label).startsWith('Builder #12 '))
    expect(card?.text).toMatch(/●.*Builder #12 · architecture overhaul plan.*#12.*#9.*#8.*#10.*Split the worker out first\?/s)
    expect(String(card?.props.label)).toMatch(/, waiting on you$/)
    expect((await ui.find({ type: 'Text', text: 'Split the worker out first?' }))?.props.wrap).toBe('truncate-end')
    // Its four issues read as waiting on him in the caption and the bar.
    expect(await ui.find({ type: 'Text', text: '4 building · 4 waiting on you' })).toBeDefined()
    if (surface === 'terminal') expect((await ui.find({ type: 'Text', text: /^[▣□]+$/ }))?.text).toBe('▣□□▣▣▣□□')
    expect(await ui.findAll({ type: 'Text', text: '◔' })).toHaveLength(3)
    await ui.unmount()
  }
})

test('issues whose saved session links are the same are one card, led by the title saved with the link', async ($, on) => {
  const now = READ_AT + 5_000
  const portal = 'c:/software development/nsb-portal'
  const link = { link: `claude://claude.ai/epitaxy/${HOST}`, title: 'Crew calendar and work in hand', seenAt: now - 1_000 }
  const { time } = sessions(on, now, { [`issue:${portal}#151`]: link, [`issue:${portal}#143`]: link })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? '')).filter(l => /^#|^Crew/.test(l))
  expect(labels).toEqual([
    'Crew calendar and work in hand, #143 Work in hand, #151 Crew calendar, building',
    '#12 App rename, building',
  ])
  expect(await ui.find({ type: 'Text', text: 'Crew calendar and work in hand' })).toBeDefined()
  await ui.unmount()
})

test("in a narrow panel a builder's title is cut with …", async ($, on) => {
  const { time } = batched(on, READ_AT + 5_000)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns: 24 } })
  // 24 columns less the border and padding 4, the icon 2, and 2 spare.
  expect(await ui.find({ type: 'Text', text: 'Builder #12 · a…' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Builder #12 · architecture overhaul plan' })).toBeUndefined()
  await ui.unmount()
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
  expect(await ui.find({ type: 'Text', text: 'Builder #12 · architecture overhaul plan' })).toBeDefined()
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
        { number: 17, title: 'Keep effort named in settings', status: 'finished', url: tk(17) },
        { number: 20, title: 'Looked at', status: 'to-look', url: tk(20) },
        { number: 15, title: 'Progress lanes in the panel', status: 'building', url: tk(15) },
        { number: 14, title: "Refresh keeps a project's own lines", status: 'building', url: tk(14) },
        { number: 16, title: 'Audit names lines it would drop', status: 'building', url: tk(16) },
        { number: 18, title: 'Plain plan', status: 'building', url: tk(18) },
        { number: 19, title: 'Mixed plan', status: 'building', url: tk(19) },
      ],
      progress: { total: 7, building: 5, waiting: 1, finished: 1 },
      later: 0,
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
  sessions(on, READ_AT + 5_000, { 'standing-6': { at: READING.at, standing: reading }, ...entries })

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

test("a builder's card shows its lanes once, under its issue lines", async ($, on) => {
  const { time } = laned(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await cardTexts(ui, 'Refresh fixes')).toMatch(/Refresh fixes.*#14.*#16.*Refresh script.*✓.*Audit and adopt.*0\/2/s)
  expect(await ui.findAll({ type: 'Text', text: 'Refresh script' })).toHaveLength(1)
  const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? ''))
  expect(labels).toContain("Refresh fixes, #14 Refresh keeps a project's own lines, #16 Audit names lines it would drop, building, Refresh script 3 of 3, Audit and adopt 0 of 2")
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

test('a finished piece has no card, so no lanes; one waiting on him, or one a session asks about, keeps them', async ($, on) => {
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
  expect(await cardTexts(ui, '#17 ')).toBe('')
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
  progress: { total: 0, building: 0, waiting: 0, finished: 0 },
  later: 2,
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
    'standing-6': { at: MIXED.at, standing: MIXED },
    'waiting:w': at('C:/Software Development/wabi-sabi-web'),
    'waiting:x': at('D:/elsewhere/sideline'),
  })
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
    expect(await ui.find({ type: 'Text', text: /Later:/ })).toBeDefined()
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
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-6': { at: MIXED.at, standing: allQuiet } })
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
  const { time } = sessions(on, READ_AT + 5_000)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Nothing in progress' })).toBeUndefined()
  expect((await ui.findAll({ type: 'Svg' })).filter(svg => svg.props.alt === '')).toHaveLength(1)
  await ui.unmount()
})

const ARCHITECT = { sessionId: 'a1', title: 'NP Architect · RC v0.48.0', since: '2026-12-16T09:00:00.000Z', agent: 'claude' }
const INTEGRATOR = { sessionId: 'r1', title: 'NP Integrator · v0.48.0', since: '2026-12-17T09:00:00.000Z', agent: 'claude' }

/** READING with the portal's roles, builders and jobs as given. */
function portalWith(more: Record<string, unknown>) {
  const reading = { ...READING, projects: READING.projects.map((p, at) => (at === 0 ? { ...p, ...more } : p)) }

  return { 'standing-6': { at: reading.at, standing: reading } }
}

test("a project shows its Architect's row under the release line, its acronym taken off", async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000, portalWith({ roles: { architect: ARCHITECT, release: null } }))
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

test('an Integrator row shows only while the release role is held by a session other than the Architect', async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000, portalWith({ roles: { architect: ARCHITECT, release: INTEGRATOR } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Architect · RC v0.48.0' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Integrator · v0.48.0' })).toBeDefined()
  await ui.unmount()
})

test('the Architect holding the release role itself has one row, and no Integrator row', async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000, portalWith({ roles: { architect: ARCHITECT, release: { ...ARCHITECT } } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.findAll({ type: 'Text', text: 'Architect · RC v0.48.0' })).toHaveLength(1)
  expect(await ui.find({ type: 'Text', text: /Integrator/ })).toBeUndefined()
  await ui.unmount()
})

test("with no Architect recorded the release role's holder fills the row, under its own title", async ($, on) => {
  const holder = { ...INTEGRATOR, title: 'NSB portal release v0.48.0' }
  const { time } = sessions(on, READ_AT + 5_000, portalWith({ roles: { architect: null, release: holder } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'NSB portal release v0.48.0' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Integrator/ })).toBeUndefined()
  await ui.unmount()
})

test("a role's row opens its session when its link is saved, and is words only when not", async ($, on) => {
  const now = READ_AT + 5_000
  mock.env(on, { OS: 'Windows_NT' })
  const { time, opened } = sessions(on, now, {
    ...portalWith({ roles: { architect: ARCHITECT, release: INTEGRATOR } }),
    'session:a1': { link: `claude://claude.ai/epitaxy/${HOST}`, title: null, seenAt: now - 1_000 },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'role-0-architect' })
  expect(opened).toEqual([['explorer.exe', `claude://claude.ai/epitaxy/${HOST}`]])
  // The Integrator saved no link: its row is no button.
  expect((await ui.findAll({ type: 'Button' })).some(b => b.props.key === 'role-0-integrator')).toBe(false)
  await ui.unmount()
})

test('a session saves its link under its own id as well as under its issue, and under its id alone outside an issue worktree', async ($, on) => {
  const now = READ_AT + 5_000
  mock.env(on, { CLAUDE_CODE_HOST_SESSION_ID: HOST })
  const { time, kept } = sessions(on, now, {}, 'C:/Software Development/nsb-portal')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  expect(kept(`session:${SELF}`)?.link).toBe(`claude://claude.ai/epitaxy/${HOST}`)
})

test("a role's session waiting on him puts the ● and its question under its row", async ($, on) => {
  const now = READ_AT + 5_000
  const { time } = sessions(on, now, {
    ...portalWith({ roles: { architect: ARCHITECT, release: null } }),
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

test("a running job is a line under its builder's card: ▸ the agent, the task, its start and log", async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000, portalWith({ builders: [CREW], jobs: [job('C:/logs/codex-1.log')] }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    const agent = texts.indexOf('▸ codex')
    expect(agent).toBeGreaterThan(texts.indexOf('Builder #151 · crew calendar'))
    expect(texts[agent + 1]).toMatch(/^Write the drill test · \d\d:\d\d · log$/)
    // Under the card, not in it: the card's own words do not hold it.
    const card = (await ui.findAll({ type: 'Button' })).find(b => String(b.props.label).startsWith('Builder #151 '))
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

test('a job whose branch and issue are on no card is not drawn', async ($, on) => {
  const { time } = sessions(on, READ_AT + 5_000, portalWith({ builders: [CREW], jobs: [job('C:/logs/x.log', { branch: 'feat/999-gone', issues: [999] })] }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /▸/ })).toBeUndefined()
  await ui.unmount()
})

test("a waiting session whose id is a builder's marks that builder's card, wherever its folder is", async ($, on) => {
  const now = READ_AT + 5_000
  const { time } = sessions(on, now, {
    ...portalWith({ builders: [CREW] }),
    'waiting:b151': { id: 'b151', cwd: 'C:/elsewhere/odd', title: null, waitingFor: 'answer', ask: 'Keep the old view?', seenAt: now - 1_000 },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const card = (await ui.findAll({ type: 'Button' })).find(b => String(b.props.label).startsWith('Builder #151 '))
  expect(card?.text).toMatch(/●.*Builder #151 · crew calendar.*#151.*Keep the old view\?/s)
  expect(await ui.find({ type: 'Text', text: 'Other sessions' })).toBeUndefined()
  await ui.unmount()
})

test('a release called ready whose next version is a patch does not say ready to ship on your yes: a patch ships when green', async ($, on) => {
  const ready = finishedTimber(true)
  const patch = {
    ...ready,
    projects: [ready.projects[0], { ...ready.projects[1], next: 'v0.53.1' }],
    needsYou: ready.needsYou.map(n => (n.project === 'Timber Frame Analyzer' && n.number === null ? { ...n, title: 'v0.53.1' } : n)),
  }
  const { time } = sessions(on, READ_AT + 5_000, { 'standing-6': { at: READING.at, standing: patch } })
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
      // The Integrator has no title: its session id is drawn in its place.
      roles: { architect: { sessionId: 'arch', title: dirty('Devkit Architect · RC v0.7.0') }, release: { sessionId: 'int\x07egrator', title: '' } },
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
  const { time, given } = sessions(on, READ_AT + 5_000, { 'standing-6': undefined })
  given.failure = `node:internal\n${dirty('Error: boom')}\n`
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'The projects could not be read.' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Error: boom' })).toBeDefined()
  expect((await drawn(ui)).filter(words => CONTROL.test(words))).toEqual([])
  await ui.unmount()
})
