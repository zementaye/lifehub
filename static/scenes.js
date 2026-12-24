// Puts the 3D meadow (meadow.js) on the Today header and the sign-in pages.
(function () {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Today: one flower per habit or task due, under the sky of the current hour.
  const head = document.getElementById('today');
  if (head) {
    const canvas = head.querySelector('canvas');
    const items = Array.from(head.querySelectorAll('[data-flower]')).map((f) => f.classList.contains('done'));
    const tall = head.clientWidth < 620;
    const now = new Date(), hr = now.getHours() + now.getMinutes() / 60;
    // The light of this hour: 0 dawn, 1 midday, 2 golden hour, 3 night
    const stops = [[0, 3], [5, 3], [5.01, 0], [7, .1], [10, .9], [15, 1.1], [18, 2], [18.7, 2.1], [20, 3], [24, 3]];
    let k = 1; while (stops[k][0] < hr) k++;
    const mood = stops[k - 1][1] + (stops[k][1] - stops[k - 1][1]) * (hr - stops[k - 1][0]) / (stops[k][0] - stops[k - 1][0]);
    const n = items.length;
    // Spread across the right-hand side, or the lower half on a phone
    const x0 = tall ? -.62 : .1, x1 = tall ? .62 : 2.0;
    const flowers = items.map((done, i) => {
      const t = n === 1 ? .5 : i / (n - 1), j = Math.sin(i * 12.9) * .5;
      return { x: x0 + (x1 - x0) * t + j * .5 / n, z: Math.sin(i * 2.4 + 1) * .38, h: 1.0 + .3 * Math.abs(Math.sin(i * 1.9 + 1.1)), s: Math.min(.235, tall ? .13 + .16 / n : .17 + .2 / n), open: done ? 1 : 0, seed: (i * .137 + .1) % 1 };
    });
    const cam = tall ? { eye: [0, 1.15, 4.6], at: [0, 1.62, 0], fov: 33, focus: 4.5, ap: 1.1, blur: .014 } : { eye: [.1, 1.05, 5.4], at: [.1, 1.12, 0], fov: 17.5, focus: 5.3, ap: 1.5, blur: .026 };
    const m = window.Meadow && Meadow(canvas, { flowers, mood, field: n ? items.filter(Boolean).length / n : .5, count: 110, grass: 9000, fps: 40, spread: tall ? .5 : .8, cam });
    if (!m) { head.classList.add('no-gl'); return; }
    // Lean in on a flower for a moment as it opens
    let pull = 0, want = 0, aimX = 0;
    const base = { eye: cam.eye.slice(), at: cam.at.slice(), fov: cam.fov };
    m.step = (dt, t) => {
      pull += (want - pull) * (1 - Math.exp(-dt * 2.2));
      const sway = Math.sin(t * .16) * .05;
      m.cam.eye[0] = base.eye[0] + sway + (aimX - base.eye[0]) * pull * .1;
      m.cam.at[0] = base.at[0] + sway * .5 + (aimX - base.at[0]) * pull * .12;
      m.cam.fov = base.fov * (1 - pull * .09);
    };
    window.lifehubScene = (i, done) => {
      items[i] = done;
      m.field = items.filter(Boolean).length / n;
      m.open(i, done ? 1 : 0);
      if (done && !calm) { aimX = flowers[i].x; want = 1; setTimeout(() => { want = 0; }, 1500); }
    };
    return;
  }

  // Sign-in: the same field at golden hour (closed on the "not found" page).
  const side = document.querySelector('.auth-side canvas');
  if (side && window.Meadow) {
    const open = parseFloat(side.dataset.field), wide = side.clientWidth > side.clientHeight * 1.3;
    const flowers = [[-.55, .3, 1.02, .2], [.1, .9, 1.2, .25], [.72, .2, 1.08, .21], [1.15, -.4, 1.26, .2], [-1.05, -.4, 1.2, .19]].map(([x, z, h, s], i) => ({ x, z, h, s, open: open, seed: i * .21 + .05 }));
    const cam = wide ? { eye: [0, .95, 4.8], at: [0, 1.28, 0], fov: 21, focus: 4.4, ap: 1.3 } : { eye: [0, .95, 4.6], at: [0, 1.6, 0], fov: 38, focus: 4, ap: 1.3 };
    const m = Meadow(side, { flowers, mood: open ? 2 : 2.6, field: open, count: 170, cam });
    if (m) m.step = (dt, t) => { m.cam.eye[0] = Math.sin(t * .1) * .16; };
  }
})();
