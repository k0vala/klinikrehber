// Yasal sayfada tema tercihini uygular ve güncelleme tarihini gösterir.
(function () {
  try {
    var theme = localStorage.getItem('klinik_rehber_theme_v1') === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#ffffff' : '#000000');
  } catch (e) { /* yoksay */ }
  var el = document.getElementById('legalUpdated');
  if (el && el.textContent.indexOf('[GÜNCELLEME') === 0) {
    try { el.textContent = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { /* yoksay */ }
  }
})();
