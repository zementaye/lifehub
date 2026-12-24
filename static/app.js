// CSRF protection (Flask-WTF CSRFProtect, added server-side in app.py).
// Rather than hand-editing every one of this app's ~50 <form method=post>
// templates, we read the token base.html renders into a <meta> tag once
// and inject it into every POST form as a hidden field here — new forms
// added later get it for free. The two spots elsewhere in this file that
// POST via fetch()/sendBeacon() (bypassing <form> entirely) send it
// explicitly instead, via window.LIFEHUB_CSRF_TOKEN.
window.LIFEHUB_CSRF_TOKEN = (function () {
  const meta = document.querySelector('meta[name="csrf-token"]');
  return meta ? meta.content : '';
})();

(function () {
  function injectToken(form) {
    if (form.querySelector('input[name="csrf_token"]')) return;
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'csrf_token';
    input.value = window.LIFEHUB_CSRF_TOKEN;
    form.appendChild(input);
  }

  function isPost(form) {
    return (form.getAttribute('method') || '').toLowerCase() === 'post';
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('form').forEach((form) => {
      if (isPost(form)) injectToken(form);
    });
  });

  // Belt-and-suspenders for any form injected into the DOM dynamically
  // after page load (none today, but cheap insurance against a silent
  // CSRF failure if one gets added later).
  document.addEventListener('submit', (e) => {
    if (isPost(e.target)) injectToken(e.target);
  }, true);
})();

// Appearance (Settings): theme and colour. Both are applied before first
// paint by static/theme.js; this wires the controls and stores the choice.
// Theme "system" stores nothing, so the device setting keeps deciding.
(function () {
  const root = document.documentElement;
  document.querySelectorAll('input[name="theme"]').forEach((radio) => {
    radio.checked = radio.value === (localStorage.getItem('lifehub-theme') || 'system');
    radio.addEventListener('change', () => {
      if (radio.value === 'system') localStorage.removeItem('lifehub-theme');
      else localStorage.setItem('lifehub-theme', radio.value);
      window.LIFEHUB_APPLY_THEME();
    });
  });

  const swatches = document.querySelectorAll('.palette-swatch');
  function reflect() {
    swatches.forEach((sw) => {
      const on = sw.dataset.palette === (root.dataset.palette || 'amber');
      sw.classList.toggle('selected', on);
      sw.setAttribute('aria-pressed', String(on));
    });
  }
  swatches.forEach((sw) => sw.addEventListener('click', () => {
    localStorage.setItem('lifehub-palette', sw.dataset.palette);
    window.LIFEHUB_APPLY_THEME();
    reflect();
  }));
  reflect();
})();

// Toasts. Server messages arrive as .flash-msg elements; anything done
// without a page load calls lifehubToast(text, { undo }) for the same look.
(function () {
  function host() {
    let el = document.querySelector('.flash');
    if (!el) {
      el = document.createElement('div');
      el.className = 'flash';
      el.setAttribute('role', 'status');
      (document.querySelector('.shell') || document.body).appendChild(el);
    }
    return el;
  }
  function expire(msg, ms) {
    let timer = setTimeout(leave, ms);
    function leave() {
      msg.classList.add('flash-out');
      setTimeout(() => msg.remove(), 220);
    }
    // Someone reading it, or reaching for Undo, gets as long as they need.
    msg.addEventListener('pointerenter', () => clearTimeout(timer));
    msg.addEventListener('focusin', () => clearTimeout(timer));
    msg.addEventListener('pointerleave', () => { timer = setTimeout(leave, 2500); });
    return leave;
  }

  window.lifehubToast = function (text, opts) {
    const msg = document.createElement('div');
    msg.className = 'flash-msg';
    const span = document.createElement('span');
    span.textContent = text;
    msg.appendChild(span);
    const leave = expire(msg, opts && opts.undo ? 8000 : 4500);
    if (opts && opts.undo) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Undo';
      btn.addEventListener('click', () => { leave(); opts.undo(); });
      msg.appendChild(btn);
    }
    host().appendChild(msg);
  };

  document.addEventListener('DOMContentLoaded', () => {
    if (document.body.classList.contains('auth-page')) return; // stays put there
    document.querySelectorAll('.flash-msg').forEach((msg, i) => expire(msg, 5000 + i * 800));
    const pending = sessionStorage.getItem('lifehub-pending-flash');
    if (!pending) return;
    sessionStorage.removeItem('lifehub-pending-flash');
    const data = JSON.parse(pending);
    window.lifehubToast(data.text, data.undo && { undo: () => window.lifehubUndo(data.undo) });
  });

  // Take back a quick capture, then refresh so every total is right again.
  window.lifehubUndo = function (what) {
    fetch('/capture/undo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': window.LIFEHUB_CSRF_TOKEN || '' },
      body: JSON.stringify(what),
    }).then((r) => r.json()).then((d) => {
      if (!d.ok) { window.lifehubToast('Too late to undo that here. Delete it from its own page.'); return; }
      sessionStorage.setItem('lifehub-pending-flash', JSON.stringify({ text: 'Undone' }));
      window.location.reload();
    }).catch(() => window.lifehubToast('Could not reach the server. Try again.'));
  };
})();

