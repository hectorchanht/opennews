// Static generator: article store (stories/*.json) → every channel.
//   node build.mjs            write the site in place (what Cloudflare Pages serves)
//   node build.mjs --out DIR  write to DIR (tests)
// Pages, the landing's Latest list, sitemap, RSS 2.0, Atom 1.0 and JSON Feed 1.1
// (EN + 繁中) all come from the same loadStories() call, so they cannot drift.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadStories, LABELS, SITE, BYLINE } from './lib/store.mjs'
import { fmtDate, esc, rfc822, rfc3339 } from './lib/format.mjs'

const ROOT = dirname(fileURLToPath(import.meta.url))
const LANGS = ['en', 'zh']
const LANG_ATTR = { en: 'en', zh: 'zh-Hant' }

const UI = {
  news: { en: 'News', zh: '新聞' },
  published: { en: 'Published', zh: '發佈' },
  updated: { en: 'Updated', zh: '更新' },
  ai: { en: 'Written with AI assistance from the linked sources; every claim names its source and label.', zh: '本文由 AI 協助、依所列來源撰寫；每項陳述均列明來源及標籤。' },
  known: { en: 'What is known', zh: '已知事實' },
  source: { en: 'Source', zh: '來源' },
  checked: { en: 'checked', zh: '查核於' },
  corrections: { en: 'Corrections and updates', zh: '更正及更新紀錄' },
  noCorrections: { en: 'No corrections so far. Any change to this article will be listed here with its date.', zh: '暫無更正。本文日後如有改動，將連日期列於此。' },
  how: { en: 'How this article is made', zh: '本文如何生成' },
  howText: { en: "This is a living article. Its facts are owned by the primary source named above; OpenNews re-derives the article whenever that source changes and records every change in the log. The raw record is public:", zh: '本文為活文章。事實屬上列主要來源所有；來源一有改動，OpenNews 即重新生成本文，並將每次改動記入紀錄。原始紀錄公開：' },
  raw: { en: 'story record (JSON)', zh: '文章紀錄（JSON）' },
  withdrawn: { en: 'Withdrawn — kept for the record', zh: '已撤回 — 保留紀錄' },
  allNews: { en: 'All news', zh: '全部新聞' },
  allIntro: { en: "Every OpenNews article, newest first. v1 carries news Dawn Studio is the primary source for: releases and announcements, derived from Dawn Studio's Progress Journal.", zh: 'OpenNews 全部文章，新者在前。v1 只載 Dawn Studio 為主要來源之新聞：發佈及公告，取自 Dawn Studio 進步誌。' },
  subscribe: { en: 'Subscribe', zh: '訂閱' },
  latest: { en: 'Latest news', zh: '最新新聞' },
  seeAll: { en: 'All news →', zh: '全部新聞 →' },
  ib: { product: { en: 'Product', zh: '產品' }, category: { en: 'Category', zh: '類別' }, announced: { en: 'Announced', zh: '公佈日期' }, link: { en: 'Link', zh: '連結' }, primarySource: { en: 'Primary source', zh: '主要來源' } },
  feedTitle: { en: 'OpenNews · Dawn Studio', zh: 'OpenNews · Dawn Studio（繁中）' },
  feedDesc: { en: 'News by the Wikipedia method: living articles, source labels, open corrections.', zh: '以維基百科方法做新聞：活文章、來源標籤、公開更正。' },
}

// both languages side by side; CSS shows the one matching <html lang>
const bi = (v, tag = 'span') => LANGS.map(l => `<${tag} data-l="${l}" lang="${LANG_ATTR[l]}">${esc(v[l])}</${tag}>`).join('')
const pageUrl = (s, l) => `${SITE}/news/${s.id}/` + (l === 'zh' ? '?lang=zh' : '')
const feedPath = (l, f) => (l === 'zh' ? '/zh' : '') + '/' + f

