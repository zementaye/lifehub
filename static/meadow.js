// A real-time 3D field of adey abeba, drawn with plain WebGL2 (no library).
// Used on the landing page, the sign-in pages and the Today header.
//
//   const m = Meadow(canvas, { flowers: [{x, z, h, s, open}], mood, cam })
//   m.mood   0 dawn, 1 midday, 2 golden hour, 3 night (fractions blend)
//   m.field  how far the background flowers are open, 0 to 1
//   m.open(i, 0..1)   opens or closes flower i, eased
//
// Returns null when the browser can't do it; pages keep a still picture
// underneath. It stops when off screen or in a background tab, lowers its own
// resolution on slow machines, and draws one still frame for people who ask
// for less motion.
(function () {
  'use strict';
  const COMMON = `#version 300 es
precision highp float;
uniform mat4 uVP; uniform vec3 uEye, uSun, uSunC, uAmb, uHor, uTop; uniform float uT, uNight, uFocus, uAp, uWind;
`;
  const VCOMMON = COMMON + `
vec2 wind(vec2 p, float k) {
  float a = uT * .9 + p.x * .55 + p.y * .35;
  float g = sin(a) * .6 + sin(a * 2.3 + p.y) * .25 + sin(uT * .31 + p.x * .13) * .7;
  return vec2(g, sin(a * .8 + 1.7) * .35) * uWind * k;
}
vec3 stemAt(vec3 root, float H, vec2 lean, float s, out vec3 tan) {
  vec2 b = lean + wind(root.xz, H * H * .09);
  tan = normalize(vec3(2. * b.x * s, H, 2. * b.y * s));
  return root + vec3(b.x * s * s, H * s, b.y * s * s);
}`;
  const FCOMMON = COMMON + `
out vec4 o;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 tone(vec3 c) { c = max(c, 0.); c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
float coc(float d) { return clamp((d - uFocus) / d * uAp, -1., 1.); }
void emit(vec3 c, vec3 p) {
  float d = distance(p, uEye);
  float f = 1. - exp(-pow(d * .034, 1.6));
  vec3 v = normalize(p - uEye);
  vec3 haze = uHor + uSunC * pow(max(dot(v, uSun), 0.), 10.) * .25;
  o = vec4(tone(mix(c, haze, f)), .5 + .5 * coc(d));
}`;
  const SH = {
    sky: [`#version 300 es
in vec2 p; out vec2 q; void main() { q = p; gl_Position = vec4(p, .9999, 1.); }`, FCOMMON + `
in vec2 q; uniform vec3 uR, uU, uF; uniform vec2 uTan;
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
void main() {
  vec3 d = normalize(uF + uR * q.x * uTan.x + uU * q.y * uTan.y);
  float az = atan(d.x, -d.z), el = d.y;
  float g = pow(clamp(el * 1.7, 0., 1.), .62);
  vec3 c = mix(uHor, uTop, g);
  float s = max(dot(d, uSun), 0.);
  c += uSunC * (pow(s, 6.) * .10 + pow(s, 60.) * .28) * (1. - uNight * .75);
  // Thin high cloud, lit from the sun's side
  vec2 cp = vec2(az * 2.2, 1. / (el + .22) * .9) + vec2(uT * .004, 0.);
  float cl = smoothstep(.48, .86, fbm(cp * vec2(1., 2.4))) * smoothstep(.02, .3, el);
  c = mix(c, mix(uHor * 1.15, uSunC * .5 + uHor * .7, pow(s, 3.)), cl * (.6 - uNight * .5));
  if (uNight > .01) {
    vec2 sp = vec2(az, el) * 90.; vec2 id = floor(sp); float h = hash(id);
    float st = smoothstep(.16, .0, length(fract(sp) - .5 - .3 * (vec2(hash(id + 3.), hash(id + 9.)) - .5))) * step(.955, h);
    c += vec3(.8, .88, 1.) * st * uNight * smoothstep(.05, .35, el) * (.4 + .6 * sin(uT * (1. + h) + h * 60.) * .5 + .3) * 1.3;
    c += vec3(1., .96, .86) * smoothstep(.99935, .9995, s) * uNight * 1.4;
  } 
  c += uSunC * smoothstep(.9988, .9998, s) * (1. - uNight) * 1.6;
  // Three ridges, each one further into the haze
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float r = (.125 - k * .036) * (fbm(vec2(az * (1.5 + k * 1.3) + k * 9.7 + 2., k)) * 1.7 - .1) + .012;
    float m = smoothstep(r + .0016, r - .0016, el);
    vec3 rc = mix(uHor * .8, uTop * .5 + uAmb * .12, .3 + k * .27);
    rc += uHor * .25 * smoothstep(r - .05, r - .12, el);
    c = mix(c, rc, m);
  }
  o = vec4(tone(c), .5 + .5 * coc(60.) * (1. - uNight * .92));
}`],
    grass: [VCOMMON + `
layout(location = 0) in vec2 a; layout(location = 1) in vec4 i0; layout(location = 2) in vec4 i1;
out vec3 P, N; out vec3 K;
void main() {
  float s = a.y, H = i0.z;
  vec2 dir = vec2(cos(i0.w), sin(i0.w));
  vec2 b = dir * i1.x * H + wind(i0.xy, H * H * .32);
  vec3 p = vec3(i0.x, 0., i0.y) + vec3(b.x * s * s, H * s * (1. - .18 * dot(b, b) * s), b.y * s * s);
  vec3 view = normalize(uEye - p);
  vec3 t = normalize(vec3(2. * b.x * s, H, 2. * b.y * s));
  vec3 side = normalize(mix(cross(t, view), vec3(-dir.y, 0., dir.x), .35));
  p += side * a.x * i1.y * (1. - s * s * .92);
  P = p; N = normalize(cross(side, t) + side * a.x * .7); K = vec3(s, i1.z, i1.w);
  gl_Position = uVP * vec4(p, 1.);
}`, FCOMMON + `
in vec3 P, N; in vec3 K;
void main() {
  vec3 n = normalize(N), v = normalize(uEye - P); if (dot(n, v) < 0.) n = -n;
  vec3 base = mix(vec3(.018, .040, .020), vec3(.075, .125, .045), K.x);
  base = mix(base, vec3(.22, .185, .085), K.y * K.x * .8);
  base *= .65 + .7 * K.z;
  float dif = max(dot(n, uSun) * .6 + .4, 0.);
  float tr = pow(max(dot(-v, uSun), 0.), 3.) * K.x;
  float ao = mix(.05, 1., K.x * K.x);
  vec3 c = base * (uAmb * 1.15 + uSunC * dif * .8) * ao + base * uSunC * vec3(1.5, 1.45, .6) * tr * 1.7;
  emit(c, P);
}`],
    stem: [VCOMMON + `
layout(location = 0) in vec2 a; layout(location = 1) in vec4 i0; layout(location = 2) in vec4 i1;
out vec3 P, N; out float S;
void main() {
  vec3 t; vec3 p = stemAt(vec3(i0.x, 0., i0.y), i0.z, i1.xy, a.y, t);
  vec3 v = normalize(uEye - p), side = normalize(cross(t, v));
  p += side * a.x * i0.w * mix(.052, .03, a.y);
  P = p; N = normalize(cross(side, t) * .6 + side * a.x); S = a.y;
  gl_Position = uVP * vec4(p, 1.);
}`, FCOMMON + `
in vec3 P, N; in float S;
void main() {
  vec3 n = normalize(N), v = normalize(uEye - P);
  vec3 base = mix(vec3(.05, .10, .03), vec3(.15, .22, .06), S);
  base = mix(base, vec3(.2, .1, .05), smoothstep(.5, 0., S) * .5);
  vec3 c = base * (uAmb + uSunC * max(dot(n, uSun) * .6 + .4, 0.)) * mix(.3, 1., S);
  c += uSunC * base * pow(1. - max(dot(n, v), 0.), 3.) * 1.2;
  emit(c, P);
}`],
    leaf: [VCOMMON + `
layout(location = 0) in vec2 a; layout(location = 1) in vec4 i0; layout(location = 2) in vec4 i1; layout(location = 3) in vec4 i2;
out vec3 P, N; out vec2 U; out float S;
void main() {
  vec3 t; vec3 p = stemAt(vec3(i0.x, 0., i0.y), i0.z, i1.xy, i2.x, t);
  vec3 out1 = normalize(vec3(cos(i2.y), .55, sin(i2.y))), side = normalize(cross(out1, vec3(0., 1., 0.)));
  float v = a.y, L = i2.z;
  p += out1 * v * L - vec3(0., 1., 0.) * v * v * L * .55 + side * a.x * L * .34;
  p.y += abs(a.x) * L * .06;
  P = p; N = normalize(cross(side, out1 - vec3(0., 1.1 * v, 0.))); U = a; S = i2.x;
  gl_Position = uVP * vec4(p, 1.);
}`, FCOMMON + `
in vec3 P, N; in vec2 U; in float S;
void main() {
  // Cut into narrow lobes, like the real leaf
  float v = U.y, u = abs(U.x);
  float w = v - u * .55, tooth = abs(fract(w * 5.) - .5) * 2.;
  float env = sin(3.1416 * pow(clamp(v, 0., 1.), .7));
  float lobe = step(u, env * mix(.13, 1., smoothstep(.72, .25, tooth)));
  if (lobe < .5) discard;
  vec3 n = normalize(N), e = normalize(uEye - P); if (dot(n, e) < 0.) n = -n;
  vec3 base = mix(vec3(.035, .075, .035), vec3(.075, .14, .05), v) * (u < .05 ? 1.35 : 1.);
  vec3 c = base * (uAmb + uSunC * max(dot(n, uSun) * .6 + .4, 0.)) * mix(.4, 1., S);
  c += base * uSunC * pow(max(dot(-e, uSun), 0.), 3.) * vec3(1.6, 1.6, .5);
  emit(c, P);
}`],
    petal: [VCOMMON + `
layout(location = 0) in vec2 a; layout(location = 1) in vec4 i0; layout(location = 2) in vec4 i1; layout(location = 3) in vec4 i2;
out vec3 P, N; out vec2 U; out vec4 K;
void main() {
  vec3 t; vec3 c = stemAt(vec3(i0.x, 0., i0.y), i0.z, i1.xy, 1., t);
  vec3 toEye = normalize(vec3(uEye.x - c.x, 0., uEye.z - c.z));
  vec3 face = normalize(vec3(0., .62, 0.) + toEye * .78 + vec3(sin(i1.z * 6.3) * .42, sin(i1.z * 17.) * .16, 0.));
  float o1 = i1.w, type = i2.y;
  vec3 ax = normalize(mix(t, face, smoothstep(0., .8, o1) * .85));
  vec3 e1 = normalize(cross(ax, vec3(.13, .2, 1.))), e2 = cross(ax, e1);
  float an = i2.x + i1.z * 6.283;
  vec3 rad = cos(an) * e1 + sin(an) * e2, tg = cross(ax, rad);
  float sep = step(1.5, type);
  float k = smoothstep(0., 1., clamp(o1 * 1.25 - type * .1, 0., 1.));
  float th0 = mix(1.45, mix(.42, .3, type), k), th1 = mix(1.95, -.32 + i2.z * .3, k);
  float len = i0.w * mix(.52, 1., k) * (1. + (i2.w - .5) * .16);
  float wd = i0.w * mix(.11, .285, k);
  if (sep > .5) { th0 = mix(1.35, .1, k); th1 = mix(1.75, -.35, k); len = i0.w * mix(.47, .4, k); wd = i0.w * .1; }
  float v = a.y, dk = th1 - th0; dk = abs(dk) < .01 ? .01 : dk;
  float th = th0 + dk * v;
  float r = (sin(th) - sin(th0)) / dk, h = (cos(th0) - cos(th)) / dk;
  float w = wd * mix(pow(v, .55) * (1.15 - .28 * v), sin(3.1416 * pow(v * .94 + .03, .6)), sep) + wd * .1 * (1. - v);
  float cup = mix(.5, .16, k);
  float fold = sin(a.x * 7.5 + i2.w * 5.) * .02 * v;
  vec3 p = c + rad * (r * len + i0.w * .1 * (1. - sep * .5)) + ax * (h * len + (cup * a.x * a.x + fold) * w * 2. - type * .008) + tg * a.x * w;
  vec3 dv = rad * cos(th) + ax * sin(th), du = tg + ax * (4. * cup * a.x + cos(a.x * 7.5 + i2.w * 5.) * .3 * v);
  P = p; N = normalize(cross(dv, du)); U = vec2(a.x, v); K = vec4(type, i2.w, k, i2.z);
  gl_Position = uVP * vec4(p, 1.);
}`, FCOMMON + `
in vec3 P, N; in vec2 U; in vec4 K;
void main() {
  float u = U.x, v = U.y, sep = step(1.5, K.x);
  if (sep < .5) {
    float tip = 1. - .045 * (1. - cos(u * 9.4)) - .17 * pow(abs(u), 3.);
    if (v > tip) discard;
  }
  vec3 n = normalize(N), e = normalize(uEye - P); if (dot(n, e) < 0.) n = -n;
  vec3 base = mix(vec3(.72, .24, .004), vec3(.96, .50, .012), smoothstep(.02, .55, v));
  base = mix(base, vec3(1., .63, .05), smoothstep(.55, 1., v) * .7);
  float rib = .5 + .5 * cos(u * 20. + sin(v * 3.) * .5);
  base *= mix(1., .82, pow(rib, 5.) * smoothstep(1., .3, v));
  base *= .9 + .2 * K.y; base = mix(base, base * vec3(.88, .72, .6), K.x * .55);
  float occ = mix(.42, 1., smoothstep(0., .38, v));
  if (sep > .5) { base = mix(vec3(.05, .11, .03), vec3(.16, .26, .07), v); occ = 1.; }
  float l = dot(n, uSun);
  vec3 c = base * occ * (uAmb * 1.25 + uSunC * max(l * .7 + .3, 0.));
  float back = pow(max(dot(-e, uSun), 0.), 2.5) * .8 + max(-l, 0.) * .45;
  c += base * uSunC * vec3(1.1, .85, .4) * back * (sep > .5 ? .5 : 1.) * occ;
  vec3 hv = normalize(uSun + e);
  c += uSunC * pow(max(dot(n, hv), 0.), 26.) * .06;
  emit(c, P);
}`],
    disc: [VCOMMON + `
layout(location = 0) in vec3 a; layout(location = 1) in vec4 i0; layout(location = 2) in vec4 i1;
out vec3 P, N, Q;
void main() {
  vec3 t; vec3 c = stemAt(vec3(i0.x, 0., i0.y), i0.z, i1.xy, 1., t);
  vec3 toEye = normalize(vec3(uEye.x - c.x, 0., uEye.z - c.z));
  vec3 face = normalize(vec3(0., .62, 0.) + toEye * .78 + vec3(sin(i1.z * 6.3) * .42, sin(i1.z * 17.) * .16, 0.));
  vec3 ax = normalize(mix(t, face, smoothstep(0., .8, i1.w) * .85));
  vec3 e1 = normalize(cross(ax, vec3(.13, .2, 1.))), e2 = cross(ax, e1);
  float R = i0.w * .235;
  vec3 l = vec3(a.x, a.y, a.z * .55);
  P = c + (e1 * l.x + e2 * l.y + ax * (l.z + .18)) * R; N = normalize(e1 * a.x + e2 * a.y + ax * a.z * 1.6); Q = a;
  gl_Position = uVP * vec4(P, 1.);
}`, FCOMMON + `
in vec3 P, N, Q;
void main() {
  float r = length(Q.xy), an = atan(Q.y, Q.x);
  // Florets on two crossing spirals
  float a1 = sin(an * 13. + sqrt(r) * 26.), a2 = sin(an * 8. - sqrt(r) * 26.);
  float f = smoothstep(-.4, 1.2, a1 * a2 + .35);
  vec3 base = mix(vec3(.10, .032, .004), vec3(.62, .25, .015), f * smoothstep(.15, .95, r) + .12);
  base = mix(base, vec3(.85, .46, .02), smoothstep(.72, 1., r) * f);
  vec3 n = normalize(N + (f - .5) * .35), e = normalize(uEye - P);
  vec3 c = base * (uAmb * 1.1 + uSunC * max(dot(n, uSun) * .65 + .35, 0.));
  c += base * uSunC * pow(max(dot(-e, uSun), 0.), 3.) * .5;
  emit(c, P);
}`],
    mote: [VCOMMON + `
layout(location = 0) in vec2 a; layout(location = 1) in vec4 i0;
out vec2 U; out float A;
void main() {
  float t = uT * .12 * (.5 + i0.w) + i0.w * 40.;
  vec3 p = vec3(i0.x + sin(t * 1.3 + i0.w * 9.) * .5, .25 + mod(i0.z + t * .35, 2.1), i0.y + cos(t) * .4);
  float d = distance(p, uEye);
  vec3 v = normalize(uEye - p), r = normalize(cross(vec3(0., 1., 0.), v)), u = cross(v, r);
  float R = .006 + .02 * abs(d - uFocus) / d * .55;
  A = clamp(.00012 / (R * R), 0., 1.) * (.6 + .4 * sin(uT * 1.7 + i0.w * 50.)) * smoothstep(.35, .9, d);
  U = a; gl_Position = uVP * vec4(p + (r * a.x + u * a.y) * R, 1.);
}`, FCOMMON + `
in vec2 U; in float A;
void main() {
  float r = length(U); if (r > 1.) discard;
  vec3 c = mix(uSunC * vec3(1., .85, .5), vec3(.75, 1., .35) * 1.4, uNight);
  o = vec4(tone(c) * A * smoothstep(1., .55, r) * .75, 0.);
}`],
    post: [`#version 300 es
in vec2 p; out vec2 q; void main() { q = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`, `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform sampler2D uS; uniform vec2 uPx; uniform float uR, uFade; uniform int uN;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec4 c = texture(uS, q); float cc = c.a * 2. - 1., cr = abs(cc) * uR;
  vec3 acc = c.rgb; float tot = 1.; float ang = hash(gl_FragCoord.xy) * 6.283;
  for (int i = 1; i <= uN; i++) {
    float fr = sqrt(float(i) / float(uN)), rr = fr * uR; ang += 2.39996;
    vec4 s = texture(uS, q + vec2(cos(ang), sin(ang)) * rr * uPx);
    float sc = s.a * 2. - 1., sr = abs(sc) * uR;
    if (sc > cc) sr = min(sr, cr * 1.6);
    float w = smoothstep(rr - 1.5, rr + 1.5, sr);
    float b = 1. + 2.5 * smoothstep(.75, 1., max(s.r, s.g)) * w;
    acc += mix(acc / tot, s.rgb, w) * b; tot += b;
  }
  vec3 r = acc / tot;
  vec2 d = q - .5; r *= 1. - dot(d, d) * .38;
  r += (hash(gl_FragCoord.xy + 7.) - .5) / 90.;
  o = vec4(r * uFade, 1.);
}`],
  };

  // Light at four times of day, in linear colour.
  const M = [
    { sun: [.30, .115, -.9], sunC: [1.5, .80, .40], amb: [.15, .19, .27], hor: [.52, .30, .21], top: [.022, .058, .13], n: 0 },
    { sun: [.42, .62, -.55], sunC: [2.6, 2.3, 1.65], amb: [.46, .54, .56], hor: [.40, .62, .70], top: [.016, .125, .38], n: 0 },
    { sun: [-.34, .12, -.9], sunC: [1.75, .72, .20], amb: [.15, .13, .19], hor: [.56, .19, .06], top: [.030, .028, .085], n: 0 },
    { sun: [.40, .27, -.9], sunC: [.20, .27, .40], amb: [.036, .055, .095], hor: [.022, .043, .075], top: [.0022, .005, .015], n: 1 },
  ];
  const mix = (a, b, t) => a + (b - a) * t;
  const mixV = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  function light(m) {
    m = Math.max(0, Math.min(2.999, m));
    const i = Math.floor(m), t = m - i, a = M[i], b = M[i + 1], o = {};
    for (const k in a) o[k] = Array.isArray(a[k]) ? mixV(a[k], b[k], t) : mix(a[k], b[k], t);
    const l = Math.hypot(...o.sun); o.sun = o.sun.map((v) => v / l);
    return o;
  }
  function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  window.Meadow = function (canvas, opts) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.keep });
    if (!gl) return null;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const small = Math.min(screen.width, screen.height) < 700;
    const P = {}, U = {};
    for (const k in SH) {
      const p = gl.createProgram();
      [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].forEach((type, i) => {
        const s = gl.createShader(type); gl.shaderSource(s, SH[k][i]); gl.compileShader(s); gl.attachShader(p, s);
        if (opts.debug && !gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(k, i, gl.getShaderInfoLog(s));
      });
      gl.linkProgram(p);
      P[k] = p; U[k] = {};
    }
    for (const k in P) if (!gl.getProgramParameter(P[k], gl.LINK_STATUS)) return null;
    const loc = (k, n) => (n in U[k] ? U[k][n] : (U[k][n] = gl.getUniformLocation(P[k], n)));

    const m = { mood: opts.mood || 0, field: opts.field === undefined ? 1 : opts.field, wind: 1, fade: 1, cam: Object.assign({ eye: [0, 1.05, 4.2], at: [0, 1.15, 0], fov: 38, focus: 4.2, ap: 1.1 }, opts.cam) };
    const R = rng(opts.seed || 5);

    // Geometry -------------------------------------------------------------
    function strip(nu, nv) {
      const v = [], ix = [];
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) v.push(i / nu * 2 - 1, j / nv);
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
      return { v, ix, n: 2 };
    }
    function dome(a, b) {
      const v = [], ix = [];
      for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const t = j / b * 1.6, f = i / a * 6.28318; v.push(Math.sin(t) * Math.cos(f), Math.sin(t) * Math.sin(f), Math.cos(t)); }
      for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const p = j * (a + 1) + i, q = p + a + 1; ix.push(p, q, p + 1, p + 1, q, q + 1); }
      return { v, ix, n: 3 };
    }
    function make(geo, attrs, data) {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.v), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, geo.n, gl.FLOAT, false, 0, 0);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(geo.ix), gl.STATIC_DRAW);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      for (let i = 0; i < attrs; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, attrs * 16, i * 16); gl.vertexAttribDivisor(i + 1, 1); }
      gl.bindVertexArray(null);
      return { vao, buf, data, count: geo.ix.length, inst: data.length / (attrs * 4) };
    }
    const quad = gl.createVertexArray(); gl.bindVertexArray(quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Planting ---------------------------------------------------------------
    const spread = opts.spread || 1;   // wider for wide, short pictures
    const heroes = opts.flowers || [];
    const all = heroes.map((f) => ({ x: f.x, z: f.z, h: f.h, s: f.s || .2, lx: f.lx === undefined ? (R() - .5) * .3 : f.lx, lz: (R() - .5) * .15, seed: f.seed === undefined ? R() : f.seed, open: f.open || 0, to: f.open || 0, hero: true }));
    const nField = Math.round((opts.count === undefined ? 230 : opts.count) * (small ? .55 : 1));
    for (let i = 0; i < nField; i++) {
      const d = 1.2 + Math.pow(R(), .9) * 15, z = m.cam.eye[2] - 3.9 - d * .95, w = (d + 4) * .72 * spread;
      all.push({ x: (R() * 2 - 1) * w, z, h: .55 + R() * (i % 5 ? .5 : .85), s: .1 + R() * .06, lx: (R() - .5) * .3, lz: (R() - .5) * .2, seed: R(), open: 0, to: 0, late: R() });
    }
    const stemD = new Float32Array(all.length * 8), petalD = [], leafD = [], discD = new Float32Array(all.length * 8);
    all.forEach((f, i) => {
      const a = [f.x, f.z, f.h, f.s, f.lx, f.lz, f.seed, f.open];
      stemD.set(a, i * 8); discD.set(a, i * 8);
      f.p0 = petalD.length / 12;
      for (let k = 0; k < 8; k++) petalD.push(...a, k * .7854 + (R() - .5) * .16, k % 2, R(), R());
      if (f.hero || i % 3 === 0) for (let k = 0; k < (f.hero ? 8 : 4); k++) petalD.push(...a, k * (f.hero ? .7854 : 1.5708) + .39, 2, R(), R());
      f.p1 = petalD.length / 12;
      if (f.hero) for (let k = 0; k < 9; k++) leafD.push(f.x, f.z, f.h, f.s, f.lx, f.lz, 0, 0, .18 + k * .075, k * 2.4 + f.seed * 6, (.46 - k * .03) * (f.s / .2), 0);
    });
    const nG = Math.round((opts.grass || 15000) * (small ? .5 : 1)), gD = new Float32Array(nG * 8);
    for (let i = 0; i < nG; i++) {
      const near = i < nG * .06, d = near ? .7 + R() * 1.6 : 1.4 + Math.pow(R(), 1.35) * 17, z = m.cam.eye[2] - d, w = (d * .62 + .7) * spread;
      gD.set([(R() * 2 - 1) * w, z, (.28 + R() * .42) * (near ? .8 : 1) * (1 + d * .012), R() * 6.28, .15 + R() * .6, .006 + R() * .007 + d * .0011, R() * R(), R()], i * 8);
    }
    const nM = small ? 26 : 60, mD = new Float32Array(nM * 4);
    for (let i = 0; i < nM; i++) mD.set([(R() * 2 - 1) * 3 * spread, m.cam.eye[2] - 1 - R() * 6, R() * 2.1, R()], i * 4);
    const G = {
      grass: make(strip(1, 4), 2, gD), stem: make(strip(1, 9), 2, stemD), leaf: make(strip(2, 5), 3, new Float32Array(leafD.length ? leafD : 12)),
      petal: make(strip(6, 8), 3, new Float32Array(petalD)), disc: make(dome(14, 6), 2, discD), mote: make({ v: [-1, -1, 1, -1, -1, 1, 1, 1], ix: [0, 1, 2, 1, 3, 2], n: 2 }, 1, mD),
    };
    if (!leafD.length) G.leaf.inst = 0;

    // Target: multisampled colour, resolved to a texture whose alpha holds blur
    let W = 0, H = 0, scale = 1, fbA, fbB, tex, rbC, rbD;
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    function size() {
      const dpr = Math.min(devicePixelRatio || 1, small ? 1.75 : 1.5) * scale;
      const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
      if (w === W && h === H) return;
      W = canvas.width = w; H = canvas.height = h;
      [fbA, fbB].forEach((f) => f && gl.deleteFramebuffer(f)); [rbC, rbD].forEach((r) => r && gl.deleteRenderbuffer(r)); if (tex) gl.deleteTexture(tex);
      rbC = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rbC); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, W, H);
      rbD = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rbD); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, W, H);
      fbA = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rbC); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbD);
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      fbB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    }

    function setOpen(f, i) {
      stemD[i * 8 + 7] = discD[i * 8 + 7] = f.open;
      for (let k = f.p0; k < f.p1; k++) G.petal.data[k * 12 + 7] = f.open;
    }
    function grow(dt) {
      let moved = false;
      all.forEach((f, i) => {
        if (!f.hero) f.to = Math.max(0, Math.min(1, m.field * 1.7 - f.late * .7));
        if (Math.abs(f.to - f.open) < .002) { if (f.open !== f.to) { f.open = f.to; setOpen(f, i); moved = true; } return; }
        f.open += (f.to - f.open) * (1 - Math.exp(-dt * 2.6)); setOpen(f, i); moved = true;
      });
      if (!moved) return false;
      gl.bindBuffer(gl.ARRAY_BUFFER, G.petal.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, G.petal.data);
      gl.bindBuffer(gl.ARRAY_BUFFER, G.disc.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, discD);
      return true;
    }

    function draw(t) {
      size();
      const c = m.cam, L = light(m.mood), asp = W / H;
      // Narrow screens see the same width of field, not a sliver of it
      const tanY = Math.tan(c.fov * Math.PI / 360) * (c.fit ? Math.max(1, Math.min(1.75, c.fit / asp)) : 1), tanX = tanY * asp;
      const F = norm(sub(c.at, c.eye)), S = norm(cross(F, [0, 1, 0])), V = cross(S, F), n = .1, f = 60;
      const vw = [S[0], V[0], -F[0], 0, S[1], V[1], -F[1], 0, S[2], V[2], -F[2], 0, -dot(S, c.eye), -dot(V, c.eye), dot(F, c.eye), 1];
      const sx = (c.shift || 0), pr = [1 / tanX, 0, 0, 0, 0, 1 / tanY, 0, 0, sx, 0, -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0];
      const vp = new Float32Array(16);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += pr[k * 4 + j] * vw[i * 4 + k]; vp[i * 4 + j] = s; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbA); gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const use = (k) => {
        gl.useProgram(P[k]); gl.uniformMatrix4fv(loc(k, 'uVP'), false, vp);
        gl.uniform3fv(loc(k, 'uEye'), c.eye); gl.uniform3fv(loc(k, 'uSun'), L.sun); gl.uniform3fv(loc(k, 'uSunC'), L.sunC); gl.uniform3fv(loc(k, 'uAmb'), L.amb); gl.uniform3fv(loc(k, 'uHor'), L.hor); gl.uniform3fv(loc(k, 'uTop'), L.top);
        gl.uniform1f(loc(k, 'uT'), t); gl.uniform1f(loc(k, 'uNight'), L.n); gl.uniform1f(loc(k, 'uFocus'), c.focus); gl.uniform1f(loc(k, 'uAp'), c.ap); gl.uniform1f(loc(k, 'uWind'), m.wind);
      };
      for (const k of ['petal', 'disc', 'stem', 'leaf', 'grass']) { if (!G[k].inst) continue; use(k); gl.bindVertexArray(G[k].vao); gl.drawElementsInstanced(gl.TRIANGLES, G[k].count, gl.UNSIGNED_SHORT, 0, G[k].inst); }
      use('sky'); gl.uniform3fv(loc('sky', 'uR'), S); gl.uniform3fv(loc('sky', 'uU'), V); gl.uniform3fv(loc('sky', 'uF'), sub(F, S.map((v) => v * -sx * tanX))); gl.uniform2f(loc('sky', 'uTan'), tanX, tanY);
      gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false);
      use('mote'); gl.bindVertexArray(G.mote.vao); gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, G.mote.inst);
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbA); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbB); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.useProgram(P.post); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform2f(loc('post', 'uPx'), 1 / W, 1 / H); gl.uniform1f(loc('post', 'uR'), H * (c.blur || .02)); gl.uniform1i(loc('post', 'uN'), small || scale < .8 ? 14 : 26); gl.uniform1f(loc('post', 'uFade'), m.fade);
      gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // Loop -------------------------------------------------------------------
    let on = false, seen = true, raf = 0, last = 0, clock = opts.time || 12, slow = 0, n = 0, first = true;
    const gap = opts.fps ? 1000 / opts.fps - 4 : 0;
    function tick(now) {
      raf = 0; if (!on) return;
      raf = requestAnimationFrame(tick);
      const ms = now - last; if (ms < gap) return; last = now;
      const dt = Math.min(ms / 1000, .06); clock += dt;
      if (m.step) m.step(dt, clock);
      grow(dt); draw(clock);
      if (first) { first = false; canvas.classList.add('ready'); }
      // Too slow for this machine? Draw fewer pixels.
      if (++n > 12 && ms < 400) { slow = slow * .92 + ms * .08; if (n % 40 === 0 && slow > Math.max(30, gap + 14) && scale > .45) { scale *= .8; slow = 0; } }
    }
    function sync() {
      const go = seen && !document.hidden && !still && !opts.manual;
      if (go && !on) { on = true; last = performance.now(); raf = requestAnimationFrame(tick); } else if (!go) { on = false; cancelAnimationFrame(raf); }
    }
    m.frame = (t, settle) => { if (settle) for (let i = 0; i < 80; i++) grow(.06); draw(t === undefined ? clock : t); canvas.classList.add('ready'); };
    m.open = (i, v) => { if (all[i] && all[i].hero) { all[i].to = v; if (still) m.frame(clock, true); } };
    m.still = still;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); on = false; canvas.classList.remove('ready'); });
    if (!opts.manual) {
      new IntersectionObserver((es) => { seen = es[0].isIntersecting; sync(); }).observe(canvas);
      document.addEventListener('visibilitychange', sync);
      if (still) { m.frame(clock, true); addEventListener('resize', () => m.frame(clock)); } else sync();
    }
    return m;
  };
})();