// Habit/to-do checkboxes: tick instantly instead of waiting on a full page
// reload for every click. The click updates the UI right away, and the
// actual save is queued and flushed shortly after (or immediately if the
// user navigates away/closes the tab before that timer fires), so a run of
// quick clicks only costs one request instead of one full reload each.
(function () {
  const forms = document.querySelectorAll('.checklist.interactive .checkbox-form');
  if (!forms.length) return;

  const SAVE_DELAY = 600; // ms of inactivity on an item before we save it
  const pending = new Map(); // itemId -> { url, timer }

  function flush(itemId, useBeacon) {
    const entry = pending.get(itemId);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(itemId);
    // CSRFProtect checks the token in the request body (form-encoded) or
    // the X-CSRFToken header. sendBeacon can't set custom headers, so it
    // gets the token in an urlencoded body instead; fetch uses the header.
    if (useBeacon && navigator.sendBeacon) {
      const body = new Blob(
        ['csrf_token=' + encodeURIComponent(window.LIFEHUB_CSRF_TOKEN || '')],
        { type: 'application/x-www-form-urlencoded' }
      );
      navigator.sendBeacon(entry.url, body);
    } else {
      fetch(entry.url, {
        method: 'POST',
        keepalive: true,
        headers: { 'X-CSRFToken': window.LIFEHUB_CSRF_TOKEN || '' },
      }).then((res) => { if (!res.ok) throw new Error(res.status); }).catch(() => {
        // It didn't save, so don't leave a tick that isn't true.
        entry.revert();
        window.lifehubToast("That didn't save. Check your connection and try again.");
      });
    }
  }

  function flushAll(useBeacon) {
    Array.from(pending.keys()).forEach((id) => flush(id, useBeacon));
  }

  forms.forEach((form) => {
    const li = form.closest('li');
    const btn = form.querySelector('.checkbox-btn');
    const itemId = li ? li.dataset.itemId : null;
    if (!li || !btn || !itemId) return;

    function paint(done) {
      li.classList.toggle('done', done);
      li.classList.toggle('pop', done);
      btn.classList.toggle('checked', done);
      btn.setAttribute('aria-label', done ? 'Mark not done' : 'Mark done');
      document.dispatchEvent(new CustomEvent('lifehub:tick', { detail: { id: itemId, done, li } }));
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();

      const willBeDone = !li.classList.contains('done');
      paint(willBeDone);

      const url = willBeDone ? form.dataset.checkUrl : form.dataset.uncheckUrl;

      const existing = pending.get(itemId);
      if (existing) clearTimeout(existing.timer);
      pending.set(itemId, {
        url,
        revert: () => paint(!willBeDone),
        timer: setTimeout(() => flush(itemId, false), SAVE_DELAY),
      });
    });
  });

  // Make sure anything still pending gets saved if they navigate away or
  // close the tab before its debounce timer fires.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll(true);
  });
  window.addEventListener('pagehide', () => flushAll(true));
})();

