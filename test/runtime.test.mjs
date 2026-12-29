// What runs on the live site: the publish gate (Pages function), the service worker, the language switch
// and the analytics opt-out. Run by node test.mjs, or alone: node --test test/runtime.test.mjs.
// The browser scripts run as committed, in a vm with small stand-ins for the browser. `todo` = known product bug.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const read = f => readFileSync(ROOT + f, 'utf8')
const settle = () => new Promise(r => setTimeout(r, 5))

// ---- publish gate ------------------------------------------------------
// Cloudflare bundles the JSON imports; plain node needs them inlined.
const gateSrc = read('functions/_middleware.js').replace(/^import (\w+) from '\.\.\/([\w.-]+\.json)';$/gm, (_, name, f) => `const ${name} = ${read(f)};`)
assert.doesNotMatch(gateSrc, /^import /m, 'the publish gate gained an import this test does not inline')
const { isPublic, publish } = await import('data:text/javascript,' + encodeURIComponent(gateSrc))
const ask = (path, method = 'GET') => publish({
  request: new Request('https://opennews.test' + path, { method }),
  env: { ASSETS: { fetch: async u => new Response('asset ' + u.pathname) } },
  next: () => new Response('served'),
})

test('publish gate: every tracked file outside the site answers 404', async () => {
  const site = /^(index\.html|404\.html|(news|stories|zh)\/.*|[\w-]+\.(xml|css|svg|png|webmanifest)|(site|sw|dawn-analytics)\.js|robots\.txt|feed\.json|dawn-chrome\.json)$/
  const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n')
  assert.ok(files.includes('build.mjs') && files.includes('.github/workflows/opennews.yml'))
  for (const f of files) assert.equal(isPublic('/' + f), site.test(f), `/${f}`)
  for (const p of ['/.git/config', '/.planning/x.md', '/newsroom', '/news/../build.mjs', '/news/%2e%2e/build.mjs', '/lib/']) {
    assert.equal((await ask(p)).status, 404, p)
  }
})

test('publish gate: the spellings Pages redirects stay reachable', async () => {
  for (const p of ['/', '/index.html', '/news', '/news/', '/news/index.html', '/404.html', '/zh/feed.xml']) assert.equal(await (await ask(p)).text(), 'served', p)
})

test('publish gate: a refusal is the 404 page, uncached, and HEAD has no body', async () => {
  const r = await ask('/build.mjs')
  assert.equal(r.status, 404)
  assert.equal(await r.text(), 'asset /404', 'never the content of the file asked for')
  assert.equal(r.headers.get('cache-control'), 'no-store')
  const head = await ask('/build.mjs', 'HEAD')
  assert.equal(head.status, 404); assert.equal(await head.text(), '')
})

// ---- service worker ----------------------------------------------------
function worker(net) {
  const on = {}, store = new Map()
  const key = r => (typeof r === 'string' ? 'https://opennews.test' + r : r.url)
  const caches = {
    open: async () => ({ put: async (r, res) => { store.set(key(r), await res.text()) } }),
    match: async r => (store.has(key(r)) ? new Response(store.get(key(r))) : undefined),
  }
  const ctx = { self: { addEventListener: (t, f) => { on[t] = f }, skipWaiting() {}, clients: { claim() {} } }, location: { origin: 'https://opennews.test' }, URL, caches, fetch: r => net.fetch(r) }
  vm.runInNewContext(read('sw.js'), ctx)
  return {
    store,
    async get(url, method = 'GET') {
      let answer
      on.fetch({ request: { url, method }, respondWith: p => { answer = p } })
      const res = await answer
      await settle() // the cache write is not awaited by the worker
      return res && res.text()
    },
  }
}

test('service worker: network first, the saved copy only when offline', async () => {
  const net = { fetch: async () => new Response('v1') }
  const sw = worker(net), page = 'https://opennews.test/news/a/'
  assert.equal(await sw.get(page), 'v1')
  net.fetch = async () => new Response('v2')
  assert.equal(await sw.get(page), 'v2', 'a corrected article must never be hidden by an old copy')
  net.fetch = async () => { throw new TypeError('offline') }
  assert.equal(await sw.get(page), 'v2')
})

