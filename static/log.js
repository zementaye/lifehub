// Logging: the Add sheet and the food picker (also used on a meal's page).
(function () {
  const $ = (s, el) => (el || document).querySelector(s), $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const num = (v) => Math.round(v).toLocaleString('en-US'), one = (v) => String(Math.round((v || 0) * 10) / 10);
  const headers = () => ({ 'Content-Type': 'application/json', 'X-CSRFToken': window.LIFEHUB_CSRF_TOKEN || '' });
  const oops = "Couldn't save that. Check your connection and try again.";
  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!d.ok) throw new Error(d.error || oops);
    return d;
  }
  const say = (err) => window.lifehubToast(err.message && err.message.length < 120 && !/fetch|JSON/i.test(err.message) ? err.message : oops);

  // ── Food picker ───────────────────────────────────────────────────────
  const KEYS = ['calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'];
  function picker(root, addLabel, onAdd) {
    const input = $('.food-search input', root), box = $('.search-results', root), more = $('.packaged', root), codeForm = $('.barcode', root), video = $('video', root);
    let timer = 0, seq = 0, stream = null;
    const tell = (text) => { box.replaceChildren(el('p', 'muted', text)); };

    function amount(food, row) {
      $$('.food-amount', box).forEach((n) => n.remove());
      $$('.search-result', box).forEach((b) => b.setAttribute('aria-pressed', String(b === row)));
      const first = food.portions[0];
      let step = first ? first.grams : 25, unit = first || null;
      const wrap = el('form', 'food-amount'), chips = el('div', 'chips');
      const line = el('div', 'amount-line'), less = el('button', 'secondary', '−'), plus = el('button', 'secondary', '+'), field = el('label'), g = el('input'), total = el('p', 'amount-total');
      const add = el('button', 'go', addLabel);
      add.type = 'submit';
      [less, plus].forEach((b, i) => { b.type = 'button'; b.setAttribute('aria-label', i ? 'More' : 'Less'); b.addEventListener('click', () => { g.value = Math.max(1, Math.round(((parseFloat(g.value) || 0) + (i ? step : -step)) * 10) / 10); draw(); }); });
      g.type = 'text'; g.inputMode = 'decimal'; g.maxLength = 6; g.value = Math.round(first ? first.grams : 100); g.setAttribute('aria-label', 'Grams');
      field.append(g, el('span', '', 'g'));
      const pick = (p, b) => { unit = p; step = p ? p.grams : 25; g.value = p ? Math.round(p.grams) : 100; $$('button', chips).forEach((c) => c.setAttribute('aria-pressed', String(c === b))); draw(); };
      [...food.portions, null].forEach((p) => {
        const b = el('button', '', p ? p.label + ', ' + Math.round(p.grams) + ' g' : '100 g'); b.type = 'button';
        b.setAttribute('aria-pressed', String(p === unit)); b.addEventListener('click', () => pick(p, b)); chips.append(b);
      });
      function draw() {
        const k = (parseFloat(String(g.value).replace(',', '.')) || 0) / 100;
        total.replaceChildren(el('b', '', num(food.calories * k) + ' kcal'), el('span', '', one(food.protein_g * k) + ' g protein, ' + one(food.carbs_g * k) + ' g carbs, ' + one(food.fat_g * k) + ' g fat'));
      }
      g.addEventListener('input', draw);
      wrap.addEventListener('submit', async (e) => {
        e.preventDefault();
        const grams = parseFloat(String(g.value).replace(',', '.'));
        if (!(grams > 0)) { g.focus(); return; }
        add.disabled = true;
        try { await onAdd(food, grams); } catch (err) { say(err); } finally { add.disabled = false; }
      });
      line.append(less, field, plus);
      wrap.append(chips, line, total, add);
      if (food.source === 'estimate') wrap.insertBefore(el('p', 'hint', 'An estimate, worked out from the usual ingredients.'), add);
      if (food.source === 'package') wrap.insertBefore(el('p', 'hint', 'From Open Food Facts, entered by its users. Check it against the label.'), add);
      row.after(wrap); draw();
      wrap.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    function show(foods, open, more) {
      if (!more) box.replaceChildren();
      foods.forEach((f) => {
        const b = el('button', 'search-result'); b.type = 'button';
        const name = el('span', 'sr-name', f.name);
        if (f.source === 'own') name.append(' ', el('span', 'tag', 'Yours'));
        if (f.brand) name.append(' ', el('span', 'tag', f.brand));
        const p = f.portions[0], k = p ? p.grams / 100 : 1;
        b.append(name, el('span', 'sr-macro', p ? p.label + ', ' + Math.round(p.grams) + ' g' : '100 g'), el('b', 'sr-kcal', num(f.calories * k) + ' kcal'));
        b.addEventListener('click', () => amount(f, b)); box.append(b);
      });
      if (open && box.firstChild) box.firstChild.click();
    }
    // extra: packaged products go under what's already listed
    async function get(url, none, open, extra) {
      const id = ++seq;
      const slow = setTimeout(() => { if (id === seq && !extra) tell('Searching…'); }, 250);
      const note = extra && el('p', 'muted packed', 'Looking for packaged products…');
      if (extra) { $$('.packed', box).forEach((n) => n.remove()); box.append(note); }
      try {
        const d = await (await fetch(url)).json();
        if (id !== seq) return;
        const foods = d.results || (d.food ? [d.food] : []);
        if (extra) { if (foods.length) { note.textContent = 'Packaged products'; show(foods, false, true); } else note.textContent = d.error || none; return; }
        foods.length ? show(foods, open) : tell(d.error || none);
      } catch (e) { if (id === seq) { if (extra) note.textContent = "Couldn't reach the product list. Everything above still works."; else tell("Search didn't go through. Try again."); } } finally { clearTimeout(slow); }
    }
    const run = () => {
      const q = input.value.trim();
      more.hidden = q.length < 2;
      if (q.length < 2) { seq++; box.replaceChildren(); return; }
      get('/nutrition/search?q=' + encodeURIComponent(q), 'Not in the food list. Try packaged products, or a simpler word.');
    };
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 160); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); run(); } });
    // Only when asked: the product database doesn't allow search as you type.
    more.addEventListener('click', () => { more.hidden = true; get('/nutrition/search?packaged=1&q=' + encodeURIComponent(input.value.trim()), 'No packaged product by that name.', false, true); });

    const stop = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; video.hidden = true; };
    const lookup = (code) => { stop(); codeForm.hidden = true; more.hidden = true; get('/nutrition/barcode/' + encodeURIComponent(code), 'That barcode has no calories listed.', true); };
    $('[data-scan]', root).addEventListener('click', async () => {
      codeForm.hidden = !codeForm.hidden;
      if (codeForm.hidden) { stop(); return; }
      if (!('BarcodeDetector' in window) || !navigator.mediaDevices) { codeForm.elements.code.focus(); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        video.srcObject = stream; video.hidden = false; await video.play();
        const eye = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
        while (stream) {
          const hit = await eye.detect(video).catch(() => []);
          if (hit.length) { codeForm.elements.code.value = hit[0].rawValue; lookup(hit[0].rawValue); break; }
          await new Promise((r) => setTimeout(r, 180));
        }
      } catch (e) { stop(); codeForm.elements.code.focus(); }
    });
    codeForm.addEventListener('submit', (e) => { e.preventDefault(); const c = codeForm.elements.code.value.replace(/\D/g, ''); if (c.length >= 8) lookup(c); else window.lifehubToast('A barcode has at least 8 digits'); });
    return { clear() { input.value = ''; box.replaceChildren(); more.hidden = true; codeForm.hidden = true; stop(); seq++; }, stop, focus: () => input.focus() };
  }

  // A meal's page: choosing a food fills the page's form and sends it.
  const page = $('[data-picker="page"]');
  if (page) {
    const form = $('#log-form');
    picker(page, form.dataset.label, (food, grams) => {
      form.elements.name.value = (food.brand ? food.brand + ' ' : '') + food.name;
      KEYS.forEach((k) => { form.elements[k].value = food[k]; });
      form.elements.grams.value = grams; form.requestSubmit();
      return new Promise(() => {});
    });
  }

  // ── Add sheet ─────────────────────────────────────────────────────────
  const sheet = $('#log');
  if (sheet) {
    const tabs = $$('.sheet-tabs button', sheet), panes = $$('[data-pane]', sheet), money = $('#sheet-money'), weight = $('#sheet-weight');
    let kind = null, back = null, dirty = false, category = null, loaded = '', busy = false;
    const store = { get: () => { try { return localStorage.getItem('lifehub-add'); } catch (e) { return null; } }, set: (v) => { try { localStorage.setItem('lifehub-add', v); } catch (e) { /* private mode */ } } };
    const h = new Date().getHours(), guess = h >= 4 && h < 11 ? 'breakfast' : h >= 11 && h < 16 ? 'lunch' : h >= 18 && h < 23 ? 'dinner' : 'snack';
    const meal = () => $('[name="log-meal"]:checked', sheet).value;
    const foods = $('#sheet-food') && picker($('[data-picker="sheet"]'), 'Add to today', async (food, grams) => {
      const d = await post('/log', { kind: 'food', meal: meal(), grams, food: Object.assign({}, food, { name: (food.brand ? food.brand + ' ' : '') + food.name }) });
      done(d, true);
    });
    // Food often comes in threes, so the sheet stays open for the next one.
    function done(d, stay) {
      const undo = { kind: d.kind, id: d.id };
      if (stay) { dirty = true; foods.clear(); window.lifehubToast(d.message, { undo: () => window.lifehubUndo(undo) }); load(); return; }
      sessionStorage.setItem('lifehub-pending-flash', JSON.stringify({ text: d.message, undo }));
      sheet.hidden = true; location.reload();
    }
    async function save(form, url, body) {
      if (busy) return;
      busy = true; const b = $('.go', form); b.disabled = true;
      try { done(await post(url, body)); } catch (e) { say(e); } finally { busy = false; b.disabled = false; }
    }
    function again(k, list) {
      return list.map((u) => {
        const b = el('button', k === 'food' ? 'usual-food' : ''); b.type = 'button';
        if (k === 'food') b.append(el('span', 'sr-name', u.name), el('span', 'sr-macro', u.grams + ' g'), el('b', 'sr-kcal', num(u.kcal) + ' kcal')); else b.textContent = u.name + ' ' + num(u.amount);
        b.setAttribute('aria-label', 'Log again: ' + u.name);
        b.addEventListener('click', async () => { b.disabled = true; try { done(await post('/log', { kind: k, again: u.id, meal: k === 'food' ? meal() : undefined }), k === 'food'); } catch (e) { say(e); b.disabled = false; } });
        return b;
      });
    }
    async function load() {
      const m = foods ? meal() : 'snack';
      try {
        const d = await (await fetch('/log/options?meal=' + m)).json();
        const put = (name, nodes) => { const box = $('[data-list="' + name + '"]', sheet); if (box) { box.replaceChildren(...nodes); box.hidden = !nodes.length; } };
        put('expense', again('expense', d.usual.expense)); put('food', again('food', d.usual.food));
        $('[data-currency]', sheet).textContent = d.currency;
        put('categories', d.categories.map((c) => {
          const b = el('button', '', c.name); b.type = 'button'; b.setAttribute('aria-pressed', String(c.id === category));
          b.addEventListener('click', () => { category = category === c.id ? null : c.id; $$('button', b.parentNode).forEach((x) => x.setAttribute('aria-pressed', String(x === b && category !== null))); });
          return b;
        }));
        $('[data-categories]', sheet).dataset.any = d.categories.length ? '1' : '';
        if (d.night && slept && !loaded) { slept.elements.bed.value = d.night.bed; slept.elements.wake.value = d.night.wake; }
        if (weight && d.weight && !weight.elements.weight.value) weight.elements.weight.value = d.weight;
        loaded = m; show(kind, true);
      } catch (e) { /* the forms work without suggestions */ }
    }
    function show(k, quiet) {
      kind = k; store.set(k);
      tabs.forEach((t) => { const on = t.dataset.kind === k; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; if (on && !quiet) t.scrollIntoView({ inline: 'center', block: 'nearest' }); });
      panes.forEach((p) => { p.hidden = !p.dataset.pane.split(' ').includes(k); });
      $('[data-categories]', sheet).hidden = k !== 'expense' || !$('[data-categories]', sheet).dataset.any;
      const ag = $('[data-list="expense"]', sheet); ag.hidden = k !== 'expense' || !ag.children.length;
      $('.go', money).textContent = k === 'income' ? 'Save income' : 'Save expense';
      if (k !== 'food' && foods) foods.stop();
      if (quiet) return;
      const f = $('input:not([type=radio]):not([type=hidden]), textarea', panes.find((p) => !p.hidden));
      if (f && !(k === 'food')) f.focus();
    }
    function open(k) {
      if (!tabs.length) return;
      back = document.activeElement; sheet.hidden = false; document.documentElement.classList.add('locked');
      if (foods) $('[name="log-meal"][value="' + guess + '"]', sheet).checked = true;
      const want = k || store.get();
      show(tabs.some((t) => t.dataset.kind === want) ? want : tabs[0].dataset.kind);
      load();
    }
    function close() {
      sheet.hidden = true; document.documentElement.classList.remove('locked'); if (foods) foods.stop();
      if (dirty) { location.reload(); return; }
      if (back) back.focus();
    }
    $$('[data-log]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); open(b.dataset.log); }));
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => show(t.dataset.kind));
      t.addEventListener('keydown', (e) => { const s = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (s) { const n = tabs[(i + s + tabs.length) % tabs.length]; show(n.dataset.kind, true); n.focus(); } });
    });
    $$('[name="log-meal"]', sheet).forEach((r) => r.addEventListener('change', load));
    $('[data-log-close]', sheet).addEventListener('click', close);
    $('[data-cmd]', sheet).addEventListener('click', () => { sheet.hidden = true; document.documentElement.classList.remove('locked'); });
    sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
    document.addEventListener('keydown', (e) => {
      if (sheet.hidden) return;
      if (e.key === 'Escape') { close(); return; }
      if (e.key !== 'Tab') return;
      const f = $$('button:not([disabled]), input, textarea, a[href]', sheet).filter((n) => n.offsetParent && n.tabIndex >= 0), last = f[f.length - 1];
      if (document.activeElement === (e.shiftKey ? f[0] : last)) { e.preventDefault(); (e.shiftKey ? last : f[0]).focus(); }
    });
    // Swipe the sheet down to put it away
    let y0 = null; const grip = $('.sheet-head', sheet), card = $('.sheet-box', sheet);
    grip.addEventListener('pointerdown', (e) => { if (innerWidth < 861 && !e.target.closest('button')) { y0 = e.clientY; grip.setPointerCapture(e.pointerId); card.style.transition = 'none'; } });
    grip.addEventListener('pointermove', (e) => { if (y0 !== null) card.style.transform = 'translateY(' + Math.max(0, e.clientY - y0) + 'px)'; });
    const drop = (e) => { if (y0 === null) return; const d = e.clientY - y0; y0 = null; card.style.transition = card.style.transform = ''; if (d > 90) close(); };
    grip.addEventListener('pointerup', drop); grip.addEventListener('pointercancel', drop);

    const clean = (v) => v.replace(/[\s,](?=\d{3}\b)/g, '').replace(',', '.');
    money.addEventListener('submit', (e) => { e.preventDefault(); const a = parseFloat(clean(money.elements.amount.value)); if (!(a > 0)) { money.elements.amount.focus(); window.lifehubToast('Add an amount, like 350'); return; } save(money, '/log', { kind, amount: a, title: money.elements.title.value, category_id: category }); });
    if (weight) {
      weight.addEventListener('submit', (e) => { e.preventDefault(); save(weight, '/capture', { kind: 'weight', text: 'weight ' + clean(weight.elements.weight.value) }); });
      $$('[data-by]', weight).forEach((b) => b.addEventListener('click', () => { const f = weight.elements.weight; f.value = (Math.round(((parseFloat(clean(f.value)) || 70) + parseFloat(b.dataset.by)) * 10) / 10).toFixed(1); }));
    }
    $$('[data-pour]', sheet).forEach((b) => b.addEventListener('click', async () => { b.disabled = true; try { done(await post('/rest/water', { ml: parseInt(b.dataset.pour, 10) })); } catch (e) { say(e); b.disabled = false; } }));
    const slept = $('#sheet-sleep'); if (slept) slept.addEventListener('submit', (e) => { e.preventDefault(); save(slept, '/rest/sleep', { bed: slept.elements.bed.value, wake: slept.elements.wake.value }); });
    const said = (id, make) => { const f = $(id); if (f) f.addEventListener('submit', (e) => { e.preventDefault(); save(f, '/capture', make(f.elements)); }); };
    said('#sheet-todo', (f) => ({ kind: 'todo', text: f.text.value }));
    said('#sheet-habit', (f) => ({ kind: 'habit', text: f.text.value + ' ' + f.often.value }));
    said('#sheet-note', (f) => ({ kind: 'note', text: f.text.value }));
    if (new URLSearchParams(location.search).has('add')) { history.replaceState(null, '', location.pathname); open(); }
  }

  // Usual entries on Today: one tap logs it, one tap takes it back.
  $$('[data-again]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      const d = await post('/log', { kind: b.dataset.kind, again: b.dataset.again, meal: b.dataset.meal });
      sessionStorage.setItem('lifehub-pending-flash', JSON.stringify({ text: d.message, undo: { kind: d.kind, id: d.id } })); location.reload();
    } catch (e) { say(e); b.disabled = false; }
  }));

  // ── Workouts: exercise picker and rest timer ──────────────────────────
  const ex = $('#exercise-name-input');
  if (ex) {
    const list = $('#exercise-suggestions'), chips = $$('[data-muscle]'), form = ex.form;
    let all = [], mine = [], muscle = '';
    fetch('/workouts/exercises').then((r) => r.json()).then((d) => { all = d.all; mine = d.mine; draw(); }).catch(() => {});
    const rank = (n, q) => (n.startsWith(q) ? 0 : n.split(/[\s-]+/).some((w) => w.startsWith(q)) ? 1 : 2);
    function draw() {
      const q = ex.value.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean), own = mine.map((n) => n.toLowerCase());
      let hits = all.filter((x) => (!muscle || x[1] === muscle) && words.every((w) => x[0].toLowerCase().includes(w)));
      const known = new Set(all.map((x) => x[0].toLowerCase()));
      if (!muscle) hits = mine.filter((n) => !known.has(n.toLowerCase()) && words.every((w) => n.toLowerCase().includes(w))).map((n) => [n, '', '', 1]).concat(hits);
      const at = (x) => { const i = own.indexOf(x[0].toLowerCase()); return i < 0 ? 99 : i; };
      hits.sort((a, b) => (q ? rank(a[0].toLowerCase(), q) - rank(b[0].toLowerCase(), q) : 0) || at(a) - at(b) || b[3] - a[3] || a[0].length - b[0].length);
      list.replaceChildren(...hits.slice(0, 24).map((x) => {
        const b = el('button', 'autocomplete-item'); b.type = 'button';
        b.append(el('span', 'sr-name', x[0]), el('span', 'sr-macro', [x[1], x[2]].filter(Boolean).join(', ') || 'Yours'));
        b.addEventListener('click', () => { ex.value = x[0]; form.requestSubmit(); }); return b;
      }));
      list.hidden = !hits.length;
    }
    ex.addEventListener('input', draw);
    chips.forEach((c) => c.addEventListener('click', () => { muscle = muscle === c.dataset.muscle ? '' : c.dataset.muscle; chips.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.muscle === muscle))); draw(); }));
  }
  const rest = $('#rest');
  if (rest) {
    const key = 'lifehub-rest', out = $('b', rest), bar = $('i', rest);
    $$('.add-set-form').forEach((f) => f.addEventListener('submit', () => sessionStorage.setItem(key, JSON.stringify({ end: Date.now() + 90000, len: 90000 }))));
    let t = 0;
    const run = () => {
      clearTimeout(t);
      const s = JSON.parse(sessionStorage.getItem(key) || 'null'), left = s ? s.end - Date.now() : 0;
      rest.hidden = left <= 0;
      if (left <= 0) { if (s && left > -3000) { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); window.lifehubToast('Rest over. Next set.'); } sessionStorage.removeItem(key); return; }
      const n = Math.ceil(left / 1000); out.textContent = Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); bar.style.transform = 'scaleX(' + left / s.len + ')';
      t = setTimeout(run, 250);
    };
    $('[data-more]', rest).addEventListener('click', () => { const s = JSON.parse(sessionStorage.getItem(key)); s.end += 30000; s.len = Math.max(s.len, s.end - Date.now()); sessionStorage.setItem(key, JSON.stringify(s)); run(); });
    $('[data-skip]', rest).addEventListener('click', () => { sessionStorage.removeItem(key); run(); });
    run();
  }

  // Personal set-up: move a card up or down
  $$('[data-move]').forEach((b) => b.addEventListener('click', () => {
    const li = b.closest('li'), up = b.dataset.move === 'up', other = up ? li.previousElementSibling : li.nextElementSibling;
    if (!other) return;
    up ? other.before(li) : other.after(li); b.focus();
  }));
})();