// Habit reminder selects: no submit button — changing a select queues a
// save (debounced, so flipping through day + hour only costs one request),
// and anything still pending is flushed immediately if the user navigates
// away or closes the tab before the debounce timer fires. Mirrors the
// checkbox autosave pattern above.
(function () {
  const forms = document.querySelectorAll('.habit-reminder-form[data-autosave]');
  if (!forms.length) return;

  const SAVE_DELAY = 700; // ms of inactivity before we save
  const pending = new Map(); // form -> timer

  function flush(form, useBeacon) {
    const entry = pending.get(form);
    if (!entry) return;
    clearTimeout(entry);
    pending.delete(form);

    const params = new URLSearchParams();
    form.querySelectorAll('select[name]').forEach((sel) => params.set(sel.name, sel.value));

    const indicator = form.querySelector('.save-indicator');
    const showStatus = (ok) => {
      if (!indicator) return;
      indicator.textContent = ok ? 'Saved' : 'Not saved. Try again';
      indicator.classList.toggle('save-indicator-error', !ok);
      indicator.classList.add('show');
      setTimeout(() => indicator.classList.remove('show'), ok ? 1400 : 3000);
    };

    if (useBeacon && navigator.sendBeacon) {
      params.set('csrf_token', window.LIFEHUB_CSRF_TOKEN || '');
      navigator.sendBeacon(form.action, new Blob([params.toString()], { type: 'application/x-www-form-urlencoded' }));
    } else {
      fetch(form.action, {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-CSRFToken': window.LIFEHUB_CSRF_TOKEN || '',
        },
        body: params.toString(),
      }).then((res) => showStatus(res.ok)).catch(() => {
        // Network failure (offline, etc.) — the select value itself hasn't
        // changed, so surface it rather than letting the user believe a
        // choice was saved when it wasn't.
        showStatus(false);
      });
    }
  }

  function flushAll(useBeacon) {
    Array.from(pending.keys()).forEach((form) => flush(form, useBeacon));
  }

  forms.forEach((form) => {
    form.addEventListener('submit', (e) => e.preventDefault());
    form.querySelectorAll('select[name]').forEach((sel) => {
      sel.addEventListener('change', () => {
        clearTimeout(pending.get(form));
        pending.set(form, setTimeout(() => flush(form, false), SAVE_DELAY));
      });
    });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll(true);
  });
  window.addEventListener('pagehide', () => flushAll(true));
})();

// Debounced food search against /nutrition/search, only runs on the nutrition page.
(function () {
  const input = document.getElementById('food-search');
  if (!input) return;

  const resultsBox = document.getElementById('search-results');
  const logForm = document.getElementById('log-form');
  const preview = document.getElementById('log-preview');

  let timer = null;

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) {
      resultsBox.innerHTML = '';
      return;
    }
    timer = setTimeout(() => runSearch(q), 350);
  });

  async function runSearch(q) {
    resultsBox.innerHTML = '<p class="muted">Searching…</p>';
    try {
      const resp = await fetch(`/nutrition/search?q=${encodeURIComponent(q)}`);
      const data = await resp.json();
      renderResults(data.results || []);
    } catch (e) {
      resultsBox.innerHTML = '<p class="muted">Search didn\'t go through. Try again.</p>';
    }
  }

  function renderResults(results) {
    if (results.length === 0) {
      resultsBox.innerHTML = '<p class="muted">No match. Try a simpler word, or add it as your own food.</p>';
      return;
    }
    resultsBox.innerHTML = '';
    results.forEach((r) => {
      const div = document.createElement('button');
      div.type = 'button';
      div.className = 'search-result';
      const tag = r.generic
        ? ''
        : `<span class="tag">${r.brand ? escapeHtml(r.brand) : 'Branded'}</span>`;
      div.innerHTML = `<div class="sr-name">${escapeHtml(r.name)} ${tag}</div>
        <div class="sr-macro">${Math.round(r.calories)} kcal, ${round1(r.protein_g)} g protein, ${round1(r.carbs_g)} g carbs, ${round1(r.fat_g)} g fat per 100 g</div>`;
      div.addEventListener('click', () => {
        resultsBox.querySelectorAll('.search-result').forEach((b) => b.setAttribute('aria-pressed', String(b === div)));
        selectFood(r);
      });
      resultsBox.appendChild(div);
    });
  }

  function selectFood(r) {
    document.getElementById('log-name').value = r.name;
    document.getElementById('log-calories').value = r.calories;
    document.getElementById('log-protein').value = r.protein_g;
    document.getElementById('log-carbs').value = r.carbs_g;
    document.getElementById('log-fat').value = r.fat_g;
    document.getElementById('log-fiber').value = r.fiber_g;
    preview.textContent = `${r.name}, ${Math.round(r.calories)} kcal per 100 g`;
    logForm.style.display = 'flex';
    logForm.dispatchEvent(new CustomEvent('lifehub:food', { detail: r }));
  }

  function round1(n) { return Math.round((n || 0) * 10) / 10; }
  function escapeHtml(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }
})();

