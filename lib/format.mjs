// Small shared formatters used by both the sync (to write leads) and the build.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function fmtDate(iso, lang) {
  const [y, m, d] = iso.split('-').map(Number)
  return lang === 'zh' ? `${y} 年 ${m} 月 ${d} 日` : `${MONTHS[m - 1]} ${d}, ${y}`
}

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// RFC 822 date for RSS; stories carry dates only, published at 00:00 UTC.
export function rfc822(iso) { return new Date(iso + 'T00:00:00Z').toUTCString().replace('GMT', '+0000') }
export function rfc3339(iso) { return iso + 'T00:00:00Z' }