function head({ title, desc, path, image }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0a0a0b">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="article">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:site_name" content="OpenNews">
<meta property="og:image" content="${esc(image || SITE + '/og.png')}">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${SITE}${path}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-192.png">
<link rel="manifest" href="/manifest.webmanifest">
${feedLinks()}
${chrome('theme')}
<link rel="stylesheet" href="/buttons.css">
<link rel="stylesheet" href="/site.css">
${chrome('style')}
<script src="https://dawnstudio.app/lib/dawn-lang/v1/dawn-lang.js" data-langs="en,zh" data-key="opennews-lang"></script>
</head>`
}

function feedLinks() {
  return [
    ['application/rss+xml', 'feed.xml', 'RSS'], ['application/atom+xml', 'atom.xml', 'Atom'], ['application/feed+json', 'feed.json', 'JSON Feed'],
  ].flatMap(([type, f, n]) => LANGS.map(l => `<link rel="alternate" type="${type}" title="OpenNews ${n}${l === 'zh' ? ' (繁中)' : ''}" href="${feedPath(l, f)}">`)).join('\n')
}

// The shared Dawn chrome (https://dawnstudio.app/lib/dawn-chrome/v1/dawn-chrome.mjs):
// the landing owns the synced regions (`node scripts/dawn-chrome.mjs sync`) and every
// generated page carries them byte-identical — never a hand-rolled header/footer here.
const CHROME_RE = name => new RegExp(`<!--dawn-chrome:${name}-->[\\s\\S]*?<!--/dawn-chrome:${name}-->`)
let CHROME = null
export function chromeFrom(landing) {
  const out = {}
  for (const n of ['style', 'header', 'footer']) {
    const m = landing.match(CHROME_RE(n))
    if (!m) throw new Error(`index.html lost its dawn-chrome:${n} region (run node scripts/dawn-chrome.mjs sync)`)
    out[n] = m[0]
  }
  return out
}
const chrome = n => { if (!CHROME) throw new Error('build(): chrome not loaded'); return CHROME[n] }

function feedsBlock() {
  return `<div class="feeds">${LANGS.map(l => `<span data-l="${l}">${esc(UI.subscribe[l])}: <a href="${feedPath(l, 'feed.xml')}">RSS</a> · <a href="${feedPath(l, 'atom.xml')}">Atom</a> · <a href="${feedPath(l, 'feed.json')}">JSON Feed</a></span>`).join('')}</div>`
}

const footer = () => `${chrome('footer')}
<script src="/site.js" defer></script>
<script src="/dawn-analytics.js" defer></script>
<script src="https://dawnstudio.app/lib/dawn-offline/v1/dawn-offline.js" defer></script>
</body>
</html>
`

const labelPill = l => `<span class="label" data-label="${l}">${bi(LABELS[l])}</span>`

function articlePage(s) {
  const path = `/news/${s.id}/`
  const rows = Object.entries(s.infobox).map(([k, v]) => {
    const name = UI.ib[k] || { en: k, zh: k }
    const val = /^https:\/\//.test(v.en) ? `<a href="${esc(v.en)}" rel="noopener">${esc(new URL(v.en).host)}</a>` : bi(v)
    return `<tr><th>${bi(name)}</th><td>${val}</td></tr>`
  }).join('')
  const claims = s.claims.map(c => `<li class="claim" data-label="${c.label}">
  <p>${bi(c.text)}</p>
  <div class="src">${labelPill(c.label)}<span>${bi(UI.source)}: <a href="${esc(c.source.url)}" rel="noopener">${c.source.title ? bi(c.source.title) : esc(c.source.publisher)}</a> · ${esc(c.source.publisher)}</span>${c.checkedAt ? `<span>${bi(UI.checked)} <time datetime="${c.checkedAt}">${c.checkedAt}</time></span>` : ''}</div>
</li>`).join('\n')
  const corr = s.corrections.length
    ? `<ol class="corrections">${s.corrections.map(c => `<li><time datetime="${c.date}">${c.date}</time>${bi(c.note)}</li>`).join('')}</ol>`
    : `<p class="note">${bi(UI.noCorrections)}</p>`
  return `${head({ title: `${s.title.en} — OpenNews`, desc: s.lead.en, path, image: s.image })}
<body>
${chrome('header')}
<main class="wrap">
<article data-id="${s.id}" data-published="${s.published}" data-updated="${s.updated}" data-status="${s.status}">
<p class="crumb"><a href="/news/">${bi(UI.news)}</a></p>
${s.status === 'withdrawn' ? `<p class="withdrawn">${bi(UI.withdrawn)}</p>` : ''}
<h1>${bi(s.title)}</h1>
<p class="meta"><span>${esc(s.byline)}</span><span>${bi(UI.published)} <time datetime="${s.published}">${bi({ en: fmtDate(s.published, 'en'), zh: fmtDate(s.published, 'zh') })}</time></span><span>${bi(UI.updated)} <time datetime="${s.updated}">${bi({ en: fmtDate(s.updated, 'en'), zh: fmtDate(s.updated, 'zh') })}</time></span></p>
<p class="lead">${bi(s.lead)}</p>
<aside class="infobox">${s.image ? `<img src="${esc(s.image)}" alt="" loading="lazy" width="1200" height="630">` : ''}<table>${rows}</table></aside>
<h2>${bi(UI.known)}</h2>
<ul class="claims">
${claims}
</ul>
<h2>${bi(UI.corrections)}</h2>
${corr}
<h2>${bi(UI.how)}</h2>
<p class="note">${bi(UI.howText)} <a href="/stories/${s.id}.json">${bi(UI.raw)}</a></p>
<p class="note">${bi(UI.ai)}</p>
${feedsBlock()}
</article>
</main>
${footer()}`
}

function listItems(stories) {
  return stories.map(s => `<li><a class="item" href="/news/${s.id}/"><span class="t">${bi(s.title)}</span><span class="d"><time datetime="${s.published}">${bi({ en: fmtDate(s.published, 'en'), zh: fmtDate(s.published, 'zh') })}</time>${s.status === 'withdrawn' ? ' · ' + bi(UI.withdrawn) : ''}</span></a></li>`).join('\n')
}

function newsIndex(stories) {
  return `${head({ title: 'All news — OpenNews', desc: UI.allIntro.en, path: '/news/' })}
<body>
${chrome('header')}
<main class="wrap">
<h1 style="margin-top:32px">${bi(UI.allNews)}</h1>
<p class="lead">${bi(UI.allIntro)}</p>
${feedsBlock()}
<ul class="list" style="margin-top:20px">
${listItems(stories)}
</ul>
</main>
${footer()}`
}

// ---- feeds -------------------------------------------------------------
const cdata = s => `<![CDATA[${String(s).replace(/]]>/g, ']]]]><![CDATA[>')}]]>`
const itemHtml = (s, l) => `<p>${esc(s.lead[l])}</p><ul>${s.claims.map(c => `<li>${esc(c.text[l])} [${esc(LABELS[c.label][l])} · <a href="${esc(c.source.url)}">${esc(c.source.publisher)}</a>]</li>`).join('')}</ul>`

function rss(stories, l) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${esc(UI.feedTitle[l])}</title>
<link>${SITE}/</link>
<atom:link href="${SITE}${feedPath(l, 'feed.xml')}" rel="self" type="application/rss+xml"/>
<description>${esc(UI.feedDesc[l])}</description>
<language>${LANG_ATTR[l]}</language>
${stories.map(s => `<item>
<title>${esc(s.title[l])}</title>
<link>${esc(pageUrl(s, l))}</link>
<guid isPermaLink="false">opennews:${s.id}</guid>
<pubDate>${rfc822(s.published)}</pubDate>
<author>noreply@dawnstudio.app (${esc(BYLINE)})</author>
<description>${cdata(itemHtml(s, l))}</description>
</item>`).join('\n')}
</channel>
</rss>
`
}