// Progress bars get their width here; the numbers are already in the HTML.
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-target-pct]').forEach((el) => {
    const pct = parseFloat(el.dataset.targetPct);
    if (!isNaN(pct)) el.style.width = Math.max(0, Math.min(pct, 100)) + '%';
  });
});

// Menu: a fixed sidebar on wide screens, a sheet from the bottom on phones.
(function () {
  document.addEventListener('DOMContentLoaded', () => {
    const sidebar = document.getElementById('sidebar');
    const toggle = document.getElementById('sidebarToggle');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (!sidebar || !toggle) return;
    function set(open) {
      sidebar.classList.toggle('open', open);
      backdrop.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
      if (open) document.getElementById('sidebarClose').focus();
      else if (sidebar.contains(document.activeElement)) toggle.focus();
    }
    toggle.addEventListener('click', () => set(!sidebar.classList.contains('open')));
    document.getElementById('sidebarClose').addEventListener('click', () => set(false));
    backdrop.addEventListener('click', () => set(false));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sidebar.classList.contains('open')) set(false);
    });
  });
})();

// Deleted note cards fade out while the request runs, then the page reloads.
function getNoteDeleteCards(form) {
  if (form.classList.contains('note-delete-form')) {
    const card = form.closest('.note-card');
    return card ? [card] : [];
  }
  if (form.id === 'notes-bulk-form') {
    return Array.from(document.querySelectorAll('#notes-grid .note-select-box:checked'))
      .map((b) => b.closest('.note-card'))
      .filter(Boolean);
  }
  return [];
}

// Shared delete/destructive-action confirmation modal (see the markup in
// base.html). Any form with data-confirm="..." uses this instead of the
// native browser confirm() popup, so every page's confirmation looks and
// behaves the same. Runs in the capture phase so it intercepts the first
// (unconfirmed) submit attempt before the "saving…" handler below ever
// sees it; the real, confirmed submit is a second dispatch that's let
// through and handled normally (loading overlay, button spinner, etc).
(function () {
  const overlay = document.getElementById('confirm-modal-overlay');
  if (!overlay) return;
  const titleEl = document.getElementById('confirm-modal-title');
  const subEl = document.getElementById('confirm-modal-sub');
  const okBtn = document.getElementById('confirm-modal-ok');
  const cancelBtn = document.getElementById('confirm-modal-cancel');
  let pendingForm = null;
  let returnTo = null;

  function open(form) {
    pendingForm = form;
    titleEl.textContent = form.dataset.confirm;

    // Most confirmations are permanent deletes (the default look: red
    // "Delete" button, "This can't be undone."). A form can opt into a
    // milder, reversible-action look via data-confirm-ok (button label)
    // and data-confirm-danger="false" — e.g. "Make admin", "Suspend",
    // "Log out everywhere" aren't destructive and shouldn't be styled or
    // worded as if they were.
    const isDanger = form.dataset.confirmDanger !== 'false';
    okBtn.textContent = form.dataset.confirmOk || 'Delete';
    okBtn.classList.toggle('confirm-modal-danger', isDanger);

    const note = form.dataset.confirmNote !== undefined
      ? form.dataset.confirmNote
      : (isDanger ? "This can't be undone." : '');
    subEl.textContent = note;
    subEl.style.display = note ? '' : 'none';

    overlay.style.display = 'flex';
    returnTo = document.activeElement;
    cancelBtn.focus();
  }
  function close() {
    if (pendingForm && returnTo) returnTo.focus();
    pendingForm = null;
    overlay.style.display = 'none';
  }

  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement) || !form.dataset.confirm) return;
    if (form.dataset.confirmed === '1') {
      delete form.dataset.confirmed; // this is the real, already-confirmed submit — let it through
      return;
    }
    e.preventDefault();
    open(form);
  }, true);

  cancelBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => {
    if (overlay.style.display === 'none') return;
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { // keep focus on the two answers
      e.preventDefault();
      (document.activeElement === cancelBtn ? okBtn : cancelBtn).focus();
    }
  });
  okBtn.addEventListener('click', () => {
    const form = pendingForm;
    if (!form) return;
    close();

    const cards = getNoteDeleteCards(form);
    if (cards.length === 0) {
      // Ordinary delete (habits, budget, users, etc.): a normal submit.
      form.dataset.confirmed = '1';
      form.requestSubmit ? form.requestSubmit() : form.submit();
      return;
    }

    const formData = new FormData(form);
    cards.forEach((card) => card.classList.add('leaving'));
    fetch(form.action, { method: 'POST', body: formData }).then((res) => {
      if (!res.ok) throw new Error(res.status);
      sessionStorage.setItem('lifehub-pending-flash', JSON.stringify({
        text: cards.length === 1 ? 'Note deleted' : `${cards.length} notes deleted`,
      }));
      window.location.reload();
    }).catch(() => {
      cards.forEach((card) => card.classList.remove('leaving'));
      window.lifehubToast("Couldn't delete. Check your connection and try again.");
    });
  });

  // Safety net if the page is restored from bfcache mid-confirm.
  window.addEventListener('pageshow', close);
})();

