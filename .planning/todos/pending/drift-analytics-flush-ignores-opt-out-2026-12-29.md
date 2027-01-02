# An open tab keeps sending after an opt-out in another tab

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D7, checked at `9231583`.

## Evidence
`flush()` (`dawn-analytics.js:114`) checks `state.enabled` only. The shared 1.5.0 has the same code. Todo test: `test/runtime.test.mjs:199`.

## Do
Fix it in `hectorchanht/dawn-analytics`, then inline that release here (see drift-analytics-module-stale). Do not patch this copy.
