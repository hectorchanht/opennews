// Seam tests. Run: node test.mjs  (exit 0 = every channel agrees with the store)
// Fails if: a claim lacks a source or label; a feed and the pages disagree; the
// committed site is stale vs a fresh build; the changelog bridge breaks.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, mkdtempSync, cpSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { build } from './build.mjs'
import { loadStories, validate, LABELS, SITE } from './lib/store.mjs'
import { parseEntries, deriveStory, withdraw } from './lib/changelog.mjs'
import { sync } from './tools/sync.mjs'
import './test/icons.test.mjs'
import './test/pipeline.test.mjs'
import './test/runtime.test.mjs'
import './test/delivery.test.mjs'

const ROOT = dirname(fileURLToPath(import.meta.url))
const FIXTURE = readFileSync(join(ROOT, 'test/fixtures/changelog-mini.html'), 'utf8')
const tmp = () => mkdtempSync(join(tmpdir(), 'opennews-'))
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')

// Copy the repo inputs into a sandbox so negative tests can break them freely.
function sandbox() {
  const dir = tmp()
  for (const f of ['index.html', 'lib', 'stories']) cpSync(join(ROOT, f), join(dir, f), { recursive: true })
  return dir
}

// ---- channel agreement -------------------------------------------------
function readSite(dir) {
  const pages = new Map()
  for (const id of readdirSync(join(dir, 'news')).filter(f => f !== 'index.html')) {
    const h = readFileSync(join(dir, 'news', id, 'index.html'), 'utf8')
    const a = h.match(/<article data-id="([^"]+)" data-published="([^"]+)" data-updated="([^"]+)" data-status="([^"]+)">/)
    const h1 = h.match(/<h1><span data-l="en" lang="en">([^<]*)<\/span><span data-l="zh" lang="zh-Hant">([^<]*)<\/span><\/h1>/)
    const lead = h.match(/<p class="lead"><span data-l="en" lang="en">([^<]*)<\/span><span data-l="zh" lang="zh-Hant">([^<]*)<\/span><\/p>/)
    assert.ok(a && h1 && lead, `page news/${id}/ lost its article/h1/lead structure`)
    const labels = [...h.matchAll(/<li class="claim" data-label="(\w+)">/g)].map(m => m[1])
    pages.set(a[1], { published: a[2], updated: a[3], status: a[4], title: { en: unesc(h1[1]), zh: unesc(h1[2]) }, lead: { en: unesc(lead[1]), zh: unesc(lead[2]) }, labels })
  }
  return pages
}
function readFeeds(dir, l) {
  const p = l === 'zh' ? 'zh/' : ''
  const q = l === 'zh' ? '?lang=zh' : ''
  const tag = (x, t) => unesc(x.match(new RegExp(`<${t}(?: [^>]*)?>([^<]*)</${t}>`))?.[1] ?? '')
  const rss = readFileSync(join(dir, p + 'feed.xml'), 'utf8').split('<item>').slice(1).map(x => ({
    id: tag(x, 'guid').replace('opennews:', ''), title: tag(x, 'title'), link: tag(x, 'link'), date: new Date(tag(x, 'pubDate')).toISOString().slice(0, 10),
  }))
  const atom = readFileSync(join(dir, p + 'atom.xml'), 'utf8').split('<entry>').slice(1).map(x => ({
    id: tag(x, 'id').replace('urn:opennews:', ''), title: tag(x, 'title'), link: unesc(x.match(/<link rel="alternate" href="([^"]+)"/)[1]), date: tag(x, 'published').slice(0, 10), updated: tag(x, 'updated').slice(0, 10), summary: tag(x, 'summary'),
  }))
  const json = JSON.parse(readFileSync(join(dir, p + 'feed.json'), 'utf8')).items.map(i => ({
    id: i.id.replace('opennews:', ''), title: i.title, link: i.url, date: i.date_published.slice(0, 10), updated: i.date_modified.slice(0, 10), summary: i.summary, labels: i._opennews.claims.map(c => c.label),
  }))
  return { rss, atom, json, q }
}
export function assertChannelsAgree(dir) {
  const pages = readSite(dir)
  assert.ok(pages.size > 0, 'no article pages')
  for (const l of ['en', 'zh']) {
    const { rss, atom, json, q } = readFeeds(dir, l)
    for (const [name, items] of Object.entries({ rss, atom, json })) {
      assert.deepEqual(items.map(i => i.id).sort(), [...pages.keys()].sort(), `${l} ${name} lists different stories than the pages`)
      for (const it of items) {
        const pg = pages.get(it.id)
        assert.equal(it.title, pg.title[l], `${l} ${name} title differs from page for ${it.id}`)
        assert.equal(it.link, `${SITE}/news/${it.id}/${q}`, `${l} ${name} link for ${it.id} is not its page`)
        assert.equal(it.date, pg.published, `${l} ${name} date differs from page for ${it.id}`)
        if (it.updated) assert.equal(it.updated, pg.updated, `${l} ${name} updated differs from page for ${it.id}`)
        if (it.summary !== undefined) assert.equal(it.summary, pg.lead[l], `${l} ${name} summary differs from page lead for ${it.id}`)
        if (it.labels) assert.deepEqual(it.labels, pg.labels, `${l} ${name} claim labels differ from page for ${it.id}`)
      }
    }
  }
  const landing = readFileSync(join(dir, 'index.html'), 'utf8')
  for (const m of landing.matchAll(/href="\/news\/([^/"]+)\/"/g)) assert.ok(pages.has(m[1]), `landing links a story with no page: ${m[1]}`)
  return pages.size
}

