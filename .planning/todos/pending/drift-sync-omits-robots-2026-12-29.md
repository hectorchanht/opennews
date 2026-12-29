# The sync job never commits `robots.txt`

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D8, checked at `9231583`.

## Evidence
`build.mjs:278` generates it; the `git add` list at `.github/workflows/opennews.yml:55` leaves it out. A change made during a sync would be dropped and the next push would fail as stale.

## Do
Add `robots.txt` to the list. Better: a test that every file `build()` returns is covered by it.
