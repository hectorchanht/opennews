# OpenNews

**[繁體中文](README.md) | [English](README.en.md)**

Dawn Studio 創始項目，亦是 Dawn 自家的對外渠道：以 Wikipedia 方式報道新聞
（持續更新的條目、導言加 infobox、來源標籤、公開更正），
經 web、RSS、電郵及已安裝的 app 傳送。

網站：https://opennews.dawnstudio.app/

狀態：v1 — 持續更新的條目頁面，另有 RSS、Atom 及 JSON Feed（EN + 繁中）、PWA。

## 運作方式
- `stories/*.json` — 文章資料庫（每則報道一個檔案：導言、infobox、附來源及標籤的 claims，標籤為 `verified` 已證實 / `reported` 報道中 / `unverified` 未能核實，另有註明日期的更正紀錄）。由 `lib/store.mjs` 驗證。
- `tools/sync.mjs` — 訂閱 DawnStudio.app 的 Progress Journal（release 事實的 owner）並重新推導各則報道；owner 如有修改，即成為註明日期的更正；被移除的條目會保留並標示為已撤回；產品連結均經上線檢查。切勿手動修改推導而成的報道。
- `build.mjs` — 產生 `news/`、landing page 的 Latest 列表、`feed.xml` / `atom.xml` / `feed.json`（另有 `zh/`）及 `sitemap.xml`；`site.css` 及 `dawn-analytics.js` 取自 landing page（single source）。
- `scripts/build-icons.mjs` — 繪製 maskable app icon；`test/icons.test.mjs`（由 `node test.mjs` 執行）檢查各 app icon：同一底色鋪滿至邊緣，標誌位於裁切圓形之內。
- `.github/workflows/opennews.yml` — push 時執行測試；每 3 小時依次 sync → build → test → push（push 至 main 即 deploy）。
決策紀錄：[docs/GRILL-DECISIONS-2026-12-07.md](docs/GRILL-DECISIONS-2026-12-07.md)

檢查：`node test.mjs`（若有 claim 欠缺來源或標籤、feed 與頁面不一致，或已 commit 的網站過時，即 fail）及 `node check-page.mjs`（landing page i18n、Roadmap 屬實）。