test('every story in the store validates: each claim has a source and a label', () => {
  const stories = loadStories(join(ROOT, 'stories'))
  assert.ok(stories.length >= 1)
  for (const s of stories) for (const c of s.claims) {
    assert.match(c.source.url, /^https:\/\//, `${s.id}: claim without source`)
    assert.ok(Object.hasOwn(LABELS, c.label), `${s.id}: claim without a known label`)
  }
})

test('the committed site equals a fresh build (no stale pages or feeds)', () => {
  const { files } = build({ root: ROOT, out: tmp() })
  for (const [rel, body] of files) {
    assert.ok(existsSync(join(ROOT, rel)), `${rel} missing — run node build.mjs`)
    assert.equal(readFileSync(join(ROOT, rel), 'utf8'), body, `${rel} is stale — run node build.mjs`)
  }
  const committed = readdirSync(join(ROOT, 'news')).filter(f => f !== 'index.html')
  const built = [...files.keys()].filter(f => /^news\/[^/]+\/index\.html$/.test(f)).map(f => f.split('/')[1])
  assert.deepEqual(committed.sort(), built.sort(), 'news/ holds a page for a story not in the store')
})

test('committed feeds and pages agree in both languages', () => {
  assert.ok(assertChannelsAgree(ROOT) >= 1)
})

test('FAILS when a claim loses its source or its label', () => {
  const dir = sandbox()
  const f = readdirSync(join(dir, 'stories'))[0]
  const s = JSON.parse(readFileSync(join(dir, 'stories', f), 'utf8'))
  const noLabel = structuredClone(s); delete noLabel.claims[0].label
  writeFileSync(join(dir, 'stories', f), JSON.stringify(noLabel))
  assert.throws(() => build({ root: dir, out: tmp() }), /label must be one of/)
  const noSource = structuredClone(s); noSource.claims[0].source = { publisher: 'x' }
  writeFileSync(join(dir, 'stories', f), JSON.stringify(noSource))
  assert.throws(() => build({ root: dir, out: tmp() }), /no https source url/)
  const badLabel = structuredClone(s); badLabel.claims[0].label = 'probably'
  assert.ok(validate(badLabel).some(e => /label must be one of/.test(e)))
  rmSync(dir, { recursive: true })
})

test('FAILS when a feed and the pages disagree', () => {
  const dir = sandbox(); build({ root: dir, out: dir })
  assertChannelsAgree(dir)
  const feed = join(dir, 'atom.xml')
  const orig = readFileSync(feed, 'utf8')
  writeFileSync(feed, orig.replace(/<title>([^<]+)<\/title>\n<link rel="alternate"/, '<title>$1 (edited)</title>\n<link rel="alternate"'))
  assert.throws(() => assertChannelsAgree(dir), /atom title differs/)
  writeFileSync(feed, orig)
  const zhJson = join(dir, 'zh/feed.json'); const j = JSON.parse(readFileSync(zhJson, 'utf8')); j.items.pop()
  writeFileSync(zhJson, JSON.stringify(j))
  assert.throws(() => assertChannelsAgree(dir), /zh json lists different stories/)
  rmSync(dir, { recursive: true })
})

test('changelog bridge: parse, derive, re-derive with a correction, withdraw', async () => {
  const entries = parseEntries(FIXTURE)
  assert.equal(entries.length, 2)
  assert.throws(() => parseEntries('<html>no entries</html>'), /seam broken/)
  assert.throws(() => parseEntries(FIXTURE.replace('"xZh": "Alpha 已向所有人開放，免費。",', '')), /lacks xZh/)

  const dir = tmp()
  const check = async url => ({ ok: !url.includes('beta'), at: '2026-12-01' })
  let log = await sync({ storiesDir: dir, html: FIXTURE, today: '2026-12-01', check })
  assert.deepEqual(log, ['new 2026-11-30-alpha', 'new 2026-11-29-beta'])
  let [alpha, beta] = loadStories(dir)
  assert.equal(alpha.claims[0].label, 'verified'); assert.equal(alpha.claims[1].label, 'verified')
  assert.equal(beta.claims[1].label, 'unverified', 'a dead product link is labelled 未能核實')
  assert.equal(beta.title.en, 'Beta & <friends> land')
  assert.equal(alpha.corrections.length, 0)

  // same source again: nothing changes (idempotent sync)
  assert.deepEqual(await sync({ storiesDir: dir, html: FIXTURE, today: '2026-12-02', check }), [])

  // owner edits an entry → re-derived, dated correction, updated bumped
  const edited = FIXTURE.replace('It costs nothing.', 'It costs nothing, forever.')
  log = await sync({ storiesDir: dir, html: edited, today: '2026-12-03', check })
  alpha = loadStories(dir).find(s => s.id === '2026-11-30-alpha')
  assert.match(alpha.claims[0].text.en, /forever/)
  assert.equal(alpha.updated, '2026-12-03')
  assert.equal(alpha.corrections.at(-1).date, '2026-12-03')
  assert.match(alpha.corrections.at(-1).note.en, /changed \(xEn\)/)

  // owner drops an entry → kept, withdrawn, logged
  const dropped = edited.replace(/ \{\n  "d": "2026-11-29"[\s\S]*?\n \}\n/, '').replace(/\},\n\];/, '}\n];')
  log = await sync({ storiesDir: dir, html: dropped, today: '2026-12-04', check })
  assert.deepEqual(log, ['withdrawn 2026-11-29-beta'])
  beta = loadStories(dir).find(s => s.id === '2026-11-29-beta')
  assert.equal(beta.status, 'withdrawn'); assert.match(beta.corrections.at(-1).note.en, /withdrawn/)
  assert.equal(withdraw(beta, '2026-12-05'), beta, 'withdrawing twice changes nothing')

  // link flips dead → correction logged
  const s2 = deriveStory(entries[0], alpha, { today: '2026-12-06', check: { ok: false, at: '2026-12-06' } })
  assert.equal(s2.claims[1].label, 'unverified'); assert.match(s2.corrections.at(-1).note.en, /stopped answering/)
  rmSync(dir, { recursive: true })
})

