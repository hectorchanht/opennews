// The unattended path: every 3 h CI runs sync → build → push, and a push is a deploy. Run by node test.mjs,
// or alone: node --test test/pipeline.test.mjs. The CLIs run in a temp copy with fetch stubbed: no network,
// and the repo's own stories/ is never written.
// `todo` tests are known product bugs: they are reported on every run without failing it. When the bug is
// fixed, drop the todo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync, cpSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { build } from '../build.mjs'
import { validate, loadStories, saveStory } from '../lib/store.mjs'
import { parseEntries, deriveStory, withdraw } from '../lib/changelog.mjs'
import { sync } from '../tools/sync.mjs'
import { siteCopy } from './site-copy.mjs'
import { tmp } from './tmp.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FIXTURE = readFileSync(join(ROOT, 'test/fixtures/changelog-mini.html'), 'utf8')
const [ALPHA] = parseEntries(FIXTURE)

const story = () => deriveStory(ALPHA, undefined, { today: '2026-12-01', check: { ok: true, at: '2026-12-01' } })

// A temp copy of the tools with an empty store. `routes` is the body of a stub (url, method) => [status, body];
// a throw is a network failure. Each request is logged to stderr as "REQ <method> <url>".
function cliBox(routes) {
  const dir = tmp()
  for (const f of ['lib', 'tools', 'scripts']) cpSync(join(ROOT, f), join(dir, f), { recursive: true })
  mkdirSync(join(dir, 'stories'))
  writeFileSync(join(dir, 'journal.html'), FIXTURE)
  writeFileSync(join(dir, 'net.mjs'), `const FIXTURE = ${JSON.stringify(FIXTURE)}
globalThis.fetch = async (u, { method = 'GET' } = {}) => {
  const url = String(u); console.error('REQ ' + method + ' ' + url)
  const [status, body] = (() => { ${routes} })()
  return new Response(method === 'HEAD' ? null : body, { status })
}`)
  return {
    dir,
    run(script, ...args) {
      const r = spawnSync(process.execPath, ['--import', join(dir, 'net.mjs'), join(dir, script), ...args], { cwd: dir, encoding: 'utf8' })
      return { ...r, reqs: [...r.stderr.matchAll(/^REQ (.*)$/gm)].map(m => m[1]) }
    },
    stories: () => loadStories(join(dir, 'stories')),
  }
}

// ---- sync CLI ----------------------------------------------------------
test('sync CLI: an unreachable journal exits 1 and writes nothing', () => {
  const box = cliBox(`if (url.includes('raw.githubusercontent')) throw new Error('offline'); return [503, 'down']`)
  const r = box.run('tools/sync.mjs')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /sync FAIL: Progress Journal unreachable/)
  assert.match(r.stderr, /HTTP 503/); assert.match(r.stderr, /offline/)
  assert.equal(readdirSync(join(box.dir, 'stories')).length, 0)
})

test('sync CLI: a page without ENTRIES exits 1 and withdraws nothing', () => {
  const box = cliBox(`return [200, '<html>redesigned</html>']`)
  saveStory(join(box.dir, 'stories'), story())
  const r = box.run('tools/sync.mjs')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /seam broken/)
  assert.equal(box.stories()[0].status, 'live')
})

test('sync CLI: falls back to the second source; a page that refuses HEAD is tried with GET', () => {
  const box = cliBox(`
    if (url === 'https://dawnstudio.app/changelog') return [500, '']
    if (url.includes('raw.githubusercontent')) return [200, FIXTURE]
    if (url.includes('alpha')) return method === 'HEAD' ? [405, ''] : [200, 'hi']
    throw new Error('dead host')`)
  const r = box.run('tools/sync.mjs')
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /sync ok from https:\/\/raw\.githubusercontent\.com/)
  assert.ok(r.reqs.includes('HEAD https://alpha.example.test/') && r.reqs.includes('GET https://alpha.example.test/'))
  const [alpha, beta] = box.stories()
  assert.equal(alpha.claims[1].label, 'verified', 'HEAD 405 then GET 200 is a live page')
  assert.equal(beta.claims[1].label, 'unverified', 'a network error is a dead page, not a crash')
})

test('sync CLI: --file --no-check uses no network and labels links as not yet checked', () => {
  const box = cliBox(`throw new Error('no network expected')`)
  const r = box.run('tools/sync.mjs', '--file', join(box.dir, 'journal.html'), '--no-check')
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.reqs, [])
  for (const s of box.stories()) assert.equal(s.claims[1].label, 'reported')
})

