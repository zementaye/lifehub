// A road through the Ethiopian highlands, drawn live with plain WebGL2 (no
// library). Used on the landing page, the sign-in pages and the Today header.
//
//   const r = Road(canvas, { stops, lit, mood, cam })
//   r.mood      0 dawn, 1 midday, 2 golden hour, 3 night (fractions blend)
//   r.lit(n)    lights the road as far as stop n, eased
//   r.point(u)  where the road is, 0 to 1 along it
//
// Returns null when the browser can't do it; pages keep a still picture
// underneath. It stops when off screen or in a background tab, simplifies
// itself on slow machines, and draws one still frame for people who ask
// for less motion.
(function () {
  'use strict';
  const SIZE = 150, CX = 0, CZ = -34, RES = 512; // the piece of land, in metres-ish
  const COMMON = `#version 300 es
precision highp float; precision highp sampler2D;
uniform mat4 uVP; uniform vec3 uEye, uSun, uSunC, uAmb, uHor, uTop; uniform float uT, uNight, uMist, uLit; uniform sampler2D uH;
const vec2 C = vec2(${CX}., ${CZ}.); const float S = ${SIZE}.;
float H(vec2 p) { return texture(uH, (p - C) / S + .5).r; }
uniform sampler2D uNz; // r: noise, g: four octaves of it, ba: its slope. Repeats every 32.
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { return texture(uNz, p / 32.).r; }
float fbm(vec2 p) { return texture(uNz, p / 32.).g * .9375; }
`;
  const F = COMMON + `
out vec4 o;
vec3 tone(vec3 c) { c = max(c, 0.); c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
vec3 air(vec3 c, vec3 p) {
  vec3 v = p - uEye; float d = length(v); v /= d;
  float far = 1. - exp(-pow(d * (.0072 + uMist * .04), 1.5));
  // Mist that pools in the valleys and thins out with height
  float k = .34, y0 = uEye.y, dy = v.y * k;
  float m = uMist * exp(-(y0 - 1.) * k) * (abs(dy) < 1e-3 ? d : (1. - exp(-min(dy * d, 40.))) / dy);
  m *= .75 + .5 * vn(p.xz * .09 + uT * .03);
  float s = pow(max(dot(v, uSun), 0.), 8.);
  vec3 haze = uHor * mix(.72, .95, s) + uSunC * s * .13;
  c = mix(c, haze, far);
  return mix(c, haze * 1.08 + uAmb * .1, 1. - exp(-max(m, 0.)));
}`;
  // Worked out once, on the graphics card, so a frame is only lookups: the
  // noise; the slope and hollows of the land; its shadows at four times of day.
  const BAKE_V = `#version 300 es
in vec2 p; out vec2 q; void main() { q = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
  const BAKE = {
    noise: `#version 300 es
precision highp float; in vec2 q; out vec4 o;
float h(vec2 p, float n) { p = mod(p, n); p = fract(p * vec2(.1031, .1173) + n * .013); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y * 7.13); }
float vn(vec2 p, float n) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i, n), h(i + vec2(1, 0), n), f.x), mix(h(i + vec2(0, 1), n), h(i + vec2(1, 1), n), f.x), f.y); }
void main() { vec2 p = q * 32.; float a = vn(p, 32.), s = 0., w = .5333; for (float n = 32.; n < 300.; n *= 2.) { s += w * vn(q * n, n); w *= .5; }
  o = vec4(a, s, .5 + vn(p, 32.) * .0 + (vn(p + vec2(.35, 0.), 32.) - a) * .5, .5 + (vn(p + vec2(0., .35), 32.) - a) * .5); }`,
    slope: `#version 300 es
precision highp float; precision highp sampler2D; in vec2 q; out vec4 o; uniform sampler2D uH;
float H(vec2 u) { return texture(uH, u).r; }
void main() { float e = 1. / ${RES}., m = ${SIZE}. * e; vec3 n = normalize(vec3(H(q - vec2(e, 0)) - H(q + vec2(e, 0)), 2. * m, H(q - vec2(0, e)) - H(q + vec2(0, e))));
  float y = H(q), a = 0.; for (int i = 0; i < 24; i++) { float g = float(i) * 2.399, d = sqrt(float(i) + .5) * 1.0; a += clamp((H(q + vec2(cos(g), sin(g)) * d / ${SIZE}.) - y) / d, 0., 1.6); }
  o = vec4(n.xz * .5 + .5, exp(-a / 24. * 2.6), 1.); }`,
    shade: `#version 300 es
precision highp float; precision highp sampler2D; in vec2 q; out vec4 o; uniform sampler2D uH; uniform vec3 uS[4];
void main() { float y = texture(uH, q).r + .1; vec4 all = vec4(0.); for (int k = 0; k < 4; k++) { float t = .25, r = 1.; for (int i = 0; i < 90; i++) { vec2 u = q + uS[k].xz * t / ${SIZE}.; float g = y + uS[k].y * t - texture(uH, u).r; r = min(r, .5 + 6. * g / t); if (r < 0.) break; t += .22 + t * .035; } all[k] = clamp(r, 0., 1.); } o = all; }`,
  };
  const SH = {
    sky: [`#version 300 es
