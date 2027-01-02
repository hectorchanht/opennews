// The last steps before a reader: the publish step of the sync job, the landing gate, the links and feeds
// of the committed site. Run by node test.mjs, or alone: node --test test/delivery.test.mjs.
// Everything that writes runs in a temp copy; the "origin" it pushes to is a bare repo in that copy.
// `todo` = known product bug, reported on every run without failing it. When it is fixed, drop the todo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, cpSync, rmSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { build } from '../build.mjs'
import { loadStories, saveStory, validate, LABELS, SITE } from '../lib/store.mjs'
import { parseEntries, deriveStory } from '../lib/changelog.mjs'
import { esc } from '../lib/format.mjs'
import { siteCopy } from './site-copy.mjs'
import { tmp } from './tmp.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const read = f => readFileSync(join(ROOT, f), 'utf8')
const [ALPHA] = parseEntries(read('test/fixtures/changelog-mini.html'))
const OK = { today: '2026-12-01', check: { ok: true, at: '2026-12-01' } }
const story = () => deriveStory(ALPHA, undefined, OK)

// Own git config only: no user hooks, signing or GIT_DIR from the caller.
const ENV = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
const sh = (cmd, args, cwd) => spawnSync(cmd, args, { cwd, encoding: 'utf8', env: ENV })
function git(cwd, ...args) {
  const r = sh('git', args, cwd)
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout.trim()
}

// ---- publish step of the sync job --------------------------------------
// The shell is taken from the workflow, so an edit there is what gets tested. GitHub runs it with bash -e.
const step = read('.github/workflows/opennews.yml').match(/- name: Publish if the record changed\n +run: \|\n((?: {10}.*\n?)+)/)?.[1]
let base // one committed work tree + origin, built once and copied per test: git is the slow part
function publishBox() {
  assert.ok(step, 'the sync job lost its publish step')
  if (!base) {
    base = tmp()
    const work = join(base, 'work')
    mkdirSync(work)
    for (const f of ['index.html', 'lib', 'stories', 'buttons.css', 'sw.js', '_routes.json']) cpSync(join(ROOT, f), join(work, f), { recursive: true })
    build({ root: work, out: work })
    git(base, 'init', '-q', '--bare', '-b', 'main', 'origin.git')
    git(work, 'init', '-q', '-b', 'main')
    appendFileSync(join(work, '.git/config'), '[user]\n\tname = test\n\temail = test@example.test\n[remote "origin"]\n\turl = ../origin.git\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n')
    git(work, 'add', '-A'); git(work, 'commit', '-qm', 'base'); git(work, 'push', '-qu', 'origin', 'main')
  }
  const dir = tmp(), work = join(dir, 'work'), origin = join(dir, 'origin.git')
  cpSync(base, dir, { recursive: true })
  return {
    dir, work, origin,
    publish: () => sh('bash', ['-e', '-c', step], work),
    head: () => git(origin, 'rev-parse', 'main'),
    left: () => git(work, 'status', '--porcelain'),
  }
}

test('publish step: nothing changed → no commit, no deploy', () => {
  const box = publishBox(), before = box.head()
  const r = box.publish()
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /no change/)
  assert.equal(box.head(), before)
})

test('publish step: a new story and a removed one reach origin whole, on every channel', () => {
  const box = publishBox()
  const gone = readdirSync(join(box.work, 'stories'))[0]
  rmSync(join(box.work, 'stories', gone))
  saveStory(join(box.work, 'stories'), story())
  build({ root: box.work, out: box.work })
  const r = box.publish()
  assert.equal(r.status, 0, r.stderr)
  assert.equal(box.left(), '', 'the job left part of the build uncommitted')
  const seen = join(box.dir, 'seen')
  git(box.dir, 'clone', '-q', box.origin, seen)
  assert.ok(existsSync(join(seen, 'stories/2026-11-30-alpha.json')) && existsSync(join(seen, 'news/2026-11-30-alpha/index.html')))
  assert.ok(!existsSync(join(seen, 'news', gone.replace('.json', ''))), 'a removed story keeps its page')
  for (const f of ['feed.xml', 'atom.xml', 'feed.json', 'zh/feed.xml', 'zh/atom.xml', 'zh/feed.json', 'sitemap.xml', 'news/index.html']) {
    assert.match(readFileSync(join(seen, f), 'utf8'), /2026-11-30-alpha/, `${f} was pushed without the story`)
  }
})