function atom(stories, l) {
  const latest = stories.reduce((m, s) => (s.updated > m ? s.updated : m), '1970-01-01')
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${LANG_ATTR[l]}">
<title>${esc(UI.feedTitle[l])}</title>
<subtitle>${esc(UI.feedDesc[l])}</subtitle>
<id>${SITE}${feedPath(l, 'atom.xml')}</id>
<link rel="self" href="${SITE}${feedPath(l, 'atom.xml')}"/>
<link rel="alternate" href="${SITE}/"/>
<updated>${rfc3339(latest)}</updated>
<author><name>${esc(BYLINE)}</name></author>
${stories.map(s => `<entry>
<id>urn:opennews:${s.id}</id>
<title>${esc(s.title[l])}</title>
<link rel="alternate" href="${esc(pageUrl(s, l))}"/>
<published>${rfc3339(s.published)}</published>
<updated>${rfc3339(s.updated)}</updated>
<summary>${esc(s.lead[l])}</summary>
<content type="html">${esc(itemHtml(s, l))}</content>
</entry>`).join('\n')}
</feed>
`
}

function jsonFeed(stories, l) {
  return JSON.stringify({
    version: 'https://jsonfeed.org/version/1.1',
    title: UI.feedTitle[l],
    home_page_url: SITE + '/',
    feed_url: SITE + feedPath(l, 'feed.json'),
    description: UI.feedDesc[l],
    language: LANG_ATTR[l],
    authors: [{ name: BYLINE }],
    items: stories.map(s => ({
      id: `opennews:${s.id}`,
      url: pageUrl(s, l),
      title: s.title[l],
      summary: s.lead[l],
      content_html: itemHtml(s, l),
      image: s.image,
      date_published: rfc3339(s.published),
      date_modified: rfc3339(s.updated),
      _opennews: { status: s.status, claims: s.claims.map(c => ({ label: c.label, source: c.source.url })) },
    })),
  }, null, 2) + '\n'
}

// ---- landing -----------------------------------------------------------
export const LATEST_RE = /<!-- LATEST:START -->[\s\S]*?<!-- LATEST:END -->/
function latestBlock(stories) {
  return `<!-- LATEST:START -->
  <section class="latest"><h2 data-i18n="latestH">${UI.latest.en}</h2>
  <ul class="list">
${listItems(stories.filter(s => s.status === 'live').slice(0, 5))}
  </ul>
  <p class="more"><a href="/news/" data-i18n="seeAll" data-cta="latest-all">${UI.seeAll.en}</a></p>
  ${feedsBlock()}
  </section>
  <!-- LATEST:END -->`
}

export function build({ root = ROOT, out = ROOT } = {}) {
  const stories = loadStories(join(root, 'stories'))
  const landing = readFileSync(join(root, 'index.html'), 'utf8')
  const files = new Map()
  CHROME = chromeFrom(landing)
  CHROME.theme = landing.match(/<script data-dawn-theme=[^>]*>[\s\S]*?<\/script>/)?.[0]
  if (!CHROME.theme) throw new Error('index.html lost its data-dawn-theme script')

  if (!LATEST_RE.test(landing)) throw new Error('index.html lacks the <!-- LATEST:START/END --> markers')
  files.set('index.html', landing.replace(LATEST_RE, latestBlock(stories)))

  // shared layer, single source: the landing owns the design tokens and the analytics module
  const tokens = landing.match(/:root\{[^}]*\}[\s\S]*?\[data-theme="light"\]\{[^}]*\}/)?.[0]
  if (!tokens) throw new Error('index.html lost its design tokens (:root dark + [data-theme="light"])')
  files.set('site.css', readFileSync(join(root, 'lib/site.css'), 'utf8').replace('/*TOKENS*/', tokens))
  const da = landing.match(/<!-- Dawn Analytics[^\n]*\n<script>\n([\s\S]*?)<\/script>/)?.[1]
  if (!da || !da.includes('window.DA')) throw new Error('index.html lost its Dawn Analytics module')
  files.set('dawn-analytics.js', da)

  for (const s of stories) files.set(`news/${s.id}/index.html`, articlePage(s))
  files.set('news/index.html', newsIndex(stories))
  for (const l of LANGS) {
    const p = l === 'zh' ? 'zh/' : ''
    files.set(p + 'feed.xml', rss(stories, l))
    files.set(p + 'atom.xml', atom(stories, l))
    files.set(p + 'feed.json', jsonFeed(stories, l))
  }
  files.set('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`)
  files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${SITE}/</loc></url>
<url><loc>${SITE}/news/</loc></url>
${stories.map(s => `<url><loc>${SITE}/news/${s.id}/</loc><lastmod>${s.updated}</lastmod></url>`).join('\n')}
</urlset>
`)

  if (out !== root) mkdirSync(out, { recursive: true })
  // news/ is fully generated: clear it so a removed story cannot leave a stale page
  if (existsSync(join(out, 'news'))) rmSync(join(out, 'news'), { recursive: true })
  for (const [rel, body] of files) {
    mkdirSync(dirname(join(out, rel)), { recursive: true })
    writeFileSync(join(out, rel), body)
  }
  return { stories, files }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const i = process.argv.indexOf('--out')
  const { stories, files } = build({ out: i > 0 ? process.argv[i + 1] : ROOT })
  console.log(`build ok: ${stories.length} stories, ${files.size} files`)
}
