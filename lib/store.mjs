// The article store: one JSON file per story in stories/. Every channel (pages,
// RSS, Atom, JSON Feed, the landing's "Latest" list) is derived from it, never
// edited by hand. validate() is the gate: a claim without a source or a label
// never reaches a page.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const SITE = 'https://opennews.dawnstudio.app'
export const BYLINE = 'OpenNews · Dawn Studio'

// The three source labels decided by the founding grill.
export const LABELS = {
  verified: { en: 'Verified', zh: '已證實' },
  reported: { en: 'Reported', zh: '報道中' },
  unverified: { en: 'Unverified', zh: '未能核實' },
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const URLRE = /^https:\/\/[^\s]+$/
const both = v => v && typeof v.en === 'string' && v.en.trim() && typeof v.zh === 'string' && v.zh.trim()

export function validate(s) {
  const errs = []
  const where = s?.id || '(no id)'
  const bad = m => errs.push(`${where}: ${m}`)
  if (!s || typeof s !== 'object') return [`${where}: not an object`]
  if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/.test(s.id || '')) bad('id must be YYYY-MM-DD-slug')
  if (!DATE.test(s.published || '')) bad('published must be YYYY-MM-DD')
  if (!DATE.test(s.updated || '') || s.updated < s.published) bad('updated must be a date on or after published')
  if (!['live', 'withdrawn'].includes(s.status)) bad('status must be live or withdrawn')
  if (s.byline !== BYLINE) bad(`byline must be "${BYLINE}" (Hector-bylined pieces are out of v1)`)
  for (const f of ['title', 'lead']) if (!both(s[f])) bad(`${f} needs en and zh`)
  if (!s.infobox || typeof s.infobox !== 'object') bad('infobox missing')
  else for (const [k, v] of Object.entries(s.infobox)) if (!both(v)) bad(`infobox.${k} needs en and zh`)
  if (!Array.isArray(s.claims) || !s.claims.length) bad('a story needs at least one claim')
  for (const [i, c] of (s.claims || []).entries()) {
    const at = `claims[${i}]`
    if (!both(c?.text)) bad(`${at} text needs en and zh`)
    if (!c?.source || !URLRE.test(c.source.url || '')) bad(`${at} has no https source url`)
    if (!c?.source?.publisher) bad(`${at} source has no publisher`)
    if (!Object.hasOwn(LABELS, c?.label)) bad(`${at} label must be one of ${Object.keys(LABELS).join(' / ')}`)
  }
  if (!Array.isArray(s.corrections)) bad('corrections must be a list (may be empty)')
  for (const [i, c] of (s.corrections || []).entries()) {
    if (!DATE.test(c?.date || '')) bad(`corrections[${i}] needs a date`)
    if (!both(c?.note)) bad(`corrections[${i}] note needs en and zh`)
  }
  if (s.derivedFrom && !URLRE.test(s.derivedFrom.url || '')) bad('derivedFrom.url must be https')
  return errs
}

export function loadStories(dir) {
  const files = readdirSync(dir).filter(f => f.endsWith('.json')).sort()
  const stories = files.map(f => {
    const s = JSON.parse(readFileSync(join(dir, f), 'utf8'))
    if (`${s.id}.json` !== f) throw new Error(`stories/${f}: file name must equal id + .json`)
    return s
  })
  const errs = stories.flatMap(validate)
  if (errs.length) throw new Error('article store invalid:\n  ' + errs.join('\n  '))
  // newest first; ties broken by id so the order is stable across builds
  return stories.sort((a, b) => b.published.localeCompare(a.published) || a.id.localeCompare(b.id))
}

export function saveStory(dir, s) {
  const errs = validate(s)
  if (errs.length) throw new Error('refusing to save invalid story:\n  ' + errs.join('\n  '))
  writeFileSync(join(dir, `${s.id}.json`), JSON.stringify(s, null, 2) + '\n')
}
