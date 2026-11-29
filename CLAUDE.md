# CLAUDE.md

All agent instructions for this repository live in [`AGENTS.md`](AGENTS.md). Read it first and follow it.

Quick reminders:
- Units are millimetres internally, Z-up (ADR-0003).
- Domain packages are pure TS: no React, DOM, three.js, or Tauri imports.
- Every document mutation goes through the command bus.
- Update `docs/plan/STATUS.md` when you complete a task.
