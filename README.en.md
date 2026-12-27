# OpenNews

**[繁體中文](README.md) | [English](README.en.md)**

Dawn Studio founding project — Dawn's own outward channel: news by the Wikipedia
method (living articles, lead + infobox, source labels, open corrections),
carried over web, RSS, email and the installed app.

Live: https://opennews.dawnstudio.app/

Status: v1 — living article pages + RSS, Atom and JSON Feed (EN + 繁中), PWA.

## How it works
- `stories/*.json` — the article store (one file per story: lead, infobox, claims with source + label `verified` 已證實 / `reported` 報道中 / `unverified` 未能核實, dated correction log). Validated by `lib/store.mjs`.
- `tools/sync.mjs` — subscribes to DawnStudio.app's Progress Journal (the owner of release facts) and re-derives stories; an owner edit becomes a dated correction, a dropped entry is kept and marked withdrawn, product links are live-checked. Never hand-edit derived stories.
- `build.mjs` — generates `news/`, the landing's Latest list, `feed.xml` / `atom.xml` / `feed.json` (+ `zh/`), `sitemap.xml`; `site.css` and `dawn-analytics.js` are taken from the landing (single source).
- `scripts/build-icons.mjs` — draws the maskable app icon; `test/icons.test.mjs` (run by `node test.mjs`) checks the app icons: one field to the edge, mark inside the crop circle.
- `.github/workflows/opennews.yml` — tests on push; every 3 h sync → build → test → push (push to main = deploy).
Decisions: [docs/GRILL-DECISIONS-2026-12-07.md](docs/GRILL-DECISIONS-2026-12-07.md)

Checks: `node test.mjs` (fails if a claim lacks a source/label, a feed and the pages disagree, or the committed site is stale) and `node check-page.mjs` (landing i18n, Roadmap real).
