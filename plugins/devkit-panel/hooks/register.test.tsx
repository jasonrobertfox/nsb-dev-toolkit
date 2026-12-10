import type { On } from 'claude-code'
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
      next: 'v0.48.0',
      live: { version: 'v0.47.0', date: '2026-12-09' },
      items: [
        { number: 147, title: 'Waiting sheets', status: 'in-release', url: 'https://github.com/o/portal/issues/147' },
        { number: 143, title: 'Work in hand', status: 'to-look', url: 'https://evil.example/143' },
        { number: 151, title: 'Crew calendar', status: 'building', url: 'https://github.com/o/portal/issues/151' },
      ],
      progress: { total: 3, back: 1, waiting: 1, building: 1 },
      later: 3,
      problems: [],
    },
    {
      project: 'Timber Frame Analyzer',
      next: 'v0.53.0',
      live: null,
      items: [{ number: 12, title: 'App rename', status: 'handed-over', url: 'https://github.com/o/timber/issues/12' }],
      progress: { total: 1, back: 1, waiting: 0, building: 0 },
      later: 0,
      problems: ['could not read GitHub issues'],
    },
  ],
  needsYou: [
    { project: 'NSB portal', number: 143, title: 'Work in hand', why: 'waiting on your look', url: 'https://github.com/o/portal/issues/143' },
    { project: 'Timber Frame Analyzer', number: null, title: 'v0.53.0', why: 'everything is back: ready to ship on your yes', url: null },
  ],
}

test('the panel shows each next release, its progress and what needs you', async ($, on) => {
  // Nothing sits beneath the plugin: each hook here stands for the engine.
  let runs = 0
  on('command.register', () => ({ value: { command: 'standing' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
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
    expect((await ui.find({ type: 'Text', text: /of 3 back/ }))?.text).toBe(
      '1 of 3 back · 1 waiting on your look · 1 building',
    )
    expect((await ui.find({ type: 'Text', text: /^All 1 back/ }))?.text).toBe(
      'All 1 back: ready to ship on your yes',
    )
    expect(await ui.find({ type: 'Text', text: /Live v0\.47\.0, shipped 9 Dec/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Later: 3 not started/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Problem: could not read GitHub issues/ })).toBeDefined()
    // An address that is not GitHub's is shown as words, never as a link.
    expect(await ui.find({ type: 'Text', text: /^#143$/ })).toBeDefined()
    await ui.unmount()
  }
  expect(runs).toBeGreaterThan(0)
})

const READ_AT = Date.parse(READING.at)

/** The engine beneath the plugin, with READING kept in the store; counts the readings. */
function engine(on: On, now: number) {
  const seen = { runs: 0 }
  on('command.register', () => ({ value: { command: 'standing' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  const time = mock.clock(on, { now })
  mock.store(on, { standing: { at: READING.at, standing: READING } })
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
function sessions(on: On, now: number, entries: Record<string, unknown> = {}) {
  const store = new Map<string, { value: unknown; version: number }>()
  for (const [key, value] of Object.entries({ standing: { at: READING.at, standing: READING }, ...entries })) {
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
  on('command.register', () => ({ value: { command: 'standing' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('classic.UserPromptSubmit', () => ({}))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('tool.call', () => ({ result: 'ok' }))
  on('session.id', () => ({ value: SELF }))
  on('session.root', () => ({ value: 'C:/Software Development/nsb-portal/.claude/worktrees/crew-calendar' }))
  const time = mock.clock(on, { now })
  on('fs.stat', () => ({ value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false } }))
  on('process.run', () => ({
    value: { exitCode: 0, stdout: JSON.stringify(READING), stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))

  return { time, kept: (key: string) => store.get(key)?.value as Record<string, unknown> | undefined }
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

test("every waiting session is drawn under Needs you, this one too; a stale one is not", async ($, on) => {
  const now = READ_AT + 5_000
  const { time, kept } = sessions(on, now, {
    'waiting:other': {
      id: 'other',
      cwd: 'C:\\Software Development\\nsb-portal\\.claude\\worktrees\\work-in-hand',
      title: null,
      waitingFor: 'answer',
      ask: `Ship v0.48.0 now, or wait for #151? ${'y'.repeat(200)}`,
      seenAt: now - 30_000,
    },
    'waiting:titled': {
      id: 'titled',
      cwd: 'C:/Software Development/timber-frame',
      title: `Rename the app ${'x'.repeat(200)}`,
      waitingFor: 'something new',
      seenAt: now - 1_000,
    },
    'waiting:gone': { id: 'gone', cwd: 'C:/x/old-one', title: null, waitingFor: 'input needed', seenAt: now - 121_000 },
    [`waiting:${SELF}`]: { id: SELF, cwd: 'C:/x/me-myself', title: null, waitingFor: 'permission prompt', seenAt: now },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: 'work-in-hand' })).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /waiting on your answer/ }))?.text).toBe(
      'nsb-portal · waiting on your answer',
    )
    // The question itself, cut short, as a third line.
    const asked = await ui.find({ type: 'Text', text: /^Ship v0\.48\.0 now/ })
    expect(asked?.text.length).toBe(80)
    expect(await ui.find({ type: 'Link', text: /Ship/ })).toBeUndefined()
    const titled = await ui.find({ type: 'Text', text: /^Rename the app/ })
    expect(titled?.text.length).toBe(80)
    expect((await ui.find({ type: 'Text', text: /timber-frame ·/ }))?.text).toBe('timber-frame · waiting on you')
    expect(await ui.find({ type: 'Text', text: /old-one/ })).toBeUndefined()
    // This session's own record is listed like any other: every panel shows the same.
    expect(await ui.find({ type: 'Text', text: 'me-myself' })).toBeDefined()
    // Words from another session are never a link.
    expect(await ui.find({ type: 'Link', text: /Rename|work-in-hand/ })).toBeUndefined()
    await ui.unmount()
  }
  // The stale record is removed; the others stay.
  expect(kept('waiting:gone')).toBeUndefined()
  expect(kept('waiting:other')).toBeDefined()

  const widget = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, placement: 'widget' } })
  // Two issues from the reading and three waiting sessions.
  expect((await widget.find({ type: 'Text' }))?.text).toBe('5 waiting on you')
  await widget.unmount()
})

test('with no reading yet the panel says it is reading', async $ => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await ui.find({ type: 'Text' }))?.text).toBe('Reading your projects…')
  await ui.unmount()
})
