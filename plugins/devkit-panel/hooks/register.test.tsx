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

test('with no reading yet the panel says it is reading', async $ => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await ui.find({ type: 'Text' }))?.text).toBe('Reading your projects…')
  await ui.unmount()
})
