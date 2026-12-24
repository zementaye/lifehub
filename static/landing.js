// The landing page's motion. Scrolling is the timeline: it moves the hour,
// the light, the camera and the cards, so nothing runs away from the reader.
(function () {
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.add('js');
  const clamp = (v) => Math.max(0, Math.min(1, v)), mix = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t);

  const day = $('#day'), beats = $$('.beat'), tall = innerWidth < 861, shades = $$('.shade');
  // Five views of the same road. The camera slides across to the right, rises
  // straight up until it's a map, falls diagonally to the cliffs, then backs
  // away until all of it is in sight. at: how much of the road is lit.
  const wide = [
    { mood: .1, eye: [-15, 4, 27], at: [3, 4.4, -6], fov: 42, roll: 0, shift: 0, lift: 0, go: .12, side: 0 },
    { mood: .6, eye: [19, 7, 5], at: [-3, 2.6, -12], fov: 44, roll: -.06, shift: .36, lift: 0, go: .42, side: 1 },
    { mood: 1.05, eye: [0, 46, -20], at: [0, 0, -22], fov: 46, roll: .02, shift: .32, lift: 0, go: .58, side: 1 },
    { mood: 2, eye: [15, 15, -12], at: [-4, 9.5, -44], fov: 46, roll: .09, shift: -.14, lift: .1, go: .74, side: 2 },
    { mood: 2.97, eye: [4, 24, 20], at: [1, 8, -28], fov: 50, roll: 0, shift: 0, lift: .5, go: .97, side: 3 },
  ];
  const small = [
    { eye: [-15, 5, 27], at: [0, 3.2, -4], fov: 62, lift: .3 }, { eye: [15, 9, 11], at: [-1, 2.6, -10], fov: 62, shift: 0, lift: .36 },
    { eye: [0, 54, -16], at: [0, 0, -18], fov: 58, shift: 0, lift: .3 }, { eye: [17, 16, -8], at: [4, 8.6, -40], fov: 62, shift: 0, lift: -.34 }, { eye: [2, 28, 24], at: [0, 8, -26], fov: 60, lift: .34 },
  ];
  const keys = tall ? wide.map((k, i) => Object.assign({}, k, small[i])) : wide;
  const STOPS = [.12, .26, .42, .58, .74, .92];
  // Which way the words leave and arrive, in step with the camera: x, y, scale
  const OUT = [[-1, 0, 0], [0, 1, 0], [.8, -.8, 0], [0, 0, -.35], [0, 0, 0]], IN = [[0, 0, 0], [1, 0, 0], [0, -1, 0], [-.8, .8, 0], [0, 0, .5]];
  // Who lives here: geladas on a rock, a walia ibex on its pinnacle, two
  // Ethiopian wolves on the road, bearded vultures overhead.
  const animals = [
    { k: 'gelada', x: -6.2, z: 21.2, yaw: 2.5, s: .95 }, { k: 'gelada', x: -5.1, z: 21.7, yaw: 1.2, s: .72 }, { k: 'gelada', x: -6.6, z: 22.3, yaw: -2.4, s: .55 },
    { k: 'ibex', x: 12.7, z: -21.6, yaw: 2.6, s: 1.15 },
    { k: 'wolf', road: [.17, .40], speed: .03, s: 1.2, side: .55, off: .35 }, { k: 'wolf', road: [.17, .40], speed: .03, s: 1, side: -.5, off: .31 },
    { k: 'vulture', x: -2, y: 27, z: -20, r: 9, fly: .16, s: 2.2 }, { k: 'vulture', x: 6, y: 22, z: -30, r: 12, fly: -.12, s: 2.2, off: 2 }, { k: 'vulture', x: -6, y: 17, z: -30, r: 9, fly: .14, s: 1.6, off: 4 },
  ];
  // A phone sees a narrower slice, so the geladas sit nearer the road there
  if (tall) [[-9.8, 14.4], [-9, 13.6], [-10.7, 14.6]].forEach((at, i) => { [animals[i].x, animals[i].z] = at; });
  // Built once the page is up and quiet; the picture behind it stands in until then
  let m = null;
  const canvas = $('.stage canvas');
  function build() {
    m = window.Road && Road(canvas, { stops: STOPS, to: .97, lit: 1, mood: .1, animals, models: canvas.dataset.models, cam: Object.assign({}, keys[0], { eye: keys[0].eye.slice(), at: keys[0].at.slice() }) });
    if (!m) return;
    if (!calm && matchMedia('(hover: hover)').matches) {
      addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - .5; }, { passive: true });
      m.step = (dt) => { nudge += (mx * -.05 - nudge) * (1 - Math.exp(-dt * 2)); m.cam.shift = shift + nudge; };
    }
    show(Math.max(0, p)); if (m.still) m.frame();
  }
  addEventListener('load', () => (window.requestIdleCallback ? requestIdleCallback(build, { timeout: 600 }) : setTimeout(build, 120)));

  const clock = $('#clock'), track = $('#track'), typed = $('#typed'), got = $('.got'), perDay = $('#per-day'), kg = $('#kg'), line = $('#line'), ticks = $$('.ticks .t');
  const hours = [6.2, 7.5, 12.6, 18.2, 21.5], words = typed.textContent;
  let target = 0, p = -1, mx = 0, shift = 0, nudge = 0;
  const N = beats.length - 1;

  function show(v) {
    // Hold on each beat, travel between them
    const s = v * N, i = Math.min(N - 1, Math.floor(s)), f = s - i, t = ease(clamp((f - .3) / .55)), a = keys[i], b = keys[i + 1];
    beats.forEach((el, k) => {
      const d = s - k, gone = k === N ? 0 : clamp((d - (k ? .42 : .3)) / .2), come = k === 0 ? 1 : clamp((d + .34) / .22), o = Math.min(come, 1 - gone);
      if (o <= .01) { if (el.classList.contains('on')) el.classList.remove('on'); return; }
      const w = d < 0 ? IN[k] : OUT[k], far = calm ? 0 : d < 0 ? Math.pow(1 - come, 2) : gone * gone;
      el.classList.add('on');
      el.style.setProperty('--o', o.toFixed(3));
      el.style.setProperty('--x', (w[0] * far * innerWidth * .5).toFixed(1) + 'px');
      el.style.setProperty('--y', (w[1] * far * innerHeight * .55).toFixed(1) + 'px');
      el.style.setProperty('--z', (1 + w[2] * far).toFixed(3));
    });
    shades.forEach((el, k) => { const o = (a.side === k ? 1 - t : 0) + (b.side === k ? t : 0); el.style.opacity = o.toFixed(3); el.style.visibility = o < .004 ? 'hidden' : 'visible'; });
    const h = mix(hours[i], hours[i + 1], t);
    const at = Math.floor(h) + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0'); if (clock.textContent !== at) clock.textContent = at;
    track.style.transform = 'scaleX(' + v + ')';
    ticks.forEach((el, k) => el.classList.toggle('yes', s > .7 + k * .12));
    const w = clamp((s - 1.66) / .26); typed.textContent = words.slice(0, Math.round(w * words.length)) || '\u200b';
    got.classList.toggle('yes', w >= 1);
    perDay.textContent = Math.round(mix(2337, 2294, clamp((s - 1.94) / .06))).toLocaleString('en-US');
    const l = clamp((s - 2.66) / .34); line.style.setProperty('--p', l); kg.textContent = mix(74.4, 71.2, l).toFixed(1);
    if (!m) return;
    m.mood = mix(a.mood, b.mood, t);
    const c = m.cam, arc = Math.sin(t * Math.PI);
    for (let k = 0; k < 3; k++) { c.eye[k] = mix(a.eye[k], b.eye[k], t); c.at[k] = mix(a.at[k], b.at[k], t); }
    // Lean into each move, the way anything that flies does
    c.eye[1] += arc * [3, 0, 4, 6][i]; c.roll = mix(a.roll, b.roll, t) + (calm ? 0 : arc * [-.10, 0, .16, 0][i]);
    c.fov = mix(a.fov, b.fov, t); shift = mix(a.shift, b.shift, t); c.lift = mix(a.lift, b.lift, t); c.shift = shift + nudge;
    // The road lights up with what's on the card
    let go = i === 0 && s < .7 ? mix(.02, .12, clamp(s / .1 + .8)) : mix(a.go, b.go, clamp((f - .62) / .38));
    if (s >= .7 && s < 1.5) go = [.12, .26, .34, .42][ticks.filter((x) => x.classList.contains('yes')).length];
    m.reach(go);
  }
  const real = $('#real'), reel = $('#reel'), shots = $$('.reel figure');
  function read() {
    const r = day.getBoundingClientRect(), room = r.height - innerHeight;
    target = room > 0 ? clamp(-r.top / room) : 0;
    $('#top').classList.toggle('solid', r.bottom < 80);
    if (!calm) {
      // Scrolling down moves the screens sideways, each climbing as it crosses
      const q = real.getBoundingClientRect(), v = clamp(-q.top / Math.max(1, q.height - innerHeight));
      real.style.setProperty('--p', v.toFixed(4));
      reel.style.transform = 'translate3d(' + (-v * (reel.scrollWidth - innerWidth)).toFixed(1) + 'px,0,0)';
      if (q.top < innerHeight && q.bottom > 0) shots.forEach((el) => { const x = el.getBoundingClientRect(); el.style.setProperty('--s', Math.max(-1, Math.min(1, (x.left + x.width / 2) / innerWidth - .5)).toFixed(3)); });
    }
    if (!run) step();
  }
  // Follow the scroll with a little weight, then stop until it moves again
  let run = 0, before = 0;
  function step(now) {
    const k = run && before ? 1 - Math.exp(-(now - before) / 110) : .14;
    before = now || 0; run = 0;
    const d = target - p;
    p = p < 0 || calm || Math.abs(d) < .0004 ? target : p + d * k;
    show(p);
    if (m && m.still) m.frame();
    if (p !== target) run = requestAnimationFrame(step); else before = 0;
    // Full speed while you scroll, half when only the birds are moving
    if (m) m.fps = run ? 0 : 30;
  }
  addEventListener('scroll', read, { passive: true }); addEventListener('resize', read);
  read();

  // The week: an ibex walks the ridge, and each day lights as it passes
  const climb = $('#climb'), ridge = $('#ridge'), ibex = $('#ibex'), foot = ibex.firstElementChild, peaks = $$('.peak'), days = ridge.dataset.days.split(',').map(Number);
  const pts = [[0, 290]].concat(days.map((n, i) => [(i + .5) / 7 * 1000, 400 - (60 + n * 45)]), [[1000, 110]]);
  // Height of the ridge at x, on the same curve the drawing uses
  function up(x) {
    let i = 0; while (i < pts.length - 2 && x > pts[i + 1][0]) i++;
    const [a, y] = pts[i], [b, z] = pts[i + 1], q = clamp((x - a) / (b - a)); let lo = 0, hi = 1;
    for (let k = 0; k < 14; k++) { const t = (lo + hi) / 2; if (1.5 * t * (1 - t) + t * t * t < q) lo = t; else hi = t; }
    return y + (z - y) * lo * lo * (3 - 2 * lo);
  }
  let pose = -1;
  function walk(v) {
    const w = ridge.clientWidth, h = ridge.clientHeight, size = ibex.clientWidth, edge = size * .55 / w * 1000, x = mix(edge, Math.min(1000 - edge, 6.5 / 7 * 1000), v), y = up(x) / 400 * h, g = size * .2 / w * 1000;
    const tilt = Math.atan2((up(x + g) - up(x - g)) / 400 * h, 2 * g / 1000 * w), px = x / 1000 * w;
    ibex.style.transform = 'translate3d(' + (px - size / 2).toFixed(1) + 'px,' + (y - size * .97).toFixed(1) + 'px,0) rotate(' + Math.max(-.4, Math.min(.4, tilt * .8)).toFixed(3) + 'rad)';
    const f = Math.floor(px / (size * .085)) % 8; if (f !== pose) { pose = f; foot.setAttribute('href', foot.getAttribute('href').replace(/#.*/, '#ibex' + f)); }
    let done = 0; peaks.forEach((el, i) => { const yes = v >= .97 || x >= pts[i + 1][0] - 24; el.classList.toggle('yes', yes); if (yes) done += days[i]; });
    $('#cl-h').textContent = done; $('#cl-m').textContent = (Math.round(8450 * v / 10) * 10).toLocaleString('en-US');
  }
  const land = $('#ethiopia'), bird = $('#bird'), wolf = $('#wolf'), paws = wolf.firstElementChild;
  let step2 = -1;
  function below() {
    const c = climb.getBoundingClientRect();
    if (calm) walk(1); else if (c.top < innerHeight && c.bottom > 0) walk(clamp((-c.top + innerHeight * .12) / Math.max(1, c.height - innerHeight * .95)));
    const e = land.getBoundingClientRect(); if (calm || e.top > innerHeight || e.bottom < 0) return;
    // The vulture crosses against the scroll; the wolf trots along its slab
    const v = clamp((innerHeight - e.top) / (innerHeight + e.height)), room = wolf.parentNode.clientWidth - wolf.clientWidth, x = clamp((v - .25) / .5) * room * .8;
    bird.style.transform = 'translate3d(' + (mix(.25, -1, v) * innerWidth).toFixed(1) + 'px,' + (mix(0, .34, v) * e.height).toFixed(1) + 'px,0) scaleX(-1)';
    wolf.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0)';
    const f = Math.floor(x / (wolf.clientWidth * .07)) % 8; if (f !== step2) { step2 = f; paws.setAttribute('href', paws.getAttribute('href').replace(/#.*/, '#wolf' + f)); }
  }
  addEventListener('scroll', below, { passive: true }); addEventListener('resize', below); below();
  const seen = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) $$('.ground').forEach((n, i) => setTimeout(() => n.classList.add('in'), i * 130)); }), { threshold: .3 });
  seen.observe($('.grounds'));

  // The tools: pick one, or let it walk through them until you do.
  const tabs = $$('.names button'), views = $$('.views > div'), names = $('.names');
  let now = 0, timer = 0, mine = false;
  function pick(i, focus) {
    now = (i + tabs.length) % tabs.length;
    tabs.forEach((t, k) => { t.setAttribute('aria-selected', String(k === now)); t.tabIndex = k === now ? 0 : -1; views[k].classList.toggle('on', k === now); });
    if (focus) tabs[now].focus({ preventScroll: true });
    if (names.scrollWidth > names.clientWidth) names.scrollTo({ left: tabs[now].offsetLeft - 20, behavior: calm ? 'auto' : 'smooth' });
  }
  const stop = () => { mine = true; clearInterval(timer); };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => { stop(); pick(i); });
    t.addEventListener('mouseenter', () => { if (tall) return; stop(); if (i !== now) pick(i); });
    t.addEventListener('focus', () => { stop(); if (i !== now) pick(i); });
    t.addEventListener('keydown', (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); stop(); pick(i + d, true); } });
  });
  new IntersectionObserver((es) => {
    clearInterval(timer);
    if (es[0].isIntersecting && !mine && !calm) { pick(0); timer = setInterval(() => pick(now + 1), 3200); }
  }, { threshold: .35 }).observe($('.views'));
})();
