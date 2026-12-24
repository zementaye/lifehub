// LifeHub interface pieces that sit on top of app.js: the command bar
// (search + quick capture), page tabs, show/hide panels, the Today scene,
// and habit history dots. No libraries, no inline handlers (the CSP blocks
// them), and every form still works as a plain POST.
(function () {
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const csrf = () => ({ 'X-CSRFToken': window.LIFEHUB_CSRF_TOKEN || '' });

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'ico');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', document.body.dataset.icons + '#' + name);
    svg.appendChild(use);
    return svg;
  }
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  window.lifehubIcon = icon;

  // ── Small behaviours, wired by data attributes ────────────────────────
  // data-autosubmit: a filter that applies as soon as it changes.
  $$('[data-autosubmit]').forEach((input) => {
    input.addEventListener('change', () => { if (input.checkValidity()) input.form.requestSubmit(); });
  });

  // data-show-when="field=value" (or a|b): only shown for that choice.
  $$('form').forEach((form) => {
    const parts = $$('[data-show-when]', form);
    if (!parts.length) return;
    const sync = () => parts.forEach((part) => {
      const [name, values] = part.dataset.showWhen.split('=');
      const field = form.elements[name];
      part.hidden = !values.split('|').includes(field ? field.value : '');
    });
    form.addEventListener('change', sync);
    form.addEventListener('reset', () => setTimeout(sync));
    sync();
  });

  // data-reveal="#panel": a button that opens a form in place.
  $$('[data-reveal]').forEach((btn) => {
    const panel = $(btn.dataset.reveal);
    if (!panel) return;
    const set = (open, focus) => {
      panel.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      if (open && focus) {
        const first = $('input:not([type=hidden]):not([type=file]):not([readonly]), select, textarea', panel);
        if (first) first.focus();
        panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    };
    btn.setAttribute('aria-expanded', String(!panel.hidden));
    btn.addEventListener('click', () => set(panel.hidden, true));
    $$('[data-close]', panel).forEach((c) => c.addEventListener('click', () => { set(false); btn.focus(); }));
    if (location.hash && location.hash === btn.dataset.reveal) set(true, true);
  });

  // data-fill="name:value": a chip that fills a field in its form.
  $$('[data-fill]').forEach((chip) => chip.addEventListener('click', () => {
    const at = chip.dataset.fill.indexOf(':');
    const field = chip.closest('form').elements[chip.dataset.fill.slice(0, at)];
    const value = chip.dataset.fill.slice(at + 1);
    const on = field.value === value && chip.getAttribute('aria-pressed') === 'true';
    field.value = on ? '' : value;
    $$('[data-fill^="' + chip.dataset.fill.slice(0, at) + ':"]', chip.closest('form'))
      .forEach((c) => c.setAttribute('aria-pressed', String(c === chip && !on)));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }));

  // data-step="name:amount": plus and minus next to a number.
  $$('[data-step]').forEach((btn) => btn.addEventListener('click', () => {
    const [name, by] = btn.dataset.step.split(':');
    const f = btn.closest('form').elements[name];
    f.value = Math.max(parseFloat(f.min) || 0, (parseFloat(f.value) || 0) + parseFloat(by));
    f.dispatchEvent(new Event('input', { bubbles: true }));
  }));

  // data-filter="#list": hides rows that don't contain what's typed.
  $$('[data-filter]').forEach((input) => {
    const items = () => $$(input.dataset.filter + ' [data-text]');
    const none = $(input.dataset.filter + '-none');
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      let shown = 0;
      items().forEach((it) => {
        const hit = it.dataset.text.toLowerCase().includes(q);
        it.hidden = !hit;
        if (hit) shown++;
      });
      if (none) none.hidden = shown > 0;
    });
  });

  $$('[data-copy]').forEach((btn) => btn.addEventListener('click', () => {
    const text = $(btn.dataset.copy).value;
    navigator.clipboard.writeText(text).then(() => window.lifehubToast('Copied'));
  }));
  $$('[data-select-all]').forEach((i) => i.addEventListener('click', () => i.select()));

  const bar = $('.topbar');
  if (bar) {
    const onScroll = () => bar.classList.toggle('scrolled', window.scrollY > 4);
    document.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // ── Page tabs ─────────────────────────────────────────────────────────
  // Sections stay in the page; the tabs show one group at a time. The open
  // tab is in the address, so a reload or a saved link lands on it.
  $$('.page-tabs').forEach((tabs) => {
    const buttons = $$('button', tabs);
    const key = 'lifehub-tab-' + location.pathname;
    function show(name, push) {
      buttons.forEach((b) => {
        const on = b.dataset.tab === name;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
      });
      $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== name; });
      if (push) {
        history.replaceState(null, '', '#' + name);
        // Forms on this page reload it; come back to the same tab.
        sessionStorage.setItem(key, name);
      }
    }
    const names = buttons.map((b) => b.dataset.tab);
    buttons.forEach((b, i) => {
      b.addEventListener('click', () => show(b.dataset.tab, true));
      b.addEventListener('keydown', (e) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!step) return;
        const next = buttons[(i + step + buttons.length) % buttons.length];
        next.focus(); next.click();
      });
    });
    $$('[data-goto-tab]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      show(a.dataset.gotoTab, true);
      tabs.scrollIntoView({ block: 'nearest' });
    }));
    const start = () => {
      const h = location.hash.slice(1);
      if (names.includes(h)) return h;
      const saved = sessionStorage.getItem(key);
      return names.includes(saved) ? saved : names[0];
    };
    show(start(), false);
    window.addEventListener('hashchange', () => show(start(), false));
  });

  // ── Today: the hill, the sun and one flower per thing done ────────────
  const scene = $('#scene');
  if (scene) {
    const tally = $('#tally');
    const say = (done, total) => {
      const left = total - done;
      if (!total) return 'Nothing planned. Add a habit and it gets a flower here';
      if (!left) return total === 1 ? 'Done for today' : 'All ' + total + ' done. The hill is in flower';
      if (!done) return total + (total === 1 ? ' thing' : ' things') + ' to do today';
      return done + ' of ' + total + ' done, ' + left + ' to go';
    };
    const place = () => {
      const disc = $('.disc', scene);
      const h = parseFloat(scene.dataset.hour) + (performance.now() / 3600000);
      const hour = h % 24;
      const night = hour < 5.5 || hour >= 19;
      // Addis sits near the equator: about 6:20 to 18:20, all year.
      const t = night ? (((hour - 19 + 24) % 24) / 10.5) : Math.min(Math.max((hour - 5.5) / 13.5, 0), 1);
      const phone = scene.clientWidth < 600;
      const from = phone ? 60 : 44;
      disc.style.left = from + t * (94 - from) + '%';
      disc.style.top = (phone ? 58 : 66) - Math.sin(t * Math.PI) * (phone ? 20 : 46) + '%';
      scene.dataset.phase = night ? 'night' : hour < 8 ? 'dawn' : hour < 16.5 ? 'day' : 'dusk';
    };
    place();
    window.addEventListener('resize', place);
    setInterval(place, 60000);

    window.lifehubFlower = (id, done) => {
      const f = $('[data-flower="' + CSS.escape(id) + '"]', scene);
      if (!f) return;
      f.classList.toggle('done', done);
      const all = $$('.flower', scene);
      const n = all.filter((x) => x.classList.contains('done')).length;
      const total = Math.max(parseInt(scene.dataset.total, 10), all.length);
      // More items than places on the hill: count the ones without a flower too.
      const hidden = total - all.length;
      tally.textContent = say(n + Math.min(hidden, parseInt(scene.dataset.hiddenDone, 10) || 0), total);
      const wrap = $('#all-done');
      if (wrap) wrap.hidden = n < all.length || !all.length;
    };
    document.addEventListener('lifehub:tick', (e) => window.lifehubFlower(e.detail.id, e.detail.done));
  }

  // Keep the streak next to a habit honest as it's ticked.
  document.addEventListener('lifehub:tick', (e) => {
    const s = $('[data-streak]', e.detail.li);
    if (s) {
      const n = parseInt(s.dataset.streak, 10) + (e.detail.done ? 1 : 0);
      s.hidden = n < 1;
      $('b', s).textContent = n;
    }
    const now = $('.dots .now', e.detail.li);
    if (now) now.classList.toggle('on', e.detail.done);
  });

  // "Done" on a dated to-do, from Today.
  $$('.due-form').forEach((form) => form.addEventListener('submit', (e) => {
    e.preventDefault();
    const li = form.closest('li');
    if (li.classList.contains('done')) return;
    const paint = (on) => {
      li.classList.toggle('done', on);
      li.classList.toggle('pop', on);
      $('.checkbox-btn', li).classList.toggle('checked', on);
      if (window.lifehubFlower) window.lifehubFlower(li.dataset.itemId, on);
    };
    paint(true);
    fetch(form.action, { method: 'POST', keepalive: true, headers: { ...csrf(), 'X-Requested-With': 'XMLHttpRequest' } })
      .then((r) => r.json()).then((d) => { if (!d.ok) throw new Error(); window.lifehubToast(d.message); })
      .catch(() => { paint(false); window.lifehubToast("That didn't save. Check your connection and try again."); });
  }));

  // ── Habit history: tap a recent day to fill it in ─────────────────────
  $$('.dots button').forEach((dot) => dot.addEventListener('click', () => {
    const row = dot.closest('li');
    const on = !dot.classList.contains('on');
    const label = dot.dataset.label;
    const paint = (v) => {
      dot.classList.toggle('on', v);
      dot.setAttribute('aria-pressed', String(v));
      dot.title = label + (v ? ', done' : ', not done');
    };
    paint(on);
    const body = new URLSearchParams({ date: dot.dataset.date, done: on ? '1' : '0' });
    fetch(row.dataset.dayUrl, { method: 'POST', headers: csrf(), body }).then((r) => r.json()).then((d) => {
      if (!d.ok) throw new Error(d.error);
      row.classList.toggle('done', d.done);
      const box = $('.checkbox-btn', row);
      box.classList.toggle('checked', d.done);
      box.setAttribute('aria-label', d.done ? 'Mark not done' : 'Mark done');
      const s = $('[data-streak]', row);
      s.dataset.streak = d.streak - (d.done ? 1 : 0);
      s.hidden = d.streak < 1;
      $('b', s).textContent = d.streak;
      window.lifehubToast(label + (on ? ' marked done' : ' cleared'));
    }).catch(() => { paint(!on); window.lifehubToast("That didn't save. Try again."); });
  }));

  // ── Command bar: find anything, add anything ──────────────────────────
  const cmd = $('#cmd');
  if (cmd) {
    const input = $('input', cmd);
    const list = $('.cmd-list', cmd);
    const pages = JSON.parse($('#cmd-pages').textContent);
    const KINDS = [['todo', 'To-do'], ['expense', 'Expense'], ['income', 'Income'], ['habit', 'Habit'], ['note', 'Note'], ['weight', 'Weight'], ['food', 'Food']];
    const KIND_ICON = { todo: 'circle-check', expense: 'arrow-up-right', income: 'arrow-down-left', habit: 'repeat', note: 'notebook-pen', weight: 'scale', food: 'utensils' };
    let mode = 'search', kind = null, entry = null, results = [], sel = 0, seq = 0, timer = null, lastFocus = null, busy = false;

    const day = (iso) => {
      const d = new Date(iso + 'T00:00:00');
      const n = Math.round((d - new Date(document.body.dataset.today + 'T00:00:00')) / 86400000);
      const text = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
      return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : text;
    };
    const describe = (e) => {
      if (e.error) return e.error;
      const num = (v) => Number(v).toLocaleString('en-US');
      switch (e.kind) {
        case 'expense': return num(e.amount) + ' ' + e.currency + ', ' + day(e.date) + (e.category ? ', in ' + e.category : ', no category');
        case 'income': return num(e.amount) + ' ' + e.currency + ', ' + day(e.date);
        case 'todo': return e.date ? 'Due ' + day(e.date) + (e.recurrence !== 'once' ? ', repeats ' + e.recurrence : '') : 'No due date';
        case 'habit': return e.frequency.charAt(0).toUpperCase() + e.frequency.slice(1);
        case 'food': return e.grams + ' g, ' + e.calories + ' kcal, ' + e.meal;
        case 'weight': return 'Weight for today';
        default: return 'Saved to Notes';
      }
    };

    function open(as) {
      mode = as || 'search'; kind = null; entry = null; results = []; sel = 0;
      lastFocus = document.activeElement;
      cmd.hidden = false;
      input.value = '';
      input.placeholder = mode === 'add' ? 'Type it how you would say it' : 'Find or add anything';
      render();
      input.focus();
    }
    function close() {
      cmd.hidden = true;
      seq++;
      if (lastFocus) lastFocus.focus();
    }

    function options() { return $$('[role="option"]', list); }
    function select(i) {
      const opts = options();
      if (!opts.length) { input.removeAttribute('aria-activedescendant'); return; }
      sel = (i + opts.length) % opts.length;
      opts.forEach((o, j) => { o.setAttribute('aria-selected', String(j === sel)); o.id = 'cmd-opt-' + j; });
      input.setAttribute('aria-activedescendant', 'cmd-opt-' + sel);
      opts[sel].scrollIntoView({ block: 'nearest' });
    }

    function linkRow(r) {
      const a = el('a', 'cmd-item');
      a.href = r.url; a.setAttribute('role', 'option'); a.tabIndex = -1;
      a.append(icon(r.icon), el('span', 't', r.title), el('span', 'd', r.sub || ''));
      // Same page, different #anchor: the bar would otherwise stay open.
      a.addEventListener('click', () => { cmd.hidden = true; });
      return a;
    }
    function entryRow() {
      const box = el('div', 'cmd-entry');
      box.setAttribute('role', 'option');
      const top = el('div', 'cmd-entry-top');
      const mid = el('div');
      mid.append(el('strong', '', entry.title || entry.kind.charAt(0).toUpperCase() + entry.kind.slice(1)), el('span', 'd' + (entry.error ? ' bad' : ''), describe(entry)));
      const add = el('button', 'small', 'Add ' + KINDS.find((k) => k[0] === entry.kind)[1].toLowerCase());
      add.type = 'button'; add.tabIndex = -1; add.disabled = Boolean(entry.error);
      top.append(icon(KIND_ICON[entry.kind]), mid, add);
      const chips = el('div', 'chips');
      KINDS.forEach(([k, label]) => {
        const c = el('button', '', label);
        c.type = 'button'; c.setAttribute('aria-pressed', String(k === entry.kind));
        c.addEventListener('click', (e) => { e.stopPropagation(); kind = k; refresh(true); input.focus(); });
        chips.append(c);
      });
      box.append(top, chips);
      box.addEventListener('click', submit);
      return box;
    }
    function group(title, rows) {
      if (rows.length) list.append(el('div', 'cmd-group', title), ...rows);
    }

    function render() {
      list.replaceChildren();
      const q = input.value.trim().toLowerCase();
      if (!q) {
        const tips = el('div', 'cmd-tips');
        tips.append(el('p', 'muted', 'Try one of these, then change the words'));
        const chips = el('div', 'chips');
        ['350 lunch', 'Call Hana tomorrow', 'Weight 71.4', 'Ate 200g banana for breakfast', 'Stretch every day'].forEach((t) => {
          const c = el('button', '', t);
          c.type = 'button';
          c.addEventListener('click', () => { input.value = t; mode = 'add'; refresh(true); input.focus(); });
          chips.append(c);
        });
        tips.append(chips);
        if (mode === 'add') list.append(tips);
        group('Go to', pages.slice(0, mode === 'add' ? 0 : 6).map(linkRow));
        if (mode !== 'add') list.append(tips);
        select(0);
        return;
      }
      const hits = pages.filter((p) => (p.title + ' ' + (p.words || '')).toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || p.title.toLowerCase().includes(q)).slice(0, 4);
      const found = results.map(linkRow);
      const adding = entry ? [entryRow()] : [];
      if (mode === 'add') {
        group('Add', adding); group('Already here', found);
      } else {
        group('Go to', hits.map(linkRow)); group('Found', found); group('Add', adding);
      }
      select(0);
    }

    function refresh(now) {
      clearTimeout(timer);
      const text = input.value.trim();
      const id = ++seq;
      if (!text) { entry = null; results = []; kind = null; render(); return; }
      render();
      timer = setTimeout(async () => {
        const p = new URLSearchParams({ text });
        if (kind) p.set('kind', kind);
        const get = (u) => fetch(u, { headers: { Accept: 'application/json' } }).then((r) => r.json()).catch(() => null);
        // The preview is quick, so it's drawn as soon as it lands.
        const found = get('/search?q=' + encodeURIComponent(text));
        const pre = await get('/capture/preview?' + p);
        if (id !== seq) return;
        if (pre) { entry = pre.entry; render(); }
        const f = await found;
        if (id !== seq || !f) return;
        results = f.results;
        if (results.length || mode === 'search') render();
      }, now ? 0 : 140);
    }

    async function submit() {
      if (busy || !entry || entry.error) return;
      busy = true;
      try {
        const r = await fetch('/capture', {
          method: 'POST', headers: { ...csrf(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: input.value, kind: entry.kind }),
        });
        const d = await r.json();
        if (!d.ok) throw new Error(d.error);
        cmd.hidden = true;
        sessionStorage.setItem('lifehub-pending-flash', JSON.stringify({ text: d.message, undo: { kind: d.kind, id: d.id } }));
        window.location.reload();
      } catch (err) {
        window.lifehubToast(err.message && err.message.length < 90 ? err.message : "Couldn't add that. Try again.");
      } finally { busy = false; }
    }

    input.addEventListener('input', () => refresh());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); select(sel + (e.key === 'ArrowDown' ? 1 : -1)); }
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        const o = options()[sel];
        // Typed fast and hit Enter before the preview landed: look again first.
        if (mode === 'add' && input.value.trim() && !entry) { refresh(true); return; }
        if (o) o.click();
      }
    });
    cmd.addEventListener('click', (e) => { if (e.target === cmd) close(); });
    $('[data-cmd-close]', cmd).addEventListener('click', close);
    cmd.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const f = $$('input, button:not([disabled]):not([tabindex="-1"])', cmd);
      const edge = e.shiftKey ? f[0] : f[f.length - 1];
      if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !cmd.hidden) { close(); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); cmd.hidden ? open('search') : close(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey || !cmd.hidden || e.target.closest('input, textarea, select, [contenteditable]')) return;
      if (e.key === '/') { e.preventDefault(); open('search'); }
      if (e.key === 'n') { e.preventDefault(); open('add'); }
    });
    $$('[data-cmd]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); open(b.dataset.cmd); }));

    // The Today field hands its text to the same preview.
    const quick = $('#quick');
    if (quick) quick.addEventListener('submit', (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      const text = quick.elements.text.value;
      quick.elements.text.value = '';
      open('add');
      input.value = text;
      refresh(true);
    });
    if (new URLSearchParams(location.search).has('add')) {
      history.replaceState(null, '', location.pathname);
      open('add');
    }
  }

  // Installable app: the worker only keeps static files and an offline page.
  if ('serviceWorker' in navigator && document.body.dataset.icons) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
})();
