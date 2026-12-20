/**
 * An open issue at the roadmap's status: `waiting on you`, `building`, `stale`,
 * `merged` or `not started`. Its pull request, where one
 * waits on his "merge it", with its address on GitHub.
 */
export type Item = {
  number: number
  title: string
  status: string
  url: string | null
  /** Its pull request waiting on his "merge it": whether it is a draft, and its checks in a word, null for none. */
  pullRequest: { number: number; url: string; draft: boolean; checks: string | null } | null
  /** On a piece's lead issue while it is built: its commits past develop, the last one's time and subject, its plan ticked of total. */
  work: Work | null
  /** The session holding it on the board, by id: a click on a pull request waiting on his merge opens it, where its "Merge it" button is. */
  session: string | null
}

export type Work = { commits: number; at: string | null; subject: string | null; plan: { done: number; total: number } | null }

/** The pieces still out (total): building, waiting on his look or stale; and how many are merged. */
export type Progress = { total: number; building: number; waiting: number; stale: number; merged: number }

/** Where one task of a plan stands: its tests passed, it is begun, or not yet. */
export type TaskState = 'done' | 'started' | 'todo'

/** One stream of a plan's tasks, named by the plan (null for its unnamed lane), its tasks in plan order. */
export type Lane = { name: string | null; tasks: TaskState[] }

/** The plan a session building a project's pieces works from: its open issues and its lanes. */
export type Plan = { issues: number[]; lanes: Lane[] }

/** The project's Architect, as its record names it. */
export type Holder = { sessionId: string; title: string }

/** A session on the toolkit's board building a piece: its branch, its id when known, and its issues still out, lead first. */
export type Builder = { branch: string; sessionId: string | null; issues: number[] }

/** Work a builder handed to another agent, such as Codex, still running. Its log is an absolute path, or null. */
export type Job = { branch: string; issues: number[]; agent: string; task: string; since: string; log: string | null }

export type Project = {
  project: string
  /** Its GitHub repository, `owner/name`, to tell which project a session's repository is; null when the reading names none. */
  repo: string | null
  /** The project's folder, to tell which project a session's folder is in; null when the reading has none. */
  folder: string | null
  next: string | null
  live: { version: string; date: string } | null
  /** Every open issue, one line each, in the order of their statuses. */
  items: Item[]
  progress: Progress
  /** Its open issues labelled finished (merged, shipping next) on GitHub; null when the reading names no repo. */
  mergedList: string | null
  /** The pieces merged outside their session whose after-steps (finish.mjs --after-merge) may not have run yet. */
  afterMerge: { branch: string; pullRequest: number }[]
  problems: string[]
  /** The plans of its pieces being built, each drawn as a bar for each lane under its card. */
  plans: Plan[]
  /** Its Architect; null in a reading that names none. */
  architect: Holder | null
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
export type Waiting = {
  id: string
  folder: string
  /** The GitHub repository, `owner/name`, its folder is a clone of; null for none, or a record from before it was kept. */
  repo: string | null
  title: string | null
  waitingFor: string
  ask: string | null
}

/** A session's link in the app, saved under its own id, with the session's title when it had one. */
export type SavedLink = { link: string; title: string | null }

export type View = {
  standing: Standing | null
  isReading: boolean
  problem: string | null
  waiting: Waiting[]
  /** Each session's saved link in the app, by `session:<id>`. */
  links: Record<string, SavedLink>
  /** The last lines saying what the after-steps of a merge did. */
  afterMerge: string[]
}

declare module 'claude-code' {
  interface PluginState {
    'devkit-panel': { view: Shaped<View> }
  }
}
