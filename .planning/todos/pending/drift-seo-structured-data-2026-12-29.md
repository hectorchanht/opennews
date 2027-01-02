# No structured data, no `hreflang` for the zh view

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D14, checked at `9231583`.

## Evidence
`build.mjs:45-70` and `index.html:3-59` have no JSON-LD. The zh view is `?lang=zh`, with no alternate link.

## Do
Add `NewsArticle` JSON-LD to articles and `WebSite` to the landing, from the article store. Decide whether `?lang=zh` should be indexed before adding `hreflang`.
