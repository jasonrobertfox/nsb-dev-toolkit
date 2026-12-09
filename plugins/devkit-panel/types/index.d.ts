export type Item = { number: number; title: string; status: string; url: string | null }

export type Progress = { total: number; back: number; waiting: number; building: number }

export type Project = {
  project: string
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

export type View = { standing: Standing | null; isReading: boolean; problem: string | null }

declare module 'claude-code' {
  interface PluginState {
    'devkit-panel': { view: Shaped<View> }
  }
}
