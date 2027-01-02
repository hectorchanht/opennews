# The landing repeats rules from `lib/site.css`

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D12, checked at `9231583`.

## Evidence
`index.html:36-37`, `:49-56` and `lib/site.css:4-8`, `:35-40`. `.list .t` (1.1rem / 1.12rem) and `.feeds` (muted colour or not) already differ.

## Do
Move the shared rules into one stylesheet that both page kinds link, as `buttons.css` does. Add it to `_routes.json`.