test('service worker: offline on a page never opened falls back to the landing', async () => {
  const net = { fetch: async () => new Response('landing') }
  const sw = worker(net)
  await sw.get('https://opennews.test/')
  net.fetch = async () => { throw new TypeError('offline') }
  assert.equal(await sw.get('https://opennews.test/news/never/'), 'landing')
})

test('service worker: error pages are not saved; POST and other hosts are not touched', async () => {
  const sw = worker({ fetch: async () => new Response('oops', { status: 500 }) })
  assert.equal(await sw.get('https://opennews.test/x'), 'oops')
  assert.equal(sw.store.size, 0)
  assert.equal(await sw.get('https://opennews.test/x', 'POST'), undefined)
  assert.equal(await sw.get('https://elsewhere.test/x'), undefined)
})

// ---- language switch ---------------------------------------------------
const landingLang = read('index.html').match(/<script>\n?((?:(?!<\/script>)[\s\S])*function setLang[\s\S]*?)<\/script>/)[1]
function langPage(src, { search = '', saved, language = 'en-US', blocked = false } = {}) {
  const store = new Map(saved ? [['opennews-lang', saved]] : [])
  const storage = {
    getItem: k => { if (blocked) throw new Error('SecurityError'); return store.get(k) ?? null },
    setItem: (k, v) => { if (blocked) throw new Error('SecurityError'); store.set(k, v) },
  }
  const buttons = ['en', 'zh'].map(l => ({
    attrs: { 'data-lang': l }, getAttribute(k) { return this.attrs[k] }, setAttribute(k, v) { this.attrs[k] = String(v) }, addEventListener(_, f) { this.click = f },
  }))
  const document = { documentElement: { lang: 'en' }, querySelectorAll: q => (q === '[data-lang]' ? buttons : []) }
  vm.runInNewContext(src, { document, localStorage: storage, location: { search }, navigator: { language }, URLSearchParams })
  return { store, document, click: l => buttons.find(b => b.attrs['data-lang'] === l).click(), pressed: () => buttons.filter(b => b.attrs['aria-pressed'] === 'true').map(b => b.attrs['data-lang']) }
}

for (const [name, src] of [['article pages (site.js)', read('site.js')], ['landing', landingLang]]) {
  test(`language on ${name}: link beats saved choice, and a click is remembered`, () => {
    const lang = o => langPage(src, o).document.documentElement.lang
    assert.equal(lang({}), 'en')
    assert.equal(lang({ saved: 'zh' }), 'zh-Hant')
    assert.equal(lang({ search: '?lang=zh', saved: 'en' }), 'zh-Hant', 'the zh feeds link ?lang=zh')
    assert.equal(lang({ search: '?lang=xx', saved: 'zh' }), 'zh-Hant')
    const p = langPage(src)
    p.click('zh')
    assert.equal(p.document.documentElement.lang, 'zh-Hant'); assert.equal(p.store.get('opennews-lang'), 'zh'); assert.deepEqual(p.pressed(), ['zh'])
  })
  test(`language on ${name}: blocked storage does not break the switch`, () => {
    const p = langPage(src, { blocked: true })
    p.click('zh')
    assert.equal(p.document.documentElement.lang, 'zh-Hant')
  })
}

test('a first visit from a Chinese browser gets one language on both page kinds', { todo: 'bug: the landing ignores navigator.language, site.js uses it' }, () => {
  const lang = src => langPage(src, { language: 'zh-HK' }).document.documentElement.lang
  assert.equal(lang(read('site.js')), 'zh-Hant')
  assert.equal(lang(landingLang), lang(read('site.js')))
})