test('sync CLI: an entry with an address that is not https exits 1 and is never stored', () => {
  for (const bad of ['http://beta.example.test/', 'beta']) {
    const box = cliBox(`return [200, 'hi']`)
    const html = FIXTURE.replace(/"url": "https:\/\/beta[^"]*"/, `"url": "${bad}"`)
    assert.notEqual(html, FIXTURE)
    writeFileSync(join(box.dir, 'journal.html'), html)
    const r = box.run('tools/sync.mjs', '--file', join(box.dir, 'journal.html'))
    assert.equal(r.status, 1, bad); assert.match(r.stderr, /sync FAIL/)
    assert.ok(!box.stories().some(s => s.id.endsWith('-beta')), bad)
  }
})

// No limit on mass change yet: what the limit is, is a product decision. These say only that the worst case must stop.
test('sync CLI: losing the network after the journal is read does not label every product page dead', { todo: 'gap: tools/sync.mjs cannot tell its own outage from a dead page' }, () => {
  const box = cliBox(`throw new Error('offline')`)
  for (const e of parseEntries(FIXTURE)) saveStory(join(box.dir, 'stories'), deriveStory(e, undefined, { today: '2026-12-01', check: { ok: true, at: '2026-12-01' } }))
  box.run('tools/sync.mjs', '--file', join(box.dir, 'journal.html'))
  assert.deepEqual(box.stories().map(s => s.claims[1].label), ['verified', 'verified'])
})
test('sync CLI: a journal cut down to two entries does not withdraw everything else', { todo: 'gap: tools/sync.mjs has no limit on withdrawals in one run' }, () => {
  const box = cliBox(`return [200, 'hi']`)
  for (let i = 10; i < 30; i++) saveStory(join(box.dir, 'stories'), { ...story(), id: `2026-11-${i}-s`, published: `2026-11-${i}` })
  box.run('tools/sync.mjs', '--file', join(box.dir, 'journal.html'))
  assert.equal(box.stories().filter(s => s.status === 'withdrawn').length, 0)
})

// ---- sync / derive edges -----------------------------------------------
test('sync refuses two journal entries with one id', async () => {
  const twice = FIXTURE.replace('"d": "2026-11-29"', '"d": "2026-11-30"').replace('"slug": "beta"', '"slug": "alpha"')
  await assert.rejects(sync({ storiesDir: tmp(), html: twice, today: '2026-12-01' }), /two entries with id 2026-11-30-alpha/)
})

test('sync leaves stories that are not releases alone', async () => {
  const dir = tmp()
  const own = { ...story(), id: '2026-11-01-own-report', kind: 'report', published: '2026-11-01', updated: '2026-11-01' }
  saveStory(dir, own)
  await sync({ storiesDir: dir, html: FIXTURE, today: '2026-12-01' })
  assert.deepEqual(loadStories(dir).find(s => s.id === own.id), own)
})

test('an entry that returns to the journal goes live again, with a dated correction', () => {
  const back = deriveStory(ALPHA, withdraw(story(), '2026-12-02'), { today: '2026-12-05', check: null })
  assert.equal(back.status, 'live'); assert.equal(back.updated, '2026-12-05')
  assert.equal(back.corrections.length, 2, 'the withdrawal stays in the log')
  assert.match(back.corrections[1].note.en, /live again/)
})

test('a dead product link that recovers is relabelled and logged', () => {
  const dead = deriveStory(ALPHA, story(), { today: '2026-12-02', check: { ok: false, at: '2026-12-02' } })
  const up = deriveStory(ALPHA, dead, { today: '2026-12-03', check: { ok: true, at: '2026-12-03' } })
  assert.equal(up.claims[1].label, 'verified'); assert.equal(up.claims[1].checkedAt, '2026-12-03')
  assert.match(up.corrections.at(-1).note.en, /answers again/)
})

