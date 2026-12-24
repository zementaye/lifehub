// The landing page's motion. Scrolling is the timeline: it moves the hour,
// the light, the camera and the cards, so nothing runs away from the reader.
(function () {
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.add('js');
  const clamp = (v) => Math.max(0, Math.min(1, v)), mix = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t);

  const day = $('#day'), beats = $$('.beat'), tall = innerWidth < 861;
  const flowers = [
    { x: .95, z: 1.0, h: 1.26, s: .27 }, { x: 1.72, z: .6, h: 1.5, s: .25 }, { x: .35, z: .35, h: 1.04, s: .22 },
    { x: 2.25, z: .1, h: 1.14, s: .22 }, { x: 1.36, z: -.4, h: 1.0, s: .2 }, { x: -.45, z: -.2, h: .9, s: .18 },
  ].map((f, i) => Object.assign(f, { seed: [.12, .43, .77, .3, .6, .9][i], open: i ? 0 : 1 }));
  // Per beat: light, camera, how far the field is open, flowers open so far
  const wide = [
    { mood: .12, eye: [0, .95, 4.4], at: [0, 1.22, 0], fov: 36, focus: 3.5, field: .25, n: 1 },
    { mood: .55, eye: [.35, 1.12, 3.7], at: [.35, 1.24, 0], fov: 36, focus: 3.0, field: .5, n: 3 },
    { mood: 1.0, eye: [.1, 1.3, 4.3], at: [.2, 1.1, 0], fov: 36, focus: 3.7, field: .8, n: 4 },
    { mood: 2.0, eye: [.55, .8, 3.9], at: [.3, 1.3, 0], fov: 36, focus: 3.1, field: 1, n: 5 },
    { mood: 2.96, eye: [0, 1.0, 5.0], at: [.1, 1.42, 0], fov: 38, focus: 4.3, field: 1, n: 6 },
  ];
  const keys = tall ? wide.map((k, i) => Object.assign({}, k, { eye: [1.15 + (i % 2) * .12, k.eye[1], k.eye[2] + .5], at: [1.15, k.at[1] + .52, 0], focus: k.focus + .5, fov: 47 })) : wide;
  const m = window.Meadow && Meadow($('.stage canvas'), { flowers, mood: .12, field: .25, count: 230, cam: { eye: keys[0].eye.slice(), at: keys[0].at.slice(), fov: keys[0].fov, focus: keys[0].focus, ap: 1.3 } });

  const clock = $('#clock'), track = $('#track'), typed = $('#typed'), got = $('.got'), perDay = $('#per-day'), kg = $('#kg'), line = $('#line'), ticks = $$('.ticks .t');
  const hours = [6.2, 7.5, 12.6, 18.2, 21.5], words = typed.textContent;
  let target = 0, p = -1, mx = 0, my = 0;
  const N = beats.length - 1;

  function show(v) {
    // Hold on each beat, travel between them
    const s = v * N, i = Math.min(N - 1, Math.floor(s)), f = s - i, t = ease(clamp((f - .3) / .55)), a = keys[i], b = keys[i + 1];
    beats.forEach((el, k) => {
      const d = s - k, o = k === 0 ? 1 - clamp((d - .3) / .2) : k === N ? clamp((d + .32) / .2) : Math.min(clamp((d + .34) / .2), 1 - clamp((d - .42) / .16));
      el.classList.toggle('on', o > .01);
      el.style.setProperty('--o', o.toFixed(3));
      el.style.setProperty('--y', calm ? '0px' : ((d < 0 ? 1 : -1) * (1 - o) * 46).toFixed(1) + 'px');
    });
    const h = mix(hours[i], hours[i + 1], t);
    clock.textContent = Math.floor(h) + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0');
    track.style.transform = 'scaleX(' + v + ')';
    ticks.forEach((el, k) => el.classList.toggle('yes', s > .7 + k * .12));
    const w = clamp((s - 1.66) / .26); typed.textContent = words.slice(0, Math.round(w * words.length)) || '\u200b';
    got.classList.toggle('yes', w >= 1);
    perDay.textContent = Math.round(mix(2337, 2294, clamp((s - 1.94) / .06))).toLocaleString('en-US');
    const l = clamp((s - 2.66) / .34); line.style.setProperty('--p', l); kg.textContent = mix(74.4, 71.2, l).toFixed(1);
    if (!m) return;
    m.mood = mix(a.mood, b.mood, t); m.field = mix(a.field, b.field, t);
    const c = m.cam;
    for (let k = 0; k < 3; k++) { c.eye[k] = mix(a.eye[k], b.eye[k], t); c.at[k] = mix(a.at[k], b.at[k], t); }
    c.fov = mix(a.fov, b.fov, t); c.focus = mix(a.focus, b.focus, t);
    const n = Math.max(1, s < .8 ? 1 : s < 1.6 ? 1 + ticks.filter((x) => x.classList.contains('yes')).length : s < 1.93 ? 4 : s < 3.2 ? 5 : 6);
    flowers.forEach((_, k) => m.open(k, k < n ? 1 : 0));
  }
  function read() {
    const r = day.getBoundingClientRect(), room = r.height - innerHeight;
    target = room > 0 ? clamp(-r.top / room) : 0;
    $('#top').classList.toggle('solid', r.bottom < 80);
    const sh = $('#shots').getBoundingClientRect();
    $('#shots').style.setProperty('--t', calm ? 0 : clamp((sh.top - innerHeight * .12) / (innerHeight * .8)).toFixed(3));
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
  }
  if (m && !calm && matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }, { passive: true });
    let x = 0, y = 0;
    m.step = (dt) => { const k = 1 - Math.exp(-dt * 2); x += (mx - x) * k; y += (my - y) * k; m.cam.shift = x * .035; m.wind = 1 + Math.min(1.2, Math.abs(mx - x) * 2.5); };
  }
  addEventListener('scroll', read, { passive: true }); addEventListener('resize', read);
  read();

  // Eight tools: pick one, or let it walk through them until you do.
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
    t.addEventListener('mouseenter', () => { stop(); if (i !== now) pick(i); });
    t.addEventListener('focus', () => { stop(); if (i !== now) pick(i); });
    t.addEventListener('keydown', (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); stop(); pick(i + d, true); } });
  });
  new IntersectionObserver((es) => {
    clearInterval(timer);
    if (es[0].isIntersecting && !mine && !calm) { pick(0); timer = setInterval(() => pick(now + 1), 3200); }
  }, { threshold: .35 }).observe($('.views'));
})();
