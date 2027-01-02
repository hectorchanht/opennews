# The inlined analytics module is 1.1.0; the shared one is 1.5.0

Severity: high. Source: `.planning/audits/drift-2026-12-29.md` D1, checked at `9231583`.

## Evidence
`index.html:224` says `$lib_version: 1.1.0`. `node <dawn-analytics>/scripts/check-inline.mjs index.html` exits 1. The copy lacks the `$ip` / `$geoip_disable` / `$process_person_profile` guardrails and never sends `session_end` (`index.html:301-309`).

## Do
Inline `browser/dawn-analytics.js` from `hectorchanht/dawn-analytics` byte for byte in `index.html`, keep the OpenNews init block, run `node build.mjs`. Add `check-inline.mjs` to CI so the next release is noticed. Drop the `todo` at `test/runtime.test.mjs:174`.
