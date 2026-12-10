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
      folder: 'C:\\Software Development\\nsb-portal',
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
      folder: 'C:/Software Development/timber-frame',
      next: 'v0.53.0',
      live: null,
      items: [{ number: 12, title: 'App rename', status: 'handed-over', url: 'https://github.com/o/timber/issues/12' }],
      progress: { total: 1, back: 1, waiting: 0, building: 0 },
      later: 0,
      problems: ['could not read GitHub issues'],
    },
  ],
  needsYou: [
    { project: 'NSB portal', number: 143, title: 'Work in hand', why: 'waiting on you', url: 'https://github.com/o/portal/issues/143' },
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
      '1 of 3 back · 1 on you · 1 building',
    )
    expect((await ui.find({ type: 'Text', text: /^All 1 back/ }))?.text).toBe(
      'All 1 back: ready to ship on your yes',
    )
    expect(await ui.find({ type: 'Text', text: /Live v0\.47\.0 · 9 Dec/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Later: 3 not started/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Problem: could not read GitHub issues/ })).toBeDefined()
    // An issue's number is plain words in its card: the card is the click, and no link is drawn.
    expect(await ui.find({ type: 'Text', text: /^#143$/ })).toBeDefined()
    expect(await ui.find({ type: 'Link' })).toBeUndefined()
    // A status is an icon, not a word: only the item waiting on his look has the dot.
    expect(await ui.find({ type: 'Text', text: /^(waiting on you|in release|handed over|building)$/ })).toBeUndefined()
    expect(await ui.findAll({ type: 'Text', text: '●' })).toHaveLength(1)
    expect((await ui.find({ type: 'Text', text: '◔' }))?.props.dimColor).toBe(true)
    // No section at the top, and with no session waiting no session row.
    expect(await ui.find({ type: 'Text', text: /Needs you|Nothing is waiting/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: 'Other sessions' })).toBeUndefined()
    // Each card is one Button, labelled with its number, title and status.
    const labels = (await ui.findAll({ type: 'Button' })).map(b => String(b.props.label ?? ''))
    expect(labels.filter(label => label.startsWith('#'))).toEqual([
      '#147 Waiting sheets, in release',
      '#143 Work in hand, waiting on you',
      '#151 Crew calendar, building',
      '#12 App rename, handed over',
    ])

    // Each issue is a card (a border, but not in a terminal); a handed-over one is filled with its bar's green.
    const boxes = await ui.findAll({ type: 'Box' })
    const cards = boxes.filter(b => b.props.borderStyle === 'round')
    expect(cards).toHaveLength(surface === 'terminal' ? 0 : 4)
    const green = boxes.filter(b => b.props.backgroundColor === '#7cc7a3')
    expect(green).toHaveLength(1)
    expect(green[0]?.text).toMatch(/App rename/)
    expect((await ui.find({ type: 'Text', text: '✓' }))?.props.color).toBe('#0f3d29')
    expect((await ui.find({ type: 'Text', text: '◆' }))?.props.color).toBe('success')
    // Nothing wraps: the header, the live line, the caption and each title stay on one line, cut at the edge.
    for (const line of [/v0\.48\.0/, /^Live v0\.47\.0/, /of 3 back/, /^All 1 back/, /^Problem:/,
      'Waiting sheets', 'Work in hand', 'Crew calendar', 'App rename']) {
      expect((await ui.find({ type: 'Text', text: line }))?.props.wrap).toBe('truncate-end')
    }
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
  mock.store(on, { 'standing-2': { at: READING.at, standing: READING } })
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
  for (const [key, value] of Object.entries({ 'standing-2': { at: READING.at, standing: READING }, ...entries })) {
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

    return {
      value: { exitCode: 0, stdout: JSON.stringify(READING), stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
    }
  })

  return { time, opened, kept: (key: string) => store.get(key)?.value as Record<string, unknown> | undefined }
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
    // The project's main folder.
    'waiting:d': at(`${portal}/`, 'input needed'),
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
    expect(await ui.findAll({ type: 'Text', text: '●' })).toHaveLength(7)

    // The items asked about: their own lines, the question under them, no status word.
    expect(await ui.find({ type: 'Text', text: '#151' })).toBeDefined()
    expect(await line('Crew calendar')).toBeDefined()
    expect(await line('building')).toBeUndefined()
    // A question under a card is cut with … to the card's room: 48 columns less 8.
    expect(await line(/^Ship v0\.48\.0 now/)).toMatch(/^.{39}…$/)
    expect(await line('Does it look right?')).toBeDefined()
    // ...amber in the bar, and counted once each under waiting.
    expect(await line(/of 3 back/)).toBe('1 of 3 back · 2 on you')
    if (surface === 'terminal') expect(await line(/^[■▣□]+$/)).toBe('■▣▣')

    // Sessions of a project on no item of it, under its header.
    expect(await line('#3 stored keys take the new')).toBeDefined()
    expect(await line('Waiting on your approval')).toBeDefined()
    expect(await line('Main session')).toBeDefined()
    // ...between the header's lines and the bar's caption.
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    const where = (text: string | RegExp) => texts.findIndex(t => (typeof text === 'string' ? t === text : text.test(t)))
    expect(where('Main session')).toBeGreaterThan(where(/^Live v0\.47\.0/))
    expect(where('Main session')).toBeLessThan(where(/of 3 back/))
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
  expect((await widget.find({ type: 'Text' }))?.text).toBe('9 waiting on you')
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
    'issue:c:/software development/nsb-portal#147': { link: 'https://evil.example/147', seenAt: now - 1_000 },
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'card-0-147' })
  // An address that is not GitHub's is never opened: the card of #143 does nothing.
  await ui.press({ key: 'card-0-143' })
  expect(opened).toEqual([['explorer.exe', 'https://github.com/o/portal/issues/147']])
  await ui.unmount()
})

test("a session in an issue's worktree saves its link, and that issue's card opens the session", async ($, on) => {
  const now = READ_AT + 5_000
  mock.env(on, { OS: 'Darwin', CLAUDE_CODE_HOST_SESSION_ID: HOST })
  const { time, opened, kept } = sessions(on, now, {}, 'C:\\Software Development\\NSB-Portal\\.claude\\worktrees\\feat-151-crew-calendar')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await time.advance(200)

  expect(kept('issue:c:/software development/nsb-portal#151')?.link).toBe(`claude://claude.ai/epitaxy/${HOST}`)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'card-0-151' })
  await ui.press({ key: 'card-0-147' })
  expect(opened).toEqual([
    ['open', `claude://claude.ai/epitaxy/${HOST}`],
    ['open', 'https://github.com/o/portal/issues/147'],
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

test('with no reading yet the panel says it is reading', async $ => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await ui.find({ type: 'Text' }))?.text).toBe('Reading your projects…')
  await ui.unmount()
})
