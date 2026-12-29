# A `$` sequence in a headline corrupts the landing

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D5, checked at `9231583`.

## Evidence
`build.mjs:260` passes story text as the replacement string, so `$&` is expanded. Same pattern at `:265`. Todo test: `test/pipeline.test.mjs:213`.

## Do
Use a function: `landing.replace(LATEST_RE, () => latestBlock(stories))`, and the same at `:265`. Drop the `todo`.
