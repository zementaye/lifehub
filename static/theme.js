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
