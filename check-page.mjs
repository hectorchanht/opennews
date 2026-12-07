// Seam check for the landing page: fails if a data-i18n key has no EN + zh text,
// if the I18N block holds orphans, or if the Roadmap falls back to the placeholder.
// Run: node check-page.mjs  (exit 0 = ok)
import { readFileSync } from 'node:fs'
const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8')
const m = html.match(/const I18N=(\{.*?\});\n/s)
const fail = msg => { console.error('check-page FAIL: ' + msg); process.exit(1) }
if (!m) fail('I18N block not found')
const I18N = JSON.parse(m[1])
const used = [...html.matchAll(/data-i18n="([^"]+)"/g)].map(x => x[1])
for (const k of used) if (!I18N[k]?.en || !I18N[k]?.zh) fail(`key ${k} lacks en or zh`)
for (const k of Object.keys(I18N)) if (!used.includes(k)) fail(`orphan I18N key ${k}`)
const road = html.match(/data-i18n="roadH">Roadmap<\/h2>(.*?)<\/section>/s)?.[1] || ''
if (/in preparation/.test(road) || (road.match(/<li /g) || []).length < 3) fail('Roadmap is a placeholder, not real steps')
if (!/GRILL-DECISIONS|grill decided/i.test(html)) fail('status does not reflect the decided grill')
console.log(`check-page ok (${used.length} keys, ${(road.match(/<li /g) || []).length} roadmap steps)`)
