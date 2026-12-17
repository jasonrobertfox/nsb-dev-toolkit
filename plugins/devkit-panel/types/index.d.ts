export type Item = { number: number; title: string; status: string; url: string | null }

/** The pieces still out (total), each building or waiting on his look, and how many are finished. */
export type Progress = { total: number; building: number; waiting: number; finished: number }

/** A session on the toolkit's board working on more than one of a project's items, its lead issue first. */
export type Batch = { title: string; issues: number[] }

/** Where one task of a plan stands: its tests passed, it is begun, or not yet. */
export type TaskState = 'done' | 'started' | 'todo'

/** One stream of a plan's tasks, named by the plan (null for its unnamed lane), its tasks in plan order. */
export type Lane = { name: string | null; tasks: TaskState[] }

/** The plan a session building a project's pieces works from: its open issues and its lanes. */
export type Plan = { issues: number[]; lanes: Lane[] }

/** A session holding a role, as the project's role record names it. */
export type Holder = { sessionId: string; title: string }

/** A project's Architect and the holder of its release role (the Integrator, or the old release manager). */
export type Roles = { architect: Holder | null; release: Holder | null }

/** A session on the toolkit's board building a piece: its branch, its title, its id when known, and its issues, lead first. */
export type Builder = { branch: string; title: string; sessionId: string | null; issues: number[] }

/** Work a builder handed to another agent, such as Codex, still running. Its log is an absolute path, or null. */
export type Job = { branch: string; issues: number[]; agent: string; task: string; since: string; log: string | null }

export type Project = {
  project: string
  /** The project's folder, to tell which project a session's folder is in; null when the reading has none. */
  folder: string | null
  next: string | null
  live: { version: string; date: string } | null
  /** Its pieces still out: building, or waiting on his look. A finished piece is only counted. */
  items: Item[]
  progress: Progress
  /** Its open issues labelled finished on GitHub; null when the reading names no repo. */
  finishedAt: string | null
  later: number
  problems: string[]
  /** The sessions working on several of its items, each drawn as one bubble. */
  batches: Batch[]
  /** The plans of its pieces being built, each drawn as a bar for each lane under its card. */
  plans: Plan[]
  /** Its Architect and its release role's holder; both null in a reading that names none. */
  roles: Roles
  /** The sessions on its board that hold an issue still out. */
  builders: Builder[]
  /** The jobs running for its pieces. */
  jobs: Job[]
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

/** A session's link in the app, saved for an issue it works on, with the session's title when it had one. */
export type SavedLink = { link: string; title: string | null }

export type View = {
  standing: Standing | null
  isReading: boolean
  problem: string | null
  waiting: Waiting[]
  /** Each issue's saved session link in the app, by `<project folder>#<number>`. */
  links: Record<string, SavedLink>
}

declare module 'claude-code' {
  interface PluginState {
    'devkit-panel': { view: Shaped<View> }
  }
}
