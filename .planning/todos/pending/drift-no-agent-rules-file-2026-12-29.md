# No CLAUDE.md or AGENTS.md

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D10, checked at `9231583`.

## Evidence
The rules sit in comments: `lib/store.mjs:1-4`, `build.mjs:78-80`, `functions/_middleware.js:1-4`.

## Do
Add a short `CLAUDE.md` following `~/.claude/claude-md-standard.md`: never hand-edit derived stories, the landing owns tokens and chrome, a push to main deploys, new root files need the allowlist, run `node build.mjs && node test.mjs`.
