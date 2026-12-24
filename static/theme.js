// Runs in <head>, before anything is painted, so there is no flash of the
// wrong theme. Shared by every page, signed in or not.
window.LIFEHUB_APPLY_THEME = function () {
  var root = document.documentElement, theme = null, palette = null;
  try {
    theme = localStorage.getItem('lifehub-theme');
    palette = localStorage.getItem('lifehub-palette');
  } catch (e) { /* storage blocked: fall through to the device setting */ }
  if (root.dataset.lockTheme) { theme = root.dataset.lockTheme; palette = null; }
  if (theme !== 'light' && theme !== 'dark') {
    theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  root.dataset.theme = theme;
  root.dataset.palette = palette || 'amber';
};
window.LIFEHUB_APPLY_THEME();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', window.LIFEHUB_APPLY_THEME);

// Which way the last link moved through the app, so the page can arrive from
// that side (see "Motion" in style.css). Falls back to a plain rise.
(function () {
  var key = 'lifehub-go';
  try { var way = sessionStorage.getItem(key); if (way) { document.documentElement.dataset.go = way; sessionStorage.removeItem(key); } } catch (e) { /* storage blocked */ }
  addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || a.target || a.origin !== location.origin || a.pathname === location.pathname) return;
    var way = 'into', nav = a.closest('.sidebar-nav, .tabbar');
    if (nav) {
      var all = Array.from(nav.querySelectorAll('a, button')), on = nav.querySelector('.active'), fwd = !on || all.indexOf(a) > all.indexOf(on);
      way = nav.className === 'tabbar' ? (fwd ? 'right' : 'left') : (fwd ? 'down' : 'up');
    } else if (a.classList.contains('back-link') || a.classList.contains('brand')) way = 'back';
    document.documentElement.dataset.go = way;
    try { sessionStorage.setItem(key, way); } catch (err) { /* storage blocked */ }
  });
})();
