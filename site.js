// OpenNews article pages: language switch (EN / 繁中) + offline-capable PWA.
(function () {
  function get() { try { return localStorage.getItem('opennews-lang') } catch (e) { return null } }
  function put(l) { try { localStorage.setItem('opennews-lang', l) } catch (e) {} }
  function set(l) {
    document.documentElement.lang = l === 'zh' ? 'zh-Hant' : 'en'
    document.querySelectorAll('[data-lang]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-lang') === l ? 'true' : 'false') })
  }
  var q = new URLSearchParams(location.search).get('lang')
  set(q === 'zh' || q === 'en' ? q : get() || (/^zh/i.test(navigator.language || '') ? 'zh' : 'en'))
  document.querySelectorAll('[data-lang]').forEach(function (b) {
    b.addEventListener('click', function () { var l = b.getAttribute('data-lang'); put(l); set(l) })
  })
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function () {})
})()
