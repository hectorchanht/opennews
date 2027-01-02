# Sync commits deploy without the smoke and publish checks

Severity: medium. Source: `.planning/audits/drift-2026-12-29.md` D3, checked at `9231583`.

## Evidence
`.github/workflows/opennews.yml:57` pushes with the default Actions token, which starts no other workflow. Sync commit `041d999` has only a Cloudflare Pages check. `.smoke/RESULTS.md:38` says every push to main is checked.

## Do
After the push in the sync job, start `smoke.yml` and the live publish check (`workflow_dispatch` works with the default token given `actions: write`; `dawn-publish.yml` needs that trigger, and its live step only runs on `push` today).