test('shared layer comes from the landing, not a private copy', () => {
  const landing = readFileSync(join(ROOT, 'index.html'), 'utf8')
  const tokens = landing.match(/:root\{[^}]*\}[\s\S]*?\[data-theme="light"\]\{[^}]*\}/)[0]
  assert.ok(readFileSync(join(ROOT, 'site.css'), 'utf8').startsWith(tokens), 'site.css tokens (dark + light) drifted from the landing')
  const theme = landing.match(/<script data-dawn-theme=[^>]*>[\s\S]*?<\/script>/)[0]
  assert.ok(readFileSync(join(ROOT, 'news/index.html'), 'utf8').includes(theme), 'the news pages lost the theme script of the landing')
  const da = readFileSync(join(ROOT, 'dawn-analytics.js'), 'utf8')
  assert.ok(landing.includes(da), 'dawn-analytics.js drifted from the landing module')
  assert.match(da, /game: 'opennews'/)
  const m = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'))
  assert.equal(m.start_url, '/'); assert.ok(m.icons.length >= 1)
})

test('buttons have one source: every page links /buttons.css and paints none itself (conv-676)', () => {
  assert.match(readFileSync(join(ROOT, 'buttons.css'), 'utf8'), /\.lang-switch button\{/, 'buttons.css lost the button look')
  for (const f of ['index.html', 'news/index.html']) {
    const html = readFileSync(join(ROOT, f), 'utf8')
    assert.match(html, /<link rel="stylesheet" href="\/buttons\.css">/, `${f} does not link the button source`)
    assert.doesNotMatch(html, /\bbutton\{/, `${f} paints its own buttons`)
  }
  assert.doesNotMatch(readFileSync(join(ROOT, 'site.css'), 'utf8'), /\bbutton\{/, 'site.css paints its own buttons')
})

test('every generated page carries the shared Dawn chrome regions of the landing, byte-identical', () => {
  const landing = readFileSync(join(ROOT, 'index.html'), 'utf8')
  const pages = ['news/index.html', ...readdirSync(join(ROOT, 'news')).filter(f => f !== 'index.html').map(id => `news/${id}/index.html`)]
  for (const n of ['style', 'header', 'footer']) {
    const re = new RegExp(`<!--dawn-chrome:${n}-->[\\s\\S]*?<!--/dawn-chrome:${n}-->`)
    const want = landing.match(re)?.[0]
    assert.ok(want && want.includes(`data-dawn-chrome="${n}"`), `landing lost its ${n} region`)
    for (const p of pages) assert.equal(readFileSync(join(ROOT, p), 'utf8').match(re)?.[0], want, `${p}: ${n} region differs from the landing`)
  }
  for (const p of pages) assert.doesNotMatch(readFileSync(join(ROOT, p), 'utf8').replace(/<!--dawn-chrome:(\w+)-->[\s\S]*?<!--\/dawn-chrome:\1-->/g, ''), /<(header|footer)\b/, `${p}: hand-rolled chrome`)
})

test('FAILS when the landing loses a chrome region (no silent chrome-less pages)', () => {
  const dir = sandbox()
  const p = join(dir, 'index.html')
  writeFileSync(p, readFileSync(p, 'utf8').replace(/<!--dawn-chrome:footer-->[\s\S]*?<!--\/dawn-chrome:footer-->/, ''))
  assert.throws(() => build({ root: dir, out: dir }), /dawn-chrome:footer region/)
  rmSync(dir, { recursive: true })
})