// ---- analytics ---------------------------------------------------------
function analytics({ store = {}, dnt = null, beacon = true } = {}) {
  const ls = new Map(Object.entries(store)), sent = [], win = {}, doc = {}
  const record = body => { const b = JSON.parse(body); for (const e of b.batch) sent.push(e) }
  const ctx = {
    localStorage: { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, v), removeItem: k => ls.delete(k) },
    navigator: { doNotTrack: dnt, sendBeacon: (_, blob) => { if (beacon) record(blob.body); return beacon } },
    fetch: async (_, o) => { record(o.body) },
    Blob: class { constructor([body]) { this.body = body } },
    crypto: { randomUUID: () => crypto.randomUUID() },
    location: { pathname: '/news/', href: 'https://opennews.test/news/', host: 'opennews.test' },
    document: { documentElement: { lang: 'en' }, addEventListener: (t, f) => { doc[t] = f } },
    addEventListener: (t, f) => { win[t] = f }, innerWidth: 390, URL, setInterval: () => 1, clearInterval() {},
  }
  ctx.window = ctx
  vm.runInNewContext(read('dawn-analytics.js'), ctx)
  return { ls, sent, DA: ctx.DA, names: () => sent.map(e => e.event), leave: () => win.pagehide?.(), click: target => doc.click({ target }) }
}

test('analytics: opted out or Do Not Track sends nothing and stores no id', () => {
  for (const o of [{ store: { 'dawn-analytics-off': '1' } }, { dnt: '1' }]) {
    const a = analytics(o)
    a.DA.track('x'); a.DA.flush(); a.leave()
    assert.deepEqual(a.sent, []); assert.equal(a.ls.get('dawn-anon-id'), undefined)
  }
})

test('analytics: queued events are sent once, by beacon or by fetch when the beacon is refused', () => {
  for (const beacon of [true, false]) {
    const a = analytics({ beacon })
    a.DA.flush(); a.DA.flush()
    assert.deepEqual(a.names(), ['session_start', 'pageview'])
    assert.equal(a.sent[1].properties.page, '/news/'); assert.equal(a.sent[1].properties.game, 'opennews')
    assert.equal(a.sent[0].distinct_id, a.ls.get('dawn-anon-id'))
  }
})

test('analytics: leaving the page sends what is queued and one session_end', { todo: 'bug: endSession sets enabled=false before flush(), which then returns early' }, () => {
  const a = analytics()
  a.leave(); a.leave()
  assert.deepEqual(a.names(), ['session_start', 'pageview', 'session_end'])
})

test('analytics: opting out sends one last event, then stops and forgets the id', () => {
  const a = analytics()
  a.DA.setOptOut(true)
  const n = a.sent.length
  assert.equal(a.names().at(-1), 'analytics_optout')
  a.DA.track('x'); a.DA.flush(); a.leave()
  assert.equal(a.sent.length, n)
  assert.equal(a.ls.get('dawn-anon-id'), undefined); assert.equal(a.ls.get('dawn-analytics-off'), '1')
})

test('analytics: an outbound click reports the host only, never the full address', () => {
  const a = analytics()
  const link = href => ({ getAttribute: () => null, parentNode: null, closest: () => ({ href }) })
  a.click(link('https://elsewhere.test/private?token=1')); a.click(link('https://opennews.test/news/a/')); a.DA.flush()
  const out = a.sent.filter(e => e.event === 'outbound')
  assert.deepEqual(out.map(e => e.properties.dest), ['elsewhere.test'])
  assert.ok(!JSON.stringify(a.sent).includes('token='))
})

test('analytics: a click inside a data-cta element is counted once, by its id', () => {
  const a = analytics()
  const cta = { getAttribute: k => (k === 'data-cta' ? 'latest-all' : null), parentNode: null }
  a.click({ getAttribute: () => null, parentNode: cta, closest: () => null }); a.DA.flush()
  assert.deepEqual(a.sent.filter(e => e.event === 'cta_click').map(e => e.properties.cta_id), ['latest-all'])
})

test('analytics: opting out in one tab silences a tab already open', { todo: 'bug: flush() does not re-check the opt-out' }, () => {
  const a = analytics()
  a.ls.set('dawn-analytics-off', '1') // what the other tab's setOptOut(true) writes
  a.DA.flush() // the 5 s timer
  assert.deepEqual(a.names(), [])
})
