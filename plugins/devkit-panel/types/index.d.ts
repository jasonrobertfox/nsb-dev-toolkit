export type Item = { number: number; title: string; status: string; url: string | null }

export type Progress = { total: number; back: number; waiting: number; building: number }

export type Project = {
  project: string
  /** The project's folder, to tell which project a session's folder is in; null when the reading has none. */
  folder: string | null
  next: string | null
  live: { version: string; date: string } | null
  items: Item[]
  progress: Progress
  later: number
  problems: string[]
}

export type Need = {
  project: string
  number: number | null
  title: string
  why: string
  url: string | null
}

export type Standing = { at: string; projects: Project[]; needsYou: Need[] }

/**
 * A session waiting on the person, as its record in the store says. Named
 * against the reading when drawn; its words are cut for showing.
 */
export type Waiting = { id: string; folder: string; title: string | null; waitingFor: string; ask: string | null }

export type View = {
  standing: Standing | null
  isReading: boolean
  problem: string | null
  waiting: Waiting[]
  /** Each issue's saved session link in the app, by `<project folder>#<number>`. */
  links: Record<string, string>
}

declare module 'claude-code' {
  interface PluginState {
    'devkit-panel': { view: Shaped<View> }
  }
}
