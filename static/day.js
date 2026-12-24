// Focus timer, water and mood. The timer is only a start time kept in this
// browser, so it goes on counting while the page is closed or the phone sleeps.
(function () {
  const $ = (s, el) => (el || document).querySelector(s), $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const KEY = 'lifehub-focus-' + (document.body.dataset.me || '0');
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
  const write = (v) => { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); return true; } catch (e) { return false; } };
  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': window.LIFEHUB_CSRF_TOKEN || '' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!d.ok) throw new Error(d.error || '');
    return d;
  }
  const failed = (e) => window.lifehubToast(e.message && !/fetch|JSON/i.test(e.message) ? e.message : "Couldn't save that. Check your connection and try again.");

  // ── Timer ─────────────────────────────────────────────────────────────
  // {subject, total: ms, left: ms when paused, end: timestamp while running}
  const box = $('#timer'), pill = $('#focus-pill'), tile = $('[data-focus-now]'), title = document.title;
  const left = (s) => (s.end ? s.end - Date.now() : s.left), clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  let beat = 0, saving = false;
  function chime() {
    try {
      const c = new AudioContext();
      [523, 659, 784].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * .18; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .9); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 1); });
    } catch (e) { /* no sound allowed yet */ }
  }
  async function finish(s, whole) {
    if (saving) return;
    const minutes = Math.round((s.total - (whole ? 0 : Math.max(0, left(s)))) / 60000);
    if (minutes < 1) { write(null); draw(); window.lifehubToast('Under a minute, so nothing was saved'); return; }
    saving = true; write(null);
    if (whole) chime();
    try {
      const d = await post('/focus', { subject: s.subject, minutes, ended: whole && s.end ? s.end : Date.now() });
      const undo = { kind: 'focus', id: d.id };
      if (box || tile) { sessionStorage.setItem('lifehub-pending-flash', JSON.stringify({ text: d.message, undo })); location.reload(); return; }
      window.lifehubToast(d.message, { undo: () => window.lifehubUndo(undo) });
    } catch (e) { write(whole ? Object.assign({}, s, { end: 0, left: 0 }) : s); failed(e); }
    saving = false; draw();
  }
  function draw() {
    const s = read(), on = !!s;
    clearTimeout(beat);
    if (on && s.end && left(s) <= 0) { finish(s, true); return; }
    if (pill) { pill.hidden = !on || !!box; if (on) $('b', pill).textContent = clock(left(s)); }
    if (tile) { if (on) { tile.textContent = clock(left(s)); $('.btn', tile.closest('.now-tile')).textContent = 'Open'; } }
    if (box) {
      $('#timer-form').hidden = on; $('#timer-run').hidden = !on; box.classList.toggle('running', on && !!s.end);
      $('#timer-clock').textContent = on ? clock(left(s)) : $('[name=minutes]:checked', box).value + ':00';
      $('#timer-bar').style.transform = 'scaleX(' + (on ? 1 - Math.max(0, left(s)) / s.total : 0) + ')';
      if (on) { $('#timer-what').textContent = s.subject || 'Focus'; $('#timer-pause span').textContent = s.end ? 'Pause' : 'Carry on'; $('#timer-pause use').setAttribute('href', document.body.dataset.icons + (s.end ? '#pause' : '#play')); }
      document.title = on ? clock(left(s)) + ' ' + (s.subject || 'Focus') : title;
    }
    if (on && s.end) beat = setTimeout(draw, (left(s) % 1000 || 1000) + 8);
  }
  if (box) {
    const form = $('#timer-form');
    form.addEventListener('change', draw);
    $$('[data-subject]', form).forEach((b) => b.addEventListener('click', () => { form.elements.subject.value = b.dataset.subject; }));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const total = parseInt(form.elements.minutes.value, 10) * 60000;
      if (!write({ subject: form.elements.subject.value.trim(), total, end: Date.now() + total })) { window.lifehubToast("This browser won't let LifeHub keep a timer. Add the time by hand instead."); return; }
      draw();
    });
    $('#timer-pause').addEventListener('click', () => { const s = read(); if (!s) return; if (!s.end && s.left <= 0) { finish(s, true); return; } write(s.end ? { subject: s.subject, total: s.total, left: left(s) } : { subject: s.subject, total: s.total, end: Date.now() + s.left }); draw(); });
    $('#timer-done').addEventListener('click', () => { const s = read(); if (s) finish(s, left(s) <= 0); });
    $('#timer-drop').addEventListener('click', () => { const s = read(); write(null); draw(); window.lifehubToast('Timer discarded', { undo: () => { write(s); location.reload(); } }); });
  }
  if (box || pill) { draw(); addEventListener('storage', (e) => { if (e.key === KEY) draw(); }); document.addEventListener('visibilitychange', () => { if (!document.hidden) draw(); }); }

  // ── Water: the level rises at once ────────────────────────────────────
  $$('[data-water]').forEach((card) => $$('[data-ml]', card).forEach((b) => b.addEventListener('click', async (e) => {
    e.preventDefault(); b.disabled = true;
    try {
      const d = await post('/rest/water', { ml: parseInt(b.dataset.ml, 10) }), undo = { kind: 'water', id: d.id };
      const before = d.total - parseInt(b.dataset.ml, 10);
      $('[data-water-now]', card).textContent = String(Math.round(d.total / 10) / 100);
      $('.level', card).style.height = Math.min(100, d.total / d.goal * 100) + '%';
      window.lifehubToast(before < d.goal && d.total >= d.goal ? "That's your water for today" : d.message, { undo: () => window.lifehubUndo(undo) });
    } catch (err) { failed(err); }
    b.disabled = false;
  })));

  // ── Mood, from Today ──────────────────────────────────────────────────
  $$('[data-mood]').forEach((b) => b.addEventListener('click', async () => {
    const all = $$('[data-mood]'), was = all.map((x) => x.getAttribute('aria-pressed'));
    all.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    try { const d = await post('/journal', { mood: parseInt(b.dataset.mood, 10) }); window.lifehubToast(d.message); } catch (err) { all.forEach((x, i) => x.setAttribute('aria-pressed', was[i])); failed(err); }
  }));
})();
