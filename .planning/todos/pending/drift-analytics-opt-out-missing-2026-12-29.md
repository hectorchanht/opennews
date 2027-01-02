# No page has an analytics opt-out control

Severity: medium. Source: `.planning/audits/drift-2026-12-29.md` D2, checked at `9231583`.

## Evidence
`index.html:138` promises "opt-out in footer/settings" and `docs/GRILL-DECISIONS-2026-12-07.md:65` "opt-out honoured", but nothing calls `DA.setOptOut`. The control on dawnstudio.app/privacy cannot reach this origin's localStorage.

## Do
Add a footer control that calls `DA.setOptOut(true/false)` and shows its state, in EN and zh. Check first whether the shared Dawn chrome or dawn-analytics already offers one.