// Touch every generated file, publish, and see what the `git add` list forgot.
let missed
function forgotten() {
  if (missed) return missed
  const box = publishBox()
  const { files } = build({ root: box.work, out: box.work })
  for (const f of files.keys()) appendFileSync(join(box.work, f), '\n')
  assert.equal(box.publish().status, 0)
  return missed = box.left().split('\n').filter(Boolean).map(l => l.trim().split(' ').pop())
}
test('publish step: commits every file the build writes (robots.txt apart, next test)', () => {
  assert.deepEqual(forgotten().filter(f => f !== 'robots.txt'), [])
})
test('publish step: commits robots.txt', { todo: 'bug: missing from the git add list in .github/workflows/opennews.yml' }, () => {
  assert.deepEqual(forgotten(), [])
})

test('publish step: when origin moved meanwhile the job fails and overwrites nothing', () => {
  const box = publishBox(), other = join(box.dir, 'other')
  git(box.dir, 'clone', '-q', box.origin, other)
  git(other, '-c', 'user.name=o', '-c', 'user.email=o@example.test', 'commit', '-q', '--allow-empty', '-m', 'someone else')
  git(other, 'push', '-q')
  const theirs = box.head()
  saveStory(join(box.work, 'stories'), story())
  assert.notEqual(box.publish().status, 0, 'a rejected push must turn the run red')
  assert.equal(box.head(), theirs)
})

// ---- landing gate (check-page.mjs) -------------------------------------
test('check-page passes the landing and fails each broken one', () => {
  const landing = read('index.html')
  const run = html => {
    const dir = tmp()
    cpSync(join(ROOT, 'check-page.mjs'), join(dir, 'check-page.mjs'))
    writeFileSync(join(dir, 'index.html'), html)
    return sh(process.execPath, [join(dir, 'check-page.mjs')], dir)
  }
  assert.equal(run(landing).status, 0)
  const i18n = f => landing.replace(/const I18N=(\{.*?\});\n/s, (_, j) => { const o = JSON.parse(j); f(o); return `const I18N=${JSON.stringify(o)};\n` })
  const key = landing.match(/data-i18n="([^"]+)"/)[1]
  for (const [name, html, want] of [
    ['a key without zh', i18n(o => { delete o[key].zh }), /lacks en or zh/],
    ['an unused key', i18n(o => { o.nobody = { en: 'a', zh: 'b' } }), /orphan I18N key nobody/],
    ['no I18N block', landing.replace('const I18N=', 'const X='), /I18N block not found/],
    ['a placeholder Roadmap', landing.replace('data-i18n="roadH">Roadmap</h2>', '$&<p>in preparation</p>'), /Roadmap is a placeholder/],
  ]) {
    assert.notEqual(html, landing, `${name}: the test no longer breaks the page`)
    const r = run(html)
    assert.equal(r.status, 1, name); assert.match(r.stderr, want, name)
  }
})

// ---- the committed site ------------------------------------------------
const PAGES = ['index.html', 'news/index.html', ...readdirSync(join(ROOT, 'news')).filter(f => f !== 'index.html').map(id => `news/${id}/index.html`)]
const urlOf = f => '/' + f.replace(/index\.html$/, '')

