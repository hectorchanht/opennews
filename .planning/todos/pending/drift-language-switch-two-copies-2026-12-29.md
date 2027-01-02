# Two language switches that disagree on a first visit

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D6, checked at `9231583`.

## Evidence
`site.js:10` uses `navigator.language`; `index.html:135` does not, so a Chinese browser gets zh articles and an English landing. Todo test: `test/runtime.test.mjs:131`.

## Do
Keep one switch: let the landing use `site.js` for language choice and storage, plus its I18N fill. Drop the `todo`.