// Global "saving…" state for every ordinary form submit (Save/Add/Renew/
// Delete/etc. across the whole app). These are all full-page POSTs, so
// without this nothing on screen shows a request is in flight until the
// reload lands — inviting duplicate clicks/submits on a slow connection.
// Opts out automatically for the habit/to-do checkbox forms above, which
// already have their own instant-feedback handling.
(function () {
  const overlay = document.createElement('div');
  overlay.className = 'page-loading-overlay';
  overlay.innerHTML = '<div class="page-loading-text" role="status">Saving…</div>';
  const textEl = overlay.querySelector('.page-loading-text');

  function mountOverlay() {
    if (!overlay.isConnected) document.body.appendChild(overlay);
  }
  if (document.body) {
    mountOverlay();
  } else {
    document.addEventListener('DOMContentLoaded', mountOverlay);
  }

  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.classList.contains('checkbox-form')) return; // handled elsewhere, optimistic UI
    if (form.dataset.noLoading !== undefined) return; // explicit opt-out
    if (e.defaultPrevented) return; // some other handler already took over

    const clicked = e.submitter; // the actual button that triggered this submit, if any
    if (clicked && clicked.tagName === 'BUTTON') {
      clicked.classList.add('btn-loading');
    }
    // Disable every submit button on the page (not just this form's) so a
    // second action can't fire while this one is still in flight.
    document.querySelectorAll('form button').forEach((b) => {
      if (b.type !== 'button') b.disabled = true;
    });
    // A form can override the overlay's wording via data-loading-text — the
    // AI forms use this since a Gemini round-trip is a lot longer than a
    // normal save and "Thinking…" sets that expectation better than "Saving…".
    // Delete actions get their own wording too: every delete form either
    // goes through the shared confirm modal with the default "Delete"
    // button label, or explicitly overrides it (e.g. "Delete user",
    // "Delete my account") — non-destructive confirmations always set a
    // different label (Suspend, Make admin, Log out everywhere, etc.), so
    // checking that label tells us this is actually a delete without
    // needing every template to opt in individually.
    let loadingText = form.dataset.loadingText;
    if (!loadingText && form.dataset.confirm) {
      const confirmLabel = form.dataset.confirmOk || 'Delete';
      if (/^(delete|remove)/i.test(confirmLabel)) {
        loadingText = 'Deleting…';
      }
    }
    textEl.textContent = loadingText || 'Saving…';
    mountOverlay();
    overlay.classList.add('visible');
  });

  // If the page is served from bfcache (back/forward) with the overlay
  // still showing from a previous submit, clear it so the UI isn't stuck.
  window.addEventListener('pageshow', () => {
    overlay.classList.remove('visible');
    document.querySelectorAll('form button:disabled').forEach((b) => {
      b.disabled = false;
      b.classList.remove('btn-loading');
    });
  });
})();