in vec2 p; out vec2 q; void main() { q = p; gl_Position = vec4(p, .9999, 1.); }`, F + `
in vec2 q; uniform vec3 uR, uU, uF; uniform vec2 uTan;
void main() {
  vec3 d = normalize(uF + uR * q.x * uTan.x + uU * q.y * uTan.y);
  float az = atan(d.x, -d.z), el = d.y, s = max(dot(d, uSun), 0.);
  vec3 c = mix(uHor, uTop, pow(clamp(el * 1.5, 0., 1.), .6));
  c += uSunC * (pow(s, 6.) * .10 + pow(s, 70.) * .30) * (1. - uNight * .8);
  vec2 cp = vec2(az * 2.4, 1. / (max(el, 0.) + .2)) + vec2(uT * .006, 0.);
  float cl = smoothstep(.42, .8, fbm(cp * vec2(1., 2.6))) * smoothstep(.0, .22, el);
  c = mix(c, uHor * 1.1 + uSunC * (.12 + .5 * pow(s, 4.)), cl * (.55 - uNight * .47));
  if (uNight > .01) {
    vec2 sp = vec2(az, el) * 120.; vec2 id = floor(sp); float h = hash(id);
    c += vec3(.8, .88, 1.) * smoothstep(.17, 0., length(fract(sp) - .5 - .3 * (vec2(hash(id + 3.), hash(id + 9.)) - .5))) * step(.95, h) * uNight * smoothstep(.03, .3, el) * (.75 + .4 * sin(uT * (1. + h) + h * 60.));
    c += vec3(1., .96, .86) * smoothstep(.99955, .99965, s) * uNight * 1.3;
  }
  c += uSunC * smoothstep(.9990, .9997, s) * (1. - uNight) * 1.8;
  // Flat-topped mountains beyond the edge of the model
  for (int i = 0; i < 3; i++) {
    float k = float(i), n = fbm(vec2(az * (2.2 + k * 1.1) + k * 9.7, k));
    float r = (.17 - k * .04) * mix(smoothstep(.34, .52, n), n, .4) - .02;
    c = mix(c, mix(uHor * .92, uTop * .6 + uAmb * .2, .16 + k * .2), smoothstep(r + .0018, r - .0018, el));
  }
  o = vec4(tone(c), 1.);
}`],
    land: [COMMON + `
layout(location = 0) in vec2 a; out vec3 P;
void main() { vec2 p = C + a * S * .5; P = vec3(p.x, H(p), p.y); gl_Position = uVP * vec4(P, 1.); }`, F + `
in vec3 P; uniform sampler2D uA, uB; uniform vec4 uWhen;
void main() {
  vec2 p = P.xz, uv = (p - C) / S + .5; vec4 a = texture(uA, uv);
  vec3 n = vec3(a.x * 2. - 1., 0., a.y * 2. - 1.); n.y = sqrt(max(1. - dot(n, n), .02));
  float d = distance(P, uEye), near = smoothstep(46., 6., d);
  float f1 = fbm(p * .35), f2 = fbm(p.yx * 1.7 + p * .6);
  float steep = smoothstep(.88, .66, n.y + (f2 - .5) * .16);
  vec2 bump = mix(texture(uNz, p * .11).ba, texture(uNz, vec2(p.x + p.y, P.y) * .13).ba, steep) - .5;
  float band = vn(vec2(P.y * 2.6 + f1 * 2.4, f1 * 3.)), fine = vn(vec2(P.y * 7. + f2 * 2., (p.x + p.y) * .8));
  n = normalize(n - vec3(bump.x, 0., bump.y) * 2. * mix(.55, 1.2, steep) * (.35 + near) + vec3(0., (band - .5) * .9 * steep, 0.));
  vec3 grass = mix(vec3(.060, .078, .022), vec3(.165, .125, .038), smoothstep(.3, .7, f1 + (f2 - .5) * .5));
  grass = mix(grass, vec3(.045, .060, .022), smoothstep(.56, .7, f2) * .7);
  vec3 rock = mix(vec3(.085, .046, .030), vec3(.235, .135, .082), band * .7 + fine * .3);
  vec3 b = mix(grass, rock, steep);
  float sun = dot(texture(uB, uv), uWhen) * mix(1., smoothstep(.35, .62, fbm(p * .045 + uT * .012)) * .55 + .45, 1. - uNight);
  vec3 c = b * (uSunC * max(dot(n, uSun), 0.) * sun * 1.75 + uAmb * a.z * 1.6 + uHor * .16 * max(-n.z, 0.));
  c += b * uSunC * pow(1. - max(dot(n, normalize(uEye - P)), 0.), 4.) * sun * .5;
  o = vec4(tone(air(c, P)), 1.);
}`],
    // Walia ibex, gelada, Ethiopian wolf, bearded vulture (animals.bin)
    beast: [COMMON + `
layout(location = 0) in vec4 a; layout(location = 1) in vec4 n; layout(location = 2) in vec4 col; layout(location = 3) in vec4 i0; layout(location = 4) in vec4 i1; uniform float uKind;
out vec3 P, N, K;
void main() {
  vec3 q = a.xyz * 2.04794, m = n.xyz; float limb = a.w * 1.024, ph = 6.28318 * (i1.y + n.w * 1.0);
  if (uKind < .5) { q.x += sin(ph) * limb * .22 * i1.w; q.y += max(cos(ph), 0.) * limb * .055 * i1.w + abs(sin(6.28318 * i1.y)) * .02 * i1.w * (1. - limb); }
  else if (uKind < 1.5) { float w = sin(6.28318 * i1.y) * i1.w; q.y += limb * (w * .55 + limb * .10); m.y += .0; float c = cos(i1.z), s = sin(i1.z); q.yz = mat2(c, s, -s, c) * q.yz; m.yz = mat2(c, s, -s, c) * m.yz; }
  else { float w = smoothstep(.60, .72, q.y) * sin(uT * .5 + i0.x * 3.) * .7, c = cos(w), s = sin(w); q.xz = mat2(c, s, -s, c) * q.xz; m.xz = mat2(c, s, -s, c) * m.xz; }
  float c = cos(i0.w), s = sin(i0.w); q.xz = mat2(c, s, -s, c) * q.xz; m.xz = mat2(c, s, -s, c) * m.xz;
  P = i0.xyz + q * i1.x; N = m; K = col.rgb * col.rgb; gl_Position = uVP * vec4(P, 1.);
}`, F + `
in vec3 P, N, K;
void main() {
  vec3 n = normalize(N), v = normalize(uEye - P); float l = dot(n, uSun);
  vec3 c = K * (uSunC * max(l * .85 + .15, 0.) * .78 + uAmb * (1.1 + n.y * .5) * 1.25) * (.86 + .28 * vn(P.xy * 22. + P.z * 9.));
  c += (K * .6 + .012) * uSunC * pow(1. - max(dot(n, v), 0.), 3.) * max(dot(-v, uSun) * .5 + .5, 0.) * .9;
  o = vec4(tone(air(c, P)), 1.);
}`],
    blob: [COMMON + `
