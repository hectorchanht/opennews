# A moved product link logs an outage that never happened

Severity: medium. Source: `.planning/audits/drift-2026-12-29.md` D4, checked at `9231583`.

## Evidence
`lib/changelog.mjs:81-95`. When the URL changes and both pages answer, the public log says the page "answers again". With `--no-check` the claim still names the old address. Todo tests: `test/pipeline.test.mjs:122`, `:127`.

## Do
Treat a changed `source.url` as a new link claim: no "answers again" / "stopped answering" note, and no reuse of the old claim. Drop both `todo` marks.