// AI assistant popup (Ask / Quick Add), opened from the top bar. The markup lives in base.html (#ai-fab / #ai-popup), only
// rendered for logged-in users. Talks to the JSON endpoints in app.py
// (/api/ai/chat, /api/ai/quick-add) rather than the classic form-post
// /ai/chat and /ai/quick-add pages, since this widget is on every page.
(function () {
  const fab = document.getElementById('ai-fab');
  const popup = document.getElementById('ai-popup');
  if (!fab || !popup) return;

  const closeBtn = document.getElementById('ai-popup-close');
  const tabs = popup.querySelectorAll('.ai-tab');
  const panes = popup.querySelectorAll('.ai-pane');

  function open() {
    popup.hidden = false;
    // Force a reflow so the .open transition actually plays instead of
    // jumping straight to the end state.
    void popup.offsetWidth;
    popup.classList.add('open');
    fab.setAttribute('aria-expanded', 'true');
    const activePane = popup.querySelector('.ai-pane:not([hidden])');
    const input = activePane && activePane.querySelector('textarea');
    if (input) input.focus();
  }
  function close() {
    popup.classList.remove('open');
    fab.setAttribute('aria-expanded', 'false');
    window.setTimeout(() => { popup.hidden = true; }, 180);
  }

  fab.addEventListener('click', () => {
    popup.classList.contains('open') ? close() : open();
  });
  if (closeBtn) closeBtn.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && popup.classList.contains('open')) close();
  });
  document.addEventListener('click', (e) => {
    if (!popup.classList.contains('open')) return;
    if (popup.contains(e.target) || fab.contains(e.target)) return;
    close();
  });

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      tabs.forEach((t) => { t.classList.remove('active'); t.setAttribute('aria-selected', 'false'); });
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      panes.forEach((p) => { p.hidden = p.dataset.pane !== tab.dataset.tab; });
      const activePane = popup.querySelector(`.ai-pane[data-pane="${tab.dataset.tab}"]`);
      const input = activePane && activePane.querySelector('textarea');
      if (input) input.focus();
    });
  });

  // Auto-grow each textarea up to the CSS max-height, then let it scroll.
  function autoGrow(el) {
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  }

  function addMessage(thread, text, kind) {
    const div = document.createElement('div');
    div.className = 'ai-msg ai-msg-' + kind;
    div.textContent = text;
    thread.appendChild(div);
    thread.scrollTop = thread.scrollHeight;
    return div;
  }

  async function postJSON(url, body) {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': window.LIFEHUB_CSRF_TOKEN || '',
      },
      body: JSON.stringify(body),
    });
    return resp.json();
  }

  function wireForm(formId, threadId, { buildBody, onResult }) {
    const form = document.getElementById(formId);
    if (!form) return;
    const thread = document.getElementById(threadId);
    const textarea = form.querySelector('textarea');
    const button = form.querySelector('button[type="submit"]');

    textarea.addEventListener('input', () => autoGrow(textarea));
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        form.requestSubmit();
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const value = textarea.value.trim();
      if (!value) return;

      addMessage(thread, value, 'user');
      textarea.value = '';
      autoGrow(textarea);
      textarea.disabled = true;
      button.disabled = true;
      const thinking = addMessage(thread, 'Thinking…', 'thinking');

      try {
        const data = await postJSON(form.action, buildBody(value));
        thinking.remove();
        onResult(thread, data);
      } catch (err) {
        thinking.remove();
        addMessage(thread, "Couldn't reach the server. Try again.", 'error');
      } finally {
        textarea.disabled = false;
        button.disabled = false;
        textarea.focus();
      }
    });
  }

  const askForm = document.getElementById('ai-ask-form');
  if (askForm) askForm.action = '/api/ai/chat';
  wireForm('ai-ask-form', 'ai-ask-thread', {
    buildBody: (question) => ({ question }),
    onResult: (thread, data) => {
      if (data.ok) {
        addMessage(thread, data.answer || '(no answer)', 'bot');
      } else {
        addMessage(thread, data.error || 'Something went wrong.', 'error');
      }
    },
  });

  const qaForm = document.getElementById('ai-qa-form');
  if (qaForm) qaForm.action = '/api/ai/quick-add';
  wireForm('ai-qa-form', 'ai-qa-thread', {
    buildBody: (text) => ({ text }),
    onResult: (thread, data) => {
      if (data.ok) {
        (data.messages || []).forEach((m) => addMessage(thread, m, 'bot'));
      } else {
        addMessage(thread, data.error || 'Something went wrong.', 'error');
      }
    },
  });

  // Mic input for both tabs — press to record, press again to stop, and
  // the clip is transcribed straight into the textarea. Unlike Notes'
  // voice recorder (record → preview → optionally attach the file itself
  // to the saved note), there's nothing to keep here: this always
  // transcribes and only ever produces text, so it's a much smaller,
  // single-purpose version of that same record/upload flow rather than a
  // reuse of the Notes component itself.
  function initMicToText(micBtn, textarea, statusEl) {
    if (!micBtn || !textarea) return;
    let mediaRecorder = null;
    let stream = null;
    let chunks = [];
    let autoStopTimeout = null;

    function setStatus(msg) {
      if (statusEl) statusEl.textContent = msg || '';
    }
    function setRecordingUI(isRecording) {
      micBtn.classList.toggle('recording', isRecording);
      micBtn.title = isRecording ? 'Stop recording' : 'Record voice input';
    }
    function extensionFor(mimeType) {
      if (!mimeType) return 'webm';
      if (mimeType.indexOf('mp4') !== -1) return 'mp4';
      if (mimeType.indexOf('ogg') !== -1) return 'ogg';
      if (mimeType.indexOf('wav') !== -1) return 'wav';
      return 'webm';
    }
    function stopStreamTracks() {
      if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
    }

    function transcribe(blob, mimeType) {
      setStatus('Transcribing…');
      const formData = new FormData();
      formData.append('audio', blob, 'voice-input.' + extensionFor(mimeType));
      fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'X-CSRFToken': window.LIFEHUB_CSRF_TOKEN || '' },
        body: formData,
      }).then((r) => r.text().then((bodyText) => ({ status: r.status, bodyText })))
        .then(({ status, bodyText }) => {
          let data;
          try {
            data = JSON.parse(bodyText);
          } catch (parseErr) {
            console.error('AI transcribe: non-JSON response, status', status, bodyText.slice(0, 500));
            setStatus(status === 401 || status === 403
              ? 'Session expired — reload and try again.'
              : 'Unexpected server response — try again.');
            return;
          }
          if (!data.ok) { setStatus(data.error || 'Transcription failed.'); return; }
          if (!data.text) { setStatus('No speech detected.'); return; }
          textarea.value = textarea.value.trim() ? textarea.value.trim() + ' ' + data.text : data.text;
          textarea.dispatchEvent(new Event('input', { bubbles: true }));
          setStatus('');
          textarea.focus();
        }).catch((err) => {
          console.error('AI transcribe request error:', err);
          setStatus('Transcription failed — check your connection.');
        });
    }

    micBtn.addEventListener('click', () => {
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStatus("Your browser doesn't support in-browser recording.");
        return;
      }
      navigator.mediaDevices.getUserMedia({ audio: true }).then((mic) => {
        stream = mic;
        chunks = [];
        mediaRecorder = new MediaRecorder(stream);
        mediaRecorder.addEventListener('dataavailable', (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        });
        mediaRecorder.addEventListener('stop', () => {
          stopStreamTracks();
          setRecordingUI(false);
          if (autoStopTimeout) { clearTimeout(autoStopTimeout); autoStopTimeout = null; }
          if (!chunks.length) return;
          const mimeType = mediaRecorder.mimeType || 'audio/webm';
          transcribe(new Blob(chunks, { type: mimeType }), mimeType);
        });
        mediaRecorder.start();
        setRecordingUI(true);
        setStatus('Listening…');
        // Safety cap so a forgotten open mic doesn't record indefinitely.
        autoStopTimeout = window.setTimeout(() => {
          if (mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop();
        }, 120000);
      }).catch((err) => {
        console.error('getUserMedia failed:', err && err.name, err && err.message, err);
        setStatus("Couldn't access your microphone — check the browser permission.");
      });
    });
  }

  initMicToText(
    document.getElementById('ai-ask-mic'),
    document.getElementById('ai-ask-input'),
    document.getElementById('ai-ask-mic-status')
  );
  initMicToText(
    document.getElementById('ai-qa-mic'),
    document.getElementById('ai-qa-input'),
    document.getElementById('ai-qa-mic-status')
  );
})();