layout(location = 0) in vec2 a; layout(location = 1) in vec4 i0; out vec2 U; out float K;
void main() { vec2 p = i0.xy + a * i0.z; U = a; K = i0.w; gl_Position = uVP * vec4(p.x, H(p) + .04, p.y, 1.); gl_Position.z -= .0015 * gl_Position.w; }`, F + `
in vec2 U; in float K; void main() { float r = dot(U, U); if (r > 1.) discard; o = vec4(0., 0., 0., (1. - r) * (1. - r) * K); }`],
    tree: [COMMON + `
layout(location = 0) in vec3 a; layout(location = 1) in vec4 i0; out vec3 P, N; out float K;
void main() {
  // Flat-topped acacia: the lower rings are pulled in to make the trunk
  float s = i0.z, r = i0.w, low = step(a.y, -.5); vec3 q = a;
  q.xz = mix(a.xz * (1.05 + .22 * sin(atan(a.z, a.x) * 3. + r * 20.)), a.xz * .11, low);
  q.y = mix(a.y * .30 + 1.05 + r * .35, (a.y + 1.) * 2.3, low);
  vec3 g = vec3(i0.x, H(i0.xy), i0.y);
  P = g + (q + vec3(sin(uT * 1.1 + r * 30.) * .03 * q.y, 0., 0.)) * s; N = normalize(a + vec3(0., .25, 0.)); K = r;
  gl_Position = uVP * vec4(P, 1.);
}`, F + `
in vec3 P, N; in float K;
void main() {
  vec3 n = normalize(N + (vn(P.xy * 14.) - .5) * .7); vec3 b = mix(vec3(.018, .032, .014), vec3(.050, .062, .020), K);
  vec3 c = b * (uSunC * max(dot(n, uSun) * .75 + .25, 0.) * 1.5 + uAmb * (1. + n.y * .4) * 1.4);
  o = vec4(tone(air(c, P)), 1.);
}`],
    path: [COMMON + `
layout(location = 0) in vec3 a; layout(location = 1) in vec3 b; uniform float uW; out vec3 P; out vec2 U;
void main() { float w = uW * (1. + .012 * distance(a, uEye)); P = a + vec3(b.x, 0., b.y) * b.z * w; P.y += .05 + uW * .02; U = vec2(b.z, a.x * 0. + float(gl_VertexID / 2)); gl_Position = uVP * vec4(P, 1.); gl_Position.z -= .0006 * gl_Position.w; }`, F + `
in vec3 P; in vec2 U; uniform float uGlow, uN;
void main() {
  float u = U.y / uN, x = abs(U.x), on = smoothstep(uLit + .0015, uLit - .0015, u);
  float flow = .78 + .22 * sin(U.y * .22 - uT * 3.2);
  vec3 sun = vec3(1., .40, .035);
  if (uGlow > .5) {
    float g = exp(-x * x * 5.) - .0067, head = exp(-abs(uLit - u) * 60.);
    float fogged = exp(-distance(P, uEye) * .012);
    vec3 c = sun * g * on * (.30 + uNight * .5 + head * .9) * flow * fogged;
    o = vec4(c, 0.); return;
  }
  if (x > .92 + .16 * (vn(P.xz * 5.) - .5)) discard;
  vec3 dirt = mix(vec3(.36, .235, .13), vec3(.25, .15, .085), vn(P.xz * 4.)) * (uSunC * max(uSun.y, .12) * 1.15 + uAmb * 1.2);
  vec3 c = air(dirt, P);
  vec3 lit = sun * (1.3 + flow * .5) + vec3(.5, .42, .16) * smoothstep(.45, 0., x);
  o = vec4(tone(mix(c, mix(lit, air(lit, P), .35), on * smoothstep(1., .55, x))), 1.);
}`],
    stop: [COMMON + `
layout(location = 0) in vec2 a; layout(location = 1) in vec4 i0; layout(location = 2) in vec4 i1; uniform float uBeam; out vec2 U; out vec2 K; out float D;
void main() {
  vec3 p = i0.xyz; float d = distance(p, uEye), on = i0.w; D = d;
  vec3 v = normalize(uEye - p), r = normalize(cross(vec3(0., 1., 0.), v)), u = cross(v, r);
  U = a; K = vec2(on, i1.x);
  if (uBeam > .5) { float w = (.10 + d * .010), h = (5. + d * .10) * on; p += r * a.x * w + vec3(0., 1., 0.) * (a.y * .5 + .5) * h; }
  else { float R = (.34 + d * .034) * mix(.55, 1., on) * (1. + i1.x * .5) * (1. + .05 * sin(uT * 2. + i1.y * 7.) * on); p += vec3(0., .5, 0.) + (r * a.x + u * a.y) * R; }
  gl_Position = uVP * vec4(p, 1.); gl_Position.z -= .002 * gl_Position.w;
}`, F + `
in vec2 U; in vec2 K; in float D; uniform float uBeam;
void main() {
  vec3 sun = vec3(1., .60, .12); float fogged = exp(-D * .006);
  if (uBeam > .5) { float x = 1. - abs(U.x), y = 1. - (U.y * .5 + .5); o = vec4(sun * x * x * y * y * K.x * fogged * (.5 + uNight * .25), 0.); return; }
  float r = length(U); if (r > 1.) discard;
  float core = smoothstep(.27, .22, r), halo = exp(-r * r * 7.) * smoothstep(1., .6, r) * .75;
  float ring = smoothstep(.62, .56, r) * smoothstep(.36, .42, r);
  vec3 c = (sun * halo * fogged + vec3(1., .94, .76) * core) * K.x;
  o = vec4(c + vec3(.95) * ring * (1. - K.x) * .85, max(core * K.x, ring * (1. - K.x) * .85));
}`],
    post: [`#version 300 es
