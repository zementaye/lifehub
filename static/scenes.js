// Puts the highland road (road.js) on the Today header and the sign-in pages.
(function () {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Today: one stop per habit or task due, under the light of this hour. The
  // road lights up as far as you've got.
  const head = document.getElementById('today');
  if (head) {
    const marks = Array.from(head.querySelectorAll('[data-stop]')), n = marks.length, shown = Math.min(n, 14);
    const now = new Date(), hr = now.getHours() + now.getMinutes() / 60;
    // 0 dawn, 1 midday, 2 golden hour, 3 night
    const times = [[0, 3], [5, 3], [5.01, 0], [7, .15], [10, .9], [15, 1.1], [17.6, 2], [18.6, 2.15], [20, 3], [24, 3]];
    let k = 1; while (times[k][0] < hr) k++;
    const mood = times[k - 1][1] + (times[k][1] - times[k - 1][1]) * (hr - times[k - 1][0]) / (times[k][0] - times[k - 1][0]);
    const tall = head.clientWidth < 620, from = tall ? .24 : .25, span = tall ? .40 : .39;
    const stops = Array.from({ length: shown }, (_, i) => (shown === 1 ? .42 : from + span * i / (shown - 1)));
    const lit = (done) => (done >= n ? shown : Math.min(shown - 1, Math.round(done * shown / n)));
    const cam = tall ? { eye: [2, 20, 24], at: [0, 3, -9], fov: 44, lift: .4 } : { eye: [0, 10.5, 25], at: [-1, 3.0, -9], fov: 22.5, shift: -.26 };
    const canvas = head.querySelector('canvas');
    const animals = [{ k: 'wolf', road: [.16, .52], speed: .018, s: 1.15, side: .6, off: .3 }, { k: 'wolf', road: [.16, .52], speed: .018, s: .95, side: -.55, off: .27 }, { k: 'vulture', x: 3, y: 13, z: -8, r: 8, fly: .15, s: 2 }, { k: 'vulture', x: 8, y: 16, z: -20, r: 10, fly: -.12, s: 2, off: 2 }];
    const r = window.Road && Road(canvas, { animals, models: canvas.dataset.models, stops, from: .1, lit: n ? lit(marks.filter((m) => m.classList.contains('done')).length) : 0, mood, fps: 40, head: n > 0, cam });
    if (!r) { head.classList.add('no-gl'); return; }
    // A slow drift, and a move towards each stop as it lights
    const base = { eye: r.cam.eye.slice(), at: r.cam.at.slice(), fov: cam.fov };
    let pull = 0, want = 0, aim = base.at;
    r.step = (dt, t) => {
      pull += (want - pull) * (1 - Math.exp(-dt * 2));
      for (let i = 0; i < 3; i++) {
        r.cam.at[i] = base.at[i] + (aim[i] - base.at[i]) * pull * .35;
        r.cam.eye[i] = base.eye[i] + (aim[i] - base.eye[i]) * pull * .16 + [Math.sin(t * .13) * 1.3, Math.sin(t * .17 + 1) * .5, 0][i];
      }
      r.cam.roll = Math.sin(t * .11) * .012 + pull * .03;
    };
    window.lifehubScene = (done, forward) => {
      r.lit(lit(done));
      if (forward && !calm && done) { aim = r.point(stops[Math.max(0, lit(done) - 1)]); want = 1; setTimeout(() => { want = 0; }, 1700); }
    };
    return;
  }

  // Sign-in: the road at golden hour, dark on the "not found" page.
  const side = document.querySelector('.auth-side canvas');
  if (side && window.Road) {
    const on = side.dataset.lit === '1', wide = side.clientWidth > side.clientHeight * 1.3;
    const cam = wide ? { eye: [2, 17, 20], at: [0, 6, -24], fov: 30 } : { eye: [9, 17, 4], at: [-1, 7.5, -34], fov: 54, lift: .1 };
    const r = Road(side, { stops: [.12, .26, .42, .58, .74, .92], to: .97, lit: on ? 6 : 0, mood: on ? 2 : 2.7, cam, models: side.dataset.models, animals: [{ k: 'ibex', x: 12.7, z: -21.6, yaw: 2.6, s: 1.15 }, { k: 'wolf', road: [.17, .40], speed: .03, s: 1.2, side: .55, off: .35 }, { k: 'vulture', x: 0, y: 19, z: -24, r: 9, fly: .14, s: 2.2 }, { k: 'vulture', x: 5, y: 22, z: -32, r: 11, fly: -.12, s: 2, off: 2 }] });
    if (r) { const x = r.cam.eye[0]; r.step = (dt, t) => { r.cam.eye[0] = x + Math.sin(t * .09) * 2.2; r.cam.eye[1] = cam.eye[1] + Math.sin(t * .07) * 1; }; }
    // Confirming an email lights the whole road and lifts the view over it
    window.lifehubArrive = () => {
      if (!r) return;
      const from = r.cam.eye.slice(), to = [from[0] * .4, from[1] + 9, from[2] + 6], m0 = r.mood; let t = 0;
      r.lit(6); if (calm) { r.frame(undefined, true); return; }
      r.step = (dt) => { t = Math.min(1, t + dt / 1.9); const e = t * t * (3 - 2 * t); for (let i = 0; i < 3; i++) r.cam.eye[i] = from[i] + (to[i] - from[i]) * e; r.mood = m0 + (2 - m0) * e; };
    };
  }
})();
