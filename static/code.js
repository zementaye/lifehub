// The email code: six boxes over one field, sent as soon as it's full.
// Right: the boxes turn green one by one, close into a tick, and the road
// beside them lights up. Wrong: they shake, the phone buzzes, and they clear.
(function () {
  const form = document.getElementById('code-form'); if (!form) return;
  const input = document.getElementById('code'), boxes = Array.from(form.querySelectorAll('.code-boxes i')), said = document.getElementById('code-said');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* not on this device */ } };
  let busy = false;
  form.classList.add('live');
  function draw() {
    const v = input.value;
    boxes.forEach((b, i) => { if (b.textContent !== (v[i] || '')) { b.textContent = v[i] || ''; b.classList.toggle('in', !!v[i]); } b.classList.toggle('at', !busy && document.activeElement === input && i === Math.min(v.length, 5)); });
  }
  async function wrong(text, dead) {
    form.classList.remove('checking'); form.classList.add('wrong'); said.textContent = text;
    buzz([70, 45, 70, 45, 130]);
    await wait(calm ? 700 : 620);
    form.classList.remove('wrong'); input.value = ''; busy = false; input.readOnly = false; draw();
    if (dead) { form.querySelector('.code-field').hidden = true; const b = document.querySelector('#code-again button'); b.classList.remove('secondary'); b.focus(); } else input.focus();
  }
  async function right(next) {
    form.classList.remove('checking'); form.classList.add('right'); said.textContent = '';
    buzz(35);
    if (window.lifehubArrive) window.lifehubArrive();
    document.getElementById('code-title').textContent = "You're in"; document.getElementById('code-intro').textContent = 'Your email is confirmed.';
    document.getElementById('code-again').hidden = true; document.querySelector('.auth-links').hidden = true;
    await wait(calm ? 900 : 2500);
    location.assign(next);
  }
  async function send() {
    if (busy) return;
    busy = true; input.readOnly = true; said.textContent = ''; form.classList.add('checking'); draw();
    try {
      const r = await fetch(location.pathname, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': document.querySelector('meta[name="csrf-token"]').content }, body: JSON.stringify({ code: input.value }) });
      const d = await r.json();
      if (d.ok) await right(d.next); else await wrong(d.error || 'Something went wrong. Try again.', d.dead);
    } catch (e) {
      // Not a wrong code, so keep it and don't shake
      busy = false; input.readOnly = false; form.classList.remove('checking'); said.textContent = "Couldn't reach LifeHub. Check your connection, then press Enter."; draw();
    }
  }
  input.addEventListener('input', () => {
    // Accepts "123 456" and a whole pasted line
    input.value = input.value.replace(/\D/g, '').slice(0, 6); if (input.value) said.textContent = ''; draw();
    if (input.value.length === 6) send();
  });
  ['focus', 'blur'].forEach((n) => input.addEventListener(n, draw));
  form.addEventListener('submit', (e) => { e.preventDefault(); if (input.value.length === 6) send(); });
  draw();
})();
