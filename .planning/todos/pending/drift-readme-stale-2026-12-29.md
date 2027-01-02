# README and founding doc are behind the code

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D9, checked at `9231583`.

## Evidence
`README.en.md:16-18` and `README.md:16-18`: "every 3 h" (GitHub starts about one run per 9 h), `site.css` "taken from the landing" (only the tokens are). Not mentioned: the `_routes.json` allowlist, `buttons.css`, the smoke check, the pipeline and runtime tests. `docs/GRILL-DECISIONS-2026-12-07.md:91` still waits for the build.

## Do
Correct both READMEs together. Say that a new root file must be on the allowlist or it answers 404.
