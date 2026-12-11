#!/usr/bin/env node
// Empty on purpose. Until 0.8.0 this was the toolkit-update notice, run on
// every message to tell a session the toolkit had changed under it; now a
// session finishes on the rules it started with, and hooks.json no longer
// names it. A session started before 0.8.0 still runs it on each message, from
// the hooks it loaded at its start: this file stays so those get no error, and
// can go once no such session runs.