in vec2 p; out vec2 q; void main() { q = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`, `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform sampler2D uS, uG; uniform float uFade, uBloom;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float lum(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
void main() {
  // Smooth edges (FXAA): blend along an edge wherever brightness jumps
  vec2 px = 1. / vec2(textureSize(uS, 0));
  vec3 c = textureLod(uS, q, 0.).rgb;
  float nw = lum(textureLod(uS, q + vec2(-1, -1) * px, 0.).rgb), ne = lum(textureLod(uS, q + vec2(1, -1) * px, 0.).rgb), sw = lum(textureLod(uS, q + vec2(-1, 1) * px, 0.).rgb), se = lum(textureLod(uS, q + vec2(1, 1) * px, 0.).rgb), m = lum(c);
  float lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
  if (hi - lo > max(.035, hi * .10)) {
    vec2 d = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
    d = clamp(d / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * .03125, .0078)), -8., 8.) * px;
    vec3 a = .5 * (textureLod(uS, q - d / 6., 0.).rgb + textureLod(uS, q + d / 6., 0.).rgb), b = a * .5 + .25 * (textureLod(uS, q - d * .5, 0.).rgb + textureLod(uS, q + d * .5, 0.).rgb);
    float l = lum(b); c = l < lo || l > hi ? a : b;
  }
  if (uBloom > .01) {
    vec3 g = vec3(0.); vec2 gx = 1. / vec2(textureSize(uG, 0));
    for (int l = 1; l < 5; l++) { float a = float(l) * 1.1 + .6; vec2 k = vec2(cos(a), sin(a)) * exp2(float(l)) * .6 * gx; vec3 u = textureLod(uG, q + k, float(l)).rgb + textureLod(uG, q - k, float(l)).rgb; u *= .5; g += u * smoothstep(.72, 1., max(u.r, max(u.g, u.b))) * .2; }
    c += g * uBloom * (1. - c * .6);
  }
  vec2 d = q - .5; c *= 1. - dot(d, d) * .42;
  o = vec4((c + (hash(gl_FragCoord.xy) - .5) / 80.) * uFade, 1.);
}`],
  };

  // Light at four times of day, in linear colour. mist: how full the valleys are
  const M = [
    { sun: [.62, .17, -.78], sunC: [2.2, .98, .46], amb: [.14, .21, .36], hor: [.40, .28, .27], top: [.020, .066, .18], n: 0, mist: .034 },
    { sun: [.52, .74, .34], sunC: [2.15, 1.95, 1.55], amb: [.24, .33, .43], hor: [.34, .50, .60], top: [.016, .090, .28], n: 0, mist: .004 },
    { sun: [.80, .33, .46], sunC: [2.7, 1.12, .34], amb: [.12, .13, .29], hor: [.42, .20, .20], top: [.040, .040, .16], n: 0, mist: .010 },
    { sun: [.42, .40, -.80], sunC: [.26, .36, .56], amb: [.040, .062, .115], hor: [.026, .052, .092], top: [.0022, .0055, .018], n: 1, mist: .035 },
  ];
  const mix = (a, b, t) => a + (b - a) * t, mixV = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  function light(m) {
    m = Math.max(0, Math.min(2.999, m));
    const i = Math.floor(m), t = m - i, a = M[i], b = M[i + 1], o = {};
    for (const k in a) o[k] = Array.isArray(a[k]) ? mixV(a[k], b[k], t) : mix(a[k], b[k], t);
    const l = Math.hypot(...o.sun); o.sun = o.sun.map((v) => v / l);
    o.when = [0, 0, 0, 0]; o.when[i] = 1 - t; o.when[i + 1] += t;
    return o;
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
  const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function rng(s) { return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // The road: x, height, z. It winds up the valley and over the pass.
  const KNOTS = [[-13, .6, 20], [-5, .8, 13], [6, 1.2, 8], [11, 2.0, 0], [5, 3.0, -7], [-6, 3.8, -11], [-13, 4.8, -18], [-8, 6.2, -26], [3, 7.4, -29], [12, 8.8, -35], [11, 10.6, -44], [1, 12.4, -49], [-7, 14.4, -56], [-4, 16.4, -65], [5, 17.6, -72]];
  // Rocks for animals to stand on: x, z, height, radius
  const ROCKS = [[-5.9, 21.6, 2.15, 1.7], [12.6, -21.4, 12.2, 1.5]];
  let WORLD = null;
  function world() {
    if (WORLD) return WORLD;
    // Even steps along a smooth curve through the knots
    const raw = [];
    for (let i = 0; i < KNOTS.length - 1; i++) {
      const p = [KNOTS[Math.max(0, i - 1)], KNOTS[i], KNOTS[i + 1], KNOTS[Math.min(KNOTS.length - 1, i + 2)]];
      for (let j = 0; j < 40; j++) { const t = j / 40; raw.push([0, 1, 2].map((k) => .5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * t + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t * t + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * t * t * t))); }
    }
    raw.push(KNOTS[KNOTS.length - 1]);
    const len = [0]; for (let i = 1; i < raw.length; i++) len.push(len[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][2] - raw[i - 1][2]));
    const N = 700, path = []; let k = 0;
    for (let i = 0; i <= N; i++) { const d = len[len.length - 1] * i / N; while (k < raw.length - 2 && len[k + 1] < d) k++; const t = (d - len[k]) / (len[k + 1] - len[k] || 1); path.push(mixV(raw[k], raw[k + 1], t)); }
    // Land: worn-down hills with flat-topped mountains (ambas) standing on them
    const R = rng(11), P = new Float32Array(65536); for (let i = 0; i < 65536; i++) P[i] = R();
    const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const q = (a, b) => P[((a & 255) << 8) | (b & 255)]; return mix(mix(q(i, j), q(i + 1, j), f), mix(q(i, j + 1), q(i + 1, j + 1), f), g); };
    const fbm = (x, y, n) => { let a = .5, s = 0; for (let i = 0; i < n; i++) { s += a * vn(x, y); x = x * 2.03 + 17; y = y * 2.03 + 5; a *= .5; } return s; };
    const h = new Float32Array(RES * RES), D = new Float32Array(RES * RES).fill(1e9), Y = new Float32Array(RES * RES), cell = SIZE / RES;
    path.forEach((p, n) => { if (n % 2) return; const ci = (p[0] - CX) / cell + RES / 2, cj = (p[2] - CZ) / cell + RES / 2, r = 18 / cell | 0;
      for (let j = Math.max(0, cj - r | 0); j < Math.min(RES, cj + r); j++) for (let i = Math.max(0, ci - r | 0); i < Math.min(RES, ci + r); i++) { const d = Math.hypot(i + .5 - ci, j + .5 - cj) * cell, q = j * RES + i; if (d < D[q]) { D[q] = d; Y[q] = p[1]; } } });
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
      const x = CX + ((i + .5) / RES - .5) * SIZE, z = CZ + ((j + .5) / RES - .5) * SIZE, q = j * RES + i;
      const rise = step(18, -72, z), warp = fbm(x * .05 + 3, z * .05, 3) * 9;
      let y = -3 + rise * 13 + (fbm(x * .045 + 40, z * .045 + 9, 5) - .5) * 13;
      const d = D[q], open = step(6, 17, d), m = fbm((x + warp) * .040 + 12, (z - warp) * .036 + 31, 4) + Math.min(.16, Math.max(0, Math.abs(x) - 14) * .006);
      y += (step(.50, .535, m) * 7 + step(.565, .595, m) * 7 + step(.64, .66, m) * 5) * (.75 + rise * .5) * open;
      y += (fbm(x * .5, z * .5, 3) - .5) * 1.3;
      if (d < 15) { const t = step(.6, 15, d); y = mix(Y[q] - .02, y, t); }
      for (const k of ROCKS) { const e = Math.hypot(x - k[0], z - k[1]) + (fbm(x * .9, z * .9, 2) - .5) * 1.1; if (e < k[3] + 2.4 && k[2] > y) y = mix(k[2] + (fbm(x * 1.3, z * 1.3, 2) - .5) * .25, y, step(k[3], k[3] + (k[2] - y > 4 ? 1.5 : 2.4), e)); }
      h[q] = y;
    }
    const at = (x, z) => { const i = Math.max(0, Math.min(RES - 1, Math.round((x - CX) / cell + RES / 2 - .5))), j = Math.max(0, Math.min(RES - 1, Math.round((z - CZ) / cell + RES / 2 - .5))); return h[j * RES + i]; };
    const trees = [], T = rng(4);
    while (trees.length < 4 * 2600) {
      const x = CX + (T() - .5) * SIZE * .8, z = 24 - T() * 104, g = at(x, z), e = .6, flat = Math.abs(at(x + e, z) - at(x - e, z)) + Math.abs(at(x, z + e) - at(x, z - e));
      const i = Math.round((x - CX) / cell + RES / 2), j = Math.round((z - CZ) / cell + RES / 2);
      if (flat < .9 && ROCKS.every((k) => Math.hypot(x - k[0], z - k[1]) > k[3] + 1.2) && D[j * RES + i] > 1.1 && fbm(x * .16, z * .16, 3) + T() * .3 > .60 && g < 26) trees.push(x, z, .15 + T() * T() * .27, T());
    }
    return (WORLD = { h, path, N, at, trees: new Float32Array(trees) });
  }

  window.Road = function (canvas, opts) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.keep });
    if (!gl) return null;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches, small = Math.min(screen.width, screen.height) < 700;
    const P = {}, U = {};
    for (const k in SH) {
      const p = (P[k] = gl.createProgram()); U[k] = {};
      [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].forEach((type, i) => {
        const s = gl.createShader(type); gl.shaderSource(s, SH[k][i]); gl.compileShader(s); gl.attachShader(p, s);
        if (opts.debug && !gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(k, i, gl.getShaderInfoLog(s));
      });
      gl.linkProgram(p);
    }
    for (const k in P) if (!gl.getProgramParameter(P[k], gl.LINK_STATUS)) return null;
    const loc = (k, n) => (n in U[k] ? U[k][n] : (U[k][n] = gl.getUniformLocation(P[k], n)));
    const w = world(), stops = opts.stops || [];
    const r = { mood: opts.mood || 0, fade: 1, cam: Object.assign({ eye: [0, 6, 26], at: [0, 3, 0], fov: 42, roll: 0 }, opts.cam) };
    r.point = (u) => { const x = Math.max(0, Math.min(1, u)) * w.N, i = Math.min(w.N - 1, Math.floor(x)); return mixV(w.path[i], w.path[i + 1], x - i); };
    r.ground = w.at;

    const buffer = (data, use) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use || gl.STATIC_DRAW); return b; };
    const attr = (i, n, stride, off, div) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, off); if (div) gl.vertexAttribDivisor(i, 1); };
    const vao = (fn) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); fn(); gl.bindVertexArray(null); return v; };
    const index = (ix) => { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix), gl.STATIC_DRAW); return ix.length; };

    const hTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, hTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, RES, RES, 0, gl.RED, gl.FLOAT, w.h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const baked = (code, size, mips, setup) => {
      const p = gl.createProgram(); [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].forEach((type, i) => { const x = gl.createShader(type); gl.shaderSource(x, i ? code : BAKE_V); gl.compileShader(x); if (opts.debug && !gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.error('bake', gl.getShaderInfoLog(x)); gl.attachShader(p, x); });
      gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); gl.useProgram(p);
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, mips ? gl.REPEAT : gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, mips ? gl.REPEAT : gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, hTex); gl.uniform1i(gl.getUniformLocation(p, 'uH'), 0); if (setup) setup(p);
      gl.viewport(0, 0, size, size); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(full); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
      if (mips) { gl.activeTexture(gl.TEXTURE1); gl.generateMipmap(gl.TEXTURE_2D); }
      gl.deleteFramebuffer(f); gl.deleteProgram(p); return t;
    };
    const full = vao(() => { buffer(new Float32Array([-1, -1, 3, -1, -1, 3])); attr(0, 2, 0, 0); });
    const NZ = baked(BAKE.noise, 1024, true), SLOPE = baked(BAKE.slope, 1024), SHADE = baked(BAKE.shade, small ? 512 : 1024, false, (p) => gl.uniform3fv(gl.getUniformLocation(p, 'uS'), M.flatMap((k) => norm(k.sun))));
    const G = {}, n = small ? 200 : 300;
    G.land = {}; G.land.v = vao(() => {
      const v = new Float32Array((n + 1) * (n + 1) * 2), ix = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { v[(j * (n + 1) + i) * 2] = i / n * 2 - 1; v[(j * (n + 1) + i) * 2 + 1] = j / n * 2 - 1; }
      // Nearest rows first, so what they hide is never shaded
      for (let j = n - 1; j >= 0; j--) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
      buffer(v); attr(0, 2, 0, 0); G.land.n = index(ix);
    });
    G.tree = {}; G.tree.v = vao(() => {
      const v = [], ix = [], a = 7, b = 6;
      for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const t = j / b * Math.PI, f = i / a * 6.28318; v.push(Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)); }
      for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const p = j * (a + 1) + i, q = p + a + 1; ix.push(p, p + 1, q, p + 1, q + 1, q); }
      buffer(new Float32Array(v)); attr(0, 3, 0, 0); G.tree.n = index(ix); buffer(w.trees); attr(1, 4, 0, 0, true); G.tree.i = Math.round(w.trees.length / 4 * (small ? .6 : 1));
    });
    G.path = {}; G.path.v = vao(() => {
      const v = [], ix = [];
      w.path.forEach((p, i) => { const a = w.path[Math.max(0, i - 1)], b = w.path[Math.min(w.N, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1; for (const s of [-1, 1]) v.push(p[0], Math.max(p[1], w.at(p[0], p[2])), p[2], -dz / l, dx / l, s); if (i < w.N) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } });
      buffer(new Float32Array(v)); attr(0, 3, 24, 0); attr(1, 3, 24, 12); G.path.n = index(ix);
    });
    const sd = new Float32Array((stops.length + 1) * 8), quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    let sBuf; G.stop = vao(() => { buffer(quad); attr(0, 2, 0, 0); sBuf = buffer(sd, gl.DYNAMIC_DRAW); attr(1, 4, 32, 0, true); attr(2, 4, 32, 16, true); });
    G.full = full;

    // Animals ----------------------------------------------------------------
    const KIND = { wolf: 0, ibex: 0, vulture: 1, gelada: 2 }, herd = opts.animals || [], beasts = {}, bs = new Float32Array(Math.max(1, herd.length) * 4);
    let bBuf; G.blob = vao(() => { buffer(quad); attr(0, 2, 0, 0); bBuf = buffer(bs, gl.DYNAMIC_DRAW); attr(1, 4, 0, 0, true); });
    if (herd.length) (window.ROAD_ANIMALS = window.ROAD_ANIMALS || fetch(opts.models).then((x) => (x.ok ? x.arrayBuffer() : Promise.reject(x.status)))).then((buf) => {
      const len = new DataView(buf).getUint32(0, true); let at = 4 + len;
      for (const [k, nv, ni] of JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)))) {
        const mine = herd.filter((a) => a.k === k);
        if (mine.length) {
          const b = (beasts[k] = { list: mine, data: new Float32Array(mine.length * 8), n: ni });
          b.v = vao(() => {
            buffer(new Uint8Array(buf, at, nv * 16));
            gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.SHORT, true, 16, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 16, 8); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 16, 12);
            b.buf = buffer(b.data, gl.DYNAMIC_DRAW); attr(3, 4, 32, 0, true); attr(4, 4, 32, 16, true); index(new Uint16Array(buf.slice(at + nv * 16, at + nv * 16 + ni * 2)));
          });
        }
        at += nv * 16 + ni * 2; at += (4 - (at - 4 - len) % 4) % 4;
      }
      if (still || opts.manual) r.frame();
    }).catch(() => { /* the land is fine without them */ });
    // Where each one is now: walking the road, circling, or standing on a rock
    function roam(t, L) {
      let j = 0;
      for (const k in beasts) {
        const b = beasts[k];
        b.list.forEach((a, i) => {
          let x = a.x, y, z = a.z, yaw = a.yaw || 0, s = a.s, gait = 0, bank = 0, go = 0, dark = .55;
          if (a.road) {
            const run = (t * a.speed + (a.off || 0)) % 1, u = a.road[0] + (a.road[1] - a.road[0]) * run, p = r.point(u), f = r.point(u + .004 * Math.sign(a.road[1] - a.road[0]));
            yaw = Math.atan2(f[2] - p[2], f[0] - p[0]); x = p[0] - Math.sin(yaw) * (a.side || 0); z = p[2] + Math.cos(yaw) * (a.side || 0);
            s *= Math.min(1, run * 14, (1 - run) * 14); gait = t * 2.1 + i * .4; go = 1; y = Math.max(w.at(x, z), p[1] - .05);
          } else if (a.fly) {
            const g = t * a.fly + (a.off || 0), way = Math.sign(a.fly); x = a.x + Math.cos(g) * a.r; z = a.z + Math.sin(g) * a.r * (a.oval || 1); y = a.y + Math.sin(g * 1.7) * .8;
            yaw = Math.atan2(Math.cos(g) * (a.oval || 1) * way, -Math.sin(g) * way); bank = .38 * way; gait = t * 1.15 + i * .37; go = Math.max(.06, Math.sin(t * .45 + i * 2.1)) * .8; dark = .34;
          } else y = w.at(x, z) - .02;
          b.data.set([x, y, z, yaw, s, gait, bank, go], i * 8);
          const g = w.at(x, z), up = Math.max(0, y - g), far = Math.min(up / Math.max(.25, L.sun[1]), 30);
          bs.set([x - L.sun[0] * far, z - L.sun[2] * far, s * (a.fly ? .8 : .52), dark * (1 - L.n * .7) * (a.fly ? Math.max(0, 1 - up / 45) : 1)], j++ * 4);
        });
        gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data);
      }
      if (j) { gl.bindBuffer(gl.ARRAY_BUFFER, bBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bs); }
      return j;
    }

    // How far the light has got, and which stops it has reached
    const far = (k) => (k <= 0 ? opts.from || 0 : k >= stops.length ? (opts.to || stops[stops.length - 1] || 0) : stops[k - 1]);
    let count = opts.lit || 0, lit = far(count), goal = lit; const on = stops.map((_, i) => (i < count ? 1 : 0));
    r.lit = (k) => { if (k === count) return; count = k; goal = far(k); if (still) r.frame(clock, true); };
    r.reach = (u) => { goal = u; count = stops.filter((s) => s <= u + 1e-4).length; };
    r.head = () => lit;
    function grow(dt) {
      lit += (goal - lit) * (1 - Math.exp(-dt * 3.6)); if (Math.abs(goal - lit) < .0004) lit = goal;
      stops.forEach((s, i) => { const to = i < count && lit > s - .004 ? 1 : 0; on[i] += (to - on[i]) * (1 - Math.exp(-dt * 6)); });
      stops.concat([lit]).forEach((s, i) => { const p = r.point(s), own = i === stops.length; sd.set([p[0], Math.max(p[1], w.at(p[0], p[2])), p[2], own ? (lit > .001 && opts.head !== false ? 1 : 0) : on[i], own ? -.5 : 0, i, 0, 0], i * 8); });
      gl.bindBuffer(gl.ARRAY_BUFFER, sBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sd);
    }

    // Too slow for this machine? Give up what's least missed first: trees,
    // then the glow. Sharpness goes last, and never far.
    const STEPS = [[1, 1, 1], [.6, 1, .88], [.45, .7, .78], [.3, 0, .68]];
    let level = opts.level || 0, W = 0, H = 0, fbA, fbG, tex, glow, rbD, gw, gh;
    const target = (a, b, mips) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, a, b, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return [t, f];
    };
    function size() {
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      // Never more pixels than a full HD screen holds, never fewer than .75 of the page's own
      const dpr = Math.max(.75, Math.min(devicePixelRatio || 1, 1.75, Math.sqrt((small ? 1.1e6 : 2.1e6) / Math.max(1, cw * ch))) * STEPS[level][2]), a = Math.max(8, Math.round(cw * dpr)), b = Math.max(8, Math.round(ch * dpr));
      if (a === W && b === H) return;
      W = canvas.width = a; H = canvas.height = b; gw = Math.max(1, W >> 2); gh = Math.max(1, H >> 2);
      [fbA, fbG].forEach((f) => f && gl.deleteFramebuffer(f)); [tex, glow].forEach((x) => x && gl.deleteTexture(x)); if (rbD) gl.deleteRenderbuffer(rbD);
      [glow, fbG] = target(gw, gh, true); [tex, fbA] = target(W, H);
      rbD = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rbD); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbD);
    }

    function draw(t) {
      size();
      const c = r.cam; c.eye[1] = Math.max(c.eye[1], w.at(c.eye[0], c.eye[2]) + 1.1);
      const L = light(r.mood), asp = W / H, tanY = Math.tan(c.fov * Math.PI / 360), tanX = tanY * asp, zn = .2, zf = 170;
      const Fw = norm(sub(c.at, c.eye)); let S0 = norm(cross(Fw, Math.abs(Fw[1]) > .995 ? [0, 0, -1] : [0, 1, 0])), V0 = cross(S0, Fw);
      const cr = Math.cos(c.roll || 0), sr = Math.sin(c.roll || 0), S = S0.map((v, i) => v * cr + V0[i] * sr), V = V0.map((v, i) => v * cr - S0[i] * sr);
      const vw = [S[0], V[0], -Fw[0], 0, S[1], V[1], -Fw[1], 0, S[2], V[2], -Fw[2], 0, -dot(S, c.eye), -dot(V, c.eye), dot(Fw, c.eye), 1];
      const sx = c.shift || 0, sy = c.lift || 0, pr = [1 / tanX, 0, 0, 0, 0, 1 / tanY, 0, 0, sx, sy, -(zf + zn) / (zf - zn), -1, 0, 0, -2 * zf * zn / (zf - zn), 0], vp = new Float32Array(16);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += pr[k * 4 + j] * vw[i * 4 + k]; vp[i * 4 + j] = s; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbA); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      [[hTex, 0], [NZ, 1], [SLOPE, 2], [SHADE, 3]].forEach(([x, i]) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); });
      const crowd = roam(t, L);
      const use = (k, v) => {
        gl.useProgram(P[k]); gl.uniformMatrix4fv(loc(k, 'uVP'), false, vp);
        gl.uniform3fv(loc(k, 'uEye'), c.eye); gl.uniform3fv(loc(k, 'uSun'), L.sun); gl.uniform3fv(loc(k, 'uSunC'), L.sunC); gl.uniform3fv(loc(k, 'uAmb'), L.amb); gl.uniform3fv(loc(k, 'uHor'), L.hor); gl.uniform3fv(loc(k, 'uTop'), L.top);
        gl.uniform1f(loc(k, 'uT'), t); gl.uniform1f(loc(k, 'uNight'), L.n); gl.uniform1f(loc(k, 'uMist'), L.mist); gl.uniform1f(loc(k, 'uLit'), lit); gl.uniform1i(loc(k, 'uH'), 0); gl.uniform1i(loc(k, 'uNz'), 1); gl.bindVertexArray(v);
      };
      use('tree', G.tree.v); gl.drawElementsInstanced(gl.TRIANGLES, G.tree.n, gl.UNSIGNED_INT, 0, Math.round(G.tree.i * STEPS[level][0]));
      for (const k in beasts) { use('beast', beasts[k].v); gl.uniform1f(loc('beast', 'uKind'), KIND[k]); gl.drawElementsInstanced(gl.TRIANGLES, beasts[k].n, gl.UNSIGNED_INT, 0, beasts[k].list.length); }
      use('land', G.land.v); gl.uniform1i(loc('land', 'uA'), 2); gl.uniform1i(loc('land', 'uB'), 3); gl.uniform4fv(loc('land', 'uWhen'), L.when); gl.drawElements(gl.TRIANGLES, G.land.n, gl.UNSIGNED_INT, 0);
      use('path', G.path.v); gl.uniform1f(loc('path', 'uN'), w.N); gl.uniform1f(loc('path', 'uGlow'), 0); gl.uniform1f(loc('path', 'uW'), .21); gl.drawElements(gl.TRIANGLES, G.path.n, gl.UNSIGNED_INT, 0);
      use('sky', G.full); gl.uniform3fv(loc('sky', 'uR'), S); gl.uniform3fv(loc('sky', 'uU'), V); gl.uniform3fv(loc('sky', 'uF'), Fw.map((v, i) => v + S[i] * sx * tanX + V[i] * sy * tanY)); gl.uniform2f(loc('sky', 'uTan'), tanX, tanY); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      if (crowd) { use('blob', G.blob); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, crowd); }
      use('path', G.path.v); gl.uniform1f(loc('path', 'uN'), w.N); gl.uniform1f(loc('path', 'uGlow'), 1); gl.uniform1f(loc('path', 'uW'), 1.9); gl.drawElements(gl.TRIANGLES, G.path.n, gl.UNSIGNED_INT, 0);
      use('stop', G.stop); for (const b of [1, 0]) { gl.uniform1f(loc('stop', 'uBeam'), b); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, stops.length + (b ? 0 : 1)); }
      gl.disable(gl.BLEND);
      const shine = STEPS[level][1];
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, glow);
      if (shine) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbA); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbG); gl.blitFramebuffer(0, 0, W, H, 0, 0, gw, gh, gl.COLOR_BUFFER_BIT, gl.LINEAR); gl.generateMipmap(gl.TEXTURE_2D); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.useProgram(P.post); gl.uniform1f(loc('post', 'uFade'), r.fade); gl.uniform1i(loc('post', 'uS'), 0); gl.uniform1i(loc('post', 'uG'), 1); gl.uniform1f(loc('post', 'uBloom'), (.8 + L.n * .7) * shine); gl.bindVertexArray(G.full); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // Loop -------------------------------------------------------------------
    let run = false, seen = true, raf = 0, last = 0, clock = opts.time || 12, slow = 16, frames = 0, first = true, pace = 0;
    r.fps = opts.fps || 0; // set while nothing is moving but the birds, to stay cool
    function tick(now) {
      raf = 0; if (!run) return;
      raf = requestAnimationFrame(tick);
      const gap = r.fps ? 1000 / r.fps - 4 : 0, ms = now - last; if (ms < gap) return; last = now;
      const dt = Math.min(ms / 1000, .06); clock += dt;
      if (r.step) r.step(dt, clock);
      grow(dt); draw(clock);
      if (first) { first = false; canvas.classList.add('ready'); }
      // A change of pace starts the count again, or a rested scene looks slow
      if (gap !== pace) { pace = gap; slow = 16; frames = 0; }
      if (++frames > 6 && ms < 500) { slow = slow * .9 + ms * .1; if (frames > 18 && slow > Math.max(23, gap + 11) && level < STEPS.length - 1) { level++; slow = 16; frames = 0; } }
    }
    function sync() {
      const go = seen && !document.hidden && !still && !opts.manual;
      if (go && !run) { run = true; last = performance.now(); raf = requestAnimationFrame(tick); } else if (!go) { run = false; cancelAnimationFrame(raf); }
    }
    r.frame = (t, settle) => { for (let i = 0; i < (settle ? 90 : 1); i++) grow(.06); draw(t === undefined ? clock : t); canvas.classList.add('ready'); };
    r.still = still; r.level = () => level;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); run = false; canvas.classList.remove('ready'); });
    if (!opts.manual) {
      new IntersectionObserver((es) => { seen = es[0].isIntersecting; sync(); }).observe(canvas);
      document.addEventListener('visibilitychange', sync);
      if (still) { r.frame(clock, true); addEventListener('resize', () => r.frame(clock)); } else sync();
    }
    return r;
  };
})();
