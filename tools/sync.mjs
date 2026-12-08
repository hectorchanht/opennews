// Subscribe to DawnStudio.app's Progress Journal and upsert stories/.
//   node tools/sync.mjs                 fetch the live journal, link-check each product page
//   node tools/sync.mjs --file x.html   read a saved copy instead (offline / tests)
//   node tools/sync.mjs --no-check      skip link checks (labels keep their last state)
// Exits non-zero when the source cannot be read or parsed: no silent "no news".
import { existsSync, mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadStories, saveStory } from '../lib/store.mjs'
import { SOURCE, parseEntries, deriveStory, withdraw, storyId } from '../lib/changelog.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

async function fetchText(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'OpenNews-sync/1 (+https://opennews.dawnstudio.app)' }, signal: AbortSignal.timeout(30000) })
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`)
  return r.text()
}

async function linkCheck(url, at) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(url, { method, redirect: 'follow', headers: { 'user-agent': 'OpenNews-linkcheck/1' }, signal: AbortSignal.timeout(20000) })
      if (r.ok) return { ok: true, at }
    } catch {}
  }
  return { ok: false, at }
}

export async function sync({ storiesDir, html, today, check }) {
  if (!existsSync(storiesDir)) mkdirSync(storiesDir, { recursive: true })
  const entries = parseEntries(html)
  const prev = new Map(loadStories(storiesDir).map(s => [s.id, s]))
  const seen = new Set()
  const log = []
  for (const e of entries) {
    const id = storyId(e)
    if (seen.has(id)) throw new Error(`changelog has two entries with id ${id}`)
    seen.add(id)
    const before = prev.get(id)
    const s = deriveStory(e, before, { today, check: check ? await check(e.url) : null })
    if (JSON.stringify(s) !== JSON.stringify(before)) { saveStory(storiesDir, s); log.push(`${before ? 'updated' : 'new'} ${id}`) }
  }
  for (const [id, s] of prev) {
    if (seen.has(id) || s.kind !== 'release') continue
    const w = withdraw(s, today)
    if (w !== s) { saveStory(storiesDir, w); log.push(`withdrawn ${id}`) }
  }
  return log
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2)
  const file = args.includes('--file') ? args[args.indexOf('--file') + 1] : null
  const today = new Date().toISOString().slice(0, 10)
  let html, from
  if (file) { html = await readFile(file, 'utf8'); from = file }
  else {
    const errs = []
    for (const u of SOURCE.fetch) { try { html = await fetchText(u); from = u; break } catch (e) { errs.push(e.message) } }
    if (!html) { console.error('sync FAIL: Progress Journal unreachable:\n  ' + errs.join('\n  ')); process.exit(1) }
  }
  const check = args.includes('--no-check') ? null : url => linkCheck(url, today)
  try {
    const log = await sync({ storiesDir: join(ROOT, 'stories'), html, today, check })
    console.log(`sync ok from ${from}: ${log.length ? log.join(', ') : 'no changes'}`)
  } catch (e) { console.error('sync FAIL: ' + e.message); process.exit(1) }
}
