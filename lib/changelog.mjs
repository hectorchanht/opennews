// Bridge: DawnStudio.app's Progress Journal (changelog) → OpenNews stories.
// One owner per fact: release facts belong to the changelog. OpenNews never
// edits them by hand — it re-derives each story from the owner's entry, and
// when the owner's entry changes, the change lands in the story's open
// correction log instead of silently replacing the old text.
import { createHash } from 'node:crypto'
import { BYLINE } from './store.mjs'
import { fmtDate } from './format.mjs'

export const SOURCE = {
  page: 'https://dawnstudio.app/changelog',
  // tried in order by the sync; the second is the same file in the owner's repo
  fetch: ['https://dawnstudio.app/changelog', 'https://raw.githubusercontent.com/hectorchanht/dawn-studio/main/changelog.html'],
}

const FIELDS = ['d', 'cat', 'tag', 'slug', 'tEn', 'tZh', 'xEn', 'xZh', 'img', 'url']

// Fails loudly when the owner's page changes shape: a sync that finds nothing
// must never be mistaken for "no news" (that would withdraw every story).
export function parseEntries(html) {
  const m = html.match(/var ENTRIES\s*=\s*(\[[\s\S]*?\]);\s*\n/)
  if (!m) throw new Error('changelog seam broken: `var ENTRIES = [...]` not found in the Progress Journal page')
  const entries = JSON.parse(m[1])
  if (!Array.isArray(entries) || !entries.length) throw new Error('changelog seam broken: ENTRIES is empty')
  for (const e of entries) for (const f of FIELDS) {
    if (typeof e[f] !== 'string' || !e[f].trim()) throw new Error(`changelog seam broken: entry ${e.slug || '?'} lacks ${f}`)
  }
  return entries
}

export const storyId = e => `${e.d}-${e.slug}`
export const entryHash = e => createHash('sha256').update(JSON.stringify(FIELDS.map(f => e[f]))).digest('hex').slice(0, 16)

const CATS = {
  games: { en: 'Games', zh: '遊戲' },
  apps: { en: 'Apps', zh: '應用程式' },
  infra: { en: 'Infrastructure', zh: '基建' },
}
const trimEnd = s => s.trim().replace(/[.!?。！？]+$/, '')
const host = u => new URL(u).host

function linkClaim(e, check) {
  const h = host(e.url)
  const source = { url: e.url, publisher: h, title: { en: e.lEn, zh: e.lZh } }
  if (check.ok) return {
    text: { en: `The product page (${h}) was reachable when OpenNews checked it.`, zh: `OpenNews 查核時，產品頁（${h}）可以開啟。` },
    source, label: 'verified', checkedAt: check.at, basis: 'link-check',
  }
  return {
    text: { en: `The product page (${h}) did not answer when OpenNews checked it.`, zh: `OpenNews 查核時，產品頁（${h}）未有回應。` },
    source, label: 'unverified', checkedAt: check.at, basis: 'link-check',
  }
}

// prev: the stored story (or undefined). check: { ok, at } from a live link
// check, or null when the sync ran without network checks.
export function deriveStory(e, prev, { today, check }) {
  const hash = entryHash(e)
  const cat = CATS[e.cat] || { en: e.cat, zh: e.cat }
  const corrections = prev ? [...prev.corrections] : []
  let updated = prev ? prev.updated : e.d

  if (prev && prev.derivedFrom?.hash !== hash) {
    const changed = FIELDS.filter(f => prev.derivedFrom?.fields?.[f] !== undefined && prev.derivedFrom.fields[f] !== e[f])
    corrections.push({
      date: today,
      note: {
        en: `The source entry in Dawn Studio's Progress Journal changed${changed.length ? ` (${changed.join(', ')})` : ''}; this article was re-derived from it.`,
        zh: `Dawn Studio 進步誌內來源條目已更改${changed.length ? `（${changed.join('、')}）` : ''}；本文已據此重新生成。`,
      },
    })
    updated = today
  }
  if (prev?.status === 'withdrawn') {
    corrections.push({ date: today, note: { en: 'The source entry is back in the Progress Journal; the article is live again.', zh: '來源條目已重回進步誌；本文恢復刊登。' } })
    updated = today
  }

  const prevLink = prev?.claims?.find(c => c.basis === 'link-check')
  let link
  if (!check) link = prevLink || {
    text: { en: `The product page (${host(e.url)}) has not been checked by OpenNews yet.`, zh: `OpenNews 尚未查核產品頁（${host(e.url)}）。` },
    source: { url: e.url, publisher: host(e.url), title: { en: e.lEn, zh: e.lZh } }, label: 'reported', basis: 'link-check',
  }
  else if (prevLink && prevLink.label === (check.ok ? 'verified' : 'unverified') && prevLink.source.url === e.url) link = prevLink
  else {
    link = linkClaim(e, check)
    if (prevLink) updated = today
    if (prevLink && prevLink.label !== 'reported') {
      corrections.push({
        date: today,
        note: check.ok
          ? { en: 'Link check: the product page answers again; label set to Verified.', zh: '連結查核：產品頁已恢復回應，標籤改為已證實。' }
          : { en: 'Link check: the product page stopped answering; label set to Unverified.', zh: '連結查核：產品頁未有回應，標籤改為未能核實。' },
      })
    }
  }
  if (updated < e.d) updated = e.d

  return {
    id: storyId(e),
    kind: 'release',
    status: 'live',
    published: e.d,
    updated,
    byline: BYLINE,
    title: { en: e.tEn, zh: e.tZh },
    lead: {
      en: `On ${fmtDate(e.d, 'en')}, Dawn Studio announced: ${trimEnd(e.tEn)}.`,
      zh: `Dawn Studio 於 ${fmtDate(e.d, 'zh')}宣布：${trimEnd(e.tZh)}。`,
    },
    image: e.img,
    infobox: {
      product: { en: e.tag, zh: e.tag },
      category: cat,
      announced: { en: fmtDate(e.d, 'en'), zh: fmtDate(e.d, 'zh') },
      link: { en: e.url, zh: e.url },
      primarySource: { en: "Dawn Studio's Progress Journal", zh: 'Dawn Studio 進步誌' },
    },
    claims: [
      {
        text: { en: e.xEn, zh: e.xZh },
        source: { url: SOURCE.page, publisher: 'Dawn Studio', title: { en: 'Progress Journal', zh: '進步誌' } },
        label: 'verified', basis: 'primary-source',
      },
      link,
    ],
    corrections,
    derivedFrom: { owner: 'dawnstudio.app changelog', url: SOURCE.page, entry: e.slug, hash, fields: Object.fromEntries(FIELDS.map(f => [f, e[f]])) },
  }
}

// An entry that left the owner's journal: keep the record, mark it, log why.
export function withdraw(prev, today) {
  if (prev.status === 'withdrawn') return prev
  return {
    ...prev,
    status: 'withdrawn',
    updated: today,
    corrections: [...prev.corrections, {
      date: today,
      note: { en: "The source entry no longer appears in Dawn Studio's Progress Journal; the article stays on the record, marked withdrawn.", zh: '來源條目已不在 Dawn Studio 進步誌；本文保留紀錄，標為已撤回。' },
    }],
  }
}
