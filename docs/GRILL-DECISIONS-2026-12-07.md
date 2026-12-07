# OpenNews — founding grill, decided from canon (2026-12-07)

Why this file exists: the 2026-11-19 founding order left five questions open
(content scope, channel order, email list ownership, Hector's byline,
monetisation boundary) and gated the build on them. On 2026-12-07 the board's
janitor ruled that a question with no recommendation is malformed and must be
decided from canon and the standing rules. These are those decisions. Each one
names the canon fact it rests on, so Hector can overturn any single line
without reopening the rest.

Sources (canon, all dated): founding order 2026-11-19 (board todo `opennews`);
OpenNews seed + 江湖 frame + Wikinews lessons 2026-11-21
(`Dawn Knowledge Base/workspace-root/opennews-idea-2026-11-21.md`); Dawn
Platform Sync doctrine 2026-11-19; Data Promise; Benchmark Doctrine 2026-11-21;
build-in-public order 2026-11-24.

## Decisions

### 1. Content scope at launch — Dawn's own news first, general news by desk later
- **v1 publishes only news Dawn is the primary source for:** releases,
  changelog entries, Dawn writing, announcements — plus the Dawn 日報 as
  dogfood № 1.
- **General-world news opens later, one desk at a time,** each desk only once
  it can meet the two-independent-sources rule for its focal events.
- v1 is aggregation-with-verification for anything not Dawn-sourced, labelled
  as such; no original reporting desk in v1.
- **Why:** the founding order names "releases, writing, announcements, and news
  worth passing on"; Wikinews died on the cost of verifying original reporting
  with too few hands. Dawn-sourced items are verifiable by construction, so the
  verification layer can be proven before it carries world news.

### 2. Channel order — web → RSS/Atom → email → installed app (PWA)
1. **Web:** living article pages (lead, infobox, labels, correction history)
   at opennews.dawnstudio.app.
2. **RSS + Atom + JSON Feed,** generated from the same article store on every
   publish. Zero cost, no gatekeeper, the reader owns the subscription.
3. **Email digest** (see 3).
4. **App = the PWA install** of the same site. No app-store build in v1.
- **Why:** "distribution Dawn OWNS — not rented algorithms, not app-store
  gatekeepers"; PWA-first per the founding order. Each step reuses the step
  before it (one source, every channel derived), which is the Platform Sync
  rule "published once, every channel updated, no stale state".

### 3. Email — Dawn owns the list; the sender is a swappable pipe
- The subscriber list lives in Dawn's shared infra under the one Dawn account
  (dawn-auth), never inside a mail vendor. Double opt-in, one-click
  unsubscribe, exportable, never sold or shared (Data Promise).
- The sending provider is a replaceable pipe chosen at build time. If no free
  tier fits the volume, the build stops and asks — spending money is Hector's
  call, never an agent's.
- Mail is sent as **OpenNews · Dawn Studio**, never as Hector personally.

### 4. Byline — the institution by default; Hector only on his own words
- Reports carry the byline **OpenNews · Dawn Studio** and an AI-assistance
  note; every report links its sources and correction history.
- **Hector's name appears only on pieces he wrote or approved, one by one,**
  and those sit in a labelled Founder / Opinion section (opinion is quarantined
  from the report by the founding method).
- **Why:** DawnStudio.app is where the world follows Hector the creator;
  OpenNews carries that following outward. Publishing under his name without
  his word would be speaking for him.

### 5. Monetisation boundary — the facts are free, forever
- No ads, no paywall, no tracking beyond the shared anonymous Dawn Analytics
  module (no cookies, no profiles, opt-out honoured).
- Subscription data is never sold. Facts, articles, feeds and the digest are
  never metered.
- Credits may only meter optional extras (for example on-demand deep
  translation or a personalised briefing), never access to the record.
- **Why:** "free forever, credits meter the extras, never the facts" (seed
  2026-11-21); Data Promise; the motive gate of the Benchmark Doctrine.

### 6. Also settled (raised by the 2026-11-21 seed)
- **Languages:** English + 繁體中文 at launch (fleet standard); more languages
  per desk later.
- **Global News Shorts:** one canon, two surfaces. Global News Shorts becomes a
  reader of the OpenNews article store, never a second copy of the facts.

## Platform Sync check (doctrine 2026-11-19)
1. **Shared layer:** one Dawn account (dawn-auth), the fleet landing design,
   the shared Dawn Analytics module. Passes.
2. **One owner per fact:** release facts are owned by DawnStudio.app's
   changelog; OpenNews subscribes to it and never copies it by hand. The
   article store owns every story; all channels derive from it. Passes by design;
   to verify at build time.
3. **Named bridges:** DawnStudio.app (changelog/blog → OpenNews), Dawn 日報
   (dogfood № 1), Global News Shorts (video surface of the same canon),
   OpenForum (where readers discuss), media products (OpenMusic, OpenMovies,
   OpenTube, OpenRadio) as sources of release news.
4. **Rebuildable by a stranger:** static site + feeds generated from an article
   store in this repo; nothing secret. Passes once the build lands.

## What this unblocks
The build of v1 (web article pages + feeds over Dawn-sourced news), tracked as
the board todo `opennews-build-v1`. Email waits for v1 web + feeds to be live,
and for a provider that fits a free tier.