const MOVED = { ...ALPHA, url: 'https://new-alpha.example.test/' }
test('a moved product link is not logged as an outage that never happened', { todo: 'bug: lib/changelog.mjs deriveStory' }, () => {
  const s = deriveStory(MOVED, story(), { today: '2026-12-02', check: { ok: true, at: '2026-12-02' } })
  assert.equal(s.claims[1].source.url, MOVED.url)
  assert.ok(!s.corrections.some(c => /answers again/.test(c.note.en)), 'both pages always answered, yet the log says "answers again"')
})
test('--no-check does not keep a link claim about the old address', { todo: 'bug: lib/changelog.mjs deriveStory' }, () => {
  const s = deriveStory(MOVED, story(), { today: '2026-12-02', check: null })
  assert.equal(s.claims[1].source.url, s.infobox.link.en, 'the claim vouches for a page the article no longer links')
})

test('correcting the date of an entry does not withdraw the article and publish a second one', { todo: 'bug: the date is part of storyId (lib/changelog.mjs)' }, async () => {
  const dir = tmp(), check = async () => ({ ok: true, at: '2026-12-01' })
  await sync({ storiesDir: dir, html: FIXTURE, today: '2026-12-01', check })
  const html = FIXTURE.replace('"d": "2026-11-30"', '"d": "2026-11-28"')
  assert.notEqual(html, FIXTURE)
  await sync({ storiesDir: dir, html, today: '2026-12-02', check })
  assert.deepEqual(loadStories(dir).filter(s => s.status === 'withdrawn').map(s => s.id), [], 'its log says the entry left the journal, yet it is still there')
})

// ---- store gate --------------------------------------------------------
test('validate rejects every broken field, and saveStory never writes it', () => {
  assert.deepEqual(validate(story()), [])
  const cases = [
    [s => { s.id = '2026-11-30-../x' }, /id must be/],
    [s => { s.published = '30 Nov' }, /published must be/],
    [s => { s.updated = '2026-11-29' }, /on or after published/],
    [s => { s.status = 'draft' }, /status must be/],
    [s => { s.byline = 'Someone' }, /byline must be/],
    [s => { s.title.zh = ' ' }, /title needs en and zh/],
    [s => { delete s.lead.en }, /lead needs en and zh/],
    [s => { delete s.infobox }, /infobox missing/],
    [s => { s.infobox.product.zh = '' }, /infobox\.product/],
    [s => { s.claims = [] }, /at least one claim/],
    [s => { s.claims[0].text.zh = '' }, /claims\[0\] text/],
    [s => { s.claims[0].source.url = 'http://plain.test/' }, /no https source url/],
    [s => { s.claims[0].source.url = 'javascript:alert(1)' }, /no https source url/],
    [s => { delete s.claims[0].source.publisher }, /no publisher/],
    [s => { s.claims[0].label = 'toString' }, /label must be one of/],
    [s => { delete s.corrections }, /corrections must be a list/],
    [s => { s.corrections = [{ note: { en: 'a', zh: 'b' } }] }, /corrections\[0\] needs a date/],
    [s => { s.corrections = [{ date: '2026-12-01', note: { en: 'a' } }] }, /corrections\[0\] note/],
    [s => { s.derivedFrom.url = 'ftp://x' }, /derivedFrom\.url/],
  ]
  const dir = tmp()
  for (const [breakIt, want] of cases) {
    const s = story(); breakIt(s)
    assert.ok(validate(s).some(e => want.test(e)), `${breakIt} → ${JSON.stringify(validate(s))}`)
    assert.throws(() => saveStory(dir, s), /refusing to save/)
  }
  assert.equal(readdirSync(dir).length, 0)
})

test('loadStories rejects a file whose name is not its id, and sorts newest first', () => {
  const dir = tmp()
  const at = (d, slug) => ({ ...story(), id: `${d}-${slug}`, published: d })
  for (const s of [at('2026-11-28', 'old'), at('2026-11-30', 'b'), at('2026-11-30', 'a')]) saveStory(dir, s)
  assert.deepEqual(loadStories(dir).map(s => s.id), ['2026-11-30-a', '2026-11-30-b', '2026-11-28-old'])
  writeFileSync(join(dir, 'wrong.json'), JSON.stringify(story()))
  assert.throws(() => loadStories(dir), /file name must equal id/)
})

test('a date that does not exist is refused', { todo: 'bug: lib/store.mjs checks the shape of a date only' }, () => {
  const s = deriveStory({ ...ALPHA, d: '2026-13-05' }, undefined, { today: '2026-12-01', check: null })
  assert.ok(validate(s).length, `published as "${s.lead.en}"`)
})

// ---- build -------------------------------------------------------------
function siteWith(...stories) {
  const dir = siteCopy(tmp(), stories)
  return { dir, files: build({ root: dir, out: dir }).files }
}