test('every same-site address in pages, feeds, sitemap and manifest is a file, and is published', () => {
  const { exclude } = JSON.parse(read('_routes.json'))
  const published = p => exclude.some(r => (r.endsWith('*') ? p.startsWith(r.slice(0, -1)) : p === r))
  const refs = new Map()
  const add = (from, ref) => {
    const u = new URL(ref.replace(/&amp;/g, '&'), SITE + urlOf(from))
    if (u.origin === SITE) refs.set(u.pathname, from)
  }
  for (const f of PAGES) {
    const html = read(f).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, s => s.slice(0, s.indexOf('>') + 1))
    for (const m of html.matchAll(/\s(?:href|src)="([^"#][^"]*)"/g)) add(f, m[1])
    for (const m of html.matchAll(/<meta (?:property|name)="(?:og:image|og:url|twitter:image)" content="([^"]+)"/g)) add(f, m[1])
  }
  for (const f of ['feed.xml', 'atom.xml', 'feed.json', 'zh/feed.xml', 'zh/atom.xml', 'zh/feed.json', 'sitemap.xml', 'robots.txt']) {
    for (const m of read(f).matchAll(/https:\/\/opennews\.dawnstudio\.app[^\s"<\\]*/g)) add(f, m[0])
  }
  const m = JSON.parse(read('manifest.webmanifest'))
  for (const r of [m.start_url, ...m.icons.map(i => i.src)]) add('manifest.webmanifest', r)
  add('dawn-offline.js', '/sw.js')
  assert.ok(refs.size > PAGES.length)
  for (const [p, from] of refs) {
    assert.ok(existsSync(join(ROOT, p.endsWith('/') ? p + 'index.html' : p)), `${from} points at ${p}, which does not exist`)
    assert.ok(published(p), `${from} points at ${p}, which _routes.json does not publish: readers get a 404`)
  }
})

test('every page names itself as canonical, and the sitemap lists exactly those pages', () => {
  for (const f of PAGES) {
    const html = read(f)
    assert.deepEqual([...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(m => m[1]), [SITE + urlOf(f)], f)
    assert.match(html, /<title>[^<]+<\/title>/, f); assert.match(html, /<meta name="description" content="[^"]+"/, f)
  }
  const listed = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])
  assert.deepEqual(listed.sort(), PAGES.map(f => SITE + urlOf(f)).sort())
})

test('every page loads the shared offline worker, and no page registers one of its own', () => {
  for (const f of PAGES) assert.ok(read(f).includes('<script src="https://dawnstudio.app/lib/dawn-offline/v1/dawn-offline.js" defer></script>'), f)
  for (const f of ['site.js', 'index.html']) assert.doesNotMatch(read(f), /serviceWorker/, f)
})

test('every page loads the shared language carrier before its own switch, with the key that switch reads', () => {
  for (const f of [...PAGES, '404.html']) {
    const html = read(f), tag = html.match(/<script src="https:\/\/dawnstudio\.app\/lib\/dawn-lang\/v1\/dawn-lang\.js"([^>]*)><\/script>/)
    assert.ok(tag, f)
    assert.match(tag[1], /data-langs="en,zh" data-key="opennews-lang"/, f)
    assert.doesNotMatch(tag[1], /defer|async/, `${f}: it must run first`)
    assert.ok(tag.index < html.indexOf('</head>'), f)
  }
  for (const f of ['site.js', 'index.html']) assert.match(read(f), /localStorage\.getItem\(["']opennews-lang["']\)/, f)
})

test('the sync job lists new pages in sw.js before it publishes', () => {
  const yml = read('.github/workflows/opennews.yml'), at = s => { const i = yml.indexOf(s); assert.ok(i > 0, `the sync job lost: ${s}`); return i }
  assert.ok(at('run: node build.mjs') < at('dawn-publish.mjs" sync .') && at('dawn-publish.mjs" sync .') < at('- name: Publish if the record changed'))
  assert.match(step, /git add [^\n]* sw\.js _routes\.json/)
})

// ---- what an article and a feed show -----------------------------------
function site(...stories) {
  const dir = siteCopy(tmp(), stories)
  return build({ root: dir, out: join(dir, 'out') }).files
}
const PAGE = 'news/2026-11-30-alpha/index.html'

test('an article prints each claim with its own source and label, and the dated correction log, in both languages', () => {
  const s = deriveStory(ALPHA, story(), { today: '2026-12-04', check: { ok: false, at: '2026-12-04' } })
  assert.equal(s.corrections.length, 1)
  const html = site(s).get(PAGE)
  const items = html.match(/<li class="claim"[\s\S]*?<\/li>/g)
  assert.equal(items.length, s.claims.length)
  s.claims.forEach((c, i) => {
    assert.ok(items[i].includes(`href="${c.source.url}"`), `claim ${i} lost its source`)
    for (const l of ['en', 'zh']) for (const t of [c.text[l], LABELS[c.label][l]]) assert.ok(items[i].includes(esc(t)), `claim ${i} lost "${t}"`)
  })
  const log = html.match(/<ol class="corrections">[\s\S]*?<\/ol>/)[0]
  assert.match(log, /<time datetime="2026-12-04">/)
  for (const l of ['en', 'zh']) assert.ok(log.includes(esc(s.corrections[0].note[l])))
})

const xmlParse = "import sys, xml.etree.ElementTree as E\nfor d in sys.stdin.buffer.read().split(b'\\x00'): E.fromstring(d)"
const parseXml = files => spawnSync('python3', ['-c', xmlParse], { input: [...files].filter(([f]) => f.endsWith('.xml')).map(([, b]) => b).join('\0'), encoding: 'utf8' })
test('feeds and sitemap are well-formed XML, committed and with hostile text', () => {
  const committed = ['feed.xml', 'atom.xml', 'zh/feed.xml', 'zh/atom.xml', 'sitemap.xml'].map(f => [f, read(f)])
  const s = story(); s.title.en = s.lead.zh = s.claims[0].text.en = '<b> & "q" \' ]]> &nbsp; 🎮'
  for (const files of [committed, site(s)]) { const r = parseXml(files); assert.equal(r.status, 0, r.stderr) }
  assert.notEqual(parseXml([['x.xml', '<a>&nbsp;</a>']]).status, 0, 'the parser must be able to say no')
})
test('a control character in the journal does not break the feeds', { todo: 'bug: lib/format.mjs esc() lets characters through that XML forbids' }, () => {
  const s = story(); s.title.en = 'Alpha\u000bships'
  const r = parseXml(site(s)); assert.equal(r.status, 0, r.stderr.trim().split('\n').pop())
})

test('an entry without its link label never prints "undefined"', { todo: 'bug: lEn/lZh are in neither FIELDS (lib/changelog.mjs) nor validate (lib/store.mjs)' }, () => {
  const { lEn, lZh, ...bare } = ALPHA
  const s = deriveStory(bare, undefined, OK)
  if (validate(s).length) return // refused at the gate is right too
  assert.doesNotMatch(site(s).get(PAGE), /undefined/)
})
test('an edited link label reaches the article', { todo: 'bug: lEn/lZh are not in FIELDS (lib/changelog.mjs), so the old claim is kept' }, () => {
  const s = deriveStory({ ...ALPHA, lEn: 'Try Alpha' }, story(), OK)
  assert.equal(s.claims[1].source.title.en, 'Try Alpha')
})

// ---- build CLI ---------------------------------------------------------
test('build CLI: --out leaves the source tree alone; a landing without its markers, tokens or analytics exits non-zero', () => {
  const box = html => {
    const dir = tmp()
    for (const f of ['build.mjs', 'lib', 'stories']) cpSync(join(ROOT, f), join(dir, f), { recursive: true })
    writeFileSync(join(dir, 'index.html'), html)
    return { dir, r: sh(process.execPath, [join(dir, 'build.mjs'), '--out', join(dir, 'out')], dir) }
  }
  const landing = read('index.html'), { dir, r } = box(landing)
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, new RegExp(`build ok: ${loadStories(join(ROOT, 'stories')).length} stories`))
  assert.ok(existsSync(join(dir, 'out/feed.xml')) && !existsSync(join(dir, 'feed.xml')) && !existsSync(join(dir, 'news')))
  for (const [cut, want] of [['<!-- LATEST:START -->', /LATEST:START\/END/], [':root{', /design tokens/], ['window.DA', /Analytics module/]]) {
    const bad = box(landing.replaceAll(cut, ''))
    assert.notEqual(bad.r.status, 0, cut); assert.match(bad.r.stderr, want)
    assert.ok(!existsSync(join(bad.dir, 'out')), `${cut}: a failed build must write nothing`)
  }
})