test('build escapes journal text on every channel: no markup gets through', () => {
  const evil = '<script>alert(1)</script> "q" ]]> & more'
  const s = story()
  s.title = { en: evil, zh: evil }; s.lead = { en: evil, zh: evil }
  s.claims[0].text = { en: evil, zh: evil }; s.infobox.product = { en: evil, zh: evil }
  const { files } = siteWith(s)
  for (const [f, body] of files) {
    if (f.endsWith('.json')) for (const i of JSON.parse(body).items) assert.doesNotMatch(i.content_html, /<script/, f)
    else assert.ok(!body.includes('<script>alert(1)'), `${f} carries raw markup`)
  }
  const cdata = files.get('feed.xml').match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/)[1]
  assert.match(cdata, /more/, 'the story text must not close its CDATA early')
})

test('a withdrawn story leaves the landing but keeps its page, marked', () => {
  const live = { ...story(), id: '2026-11-29-stays', published: '2026-11-29' }
  const { files } = siteWith(live, withdraw(story(), '2026-12-02'))
  assert.doesNotMatch(files.get('index.html'), /\/news\/2026-11-30-alpha\//)
  assert.match(files.get('index.html'), /\/news\/2026-11-29-stays\//)
  assert.match(files.get('news/2026-11-30-alpha/index.html'), /<p class="withdrawn">/)
  assert.match(files.get('news/index.html'), /\/news\/2026-11-30-alpha\/[^\n]*Withdrawn/)
})

test('the landing lists the five newest stories', () => {
  const days = ['20', '21', '22', '23', '24', '25', '26']
  const { files } = siteWith(...days.map(d => ({ ...story(), id: `2026-11-${d}-s`, published: `2026-11-${d}` })))
  const ids = [...files.get('index.html').matchAll(/href="\/news\/([^/"]+)\/"/g)].map(m => m[1])
  assert.deepEqual(ids, ['26', '25', '24', '23', '22'].map(d => `2026-11-${d}-s`))
})

test('a correction moves the dates feed readers and search engines look at', () => {
  const fixed = deriveStory({ ...ALPHA, xEn: 'Corrected.' }, story(), { today: '2026-12-09', check: { ok: true, at: '2026-12-09' } })
  const { files } = siteWith({ ...story(), id: '2026-11-29-other', published: '2026-11-29' }, fixed)
  for (const f of ['atom.xml', 'zh/atom.xml']) assert.match(files.get(f).split('<entry>')[0], /<updated>2026-12-09T00:00:00Z<\/updated>/, `${f}: a reader that compares the feed date sees no news`)
  assert.match(files.get('sitemap.xml'), /2026-11-30-alpha\/<\/loc><lastmod>2026-12-09</)
})

test('every feed says that a withdrawn story is withdrawn', { todo: 'bug: build.mjs rss() and atom() never read status' }, () => {
  const { files } = siteWith(withdraw(story(), '2026-12-02'))
  assert.equal(JSON.parse(files.get('feed.json')).items[0]._opennews.status, 'withdrawn')
  for (const f of ['feed.xml', 'atom.xml']) assert.match(files.get(f), /withdrawn/i, `${f} still presents it as live news`)
})

test('a "$" in a headline survives on the landing', { todo: 'bug: build.mjs passes text as a String.replace pattern' }, () => {
  const s = story(); s.title.en = 'Priced in "US$"'
  const { files } = siteWith(s)
  assert.ok(files.get('news/index.html').includes('Priced in &quot;US$&quot;'), 'the news index has it right')
  assert.ok(files.get('index.html').includes('Priced in &quot;US$&quot;'), 'the landing headline is corrupted')
})

// ---- shared chrome wrapper: a CI gate that must never pass by accident ----
test('dawn-chrome check: passes only when the component ran and said OK', () => {
  const run = (status, component) => cliBox(`return [${status}, ${JSON.stringify(component)}]`).run('scripts/dawn-chrome.mjs', 'check')
  assert.equal(run(200, `console.log('dawn-chrome: OK (v1)')`).status, 0)
  assert.equal(run(404, 'nope').status, 1)
  assert.equal(run(200, `console.log('something else')`).status, 1, 'exit 0 without OK is not a pass')
  assert.equal(run(200, `console.log('drift'); process.exit(3)`).status, 3)
})
