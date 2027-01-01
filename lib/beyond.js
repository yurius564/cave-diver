// beyond.js - WebGL2 game engine, proof of concept. Plain <script>, no install, no build step.
// Modes:
//   2d  : xy plane, y up, z = draw order; ortho pixel camera.
//   2.5d: xz ground, y up; perspective diorama camera, extruded tilemaps, upright sprites,
//         dynamic point lights with grid shadows (lights see through open doors, not shut ones).
// Shared: sprite sheets + clips (from images or drawn by code), pointer + pick, image tilemaps, box collision on the ground plane, scenes
// (go / push / pop), behaviors, polled input map, clocks + tweens, <audio> sound,
// pixel-perfect upscale + fade, file:// asset access (assets.js data URIs, linked folder).
'use strict';

//#region [ Math ]
class Vec2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x, y) { this.x = x; this.y = y; return this; }
  add(v) { return new Vec2(this.x + v.x, this.y + v.y); }
  scale(s) { return new Vec2(this.x * s, this.y * s); }
  len() { return Math.hypot(this.x, this.y); }
  norm() { const l = this.len(); return l ? this.scale(1 / l) : new Vec2(); }
}

class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z = this.z) { this.x = x; this.y = y; this.z = z; return this; }
  dist(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
}

/** Column-major 4x4 matrices as Float32Array. */
class Mat4 {
  static ortho(l, r, b, t, n = -1, f = 1) {
    return new Float32Array([
      2 / (r - l), 0, 0, 0,
      0, 2 / (t - b), 0, 0,
      0, 0, -2 / (f - n), 0,
      -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1
    ]);
  }

  static perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }

  static lookAt(eye, at, up = [0, 1, 0]) {
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const z = norm(sub(eye, at)), x = norm(cross(up, z)), y = cross(z, x);
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -dot(x, eye), -dot(y, eye), -dot(z, eye), 1
    ]);
  }

  /** general 4x4 inverse (column-major); null when singular */
  static invert(m) {
    const o = new Float32Array(16);
    o[0]  =  m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
    o[4]  = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
    o[8]  =  m[4] * m[9]  * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
    o[12] = -m[4] * m[9]  * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
    o[1]  = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
    o[5]  =  m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
    o[9]  = -m[0] * m[9]  * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
    o[13] =  m[0] * m[9]  * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
    o[2]  =  m[1] * m[6]  * m[15] - m[1] * m[7]  * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7]  - m[13] * m[3] * m[6];
    o[6]  = -m[0] * m[6]  * m[15] + m[0] * m[7]  * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7]  + m[12] * m[3] * m[6];
    o[10] =  m[0] * m[5]  * m[15] - m[0] * m[7]  * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7]  - m[12] * m[3] * m[5];
    o[14] = -m[0] * m[5]  * m[14] + m[0] * m[6]  * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6]  + m[12] * m[2] * m[5];
    o[3]  = -m[1] * m[6]  * m[11] + m[1] * m[7]  * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9]  * m[2] * m[7]  + m[9]  * m[3] * m[6];
    o[7]  =  m[0] * m[6]  * m[11] - m[0] * m[7]  * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8]  * m[2] * m[7]  - m[8]  * m[3] * m[6];
    o[11] = -m[0] * m[5]  * m[11] + m[0] * m[7]  * m[9]  + m[4] * m[1] * m[11] - m[4] * m[3] * m[9]  - m[8]  * m[1] * m[7]  + m[8]  * m[3] * m[5];
    o[15] =  m[0] * m[5]  * m[10] - m[0] * m[6]  * m[9]  - m[4] * m[1] * m[10] + m[4] * m[2] * m[9]  + m[8]  * m[1] * m[6]  - m[8]  * m[2] * m[5];
    const det = m[0] * o[0] + m[1] * o[4] + m[2] * o[8] + m[3] * o[12];
    if(!det) return null;
    for(let i = 0; i < 16; i++) o[i] /= det;
    return o;
  }

  /** column-major matrix times [x, y, z, 1], divided by w */
  static apply(m, [x, y, z]) {
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [0, 1, 2].map(r => (m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]) / w);
  }

  static mul(a, b) {
    const o = new Float32Array(16);
    for(let c = 0; c < 4; c++) {
      for(let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }

  /** reflection through the plane n . p + d = 0 (n unit length) */
  static reflect([x, y, z, d]) {
    return new Float32Array([
      1 - 2 * x * x, -2 * x * y, -2 * x * z, 0,
      -2 * x * y, 1 - 2 * y * y, -2 * y * z, 0,
      -2 * x * z, -2 * y * z, 1 - 2 * z * z, 0,
      -2 * d * x, -2 * d * y, -2 * d * z, 1
    ]);
  }
}

class Num {
  static clamp(v, a, b) { return Math.min(Math.max(v, a), b); }
  static lerp(a, b, t) { return a + (b - a) * t; }
  static snap(v, step = 1) { return Math.round(v / step) * step; }
  static wrap(v, a, b) { const r = b - a; return ((v - a) % r + r) % r + a; }
  static mapRange(v, a, b, c, d) { return c + (v - a) * (d - c) / (b - a); }
  static damp(a, b, rate, dt) { return Num.lerp(a, b, 1 - Math.exp(-rate * dt)); }
  static rad(deg) { return deg * Math.PI / 180; }
  /** `a` moved toward `b` by at most `step` */
  static approach(a, b, step) { return a < b ? Math.min(a + step, b) : Math.max(a - step, b); }
  /** degrees from a to b the short way around: -180 to 180 */
  static angleGap(a, b) { return Num.wrap(b - a, -180, 180); }
  /** damp for degrees, the short way around */
  static dampAngle(a, b, rate, dt) { return a + Num.angleGap(a, b) * (1 - Math.exp(-rate * dt)); }
  /** approach for degrees, the short way around */
  static approachAngle(a, b, step) { return a + Num.clamp(Num.angleGap(a, b), -step, step); }

  static #colors = new Map();

  /** '#RGB', '#RGBA', '#RRGGBB' or '#RRGGBBAA' -> a new [r, g, b, a] in 0..1 (parses are cached) */
  static color(hex) {
    let c = Num.#colors.get(hex);
    if(!c) {
      let h = String(hex).replace('#', '');
      if(h.length === 3 || h.length === 4) h = [...h].map(ch => ch + ch).join('');
      c = [0, 2, 4, 6].map(i => i < h.length ? parseInt(h.slice(i, i + 2), 16) / 255 : 1);
      if(Num.#colors.size > 2048) Num.#colors.clear();
      Num.#colors.set(hex, c);
    }
    return [c[0], c[1], c[2], c[3]];
  }
}

class Box {
  /** strict overlap: touching edges don't count */
  static overlap(a, b) {
    return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
  }
}

/**
 * Appends one textured quad (two triangles) to a vertex list:
 * pos3 uv2 normal3 tint4 rect4 (rect = the uv cell, so smooth sampling never bleeds out of it).
 */
const VERT = 16;
/** numbers per copy of a mesh: three rows of its matrix (turn, scale and place), then 1 / scale, cross-fade, stretched, tint */
const COPY = 16;
function pushQuad(out, p0, p1, p2, p3, [u0, v0, u1, v1], n = Renderer.ZERO3, t = Renderer.WHITE) {
  const r0 = Math.min(u0, u1), r1 = Math.min(v0, v1), r2 = Math.max(u0, u1), r3 = Math.max(v0, v1);
  const Floats = Renderer.Floats;
  if(out instanceof Floats) {                       // per-frame draw lists: straight into a reused typed array
    const d = out.reserve(6 * VERT);
    let o = out.length - 6 * VERT;
    o = Floats.vert(d, o, p0, u0, v0, n, t, r0, r1, r2, r3); o = Floats.vert(d, o, p1, u1, v0, n, t, r0, r1, r2, r3);
    o = Floats.vert(d, o, p2, u1, v1, n, t, r0, r1, r2, r3); o = Floats.vert(d, o, p0, u0, v0, n, t, r0, r1, r2, r3);
    o = Floats.vert(d, o, p2, u1, v1, n, t, r0, r1, r2, r3); Floats.vert(d, o, p3, u0, v1, n, t, r0, r1, r2, r3);
    return;
  }
  const v = (p, u, w) => out.push(p[0], p[1], p[2], u, w, n[0], n[1], n[2], t[0], t[1], t[2], t[3], r0, r1, r2, r3);
  v(p0, u0, v0); v(p1, u1, v0); v(p2, u1, v1);
  v(p0, u0, v0); v(p2, u1, v1); v(p3, u0, v1);
}

//#endregion

//#region [ Time ]
class Tween {
  /**
   * named curves (the easings.net set): linear, and in / out / inOut of Sine, Quad,
   * Cubic, Quart, Quint, Expo, Circ, Back, Elastic, Bounce (inQuad, outBack, inOutElastic, ...). A function works too,
   * e.g. Tween.bezier(.25, .1, .25, 1), Tween.steps(4), Tween.spring(180, 12).
   */
  static ease = (() => {
    const PI = Math.PI, c1 = 1.70158, c2 = c1 * 1.525, c3 = c1 + 1, c4 = 2 * PI / 3, c5 = 2 * PI / 4.5;
    const bounce = x => {
      const n1 = 7.5625, d1 = 2.75;
      if(x < 1 / d1) return n1 * x * x;
      if(x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
      if(x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
      return n1 * (x -= 2.625 / d1) * x + 0.984375;
    };
    const pow = n => [x => x ** n, x => 1 - (1 - x) ** n, x => x < 0.5 ? 2 ** (n - 1) * x ** n : 1 - (-2 * x + 2) ** n / 2];
    const family = {
      Sine   : [x => 1 - Math.cos(x * PI / 2), x => Math.sin(x * PI / 2), x => -(Math.cos(PI * x) - 1) / 2],
      Quad   : pow(2), Cubic: pow(3), Quart: pow(4), Quint: pow(5),
      Expo   : [x => x === 0 ? 0 : 2 ** (10 * x - 10), x => x === 1 ? 1 : 1 - 2 ** (-10 * x),
                x => x === 0 ? 0 : x === 1 ? 1 : x < 0.5 ? 2 ** (20 * x - 10) / 2 : (2 - 2 ** (-20 * x + 10)) / 2],
      Circ   : [x => 1 - Math.sqrt(1 - x * x), x => Math.sqrt(1 - (x - 1) ** 2),
                x => x < 0.5 ? (1 - Math.sqrt(1 - (2 * x) ** 2)) / 2 : (Math.sqrt(1 - (-2 * x + 2) ** 2) + 1) / 2],
      Back   : [x => c3 * x ** 3 - c1 * x * x, x => 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2,
                x => x < 0.5 ? ((2 * x) ** 2 * ((c2 + 1) * 2 * x - c2)) / 2 : ((2 * x - 2) ** 2 * ((c2 + 1) * (x * 2 - 2) + c2) + 2) / 2],
      Elastic: [x => x === 0 ? 0 : x === 1 ? 1 : -(2 ** (10 * x - 10)) * Math.sin((x * 10 - 10.75) * c4),
                x => x === 0 ? 0 : x === 1 ? 1 : 2 ** (-10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1,
                x => x === 0 ? 0 : x === 1 ? 1 : x < 0.5 ? -(2 ** (20 * x - 10) * Math.sin((20 * x - 11.125) * c5)) / 2
                                                         : (2 ** (-20 * x + 10) * Math.sin((20 * x - 11.125) * c5)) / 2 + 1],
      Bounce : [x => 1 - bounce(1 - x), bounce, x => x < 0.5 ? (1 - bounce(1 - 2 * x)) / 2 : (1 + bounce(2 * x - 1)) / 2]
    };
    const out = { linear: t => t };
    for(const [name, [i, o, io]] of Object.entries(family)) Object.assign(out, { ['in' + name]: i, ['out' + name]: o, ['inOut' + name]: io });
    return out;
  })();

  /** CSS cubic-bezier(x1, y1, x2, y2) as an ease (Newton, bisection fallback) */
  static bezier(x1, y1, x2, y2) {
    const A = (a, b) => 1 - 3 * b + 3 * a, B = (a, b) => 3 * b - 6 * a, C = a => 3 * a;
    const at = (s, a, b) => ((A(a, b) * s + B(a, b)) * s + C(a)) * s, slope = (s, a, b) => 3 * A(a, b) * s * s + 2 * B(a, b) * s + C(a);
    const solve = t => {
      let s = t;
      for(let i = 0; i < 8; i++) {
        const d = slope(s, x1, x2), x = at(s, x1, x2) - t;
        if(Math.abs(x) < 1e-7) return s;
        if(Math.abs(d) < 1e-6) break;
        s -= x / d;
      }
      let lo = 0, hi = 1;
      s = t;
      for(let i = 0; i < 40; i++) {
        const x = at(s, x1, x2);
        if(Math.abs(x - t) < 1e-7) break;
        if(x < t) lo = s;
        else hi = s;
        s = (lo + hi) / 2;
      }
      return s;
    };
    return t => t <= 0 ? 0 : t >= 1 ? 1 : at(solve(t), y1, y2);
  }

  /** CSS steps(n, jump): 'end' (default) | 'start' | 'none' | 'both' */
  static steps(n, jump = 'end') {
    const total = jump === 'none' ? n - 1 : jump === 'both' ? n + 1 : n;
    return t => {
      if(t >= 1) return 1;
      const s = Math.floor(t * n) + (jump === 'start' || jump === 'both' ? 1 : 0);
      return Num.clamp(s / total, 0, 1);
    };
  }

  /** damped spring from 0 to 1, stretched so it settles at t = 1 */
  static spring(stiffness = 170, damping = 26, mass = 1) {
    const w0 = Math.sqrt(stiffness / mass), zeta = damping / (2 * Math.sqrt(stiffness * mass));
    const x = s => {
      if(zeta < 1) { const wd = w0 * Math.sqrt(1 - zeta * zeta); return 1 - Math.exp(-zeta * w0 * s) * (Math.cos(wd * s) + zeta * w0 / wd * Math.sin(wd * s)); }
      if(zeta === 1) return 1 - Math.exp(-w0 * s) * (1 + w0 * s);
      const a = -w0 * (zeta - Math.sqrt(zeta * zeta - 1)), b = -w0 * (zeta + Math.sqrt(zeta * zeta - 1));
      return 1 - (b * Math.exp(a * s) - a * Math.exp(b * s)) / (b - a);
    };
    let settle = 10;
    for(let s = 10; s > 0; s -= 0.01) if(Math.abs(1 - x(s)) > 0.001) { settle = s + 0.01; break; }
    return t => t >= 1 ? 1 : x(t * settle);
  }

  #from = {};
  #to = {};
  #t = 0;
  #started = false;
  #resolve;

  /**
   * @param {object} target any object; props are numbers on it
   * @param {object} props  { key: to } or { key: [from, to] }
   */
  constructor(target, props, { duration = 0.3, delay = 0, ease = 'outQuad', onUpdate, onComplete } = {}) {
    this.target     = target;
    this.duration   = Math.max(duration, 1e-6);
    this.delay      = delay;
    this.ease       = typeof ease === 'function' ? ease : Tween.ease[ease] ?? Tween.ease.linear;
    this.onUpdate   = onUpdate;
    this.onComplete = onComplete;
    for(const [k, v] of Object.entries(props)) {
      this.#from[k] = Array.isArray(v) ? v[0] : null;
      this.#to[k]   = Array.isArray(v) ? v[1] : v;
    }
    this.done = new Promise(r => this.#resolve = r);
  }

  /** @returns {boolean} true when finished */
  step(dt) {
    if(this.delay > 0) { this.delay -= dt; return false; }
    if(!this.#started) {
      this.#started = true;
      for(const k in this.#from) this.#from[k] ??= this.target[k];
    }
    this.#t = Math.min(this.#t + dt / this.duration, 1);
    const e = this.ease(this.#t);
    for(const k in this.#to) this.target[k] = Num.lerp(this.#from[k], this.#to[k], e);
    this.onUpdate?.(this.target);
    if(this.#t < 1) return false;
    this.onComplete?.(this.target);
    this.#resolve(this.target);
    return true;
  }
}

/** Time source for a scene or the engine: waits and tweens run on it, `scale` slows or pauses it. */
class Clock {
  now = 0;
  scale = 1;
  #jobs = [];

  #gen = 0;

  add(job) { this.#jobs.push(job); return job; }
  clear() { this.#jobs.length = 0; this.#gen++; }

  tick(dt) {
    dt *= this.scale;
    this.now += dt;
    if(!this.#jobs.length) return;
    const gen = this.#gen;
    for(const job of this.#jobs.slice()) {
      if(gen !== this.#gen) return;                  // a job cleared the clock (scene change): the rest are gone
      if(!job(dt)) continue;
      const i = this.#jobs.indexOf(job);
      if(i >= 0) this.#jobs.splice(i, 1);
    }
  }

  wait(seconds) {
    return new Promise(res => {
      let left = seconds;
      this.add(dt => (left -= dt) <= 0 && (res(), true));
    });
  }

  tween(target, props, opts) {
    const t = new Tween(target, props, opts);
    this.add(dt => t.step(dt));
    return t;
  }
}
//#endregion

//#region [ Input ]
/** Polled action map. Codes are KeyboardEvent.code values ('KeyW', 'Space', 'ArrowUp'). */
class Input {
  static #down = new Set();
  static #hit = new Set();
  static #actions = {};
  static #axes = {};
  static #listening = false;
  static #press = false;
  static #client = null;
  static #toWorld = null;
  /** world position (2d) and screen position (sx, sy: logical px from the top-left) of the pointer */
  static pointer = { x: 0, y: 0, sx: 0, sy: 0, down: false, pressed: false, button: 0 };     // button: 0 left, 1 middle, 2 right
  static #sets = {
    WASD  : ['KeyW', 'KeyS', 'KeyA', 'KeyD'],                       // up, down, left, right
    Arrows: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
  };

  /** { action: ['Code', ...], stick: { axis2: ['WASD', 'Arrows', [up, down, left, right]] } } */
  static map(defs) {
    for(const [name, def] of Object.entries(defs)) {
      if(def.axis2) this.#axes[name] = def.axis2.map(s => this.#sets[s] ?? s);
      else this.#actions[name] = [].concat(def);
    }
  }

  /**
   * actions every game gets until Input.map changes them: move (WASD + arrows), jump (Space), use (E / Enter),
   * pause (Escape / P), reset (R)
   */
  static defaults = {
    move : { axis2: ['WASD', 'Arrows'] },
    jump : ['Space'],
    use  : ['KeyE', 'Enter'],
    pause: ['Escape', 'KeyP'],
    reset: ['KeyR']
  };

  static #codes(name) { return this.#actions[name] ?? (Array.isArray(this.defaults[name]) ? this.defaults[name] : [name]); }
  static #sets2(name) {
    if(this.#axes[name]) return this.#axes[name];
    const d = this.defaults[name]?.axis2;
    return d ? d.map(s => this.#sets[s] ?? s) : [];
  }
  static down(name) { return this.#codes(name).some(c => this.#down.has(c)); }
  static pressed(name) { return this.#codes(name).some(c => this.#hit.has(c)); }

  /** true: `axis` gives how far a stick is pushed (setStick; Pad and TouchPad send it), not only -1, 0 or 1 */
  static analog = false;
  static #stick = [0, 0];
  /** the stick now: x right, y up, up to 1 long */
  static get stick() { return { x: this.#stick[0], y: this.#stick[1] }; }

  /** a stick's position (a gamepad, an on-screen stick): read by every axis that has the arrow keys, with `analog` on */
  static setStick(x, y) {
    const length = Math.max(Math.hypot(x, y), 1);
    this.#stick = [x / length, y / length];
  }

  /** @returns {Vec2} x right, y up (north), each in -1..1 */
  static axis(name) {
    const v = new Vec2();
    const [stickX, stickY] = this.#stick;
    if(this.analog && (stickX || stickY) && this.#sets2(name).some(set => set.includes('ArrowUp'))) {
      return v.set(stickX, stickY);
    }
    for(const [u, d, l, r] of this.#sets2(name)) {
      if(this.#down.has(u)) v.y += 1;
      if(this.#down.has(d)) v.y -= 1;
      if(this.#down.has(l)) v.x -= 1;
      if(this.#down.has(r)) v.x += 1;
    }
    return v.set(Num.clamp(v.x, -1, 1), Num.clamp(v.y, -1, 1));
  }

  static #bound(code) {
    const names = new Set([...Object.keys(this.defaults), ...Object.keys(this.#actions), ...Object.keys(this.#axes)]);
    for(const n of names) if(this.#codes(n).includes(code) || this.#sets2(n).some(s => s.includes(code))) return true;
    return false;
  }

  /** forgets held keys and the pointer button (focus lost, engine paused) */
  static clear() {
    this.#down.clear();
    this.#hit.clear();
    this.#stick = [0, 0];
    this.pointer.down = false;
  }

  /**
   * takes back a press that something else already handled (a dialog closing on E), so `pressed` doesn't also
   * see it on the next step; no code takes back every key press and the pointer press of this step
   */
  static consume(code) {
    if(code) {
      this.#hit.delete(code);
      return;
    }
    this.#hit.clear();
    this.#press = false;
  }

  static listen() {
    if(this.#listening) return;
    this.#listening = true;
    const typing = e => e.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '');
    addEventListener('keydown', e => {
      if(typing(e)) return;                         // text fields on the page keep their keys
      if(this.#bound(e.code)) e.preventDefault();
      if(!e.repeat) this.#hit.add(e.code);
      this.#down.add(e.code);
    });
    addEventListener('keyup', e => this.#down.delete(e.code));
    addEventListener('blur', () => this.clear());
  }

  /** pointer events on the canvas; toWorld(clientX, clientY) -> { x, y, sx, sy } */
  static listenPointer(canvas, toWorld) {
    this.#toWorld = toWorld;
    const at = e => this.#client = [e.clientX, e.clientY];
    canvas.addEventListener('pointermove', e => { at(e); this.#move[0] += e.movementX; this.#move[1] += e.movementY; });
    canvas.addEventListener('pointerdown', e => { at(e); this.#press = true; this.pointer.down = true; this.pointer.button = e.button; });
    addEventListener('pointerup', () => this.pointer.down = false);
    canvas.addEventListener('wheel', e => { e.preventDefault(); this.#move[2] += Math.sign(e.deltaY); }, { passive: false });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('pointerlockchange', () => this.mouse.locked = document.pointerLockElement === canvas);
    this.#canvas = canvas;
  }

  /** mouse motion since the last step (dx, dy in css px; wheel in notches); locked = pointer lock is on */
  static mouse = { dx: 0, dy: 0, wheel: 0, locked: false };
  static #move = [0, 0, 0];
  static #canvas = null;

  /** first-person look: a click on the canvas grabs the mouse (Esc frees it) */
  static lockOnClick() {
    const c = this.#canvas;
    if(!c || c.dataset.lock) return;
    c.dataset.lock = '1';
    c.addEventListener('click', () => c.requestPointerLock?.());
  }

  static #tap = null;
  static #feed = null;

  /**
   * replay hooks (plugins/replay.js): tap(frame) gets every step's input; feed() returns a step's input to use
   * instead of the live one (null = live). frame = { down: [codes], hit: [codes], pointer: {...}, mouse: [dx, dy, wheel],
   * stick: [x, y] (optional) }
   */
  static hook({ tap = null, feed = null } = {}) { this.#tap = tap; this.#feed = feed; }

  /** called by the engine before each fixed step */
  static beginStep() {
    const f = this.#feed?.();
    if(f) {                                         // a replay drives this step
      this.#down = new Set(f.down);
      this.#hit = new Set(f.hit);
      this.#stick = f.stick ?? [0, 0];
      Object.assign(this.pointer, f.pointer);
      [this.mouse.dx, this.mouse.dy, this.mouse.wheel] = f.mouse;
      this.#press = false;
      this.#move = [0, 0, 0];
      return;
    }
    if(this.#client && this.#toWorld) Object.assign(this.pointer, this.#toWorld(...this.#client));
    this.pointer.pressed = this.#press;
    this.#press = false;
    [this.mouse.dx, this.mouse.dy, this.mouse.wheel] = this.#move;
    this.#move = [0, 0, 0];
    this.#tap?.({ down: [...this.#down], hit: [...this.#hit], pointer: { ...this.pointer }, mouse: [this.mouse.dx, this.mouse.dy, this.mouse.wheel], stick: [...this.#stick] });
  }

  /** called by the engine after each fixed step */
  static endStep() { this.#hit.clear(); }
}
//#endregion

//#region [ Assets ]
/** Tiny IndexedDB key-value store (keeps the linked folder handle). */
class Store {
  static #open = null;

  /** one connection for the page (a failed open is retried next time) */
  static #db() {
    return this.#open ??= new Promise((res, rej) => {
      const r = indexedDB.open('beyond', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => { this.#open = null; rej(r.error); };
    });
  }
  static async get(key) {
    const db = await this.#db();
    return new Promise(res => {
      const q = db.transaction('kv').objectStore('kv').get(key);
      q.onsuccess = () => res(q.result ?? null);
      q.onerror = () => res(null);
    });
  }
  static async set(key, value) {
    const db = await this.#db();
    return new Promise(res => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => res(true);
      tx.onerror = () => res(false);
    });
  }
}

/**
 * File access with no install. Order: linked folder -> assets.js data URIs -> plain path.
 * Over http(s) plain paths just work. On file:// WebGL can't use images, so they come from assets.js, a script next
 * to the page that holds them as text: the engine loads it by itself and never asks the player for anything.
 * make() writes that file (File System Access API); on the computer that made it, the folder's own images are used
 * while the browser still allows reading them, and assets.js is kept up to date.
 */
class Assets {
  static BUNDLE = 'assets.js';
  static files = {};
  static folder = null;
  static #blobs = {};
  static #bundled = null;

  static get local() { return location.protocol === 'file:'; }
  static get #key() { return 'folder:' + location.pathname.replace(/[^/]*$/, ''); }

  static needsLink(paths) {
    return this.local && !this.folder && paths.some(p => !this.files[p]);
  }

  /** file://: gets these images ready from what is already there (a folder linked before, assets.js); asks nothing */
  static async prepare(paths) {
    if(!this.local || !paths.length) return;
    if(!this.folder) await this.#resume(paths);
    if(this.needsLink(paths)) await this.#loadBundle();
  }

  /** uses the folder linked on an earlier visit, when the browser still allows it without a question */
  static async #resume(paths) {
    const handle = await Store.get(this.#key).catch(() => null);
    const isOpen = mode => handle.queryPermission({ mode }).then(state => state === 'granted', () => false);
    if(!handle || !await isOpen('read')) return;
    this.folder = handle;
    if(!await this.#holdsAny(paths)) {                          // moved or another game's folder
      this.folder = null;
      return;
    }
    if(await isOpen('readwrite')) this.freeze(paths).catch(() => false);
  }

  static async #holdsAny(paths) {
    const reads = paths.map(path => this.read(path).then(() => true, () => false));
    return (await Promise.all(reads)).includes(true);
  }

  /** runs the page's assets.js, when the page has no script tag for it */
  static #loadBundle() {
    const hasTag = [...document.scripts].some(el => new RegExp(`(^|/)${this.BUNDLE}([?#]|$)`).test(el.src));
    if(hasTag) return null;
    return this.#bundled ??= new Promise(done => {
      const script = document.createElement('script');
      script.onload = () => done(true);
      script.onerror = () => done(false);
      script.src = this.BUNDLE;
      document.head.append(script);
    });
  }

  static async read(path) {
    let dir = this.folder;
    const parts = path.split('/').filter(p => p && p !== '.');
    const name = parts.pop();
    for(const p of parts) dir = await dir.getDirectoryHandle(p);
    return (await dir.getFileHandle(name)).getFile();
  }

  static async url(path) {
    if(this.folder) {
      try { return this.#blobs[path] ??= URL.createObjectURL(await this.read(path)); } catch { /* not in the folder: fall back */ }
    }
    return this.files[path] ?? path;
  }

  static async image(path) {
    const url = await this.url(path);
    return new Promise(res => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => res(null);
      img.src = url;
    });
  }

  /** Asks for the game folder (the one holding index.html). Resolves with the handle or null. */
  static async link(probe) {
    let handle = await Store.get(this.#key).catch(() => null);
    if(handle && await handle.queryPermission({ mode: 'read' }) === 'granted') return this.folder = handle;
    if(!window.showDirectoryPicker) {
      await Overlay.ask('This page runs from <b>file://</b> and this browser can\'t link folders. ' +
                        'Serve it over http, or add an <code>assets.js</code> made in Chrome or Edge.', [['Continue', 'skip']]);
      return null;
    }
    let msg = 'Running from <b>file://</b>: WebGL can\'t read local images directly.<br>' +
              'Link the <b>game folder</b> (the one with index.html) once; it is remembered.';
    for(;;) {
      const options = handle ? [['Allow folder', 'allow'], ['Link another', 'link'], ['Skip', 'skip']]
                             : [['Link game folder', 'link'], ['Skip', 'skip']];
      const pick = await Overlay.ask(msg, options);
      try {
        if(pick === 'skip') break;
        if(pick === 'allow' && await handle.requestPermission({ mode: 'read' }) !== 'granted') continue;
        if(pick === 'link') handle = await showDirectoryPicker({ id: 'beyond', mode: 'read' });
        this.folder = handle;
        if(probe) await this.read(probe);
        await Store.set(this.#key, handle).catch(() => false);      // not remembered, but the folder is fine
        Overlay.hide();
        return handle;
      } catch {
        this.folder = null;
        msg = `That folder doesn't contain <code>${probe}</code>. Pick the folder that holds index.html.`;
      }
    }
    Overlay.hide();
    return null;
  }

  /**
   * Writes assets.js for these files into the game folder, after picking that folder the first time. Call it from a
   * click. Resolves true when the file is there; throws when the folder doesn't hold them.
   */
  static async make(paths) {
    const known = await Store.get(this.#key).catch(() => null);
    const isOpen = known && await known.requestPermission({ mode: 'readwrite' }).catch(() => null) === 'granted';
    const handle = isOpen ? known : await showDirectoryPicker({ id: 'beyond', mode: 'readwrite' });
    this.folder = handle;
    if(!await this.#holdsAny(paths)) {
      this.folder = null;
      await Store.set(this.#key, null).catch(() => false);      // ask for the folder again next time
      throw new Error(`that folder doesn't hold ${paths[0]}`);
    }
    await Store.set(this.#key, handle).catch(() => false);
    return this.freeze(paths);
  }

  /**
   * Writes assets.js (data URIs) into the linked folder, so the game runs from file:// with no link. Files an older
   * assets.js holds stay in it, read again, while they are still in the folder.
   */
  static async freeze(paths) {
    if(await this.folder.requestPermission({ mode: 'readwrite' }) !== 'granted') return false;
    const target = await this.folder.getFileHandle(this.BUNDLE, { create: true });
    const before = await (await target.getFile()).text();
    const kept = [...before.matchAll(/^ {2}(['"])(.+)\1: ['"]data:/gm)].map(match => match[2]);

    let out = '// Written by beyond: the game\'s files as data URIs, so it runs from file://.\n' +
              'Beyond.files({\n';
    for(const p of new Set([...paths, ...kept])) {
      const file = await this.read(p).catch(() => null);
      if(file) out += `  ${JSON.stringify(p)}: '${await this.#dataURI(file)}',\n`;
      else if(paths.includes(p)) console.warn(`beyond: ${p} is not in the game folder, left out of ${this.BUNDLE}`);
    }
    out += '});\n';
    if(out === before) return true;
    const w = await target.createWritable();
    await w.write(out);
    await w.close();
    return true;
  }

  static #dataURI(file) {
    return new Promise(done => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result);
      reader.readAsDataURL(file);
    });
  }
}

/** Messages over the page for whoever makes the game: notes, and the offer to make assets.js. */
class Overlay {
  static #el = null;
  static #dev = null;
  static #offer = null;
  static #timer = 0;
  static #css = 'position:fixed;z-index:9999;font:13px/1.45 system-ui,sans-serif;color:#F8F8F2;' +
                'background:#282A36;border-radius:8px;padding:14px 16px;box-shadow:0 0 0 2px #44475A;';

  static #box() {
    if(!this.#el) {
      this.#el = document.createElement('div');
      this.#el.style.cssText = this.#css + 'left:50%;top:40%;transform:translate(-50%,-50%);max-width:420px;';
      document.body.append(this.#el);
    }
    this.#el.style.display = 'block';
    return this.#el;
  }

  static #button(label, onclick) {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'margin:10px 8px 0 0;padding:6px 12px;border:0;border-radius:6px;cursor:pointer;' +
                      'font:inherit;font-weight:600;background:#BD93F9;color:#282A36;';
    b.onclick = onclick;
    return b;
  }

  static ask(html, buttons) {
    clearTimeout(this.#timer);                      // a note's timer must not hide the question
    return new Promise(res => {
      const el = this.#box();
      el.innerHTML = `<div>${html}</div>`;
      for(const [label, value] of buttons) el.append(this.#button(label, () => res(value)));
    });
  }

  static note(html, ms = 4000) {
    const el = this.#box();
    el.innerHTML = html;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.hide(), ms);
  }

  static hide() { if(this.#el) this.#el.style.display = 'none'; }

  /** file://: these images are there but WebGL can't use them until the game has an assets.js; offers to make it */
  static offerBundle(paths, message = '') {
    if(this.#offer) this.#offer.remove();
    const el = this.#offer = document.createElement('div');
    el.style.cssText = this.#css + 'right:12px;bottom:12px;max-width:340px;';
    const canMake = !!window.showDirectoryPicker;
    const how = canMake ? 'Pick the folder that holds this page, once.' : 'Open this page in Chrome or Edge to make it.';
    el.innerHTML = message || `Opened from disk, so images need an <b>${Assets.BUNDLE}</b> file in the game. ${how}<br>`;
    const make = async () => {
      try {
        if(await Assets.make(paths)) location.reload();
      } catch(err) {
        if(err.name === 'AbortError') return;                    // the folder window was closed
        this.offerBundle(paths, `That folder doesn't hold <code>${paths[0]}</code>. Pick the one with this page.<br>`);
      }
    };
    if(canMake) el.append(this.#button(`Make ${Assets.BUNDLE}`, make));
    el.append(this.#button('Close', () => el.remove()));
    document.body.append(el);
  }

  /** a badge with a button that writes assets.js; only shown when a game calls it */
  static dev(paths) {
    if(this.#dev) return;
    const el = this.#dev = document.createElement('div');
    el.style.cssText = this.#css + 'right:12px;bottom:12px;padding:8px 12px;font-size:12px;opacity:.85;';
    el.innerHTML = 'beyond \u00B7 folder linked ';
    el.append(this.#button('Freeze', async () => {
      const ok = await Assets.freeze(paths).catch(() => false);
      this.note(ok ? '<b>assets.js</b> written.'
                   : 'Freeze needs write access to the folder.');
    }), this.#button('\u00D7', () => el.remove()));
    document.body.append(el);
  }
}
//#endregion

//#region [ Sound ]
/** Sound through <audio> elements: works on file:// with plain paths. */
class Sound {
  static #defs = {};
  static #groups = {};
  static #pools = {};

  static define(defs) { Object.assign(this.#defs, defs); }
  static groups(g) { Object.assign(this.#groups, g); }
  static get paths() { return Object.values(this.#defs).map(d => d.src); }

  static async load() {
    for(const [name, def] of Object.entries(this.#defs)) {
      const url = await Assets.url(def.src);
      this.#pools[name] = Array.from({ length: def.pool ?? 1 }, () => {
        const a = new Audio(url);
        a.preload = 'auto';
        a.loop = !!def.loop;
        a.muted = this.muted;
        return a;
      });
    }
  }

  /**
   * restart: true rewinds a playing sound; otherwise a busy pool skips the play.
   * opts: volume (0..1 factor), at (a node or [x, y(, z)]: quieter with distance to Sound.listener, see spatial)
   */
  static play(name, { volume = 1, at = null } = {}) {
    const def = this.#defs[name], pool = this.#pools[name];
    if(!pool) return null;
    const el = def.restart ? pool[0] : pool.find(a => a.paused || a.ended);
    if(!el) return null;
    if(def.restart) { el.pause(); el.currentTime = 0; }
    const gain = at ? this.spatial(at).gain : 1;
    el.volume = Num.clamp((def.volume ?? 1) * (this.#groups[def.group] ?? 1) * volume * gain, 0, 1);
    el.play().catch(() => {});
    return el;
  }

  static stop(name) {
    for(const a of this.#pools[name] ?? []) { a.pause(); a.currentTime = 0; }
  }

  /** positional sound: who hears (a node or [x, y(, z)]); null = the scene's player, else its camera target */
  static listener = null;
  /** distance (world units) where a positional sound fades out */
  static range = 320;

  /**
   * gain (0..1, by distance) and pan (-1 left .. 1 right, along the camera's right) of a sound at `at`
   * (a node or [x, y(, z)]) for the current listener. 2d uses x / y; 2.5d / 3d use x / z.
   */
  static spatial(at, range = this.range) {
    const engine = Beyond.current, scene = engine?.scene;
    if(!scene) return { gain: 1, pan: 0 };
    const p3 = engine.mode !== '2d', pos = v => Array.isArray(v) ? v : p3 ? [v.position.x, v.position.y, v.position.z] : [v.position.x, v.position.y, 0];
    const L = this.listener ?? scene.player ?? null, cam = scene.camera;
    const l = L ? pos(L) : p3 ? [cam.at.x, cam.at.y, cam.at.z] : [cam.position?.x ?? 0, cam.position?.y ?? 0, 0], a = pos(at);
    const dx = a[0] - l[0], dy = p3 ? a[2] - l[2] : a[1] - l[1], d = Math.hypot(dx, dy);
    const gain = Num.clamp(1 - d / range, 0, 1) ** 2;
    const right = p3 && cam.right ? cam.right : [1, 0, 0];
    const side = p3 ? dx * right[0] + dy * right[2] : dx;
    return { gain, pan: Num.clamp(side / (range * 0.5), -1, 1) };
  }

  static #held = [];

  /** pauses every playing sound (engine auto-pause); resumeAll() plays them on */
  static pauseAll() {
    for(const a of Object.values(this.#pools).flat()) if(!a.paused && !a.ended) { a.pause(); this.#held.push(a); }
  }
  static resumeAll() { for(const a of this.#held.splice(0)) a.play().catch(() => {}); }

  /**
   * where `muted` is kept: 'tab' = this browser tab only (sessionStorage), 'device' = every visit on this device
   * (localStorage; pages opened from disk all share it). null = 'tab', or 'device' for games with compat before 1.1.0.
   */
  static remember = null;

  static #store() {
    let where = this.remember;
    if(!where) where = Beyond.before('1.1.0') ? 'device' : 'tab';
    return where === 'device' ? localStorage : sessionStorage;
  }

  static #remembered() {
    try {
      return this.#store().getItem('beyond:muted') === '1';
    } catch {
      return false;                                  // storage blocked: start with sound on
    }
  }

  static #muted = null;                              // read on first use, once the game's compat is known

  /** one switch for every sound: core audio, Sfx and Music follow it; kept as `remember` says */
  static get muted() {
    if(this.#muted === null) this.#muted = this.#remembered();
    return this.#muted;
  }
  static set muted(on) {
    this.#muted = !!on;
    for(const a of Object.values(this.#pools).flat()) a.muted = this.#muted;
    try {
      this.#store().setItem('beyond:muted', this.#muted ? '1' : '0');
    } catch {}
    Beyond.emit('mute', this.#muted);
  }

  /** flips `muted`; returns the new state */
  static toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
//#endregion

//#region [ Renderer ]
class Renderer {
  static MAX_LIGHTS = 16;
  static WHITE = [1, 1, 1, 1];                    // default vertex tint
  static ZERO3 = [0, 0, 0];                       // default vertex normal

  //#region [ Shaders ]
  static #VS = `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aRect;   // top-left x, y (y up), w, h
layout(location = 2) in vec4 aUV;     // u0, v0 (top), u1, v1
layout(location = 3) in vec4 aTint;
layout(location = 4) in vec4 aTurn;   // angle (radians, counter-clockwise), pivot x, y (fraction of w, h from the top-left), glow
layout(location = 5) in vec4 aPaint;  // solid color over the picture: rgb, amount
uniform mat4 uProj;
out vec4 vPaint;
out vec2 vUV;
out float vGlow;                        // 1: unlit (the sprite gives its own light)
out vec4 vTint;
out vec4 vRect;
out vec2 vPos;                          // world point (2d lights)
out vec3 vTurn;                         // cos, sin of the angle, x flip: turns normal-map normals with the sprite
void main() {
  vec2 pivot = vec2(aTurn.y * aRect.z, -aTurn.z * aRect.w);
  vec2 d = vec2(aCorner.x * aRect.z, -aCorner.y * aRect.w) - pivot;
  float c = cos(aTurn.x), s = sin(aTurn.x);
  vec2 p = aRect.xy + pivot + vec2(c * d.x - s * d.y, s * d.x + c * d.y);
  vUV = mix(aUV.xy, aUV.zw, aCorner);
  vRect = vec4(min(aUV.xy, aUV.zw), max(aUV.xy, aUV.zw));
  vTint = aTint;
  vPos = p;
  vTurn = vec3(c, s, aUV.x > aUV.z ? -1.0 : 1.0);
  vGlow = aTurn.w;
  vPaint = aPaint;
  gl_Position = uProj * vec4(p, 0.0, 1.0);
}`;
  // smooth pixel art: crisp texel cores, one-pixel blend on texel edges (needs linear filtering)
  static #TEXEL = `
uniform int uSmooth;
vec2 texelUV(sampler2D tex, vec2 uv, vec4 rect) {
  vec2 size = vec2(textureSize(tex, 0));
  // nearest and linear: samples stay half a texel inside this cell, so the atlas neighbors never bleed in
  // (msaa and sub-pixel camera positions sample just past a quad's edge, drawing seams between map tiles)
  if(uSmooth != 1) return clamp(uv, rect.xy + 0.5 / size, rect.zw - 0.5 / size);
  vec2 p = uv * size;
  vec2 seam = floor(p + 0.5);
  p = seam + clamp((p - seam) / max(fwidth(p), vec2(1e-5)), -0.5, 0.5);
  p = clamp(p, rect.xy * size + 0.5, rect.zw * size - 0.5);   // stay inside this sprite's cell
  return p / size;
}`;
  // 2d: unlit, or (scenes with lights) ambient + point lights, with an optional normal map per sheet
  static #FS = `#version 300 es
precision highp float;
#define MAX_LIGHTS ${Renderer.MAX_LIGHTS}
uniform sampler2D uTex;
uniform sampler2D uNormal;
uniform int uHasNormal;
uniform int uLit;
uniform vec3 uAmbient;
uniform int uLightCount;
uniform vec4 uLightPos[MAX_LIGHTS];     // x, y, height, radius
uniform vec3 uLightColor[MAX_LIGHTS];   // rgb * level
in vec2 vUV;
in vec4 vTint;
in vec4 vRect;
in vec2 vPos;
in vec3 vTurn;
in float vGlow;
in vec4 vPaint;
out vec4 outColor;
${Renderer.#TEXEL}
void main() {
  vec2 uv = texelUV(uTex, vUV, vRect);
  vec4 c = texture(uTex, uv) * vTint;
  if(c.a < 0.004) discard;
  if(uLit == 1 && vGlow < 0.5) {
    vec3 n = vec3(0.0, 0.0, 1.0);
    if(uHasNormal == 1) {
      n = texture(uNormal, uv).rgb * 2.0 - 1.0;
      n.x *= vTurn.z;                                             // mirrored sprite: mirrored normals
      n.xy = vec2(vTurn.x * n.x - vTurn.y * n.y, vTurn.y * n.x + vTurn.x * n.y);
      n = normalize(n);
    }
    vec3 light = uAmbient;
    for(int i = 0; i < MAX_LIGHTS; i++) {
      if(i >= uLightCount) break;
      vec3 d = vec3(uLightPos[i].xy - vPos, uLightPos[i].z);
      float dist = length(d.xy), r = uLightPos[i].w;
      if(dist >= r) continue;
      float att = 1.0 - dist / r;
      light += uLightColor[i] * att * att * max(dot(n, normalize(d)), 0.0);
    }
    c.rgb *= light;
  }
  c.rgb = mix(c.rgb, vPaint.rgb, vPaint.a);
  outColor = c;
}`;
  static #LIT_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUV;
layout(location = 2) in vec3 aNormal;   // zero = no normal (sprites): lit from every side
layout(location = 3) in vec4 aTint;
layout(location = 4) in vec4 aCell;     // uv rect of the sprite cell
layout(location = 5) in vec4 aRowX;     // where this copy of the mesh stands: the rows of its matrix
layout(location = 6) in vec4 aRowY;
layout(location = 7) in vec4 aRowZ;
layout(location = 8) in vec4 aCopy;     // 1 / scale, cross-fade (1 = whole), 1 = stretched (its axes have different scales), tint (0 = none, else 1 + 0xRRGGBB)
uniform mat4 uViewProj;
uniform mat4 uShadowMat;                // sun light space (shadows)
uniform vec3 uPull;                     // drawn this far toward the eye (flat sprites), lit where they are
uniform vec3 uSunDir;
uniform vec4 uSway;                     // amount (world units), speed, time, mode: 0 off, 1 by height in the frame, 2 by world height
uniform vec2 uSwayY;                    // mode 2: base and top y (the mesh's extent)
uniform float uFacing;                  // 1: camera-facing sprites; aNormal leads from their top to the upright sprite's
out vec3 vWorld;
out vec2 vUV;
out vec3 vNormal;
out vec4 vTint;
out vec4 vRect;
out vec4 vShadow;
flat out float vFade;
void main() {
  vec4 local = vec4(aPos, 1.0);
  vec3 pos = vec3(dot(aRowX, local), dot(aRowY, local), dot(aRowZ, local));
  vec3 normal = vec3(dot(aRowX.xyz, aNormal), dot(aRowY.xyz, aNormal), dot(aRowZ.xyz, aNormal)) * aCopy.x;
  if(aCopy.z > 0.5 && dot(aNormal, aNormal) > 0.0) {   // stretched: normals lean the other way
    vec3 right = vec3(aRowX.x, aRowY.x, aRowZ.x), up = vec3(aRowX.y, aRowY.y, aRowZ.y), back = vec3(aRowX.z, aRowY.z, aRowZ.z);
    vec3 turned = cross(up, back) * aNormal.x + cross(back, right) * aNormal.y + cross(right, up) * aNormal.z;
    if(dot(right, cross(up, back)) < 0.0) turned = -turned;
    normal = turned / max(length(turned), 1e-9) * length(aNormal);
  }
  if(uSway.w > 0.0) {                    // wind: the top sways, the base stays planted
    float w = uSway.w < 1.5 ? clamp((aCell.w - aUV.y) / max(aCell.w - aCell.y, 1e-5), 0.0, 1.0)
                            : clamp((aPos.y - uSwayY.x) / max(uSwayY.y - uSwayY.x, 1e-3), 0.0, 1.0);
    float ph = uSway.z * uSway.y + aPos.x * 0.07 + aPos.z * 0.05;
    pos.xz += vec2(sin(ph), cos(ph * 0.83) * 0.6) * uSway.x * w * w;
  }
  vWorld = pos;
  // normal offset keeps lit faces out of their own shadow; sprites (no normal) cast from a quad turned to the sun, so
  // they look up their shadow a little toward the sun, past their own caster
  vShadow = uShadowMat * vec4(pos + (dot(normal, normal) > 0.25 ? normal * 0.6 : uSunDir * 12.0), 1.0);
  vRect = aCell;
  vUV = aUV;
  vNormal = normal;
  vFade = aCopy.y;
  vTint = aTint;
  if(aCopy.w > 0.0) {                    // a copy with its own color
    float rgb = aCopy.w - 1.0;
    vTint.rgb *= vec3(floor(rgb / 65536.0), floor(mod(rgb, 65536.0) / 256.0), mod(rgb, 256.0)) / 255.0;
  }
  gl_Position = uViewProj * vec4(pos + uPull, 1.0);
  if(uFacing > 0.5) {                    // leans back to face the camera, but is lit and hidden as if it stood upright
    float up = (aCell.w - aUV.y) / max(aCell.w - aCell.y, 1e-5);          // 0 at the feet, 1 at the top
    vec3 upright = pos + aNormal * up;
    vec4 standing = uViewProj * vec4(upright, 1.0);
    if(standing.w > 0.0) gl_Position.z = standing.z / standing.w * gl_Position.w;
    vWorld = upright;
    vShadow = uShadowMat * vec4(upright + uSunDir * 12.0, 1.0);
    vNormal = vec3(0.0);
  }
}`;
  // RICH: 1 adds cone lights and repeating textures; scenes without them keep the shorter shader (see #pickLit)
  static #LIT_FS = `#version 300 es
#define RICH 0
precision highp float;
#define MAX_LIGHTS ${Renderer.MAX_LIGHTS}
uniform sampler2D uTex;
uniform highp sampler2D uOcc;           // R8 ground grid: cells to the nearest one that blocks light (0 = blocks)
uniform vec3 uAmbient;
uniform vec3 uSunDir;                   // toward the sun (normalized)
uniform vec3 uSunColor;                 // rgb * intensity; zero = no sun
uniform int uLightCount;
uniform vec4 uLightPos[MAX_LIGHTS];     // xyz, radius
uniform vec3 uLightColor[MAX_LIGHTS];   // rgb * level
#if RICH
uniform vec4 uLightCone[MAX_LIGHTS];    // the way a cone points, cosine of its edge (below -1 = shines all around)
uniform float uLightSoft[MAX_LIGHTS];   // cosine where a cone begins to fade
uniform int uSpot;                      // the light that has the cone shadow map, -1 = none
uniform mat4 uSpotMat;
uniform vec3 uSpotSet;                  // near plane of that map, bias (world units), softness (texels)
uniform highp sampler2DShadow uSpotMap;
uniform int uRepeat;                    // 1 = the texture repeats (no sprite cell)
uniform int uRelief;                    // 1 = it has a normal map too
uniform sampler2D uReliefMap;           // green up
#endif
uniform vec4 uGrid;                     // origin x, origin z, cell size, wall height
uniform ivec2 uGridSize;                // (0, 0) = no shadows
uniform float uAlphaCut;
uniform int uUnlit;
uniform highp sampler2DShadow uShadowMap;
uniform int uShadowOn;
uniform float uShadowSoft;              // pcf radius in texels
uniform float uShadowBias;              // depth bias (a fraction of a world unit, in light depth)
uniform float uShadowFade;              // soft edge where the shadow area ends (a fraction of it; 0 = hard)
flat in float vFade;                    // cross-fade of a copy: 1 = whole, 0..1 = coming in, below 0 = going out
in vec4 vShadow;
uniform vec4 uFog;                      // rgb, on (0 / 1)
uniform vec2 uFogRange;                 // start, end (world units from the eye)
uniform vec3 uEye;
uniform vec4 uClip;                     // world plane: points with dot(p, n) + d < 0 are cut (mirrors); (0, 0, 0, 1) = off
uniform vec4 uReveal;                   // target px x, y, radius px, cell px (0 = off): dither away what hides a node
uniform float uRevealZ;                 // window depth of that node, pulled toward the eye
uniform vec4 uFlat;                     // rgb, alpha (0 = off): one flat color with the texture's shape (silhouettes)
uniform vec4 uPaint;                    // rgb, amount: solid color over what is drawn (Node.paint)
uniform float uOpacity;                 // Node.opacity
uniform float uFogged;                  // Node.fogged
in vec3 vWorld;
in vec2 vUV;
in vec3 vNormal;
in vec4 vTint;
in vec4 vRect;
out vec4 outColor;
${Renderer.#TEXEL}

// cells from here to the nearest solid one (0 = this one is solid); 1 outside the grid
float openAt(vec2 p) {
  ivec2 c = ivec2(floor((p - uGrid.xy) / uGrid.z));
  if(c.x < 0 || c.y < 0 || c.x >= uGridSize.x || c.y >= uGridSize.y) return 1.0;
  return floor(texelFetch(uOcc, c, 0).r * 255.0 + 0.5);
}

// march the ground grid from the point to the light; walls are taller than the lights
float visible(vec3 p, vec3 l) {
  if(uGridSize.x == 0 || p.y > uGrid.w - 0.5) return 1.0;
  vec2 a = p.xz, b = l.xz;
  float steps = clamp(distance(a, b) / (uGrid.z * 0.5), 1.0, 128.0);
  float perCell = steps * uGrid.z / max(distance(a, b), 1e-4);          // steps that cross one cell
  float open = openAt(a);
  bool clear = open > 0.0;                         // surfaces on solid cells (wall tops) skip their own block
  float i = 1.0 + max(floor((open - 1.0) * perCell - 0.01), 0.0);       // no wall that near: jump over those steps
  for(int n = 1; n < 128; n++) {
    float t = i / steps;
    if(i >= 128.0 || t >= 1.0) break;
    open = openAt(mix(a, b, t));
    if(open == 0.0 && clear) return 0.0;
    if(open > 0.0) clear = true;
    i += 1.0 + max(floor((open - 1.0) * perCell - 0.01), 0.0);
  }
  return 1.0;
}

vec3 surface;                           // vNormal, bent by the normal map

#if RICH
// vNormal with the relief of a repeating texture: its axes come from how place and uv change on screen
vec3 relief() {
  vec3 bent = texture(uReliefMap, vUV).xyz * 2.0 - 1.0;
  vec3 px = dFdx(vWorld), py = dFdy(vWorld);
  vec2 ux = dFdx(vUV), uy = dFdy(vUV);
  vec3 along = px * uy.y - py * ux.y, down = py * ux.x - px * uy.x;
  float side = sign(ux.x * uy.y - ux.y * uy.x), size = max(length(along), length(down));
  if(size == 0.0) return vNormal;
  return normalize((along * bent.x - down * bent.y) * side / size + vNormal * bent.z);
}

// how much of a cone light gets here: the cone with its soft edge, then the cone shadow map
float coneLit(int i, vec3 toLight, float dist, bool hasN) {
  vec4 cone = uLightCone[i];
  if(cone.w < -1.0) return 1.0;
  float inside = smoothstep(cone.w, uLightSoft[i], dot(-toLight, cone.xyz));
  if(inside == 0.0 || i != uSpot) return inside;
  // like the sun: lit faces look up a little in front of themselves, sprites past their own caster
  vec4 at = uSpotMat * vec4(vWorld + (hasN ? vNormal * 0.6 : toLight * min(12.0, dist * 0.5)), 1.0);
  vec3 s = at.xyz / at.w * 0.5 + 0.5;
  if(at.w <= 0.0 || s.z >= 1.0) return inside;
  float bias = uSpotSet.y * uSpotSet.x / (dist * dist);
  vec2 t = uSpotSet.z / vec2(textureSize(uSpotMap, 0));
  float lit = 0.0;
  for(int y = -1; y <= 1; y++) for(int x = -1; x <= 1; x++) lit += texture(uSpotMap, vec3(s.xy + vec2(x, y) * t, s.z - bias));
  return inside * lit / 9.0;
}
#endif

// 0 = in the sun's shadow, 1 = lit (3x3 pcf on a hardware-compared depth map); faces turned away from the sun are
// in their own shadow (no light leaking along their top edge)
float sunLit(bool hasN) {
  if(uShadowOn == 0) return 1.0;
  float self = hasN ? smoothstep(0.0, 0.12, dot(surface, uSunDir)) : 1.0;
  if(self == 0.0) return 0.0;
  vec3 s = vShadow.xyz / vShadow.w * 0.5 + 0.5;
  if(s.x <= 0.0 || s.y <= 0.0 || s.x >= 1.0 || s.y >= 1.0 || s.z >= 1.0) return self;
  vec2 t = uShadowSoft / vec2(textureSize(uShadowMap, 0));
  float lit = 0.0;
  for(int y = -1; y <= 1; y++) for(int x = -1; x <= 1; x++) lit += texture(uShadowMap, vec3(s.xy + vec2(x, y) * t, s.z - uShadowBias));
  lit /= 9.0;
  if(uShadowFade > 0.0) {
    float edge = min(min(s.x, 1.0 - s.x), min(s.y, 1.0 - s.y));
    lit = mix(1.0, lit, clamp(edge / uShadowFade, 0.0, 1.0));
  }
  return self * lit;
}

vec4 fogged(vec4 c) {
  if(uFog.a == 0.0) return c;
  float f = clamp((distance(vWorld, uEye) - uFogRange.x) / max(uFogRange.y - uFogRange.x, 1.0), 0.0, 1.0);
  return vec4(mix(c.rgb, uFog.rgb, f * uFogged), c.a);
}

float bayer4(vec2 p) {
  ivec2 i = ivec2(mod(p, 4.0));
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[i.y * 4 + i.x]) + 0.5) / 16.0;
}

vec4 painted(vec4 c) { return vec4(mix(c.rgb, uPaint.rgb, uPaint.a), c.a * uOpacity); }

void main() {
  if(dot(vec4(vWorld, 1.0), uClip) < 0.0) discard;
  surface = vNormal;
#if RICH
  vec4 base = (uRepeat == 1 ? texture(uTex, vUV) : texture(uTex, texelUV(uTex, vUV, vRect))) * vTint;
  if(uRelief == 1 && dot(vNormal, vNormal) > 0.25 && dot(vNormal, vNormal) < 2.25) surface = relief();
#else
  vec4 base = texture(uTex, texelUV(uTex, vUV, vRect)) * vTint;
#endif
  if(base.a < uAlphaCut) discard;
  if(uReveal.w > 0.0 && gl_FragCoord.z < uRevealZ) {
    float d = distance(gl_FragCoord.xy, uReveal.xy) / uReveal.z;           // 0 at the node, 1 at the rim
    if(d < 1.0 && smoothstep(0.45, 1.0, d) < bayer4(floor(gl_FragCoord.xy / uReveal.w))) discard;
  }
  if(vFade != 1.0) {
    float order = bayer4(floor(gl_FragCoord.xy));
    if(vFade > 0.0 ? order >= vFade : order < -vFade) discard;
  }
  if(uFlat.a > 0.0) { outColor = vec4(uFlat.rgb, base.a * uFlat.a); return; }
  if(uUnlit == 1 || dot(vNormal, vNormal) > 2.25) { outColor = painted(fogged(base)); return; }      // normal of length 2: glows (screens, lamps)
  bool hasN = dot(vNormal, vNormal) > 0.25;
  vec3 p = hasN ? vWorld + vNormal : vec3(vWorld.x, min(vWorld.y, 1.0), vWorld.z);
  vec3 light = uAmbient + uSunColor * (hasN ? 0.5 + 0.5 * dot(surface, uSunDir) : 0.85) * sunLit(hasN);
  for(int i = 0; i < MAX_LIGHTS; i++) {
    if(i >= uLightCount) break;
    vec3 d = uLightPos[i].xyz - vWorld;
    float dist = length(d), r = uLightPos[i].w;
    if(dist >= r) continue;
    float att = 1.0 - dist / r;
    att *= att;
    vec3 toLight = d / max(dist, 0.001);
    float nl = hasN ? 0.5 + 0.5 * dot(surface, toLight) : 1.0;
    if(att * nl < 0.004) continue;
#if RICH
    float cone = coneLit(i, toLight, dist, hasN);
    if(cone == 0.0) continue;
    att *= cone;
#endif
    light += uLightColor[i] * att * nl * visible(p, uLightPos[i].xyz);
  }
  outColor = painted(fogged(vec4(base.rgb * light, base.a)));
}`;
  static #PRESENT_VS = `#version 300 es
out vec2 vUV;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
  // post effects on the way to the screen (see Effects): lens, chroma, pixelate, grading, bloom, vignette, scanlines, grain, palette
  static #PRESENT_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uBloomTex;
uniform float uBright;
uniform vec2 uSize;                     // render target px
uniform vec2 uLogical;                  // game resolution
uniform float uTime;
uniform float uLens, uChroma, uPixelate, uExposure, uContrast, uSaturation, uBloom, uVignette, uScanlines, uGrain, uPosterize, uDither;
uniform vec3 uTint;
uniform int uPalCount;
uniform vec3 uPal[16];
uniform sampler2D uBlurTex;             // blurred copy of the frame (tilt-shift, depth of field)
uniform sampler2D uDepthTex;
uniform sampler2D uAoTex;
uniform sampler2D uLutTex;
uniform vec4 uTilt;                     // focus y (0 bottom .. 1 top), half band, soft edge, on
uniform vec4 uDof;                      // focus distance, range (world units), most blur (0..1), on
uniform vec3 uDepthParams;              // near, far, ortho (1) / perspective (0)
uniform float uAo;                      // ambient occlusion strength (0 = off)
uniform vec2 uLut;                      // strip size (16 = 256 x 16), mix (0 = off)
in vec2 vUV;
out vec4 outColor;

float bayer(vec2 p) {
  ivec2 i = ivec2(mod(p, 4.0));
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return float(m[i.y * 4 + i.x]) / 16.0 - 0.5;
}

float linearDepth(float d) {
  float n = uDepthParams.x, f = uDepthParams.y;
  if(uDepthParams.z > 0.5) return n + d * (f - n);
  return 2.0 * n * f / (f + n - (d * 2.0 - 1.0) * (f - n));
}

// color grading through a 2d strip of a 3d table (blue slices side by side), blue blended between slices
vec3 lut(vec3 c) {
  float n = uLut.x;
  c = clamp(c, 0.0, 1.0);
  float b = c.b * (n - 1.0), b0 = floor(b), b1 = min(b0 + 1.0, n - 1.0);
  vec2 rg = vec2(c.r * (n - 1.0) + 0.5, c.g * (n - 1.0) + 0.5), size = vec2(n * n, n);
  return mix(texture(uLutTex, vec2(b0 * n + rg.x, rg.y) / size).rgb, texture(uLutTex, vec2(b1 * n + rg.x, rg.y) / size).rgb, b - b0);
}

void main() {
  vec2 c = vUV * 2.0 - 1.0;
  c *= (1.0 + uLens * dot(c, c)) / (1.0 + uLens);          // barrel (> 0, CRT bulge) or pincushion (< 0)
  vec2 uv = c * 0.5 + 0.5;
  if(uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { outColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  if(uPixelate > 1.0) uv = (floor(uv * uLogical / uPixelate) + 0.5) * uPixelate / uLogical;
  vec2 shift = c * uChroma;
  vec3 col = vec3(texture(uTex, uv + shift).r, texture(uTex, uv).g, texture(uTex, uv - shift).b);
  float blur = 0.0;
  if(uTilt.w > 0.0) blur = smoothstep(uTilt.y, uTilt.y + uTilt.z, abs(uv.y - uTilt.x));
  if(uDof.w > 0.0) blur = max(blur, clamp(abs(linearDepth(texture(uDepthTex, uv).r) - uDof.x) / uDof.y, 0.0, 1.0) * uDof.z);
  if(blur > 0.0) col = mix(col, texture(uBlurTex, uv).rgb, blur);
  if(uAo > 0.0) col *= mix(1.0, texture(uAoTex, uv).r, uAo);
  if(uBloom > 0.0) col += texture(uBloomTex, uv).rgb * uBloom;
  col *= uExposure * uTint;
  col = (col - 0.5) * uContrast + 0.5;
  col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, uSaturation);
  float r = length(vUV - 0.5) * 1.414;
  col *= mix(1.0, smoothstep(1.1, 0.35, r), uVignette);
  float rows = min(uLogical.y, uSize.y / 3.0);                     // one line per game pixel, at least 3 screen px apart
  if(uScanlines > 0.0) col *= 1.0 - uScanlines * (0.5 - 0.5 * cos(uv.y * rows * 6.2831853));
  if(uGrain > 0.0) col += (fract(sin(dot(gl_FragCoord.xy + uTime * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * uGrain;
  vec2 cell = uPixelate > 1.0 ? floor(uv * uLogical / uPixelate) : (uPalCount > 0 || uPosterize > 0.0) ? floor(uv * uLogical) : gl_FragCoord.xy;
  float d = uDither * bayer(cell);
  if(uLut.y > 0.0) col = mix(col, lut(col), uLut.y);
  if(uPosterize > 0.0) col = floor(clamp(col, 0.0, 1.0) * uPosterize + 0.5 + d) / uPosterize;
  if(uPalCount > 0) {
    vec3 q = clamp(col + d * 0.25, 0.0, 1.0), best = uPal[0];
    float bd = 1e9;
    for(int i = 0; i < 16; i++) {
      if(i >= uPalCount) break;
      vec3 e = q - uPal[i];
      float dd = dot(e, e);
      if(dd < bd) { bd = dd; best = uPal[i]; }
    }
    col = best;
  }
  outColor = vec4(clamp(col, 0.0, 1.0) * uBright, 1.0);
}`;
  // the same step when no effect is on: one texture read for each pixel of the screen
  static #COPY_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform float uBright;
in vec2 vUV;
out vec4 outColor;
void main() {
  outColor = vec4(texture(uTex, vUV).rgb * uBright, 1.0);
}`;
  // screen-space ambient occlusion from depth alone: a spiral of neighbours, closer ones (within range) darken
  static #AO_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;                 // the depth texture
uniform vec3 uDepthParams;              // near, far, ortho
uniform vec2 uTexel;                    // 1 / depth texture size
uniform vec3 uAoSet;                    // radius (px of the depth texture), bias, range (world units)
in vec2 vUV;
out vec4 outColor;
float lin(float d) {
  float n = uDepthParams.x, f = uDepthParams.y;
  if(uDepthParams.z > 0.5) return n + d * (f - n);
  return 2.0 * n * f / (f + n - (d * 2.0 - 1.0) * (f - n));
}
void main() {
  float d0 = texture(uTex, vUV).r;
  if(d0 >= 0.99999) { outColor = vec4(1.0); return; }               // sky: nothing to occlude
  float z0 = lin(d0), occ = 0.0;
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  for(int i = 0; i < 12; i++) {
    float a = float(i) * 2.3999632 + turn, r = (float(i) + 0.5) / 12.0;
    vec2 o = vec2(cos(a), sin(a)) * r * uAoSet.x * uTexel;
    float dz = z0 - lin(texture(uTex, vUV + o).r);
    occ += step(uAoSet.y, dz) * (1.0 - smoothstep(uAoSet.z * 0.5, uAoSet.z, dz));
  }
  outColor = vec4(vec3(1.0 - occ / 12.0), 1.0);
}`;
  // sun shadow map: depth only, alpha-tested so sprite cut-outs cast their shape
  static #DEPTH_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUV;
layout(location = 5) in vec4 aRowX;
layout(location = 6) in vec4 aRowY;
layout(location = 7) in vec4 aRowZ;
uniform mat4 uLightMat;
out vec2 vUV;
void main() {
  vec4 local = vec4(aPos, 1.0);
  vUV = aUV;
  gl_Position = uLightMat * vec4(dot(aRowX, local), dot(aRowY, local), dot(aRowZ, local), 1.0);
}`;
  static #DEPTH_FS = `#version 300 es
precision mediump float;
uniform sampler2D uTex;
in vec2 vUV;
out vec4 outColor;
void main() { if(texture(uTex, vUV).a < 0.5) discard; outColor = vec4(1.0); }`;
  // mirrors: pushes depth to the far plane inside the stencil, so the reflected room can draw there
  static #FAR_FS = `#version 300 es
precision mediump float;
out vec4 outColor;
void main() { gl_FragDepth = 1.0; outColor = vec4(0.0); }`;
  /** clip-space y flip: views store their rows top-down, like images, so sheets and uvs read them the usual way */
  static #FLIP = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  // bloom: bright parts (soft threshold), then a separable blur
  static #BRIGHT_FS = `#version 300 es
precision mediump float;
uniform sampler2D uTex;
uniform float uThreshold;
in vec2 vUV;
out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUV).rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));                     // luminance: saturated colors don't all glow
  outColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.2, l), 1.0);
}`;
  static #BLUR_FS = `#version 300 es
precision mediump float;
uniform sampler2D uTex;
uniform vec2 uDir;                      // texel step along the blur axis
in vec2 vUV;
out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUV).rgb * 0.227;
  c += (texture(uTex, vUV + uDir * 1.385).rgb + texture(uTex, vUV - uDir * 1.385).rgb) * 0.316;
  c += (texture(uTex, vUV + uDir * 3.231).rgb + texture(uTex, vUV - uDir * 3.231).rgb) * 0.070;
  outColor = vec4(c, 1.0);
}`;
  //#endregion

  #gl; #sprite; #lit; #present; #copy; #bright; #blur; #depth3; #far; #vao; #emptyVao; #inst; #data; #cap = 4096; #count = 0; #tex = null; #add = false;
  #fbo; #target; #depth; #ms = null; #bloom = null; #size = [0, 0]; #dyn; #dynVao; #occ; #occSize = [0, 0];
  #occSeen = { frame: -1, map: null, grid: null, version: -1, uploaded: null, epoch: -1 };
  #sunSeen = { frame: -1, scene: null, key: '' };
  #grabs = new Map(); #views = new WeakMap(); #cast = false;
  #floats = new ObjectPool(() => new Renderer.Floats(), f => f.clear(), 256); #lease = [];
  #ao; #post = new Map(); #luts = new WeakMap();
  #sunPlanes = null; #copyBuf; #shared = new Map(); #sharedKeys = new WeakMap();
  #lit2 = false; #l2pos = new Float32Array(Renderer.MAX_LIGHTS * 4); #l2col = new Float32Array(Renderer.MAX_LIGHTS * 3);

  /** sprites and the 2d camera land on whole logical pixels (off in hd) */
  static snap = true;

  /**
   * @param {[number, number]} resolution logical size in pixels (what the game sees)
   * @param {object} opts smooth: texel-edge filtering for rotated / perspective pixel art;
   *   supersample: render target scale (e.g. 3 with smooth), or 'auto' = the screen's own pixels (hd);
   *   msaa: multisample count (0 = off); filter: 'nearest' | 'linear' for image sheets; mipmaps (linear only);
   *   fill: the logical width follows the window's aspect (no side bars); pixelSize, maxPixels: see the fields
   */
  constructor(canvas, [w, h], pixelPerfect = true, { smooth = false, supersample = 1, msaa = 0, filter = 'nearest', mipmaps = false, fill = false, pixelSize = 1, maxPixels = Infinity } = {}) {
    this.canvas = canvas;
    this.w = w;
    this.h = h;
    this.pixelPerfect = pixelPerfect;
    this.smooth = smooth;
    this.auto = supersample === 'auto';
    this.ss = this.auto ? 1 : Math.max(1, Math.round(supersample));
    this.filter = filter;
    this.mipmaps = mipmaps;
    this.fill = fill;
    /** screen pixels along one side of a drawn pixel: 3 draws an hd scene with a third of the lines, in hard squares */
    this.pixelSize = pixelSize;
    /** the most pixels the canvas draws; above it the picture gets coarser (phones, large monitors) */
    this.maxPixels = maxPixels;
    this.effects = {};
    this.time = 0;
    this.frames = 0;
    this.epoch = 0;                                 // +1 after each GL context restore: GL objects made before are gone
    /** per frame: draw calls, vertices, fullscreen passes, views drawn, nodes and map chunks out of view; alive: meshes, textures (dev overlays) */
    this.stats = { draws: 0, verts: 0, passes: 0, views: 0, culled: 0, meshes: 0, textures: 0, ms: 0 };
    const gl = this.#gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false });
    if(!gl) throw new Error('beyond: WebGL2 is not available');
    this.msaa = Math.min(msaa, gl.getParameter(gl.MAX_SAMPLES));
    this.lost = false;
    this.#init();
    // GPU reset, driver update, too many contexts: keep the page, rebuild everything when the context comes back
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; Beyond.emit('lost', this); });
    canvas.addEventListener('webglcontextrestored', () => this.#restore());
  }

  /** rebuilds the renderer's own GL objects after a restore; others see `epoch` go up and Beyond's 'restore' event */
  #restore() {
    this.epoch++;
    this.#size = [0, 0];
    this.#occSize = [0, 0];
    this.#ms = this.#bloom = null;
    this.#shadows.clear();
    this.#grabs.clear();
    this.#views = new WeakMap();
    this.#occSeen.epoch = -1;
    this.#sunSeen.frame = this.#spotSeen.frame = -1;
    this.stats.meshes = this.stats.textures = 0;
    this.#init();
    this.lost = false;
    Beyond.emit('restore', this);
  }

  /** programs, buffers and built-in textures (white, missing, blob, occupancy) */
  #init() {
    const gl = this.#gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.#sprite  = this.#program(Renderer.#VS, Renderer.#FS);
    this.#litPlain = this.#lit = this.#program(Renderer.#LIT_VS, Renderer.#LIT_FS);
    this.#litRich = null;
    this.#present = this.#program(Renderer.#PRESENT_VS, Renderer.#PRESENT_FS);
    this.#copy    = this.#program(Renderer.#PRESENT_VS, Renderer.#COPY_FS);
    this.#bright  = this.#program(Renderer.#PRESENT_VS, Renderer.#BRIGHT_FS);
    this.#blur    = this.#program(Renderer.#PRESENT_VS, Renderer.#BLUR_FS);
    this.#depth3  = this.#program(Renderer.#DEPTH_VS, Renderer.#DEPTH_FS);
    this.#far     = this.#program(Renderer.#PRESENT_VS, Renderer.#FAR_FS);
    this.#ao      = this.#program(Renderer.#PRESENT_VS, Renderer.#AO_FS);
    this.#post.clear();
    this.#luts = new WeakMap();

    // 2d instanced quads
    this.#vao = gl.createVertexArray();
    gl.bindVertexArray(this.#vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.#inst = gl.createBuffer();
    this.#data = new Float32Array(this.#cap * 20);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#inst);
    gl.bufferData(gl.ARRAY_BUFFER, this.#data.byteLength, gl.DYNAMIC_DRAW);
    for(let i = 0; i < 5; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 80, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
    this.#emptyVao = gl.createVertexArray();

    // 2.5d dynamic triangles
    this.#dyn = gl.createBuffer();
    this.#dynVao = this.#meshVao(this.#dyn);

    // meshes drawn as copies read their place from this buffer; all else reads "where it is, full size" from here
    this.#copyBuf = gl.createBuffer();
    this.#shared = new Map();
    this.#sharedKeys = new WeakMap();
    gl.vertexAttrib4f(5, 1, 0, 0, 0);
    gl.vertexAttrib4f(6, 0, 1, 0, 0);
    gl.vertexAttrib4f(7, 0, 0, 1, 0);
    gl.vertexAttrib4f(8, 1, 1, 0, 0);

    this.#fbo = gl.createFramebuffer();
    this.#target = gl.createTexture();
    this.#depth = gl.createTexture();                               // a texture, so post passes can read depth

    // kept as the same objects across restores: sheets and meshes hold references to them
    this.white   = Object.assign(this.white ?? {}, { gl: this.#rawTexture(1, 1, new Uint8Array([255, 255, 255, 255])), w: 1, h: 1, epoch: this.epoch });
    this.missing = this.#rawTexture(1, 1, new Uint8Array([255, 0, 255, 255]));
    this.blob    = Object.assign(this.blob ?? {}, { gl: this.#blobTexture(), w: 16, h: 8, epoch: this.epoch });
    this.#occ    = gl.createTexture();
    this.#uploadOcc(1, 1, new Uint8Array([1]));
  }

  /** (re)makes the render target (+ msaa buffers) at tw x th */
  #targets(tw, th) {
    if(this.#size[0] === tw && this.#size[1] === th) return;
    const gl = this.#gl;
    this.#size = [tw, th];
    gl.bindTexture(gl.TEXTURE_2D, this.#target);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.#params(this.ss > 1 || this.auto ? gl.LINEAR : gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.#target, 0);
    gl.bindTexture(gl.TEXTURE_2D, this.#depth);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH24_STENCIL8, tw, th, 0, gl.DEPTH_STENCIL, gl.UNSIGNED_INT_24_8, null);   // stencil: mirrors
    this.#params(gl.NEAREST);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, this.#depth, 0);
    if(this.msaa > 1) {
      const ms = this.#ms ??= { fbo: gl.createFramebuffer(), color: gl.createRenderbuffer(), depth: gl.createRenderbuffer() };
      gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo);
      gl.bindRenderbuffer(gl.RENDERBUFFER, ms.color);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.msaa, gl.RGBA8, tw, th);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.color);
      gl.bindRenderbuffer(gl.RENDERBUFFER, ms.depth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.msaa, gl.DEPTH24_STENCIL8, tw, th);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, ms.depth);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if(this.#bloom) for(const b of this.#bloom.bufs) { gl.deleteTexture(b.tex); gl.deleteFramebuffer(b.fbo); }
    for(const p of this.#post.values()) for(const b of p.bufs) { gl.deleteTexture(b.tex); gl.deleteFramebuffer(b.fbo); }
    this.#post.clear();
    this.#bloom = null;
    for(const g of this.#grabs.values()) this.#freeTarget(g);
    this.#grabs.clear();
  }

  /** color (linear) + depth/stencil texture pair with its framebuffer: views and frame copies */
  #renderTarget(w, h) {
    const gl = this.#gl, fbo = gl.createFramebuffer(), tex = this.#rawTexture(w, h, null), depth = gl.createTexture();
    this.#params(gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH24_STENCIL8, w, h, 0, gl.DEPTH_STENCIL, gl.UNSIGNED_INT_24_8, null);
    this.#params(gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    return { fbo, tex, depth, w, h };
  }
  #freeTarget(t) {
    const gl = this.#gl;
    gl.deleteFramebuffer(t.fbo);
    gl.deleteTexture(t.tex);
    gl.deleteTexture(t.depth);
  }

  /** copies the bound target's color and depth (msaa resolved), for surfaces that read what is behind them */
  #grab(fbo, w, h) {
    const gl = this.#gl, key = w + 'x' + h;
    if(!this.#grabs.has(key)) this.#grabs.set(key, this.#renderTarget(w, h));
    const g = this.#grabs.get(key);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, g.fbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    return g;
  }

  #shadows = new Map();                             // 'sun' | 'spot' -> { size, tex, fbo }

  /** square depth map for the shadows of the sun or a cone light (compare mode: sampler2DShadow, linear = 2x2 hardware pcf) */
  #shadowMap(kind, size) {
    const old = this.#shadows.get(kind);
    if(old?.size === size) return old;
    const gl = this.#gl, tex = gl.createTexture(), fbo = gl.createFramebuffer();
    gl.activeTexture(Renderer.#SHADOW_UNITS[kind] + gl.TEXTURE0);    // its own unit: never lands on another sampler's
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    this.#params(gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if(old) { gl.deleteTexture(old.tex); gl.deleteFramebuffer(old.fbo); }
    const map = { size, tex, fbo };
    this.#shadows.set(kind, map);
    return map;
  }
  static #SHADOW_UNITS = { sun: 2, spot: 3 };

  /**
   * draws a shadow map unless this frame already has it: seen = what it was drawn for, view = { mat, dir (toward the
   * light), limits (shadowFar, shadowMinSize) }, cam = the camera `lod` and the limits look from
   */
  #castInto(map, seen, view, scene, cam) {
    const key = view.mat.join(',');
    if(seen.frame === this.frames && seen.scene === scene && seen.key === key && seen.tex === map.tex) return;
    const gl = this.#gl, { u } = this.#depth3;
    const fbo = gl.getParameter(gl.FRAMEBUFFER_BINDING), vport = gl.getParameter(gl.VIEWPORT);
    const casters = this.#casters(scene, cam, view.dir, Renderer.#planes(view.mat), view.limits);
    gl.bindFramebuffer(gl.FRAMEBUFFER, map.fbo);
    gl.viewport(0, 0, map.size, map.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.#depth3);
    gl.uniformMatrix4fv(u.uLightMat, false, view.mat);
    gl.uniform1i(u.uTex, 0);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);                                     // slope-scaled: steep faces get more bias than flat ones
    this.#isDepth = true;
    for(const { tex, mesh } of casters.statics) this.#draw(tex, mesh.vao, mesh.count);
    this.#drawCopies(casters.copies);
    this.#drawBatches(casters.batches);
    this.#isDepth = false;
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(...vport);
    gl.useProgram(this.#lit);
    Object.assign(seen, { frame: this.frames, scene, key, tex: map.tex });
  }

  /** binds the shadow maps and the relief map to their units (null where there is none) */
  #bindShadows() {
    const gl = this.#gl;
    for(const [kind, on] of [['sun', this.#cast], ['spot', !!this.#spot]]) {
      gl.activeTexture(gl.TEXTURE0 + Renderer.#SHADOW_UNITS[kind]);
      gl.bindTexture(gl.TEXTURE_2D, on ? this.#shadows.get(kind).tex : null);
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  #isDepth = false;                                 // drawing into a shadow map: no uniforms of the lit program
  #tiled = null;                                    // the repeating texture the lit program is set to
  #spot = null;                                     // the cone light with the shadow map, in this pass
  #spotSeen = { frame: -1, scene: null, key: '', tex: null };
  #lamps = null;                                    // the lights of this pass as the shaders read them (see #surfaces)

  /** what a cone light sees, for its shadow map */
  static #spotView(light) {
    const { position: { x, y, z }, radius, shadowNear } = light;
    const way = light.way, up = Math.abs(way[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
    const look = Mat4.lookAt([x, y, z], [x + way[0], y + way[1], z + way[2]], up);
    const wide = Num.rad(Math.min(light.cone + 2, 170));
    return { mat: Mat4.mul(Mat4.perspective(wide, 1, shadowNear, radius), look), dir: way.map(part => -part), limits: {} };
  }

  /** sets the lit program to a texture that repeats (and its relief), or back to sprite cells */
  #tile(tex) {
    const gl = this.#gl, u = this.#lit.u, relief = tex.repeat ? tex.normal ?? null : null;
    this.#tiled = tex.repeat ? tex : null;
    gl.uniform1i(u.uRepeat, tex.repeat ? 1 : 0);
    gl.uniform1i(u.uRelief, relief ? 1 : 0);
    if(!relief) return;
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, relief.gl);
    gl.activeTexture(gl.TEXTURE0);
  }

  /**
   * sun's orthographic view around the camera target: covers `size` world units each way, and a depth range of 4 sizes
   * (tight, so the bias stays a fraction of a world unit). Returns { mat, range, dir }.
   */
  #sunMatrix(sun, cam) {
    const d = sun.dir ?? [-0.4, 1, 0.6], l = Math.hypot(...d) || 1, dir = d.map(v => v / l), size = sun.shadowSize ?? 260;
    const texel = size * 2 / (sun.shadowMap ?? 2048), snap = v => Math.round(v / texel) * texel;    // steady edges while the camera moves
    const range = size * 4, c = [snap(cam.at.x), snap(cam.at.y), snap(cam.at.z)], eye = c.map((v, i) => v + dir[i] * range / 2);
    return { mat: Mat4.mul(Mat4.ortho(-size, size, -size, size, 0, range), Mat4.lookAt(eye, c, Math.abs(dir[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0])), range, dir };
  }

  /** false when the sun's limits (shadowFar, shadowMinSize) or the node itself say it casts no shadow */
  #casts(node, box, sun, cam) {
    if(!node.castShadow || node.opacity < 0.35) return false;
    if(!box) return true;
    if(sun.shadowFar && Renderer.#distance(box, [cam.at.x, cam.at.y, cam.at.z]) > sun.shadowFar) return false;
    return !sun.shadowMinSize || this.#pixels(box, cam, this.h, this.ss) >= sun.shadowMinSize;
  }

  /** from a point to the middle of a box */
  static #distance({ min, max }, [x, y, z]) {
    return Math.hypot((min[0] + max[0]) / 2 - x, (min[1] + max[1]) / 2 - y, (min[2] + max[2]) / 2 - z);
  }

  /** size of a box's longest side on screen, in px of the picture drawn (h = logical height, ss = its scale) */
  #pixels(box, cam, h, ss) {
    const side = Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]);
    if(cam.projection === 'oblique') return side * ss;
    if(cam.projection === 'ortho') return side * h * ss / cam.size;
    const distance = Math.max(Renderer.#distance(box, cam.eye), cam.near);
    return side * h * ss / (2 * Math.tan(Num.rad(cam.fovNow ?? cam.fov) / 2) * distance);
  }

  /**
   * what casts shadows inside a light's box or cone: static meshes, and sprites turned to face the light where they stand
   * (no camera bias). dir: toward the light; sun: its limits (shadowFar, shadowMinSize)
   */
  #casters(scene, cam, dir, planes, sun) {
    const h = Math.hypot(dir[0], dir[2]), right = h > 0.01 ? [-dir[2] / h, 0, dir[0] / h] : cam.right;
    const sunCam = Object.create(cam, { right: { value: right }, up: { value: null } }), batches = new Map(), none = this.#list(), statics = [];
    const oblique = cam.projection === 'oblique', offsets = [];
    const isOut = box => scene.cull && box && !Renderer.#inside(planes, box);
    const copies = new Map(), push = this.#pusher(batches, copies);
    push.flat = () => {};                                       // flat decals cast nothing
    push.sees = box => !isOut(box);
    for(const n of scene.nodes) {
      if(!n.visible || n.onlyIn) continue;
      if(n instanceof Tilemap) {
        if(!n.castShadow) continue;
        for(const mesh of n.meshes(this, oblique)) if(!n.cull || !isOut(mesh.box)) statics.push({ tex: n.sheet.tex, mesh });
        continue;
      }
      const still = n instanceof MeshNode && !n.dynamic;
      if(!still && !n.emit) continue;
      const box = still ? this.#staticBox(n) : this.#boxOf(n, sunCam, offsets);
      if(isOut(box) || !this.#casts(n, box, sun, cam)) continue;
      const shown = n.lod ? this.#shown(n, box, cam, this.h, this.ss) : n;
      if(still && shown === n) {
        const place = n.sway ? null : n.copy(this);
        if(place) push.copy(n.sheet.tex, place.mesh, place.matrix);
        else statics.push({ tex: n.sheet.tex, mesh: n.mesh(this) });
      } else shown?.emit(push, cam.stretch, none, [0, 0, 0], sunCam);
    }
    return { statics, batches, copies };
  }

  /** two half-size color targets for a post step (blur copy, ambient occlusion), per source size */
  #postBufs(name, w, h) {
    const key = `${name}:${w}x${h}`;
    if(this.#post.has(key)) return this.#post.get(key);
    const gl = this.#gl, bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1);
    const bufs = [0, 1].map(() => {
      const tex = this.#rawTexture(bw, bh, null), fbo = gl.createFramebuffer();
      this.#params(gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fbo };
    });
    const p = { w: bw, h: bh, bufs };
    this.#post.set(key, p);
    return p;
  }

  /** a linear texture for a LUT strip: a sheet name, an image or a canvas (Effects.lut makes one) */
  #lutTex(lut) {
    const img = typeof lut === 'string' ? Beyond.sheet(lut).img : lut;
    if(!img) return null;
    let t = this.#luts.get(img);
    if(!t || t.epoch !== this.epoch) {
      const gl = this.#gl, tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      this.#params(gl.LINEAR);
      this.#luts.set(img, t = { gl: tex, epoch: this.epoch, size: img.height });
    }
    return t;
  }

  /** two quarter-size color targets for the bloom blur */
  #bloomBufs() {
    if(this.#bloom) return this.#bloom;
    const gl = this.#gl, w = Math.max(1, this.#size[0] >> 2), h = Math.max(1, this.#size[1] >> 2);
    const bufs = [0, 1].map(() => {
      const tex = this.#rawTexture(w, h, null), fbo = gl.createFramebuffer();
      this.#params(gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fbo };
    });
    return this.#bloom = { w, h, bufs };
  }

  /** fullscreen pass of `prog` reading `tex` into `fbo` (null = screen) */
  #fullscreen(prog, tex, fbo, w, h, set) {
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(prog.u.uTex, 0);
    set?.(prog.u);
    gl.bindVertexArray(this.#emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.stats.draws++;
    this.stats.passes++;
  }

  //#region [ GL helpers ]
  #program(vs, fs) {
    const gl = this.#gl;
    const p = gl.createProgram();
    for(const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('beyond shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('beyond program: ' + gl.getProgramInfoLog(p));
    p.u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for(let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
      p.u[name] = gl.getUniformLocation(p, name);
    }
    return p;
  }

  #meshVao(buffer) {
    const gl = this.#gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const parts = [[0, 3, 0], [1, 2, 12], [2, 3, 20], [3, 4, 32], [4, 4, 48]];
    for(const [loc, size, off] of parts) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, VERT * 4, off);
    }
    gl.bindVertexArray(null);
    return vao;
  }

  #params(filter = this.#gl.NEAREST) {
    const gl = this.#gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  #rawTexture(w, h, pixels) {
    const gl = this.#gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    this.#params();
    return t;
  }

  #blobTexture() {
    const w = 16, h = 8, px = new Uint8Array(w * h * 4);
    for(let y = 0; y < h; y++) {
      for(let x = 0; x < w; x++) {
        const d = ((x + 0.5 - w / 2) / (w / 2)) ** 2 + ((y + 0.5 - h / 2) / (h / 2)) ** 2;
        px[(y * w + x) * 4 + 3] = d < 1 ? Math.round((1 - d) * 140) : 0;
      }
    }
    const gl = this.#gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    this.#params(gl.LINEAR);
    return t;
  }

  /** the shadow occupancy grid (R8), resized when the map grows */
  #uploadOcc(w, h, data) {
    const gl = this.#gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#occ);
    if(this.#occSize[0] !== w || this.#occSize[1] !== h) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
      this.#params();
      this.#occSize = [w, h];
    } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RED, gl.UNSIGNED_BYTE, data);
  }

  /**
   * @param {string} filter 'nearest' | 'linear' (default: the renderer's; smooth pixel art is always linear)
   * @param {object} opts repeat: for walls and ground, goes on past its edges (linear: with mipmaps, sharp at flat angles)
   * @returns {{gl, w, h} | null} null when the image is tainted (file:// without access)
   */
  texture(img, filter = this.filter, { repeat = false } = {}) {
    if(repeat) this.#hasRepeat = true;
    const gl = this.#gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); } catch { gl.deleteTexture(t); return null; }
    const linear = this.smooth || filter === 'linear';
    this.#params(linear ? gl.LINEAR : gl.NEAREST);
    if(linear && (repeat || (this.mipmaps && !this.smooth))) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    this.stats.textures++;
    const made = { gl: t, w: img.width, h: img.height, epoch: this.epoch };
    if(!repeat) return made;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const sharp = linear && gl.getExtension('EXT_texture_filter_anisotropic');
    if(sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return { ...made, repeat };
  }

  /** texel mode for the shaders: 1 = smooth pixel art, 2 = linear (clamped to the sprite cell), 0 = nearest */
  get #texel() { return this.smooth ? 1 : this.filter === 'linear' ? 2 : 0; }

  placeholder(w, h) { return { gl: this.missing, w, h }; }

  /** static triangle list (pos3 uv2 normal3 tint4) */
  mesh(vertices) {
    const gl = this.#gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    this.stats.meshes++;
    return { vao: this.#meshVao(buf), buf, count: vertices.length / VERT, epoch: this.epoch };
  }

  /** like mesh(), but equal vertex lists get the same one; every share() needs its own free() */
  share(vertices) {
    let key = this.#sharedKeys.get(vertices);
    if(!key) this.#sharedKeys.set(vertices, key = Renderer.#vertexKey(vertices));
    let m = this.#shared.get(key);
    if(!m) {
      m = this.mesh(vertices);
      m.key = key;
      m.users = 0;
      this.#shared.set(key, m);
    }
    m.users++;
    return m;
  }

  /** two independent 32-bit hashes of the vertices, with their count */
  static #vertexKey(vertices) {
    const bits = new Uint32Array(new Float32Array(vertices).buffer);
    let a = 0x811C9DC5, b = 0x9E3779B9;
    for(let i = 0; i < bits.length; i++) {
      a = Math.imul(a ^ bits[i], 0x01000193);
      a ^= a >>> 15;
      b = Math.imul(b + bits[i], 0x85EBCA6B);
      b ^= b >>> 13;
    }
    return `${bits.length}:${a >>> 0}:${b >>> 0}`;
  }

  /** new vertices for a mesh made by mesh(), as many as it had */
  rewrite(m, vertices) {
    const gl = this.#gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    gl.bufferData(gl.ARRAY_BUFFER, vertices instanceof Float32Array ? vertices : new Float32Array(vertices), gl.DYNAMIC_DRAW);
  }

  /** frees a mesh made by mesh() or share() (meshes from before a context restore are already gone) */
  free(m) {
    if(!m || m.epoch !== this.epoch || m.freed) return;
    if(m.key && --m.users > 0) return;
    m.freed = true;
    if(m.key) this.#shared.delete(m.key);
    this.#gl.deleteBuffer(m.buf);
    this.#gl.deleteVertexArray(m.vao);
    if(m.copyVao) this.#gl.deleteVertexArray(m.copyVao);
    this.stats.meshes--;
  }

  /** frees a texture made by texture() */
  drop(tex) {
    if(!tex?.gl || tex.gl === this.missing || tex.epoch !== this.epoch || tex.freed) return;
    tex.freed = true;
    this.#gl.deleteTexture(tex.gl);
    this.stats.textures--;
  }

  /** the WebGL2 context, for plugins that draw (water, reshade); recreate your GL objects when `epoch` changes */
  get gl() { return this.#gl; }

  /** frees a View's render targets */
  freeView(view) {
    const pair = this.#views.get(view);
    if(!pair) return;
    for(const t of [...pair.targets, pair.post]) if(t) this.#freeTarget(t);
    this.#views.delete(view);
  }
  //#endregion

  //#region [ 2d ]
  #quad(it) {
    const add = it.blend === 'add';
    if(it.tex !== this.#tex || add !== this.#add || this.#count === this.#cap) {
      this.#flush();
      this.#tex = it.tex;
      if(add !== this.#add) this.#gl.blendFunc(this.#gl.SRC_ALPHA, add ? this.#gl.ONE : this.#gl.ONE_MINUS_SRC_ALPHA);
      this.#add = add;
    }
    const d = this.#data, o = this.#count++ * 20, t = it.tint, paint = it.paint;
    d[o]      = it.x;  d[o + 1]  = it.y;  d[o + 2]  = it.w;  d[o + 3]  = it.h;
    d[o + 4]  = it.u0; d[o + 5]  = it.v0; d[o + 6]  = it.u1; d[o + 7]  = it.v1;
    d[o + 8]  = t[0];  d[o + 9]  = t[1];  d[o + 10] = t[2];  d[o + 11] = t[3];
    d[o + 12] = it.angle ?? 0; d[o + 13] = it.px ?? 0.5; d[o + 14] = it.py ?? 0.5; d[o + 15] = it.glow ? 1 : 0;
    d[o + 16] = paint?.[0] ?? 0; d[o + 17] = paint?.[1] ?? 0; d[o + 18] = paint?.[2] ?? 0; d[o + 19] = paint?.[3] ?? 0;
  }

  #flush() {
    if(!this.#count) return;
    const gl = this.#gl, normal = this.#lit2 && this.#tex.normal?.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.#data, 0, this.#count * 20);
    if(this.#lit2) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, normal || null);
      gl.uniform1i(this.#sprite.u.uHasNormal, normal ? 1 : 0);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#tex.gl);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.#count);
    this.stats.draws++;
    this.stats.verts += this.#count * 4;
    this.#count = 0;
  }

  /** light: null (unlit) or { count, ambient, pos, col } from #lights2D */
  #pass(proj, items, light = null) {
    if(!items.length) return;
    const gl = this.#gl, u = this.#sprite.u;
    gl.useProgram(this.#sprite);
    gl.uniformMatrix4fv(u.uProj, false, proj);
    gl.uniform1i(u.uSmooth, this.#texel);
    gl.uniform1i(u.uTex, 0);
    gl.uniform1i(u.uLit, light ? 1 : 0);
    this.#lit2 = !!light;
    if(light) {
      gl.uniform1i(u.uNormal, 1);
      gl.uniform3fv(u.uAmbient, light.ambient);
      gl.uniform1i(u.uLightCount, light.count);
      gl.uniform4fv(u.uLightPos, light.pos);
      gl.uniform3fv(u.uLightColor, light.col);
    }
    gl.bindVertexArray(this.#vao);
    this.#tex = null;
    for(const it of items) this.#quad(it);
    this.#flush();
    if(this.#add) { gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); this.#add = false; }
    if(light) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); }
    this.#lit2 = false;
    gl.bindVertexArray(null);
  }

  /**
   * 2d lighting for a view: the visible Lights nearest its middle (up to MAX_LIGHTS); null when the scene has none
   * (scene.lit = true lights it with ambient alone, false never lights it)
   */
  #lights2D(scene, view) {
    if(scene.lit === false) return null;
    const cx = (view.minX + view.maxX) / 2, cy = (view.minY + view.maxY) / 2, near = [];
    for(const n of scene.nodes) {
      if(!(n instanceof Light) || !n.visible || n.level <= 0) continue;
      const p = n.position, r = n.radius;
      if(p.x + r < view.minX || p.x - r > view.maxX || p.y + r < view.minY || p.y - r > view.maxY) continue;
      near.push([n, Math.hypot(p.x - cx, p.y - cy)]);
    }
    if(!near.length && scene.lit !== true) return null;
    near.sort((a, b) => a[1] - b[1]);
    const pos = this.#l2pos, col = this.#l2col, count = Math.min(near.length, Renderer.MAX_LIGHTS);
    for(let i = 0; i < count; i++) {
      const l = near[i][0], c = Num.color(l.color);
      pos[i * 4] = l.position.x; pos[i * 4 + 1] = l.position.y; pos[i * 4 + 2] = l.height; pos[i * 4 + 3] = l.radius;
      col[i * 3] = c[0] * l.level; col[i * 3 + 1] = c[1] * l.level; col[i * 3 + 2] = c[2] * l.level;
    }
    return { count, ambient: Num.color(scene.ambient).slice(0, 3), pos, col };
  }

  /** one scene through one camera into the bound target. v: { cam, w, h, ss, tw, th, flip (views), main } */
  #render2D(scene, boxes, v) {
    const view = v.cam.view(v.w, v.h), light = this.#lights2D(scene, view);
    const proj = v.flip ? Mat4.ortho(view.minX, view.maxX, view.maxY, view.minY) : Mat4.ortho(view.minX, view.maxX, view.minY, view.maxY);
    this.#pass(proj, scene.collect(view, false, n => !n.onlyIn), light);
    if(v.main) this.#reflect2D(scene, view, proj, v, light);
    this.#surfaces(scene, v, proj, v.cam, '2d', view);
    if(boxes) this.#pass(proj, scene.boxes(view, this.white));
  }

  /** 2d mirrors: what stands above each one's line, flipped under it and tinted (water, wet floors) */
  #reflect2D(scene, view, proj, v, light = null) {
    const gl = this.#gl;
    for(const m of scene.nodes) {
      if(!(m instanceof Mirror) || !m.visible) continue;
      const [w, h] = m.size, x0 = m.position.x - w / 2, y0 = m.position.y;
      if(x0 > view.maxX || x0 + w < view.minX || y0 - h > view.maxY || y0 < view.minY) continue;
      const t = m.tint, src = scene.collect({ minX: x0, maxX: x0 + w, minY: y0, maxY: y0 + h }, false, n => m.shows(n));
      const items = src.map(it => {
        const c = it.tint ?? Renderer.WHITE;
        return { ...it, y: 2 * y0 - it.y + it.h, v0: it.v1, v1: it.v0, angle: -(it.angle ?? 0), py: 1 - (it.py ?? 0.5), tint: [c[0] * t[0], c[1] * t[1], c[2] * t[2], c[3] * m.strength] };
      });
      const sx = v.tw / (view.maxX - view.minX), sy = v.th / (view.maxY - view.minY), left = Math.max(x0, view.minX), right = Math.min(x0 + w, view.maxX);
      const top = Math.min(y0, view.maxY), bottom = Math.max(y0 - h, view.minY);
      const py = v.flip ? (view.maxY - top) * sy : (bottom - view.minY) * sy;
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(Math.floor((left - view.minX) * sx), Math.floor(py), Math.ceil((right - left) * sx), Math.ceil((top - bottom) * sy));
      this.#pass(proj, items, light);
      gl.disable(gl.SCISSOR_TEST);
    }
  }

  /**
   * Surface hook: nodes with drawSurface(ctx) draw after the solid scene and before what blends, with copies of the
   * frame's color and depth to read (water, glass). ctx: gl, mode, scene, camera, w, h (target px), color, depth
   * (textures), viewProj, inverse, eye, time, sun, ambient, background, fog { color, near, far } | null, view (2d rect),
   * lamps (2.5d / 3d: the lights of this pass packed for a shader: count, place [x, y, z, radius], color [r, g, b] x level,
   * cone [x, y, z, cosine of the edge], soft [cosine]; spot: { index, map, matrix, near, bias, softness } | null).
   * The hook may change any GL state but the bound framebuffer; the renderer restores its own after.
   */
  #surfaces(scene, v, viewProj, cam, mode, view = null) {
    const list = scene.nodes.filter(n => n.visible && n.drawSurface && !n.onlyIn);
    if(!list.length) return;
    const gl = this.#gl, fbo = gl.getParameter(gl.FRAMEBUFFER_BINDING), g = this.#grab(fbo, v.tw, v.th), fog = scene.fog;
    const ctx = {
      gl, mode, scene, camera: cam, w: v.tw, h: v.th, flip: !!v.flip, color: g.tex, depth: g.depth, view,
      viewProj, inverse: Mat4.invert(viewProj), eye: mode === '2d' ? null : cam.eye, time: this.time, sun: scene.sun,
      ambient: Num.color(scene.ambient), background: Num.color(scene.background),
      fog: fog && mode !== '2d' ? { color: Num.color(fog.color ?? scene.background), near: fog.near ?? 0, far: fog.far ?? 1000 } : null
    };
    if(mode !== '2d') ctx.lamps = this.#lamps;
    for(const n of list) n.drawSurface(ctx);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, v.tw, v.th);
    gl.bindVertexArray(null);
    gl.colorMask(true, true, true, true);
    gl.disable(gl.STENCIL_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    if(mode === '2d') {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      return;
    }
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.#lit);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.#occ);
    this.#bindShadows();
    this.#tile(this.white);
  }
  //#endregion

  //#region [ 2.5d ]
  #draw(tex, vao, count) {
    const gl = this.#gl;
    if((tex.repeat || this.#tiled) && !this.#isDepth) this.#tile(tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex.gl);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    this.stats.draws++;
    this.stats.verts += count;
  }

  #drawBatches(batches) {
    const gl = this.#gl;
    for(const [tex, verts] of batches) {
      const n = verts.length;
      if(!n) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.#dyn);
      gl.bufferData(gl.ARRAY_BUFFER, verts instanceof Renderer.Floats ? verts.data.subarray(0, n) : new Float32Array(verts), gl.STREAM_DRAW);
      this.#draw(tex, this.#dynVao, n / VERT);
    }
  }

  /** a reused vertex list for this frame (handed back at the end of render) */
  #list() {
    const f = this.#floats.get();
    this.#lease.push(f);
    return f;
  }

  /**
   * push(tex, p0, p1, p2, p3, uv, n, tint) into per-texture lists of `map`; push.raw(tex, verts), push.reserve(tex, n).
   * With `copies`: push.copy(tex, mesh, matrix) lists one more copy of a mesh (or several, one matrix after the other; see
   * MeshNode.matrix), push.gpu = the renderer that uploads it, push.sees(box) = false when a world box is out of view
   */
  #pusher(map, copies = null) {
    const at = tex => { let f = map.get(tex); if(!f) map.set(tex, f = this.#list()); return f; };
    const push = (tex, p0, p1, p2, p3, uv, n, t) => pushQuad(at(tex), p0, p1, p2, p3, uv, n, t);
    push.raw = (tex, verts) => at(tex).raw(verts);
    push.reserve = (tex, n) => { const f = at(tex), d = f.reserve(n); return [d, f.length - n]; };
    if(!copies) return push;
    push.gpu = this;
    push.copy = (tex, mesh, matrix) => {
      let meshes = copies.get(tex);
      if(!meshes) copies.set(tex, meshes = new Map());
      let list = meshes.get(mesh);
      if(!list) meshes.set(mesh, list = this.#list());
      list.raw(matrix);
      list.data[list.length - COPY + 13] = push.fade;
    };
    push.fade = 1;
    push.sees = () => true;
    return push;
  }

  /** every copy of one mesh in one instanced draw (see COPY for the numbers each copy has) */
  #drawCopies(copies) {
    if(!copies.size) return;
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE0);
    for(const [tex, meshes] of copies) {
      if((tex.repeat || this.#tiled) && !this.#isDepth) this.#tile(tex);
      gl.bindTexture(gl.TEXTURE_2D, tex.gl);
      for(const [mesh, list] of meshes) {
        const count = list.length / COPY;
        gl.bindVertexArray(mesh.copyVao ??= this.#copyVao(mesh.buf));
        gl.bindBuffer(gl.ARRAY_BUFFER, this.#copyBuf);
        gl.bufferData(gl.ARRAY_BUFFER, list.data.subarray(0, list.length), gl.STREAM_DRAW);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.count, count);
        this.stats.draws++;
        this.stats.verts += mesh.count * count;
      }
    }
  }

  /** a mesh's vertices plus one row of #copyBuf per copy */
  #copyVao(buffer) {
    const gl = this.#gl, vao = this.#meshVao(buffer);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#copyBuf);
    for(let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(5 + i);
      gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, COPY * 4, i * 16);
      gl.vertexAttribDivisor(5 + i, 1);
    }
    return vao;
  }

  /** frustum planes [a, b, c, d] of a view-projection matrix (inside: a x + b y + c z + d >= 0) */
  static #planes(m) {
    const r = i => [m[i], m[4 + i], m[8 + i], m[12 + i]], [x, y, z, w] = [r(0), r(1), r(2), r(3)];
    return [x, y, z].flatMap(a => [w.map((v, i) => v + a[i]), w.map((v, i) => v - a[i])]);
  }

  /** false when the box { min, max } is wholly outside one of the planes */
  static #inside(planes, { min, max }) {
    if(!isFinite(min[0])) return false;
    for(const [a, b, c, d] of planes) if(a * (a > 0 ? max[0] : min[0]) + b * (b > 0 ? max[1] : min[1]) + c * (c > 0 ? max[2] : min[2]) + d < 0) return false;
    return true;
  }

  /** the camera's view-projection (views flip rows so their texture reads top-down) */
  #viewProj(cam, v) {
    const m = cam.matrix(v.w, v.h, v.ss);
    return v.flip ? Mat4.mul(Renderer.#FLIP, m) : m;
  }

  /** true when the node's box covers what it draws: no class below the one with the box brings its own emit */
  static #boxed(node) {
    if(Object.hasOwn(node, 'emit') || Object.hasOwn(node, 'emitFx')) return false;
    const proto = Object.getPrototypeOf(node);
    let known = Renderer.#boxedKinds.get(proto);
    if(known === undefined) {
      const owner = name => {
        let level = proto;
        while(level && !Object.hasOwn(level, name)) level = Object.getPrototypeOf(level);
        return level;
      };
      const box = owner('worldBox');
      const covers = drawer => !drawer || drawer === box || Object.prototype.isPrototypeOf.call(drawer, box);
      known = covers(owner('emit')) && covers(owner('emitFx'));
      Renderer.#boxedKinds.set(proto, known);
    }
    return known;
  }
  static #boxedKinds = new WeakMap();
  #box = { min: [0, 0, 0], max: [0, 0, 0] };

  /** the node's world box grown by its sway and by the offsets it is drawn with; null = unknown, always drawn */
  #boxOf(node, cam, offsets) {
    if(!node.cull || !Renderer.#boxed(node)) return null;
    const box = node.worldBox(cam, this.#box);
    if(!box) return null;
    for(const [x, y, z] of offsets) Renderer.#stretchBox(box, x, y, z);
    if(node.sway) Renderer.#growBox(box, this.#swayReach(node));
    return box;
  }

  static #stretchBox({ min, max }, x, y, z) {
    if(x < 0) min[0] += x; else max[0] += x;
    if(y < 0) min[1] += y; else max[1] += y;
    if(z < 0) min[2] += z; else max[2] += z;
  }
  static #growBox({ min, max }, by) {
    min[0] -= by;
    max[0] += by;
    min[2] -= by;
    max[2] += by;
  }

  #swayReach(node) {
    const amount = node.scene?.wind?.amount ?? 1.5;
    return Math.abs(amount * (typeof node.sway === 'number' ? node.sway : 1));
  }

  /** a static mesh's box; a copy when it has to grow, since extent is kept by the node */
  #staticBox(node) {
    if(!node.cull) return null;
    const { min, max } = node.extent;
    if(!node.sway) return node.extent;
    const box = { min: [...min], max: [...max] };
    Renderer.#growBox(box, this.#swayReach(node));
    return box;
  }

  /** how far flat sprites are pulled toward the eye (see #opaque) */
  #flatPull(cam, map) {
    const height = (map?.wallHeight ?? 16) + 1;
    if(cam.rig === 'first') return cam.toward(1);
    if(cam.projection === 'oblique') return cam.toward(height);
    return cam.toward(height / Math.max(0.5, Math.sin(Num.rad(cam.pitch))));
  }

  /** what one camera draws inside `planes` (null = everything): static meshes, sprite batches, flats, blob shadows, effects */
  #lists3D(scene, cam, keep, planes = null, v = this, flip = null) {
    const k = cam.stretch, bias = cam.toward(), oblique = cam.projection === 'oblique';
    const batches = new Map(), flats = new Map(), add = new Map(), alpha = new Map(), sway = new Map(), shadows = this.#list(), statics = [];
    const facing = new Map(), copies = new Map(), staticCopies = new Map(), pushStatic = this.#pusher(batches, staticCopies);
    const push = this.#pusher(batches, copies), pushAdd = this.#pusher(add), pushAlpha = this.#pusher(alpha);
    push.flat = this.#pusher(flats);                            // flat sprites: own pass, pulled over the wall in front
    push.sway = this.#pusher(sway);                             // sprites with `sway`: grass, banners (their top moves)
    push.facing = this.#pusher(facing);                         // billboard: 'camera' sprites
    push.facing.grid = { matrix: cam.matrix(v.w, v.h, v.ss), w: v.tw ?? Math.round(v.w * v.ss), h: v.th ?? Math.round(v.h * v.ss) };
    if(!scene.cull) planes = null;
    const specials = [];
    const unseen = this.#list(), farBlobs = this.#cast && scene.sun.farBlobs;
    const offsets = [bias], flatOffsets = [bias, this.#flatPull(cam, scene.maps?.[0])];
    const isOut = box => planes && box && !Renderer.#inside(planes, box);
    push.sees = box => !isOut(box);
    let lens = null;
    const drawEdges = node => {                                 // MeshNode.edges: after everything solid, over its faces
      if(!node.edges || !node.emitEdges) return;
      lens ??= this.#lens(cam, v, flip);
      node.emitEdges(pushAlpha, lens);
    };
    for(const n of scene.nodes) {
      if(!n.visible || !keep(n)) continue;
      if(n instanceof Tilemap) { this.#addMap(statics, n, oblique, n.cull ? isOut : () => false); continue; }
      if(n.paint > 0 || n.opacity < 1 || n.streak || n.fogged < 1) {   // drawn one by one, with their own paint and opacity
        const box = planes && !n.streak ? this.#boxOf(n, cam, offsets) : null;
        if(isOut(box)) this.stats.culled++;
        else {
          specials.push(this.#special(n, k, bias, cam, push.facing.grid));
          drawEdges(n);
        }
        if(!(n instanceof MeshNode && !n.dynamic)) n.emitFx?.(pushAdd, pushAlpha, cam);
        continue;
      }
      if(n instanceof MeshNode && !n.dynamic) {
        const place = n.sway ? null : n.copy(this);               // copies of one model: drawn together (see #drawCopies)
        const mesh = place ? null : n.mesh(this);                 // uploaded on the first frame, in view or not
        const box = this.#staticBox(n);
        if(isOut(box)) { this.stats.culled++; continue; }
        const shown = n.lod ? this.#shown(n, box, cam, v.h, v.ss, pushStatic) : n;
        if(shown !== n) {
          shown?.emit(shown instanceof SpriteNode ? push : pushStatic, k, shadows, bias, cam);
          pushStatic.fade = 1;
          continue;
        }
        if(place) pushStatic.copy(n.sheet.tex, place.mesh, place.matrix);
        else statics.push({ tex: n.sheet.tex, mesh, sway: n.sway ? n : null, box });
        pushStatic.fade = 1;
        drawEdges(n);
        n.emitFx?.(pushAdd, pushAlpha, cam);
        continue;
      }
      if(!n.emit && !n.emitFx) continue;
      const box = planes || n.lod ? this.#boxOf(n, cam, n.flat ? flatOffsets : offsets) : null;
      if(isOut(box)) { this.stats.culled++; continue; }
      const shown = n.lod ? this.#shown(n, box, cam, v.h, v.ss, push) : n;
      if(!shown) { push.fade = 1; continue; }
      const blobs = !this.#cast || (farBlobs && n instanceof SpriteNode && this.#isPastSun(n, scene.sun, cam)) ? shadows : unseen;
      shown.emit?.(push, k, blobs, bias, cam);                   // with real shadows: no blobs under the feet
      push.fade = 1;
      if(shown === n) drawEdges(n);
      n.emitFx?.(pushAdd, pushAlpha, cam);                       // effects nodes (particles, sparks): unlit, after everything solid
    }
    if(scene.nearFirst) Renderer.#sortNear(statics, cam.eye);
    return { statics, staticCopies, batches, copies, flats, shadows, add, alpha, sway, facing, scene, specials };
  }

  /** texture by texture, and the near meshes of each first, so they hide the far ones before those are shaded */
  static #sortNear(statics, eye) {
    const order = new Map();
    const gap = ({ min, max }) => Math.hypot(...eye.map((at, axis) => Math.max(min[axis] - at, at - max[axis], 0)));
    for(const item of statics) {
      if(!order.has(item.tex)) order.set(item.tex, order.size);
      item.away = item.box ? gap(item.box) : 0;
    }
    statics.sort((a, b) => order.get(a.tex) - order.get(b.tex) || a.away - b.away);
  }

  /** what MeshNode.emitEdges needs to know about a view; flip = the reflection it is seen through (mirrors, water) */
  #lens(cam, v, flip) {
    const turned = way => {
      if(!flip) return way;
      const from = Mat4.apply(flip, [0, 0, 0]);
      return Mat4.apply(flip, way).map((value, axis) => value - from[axis]);
    };
    const matrix = this.#viewProj(cam, v);
    const isPerspective = cam.projection === 'perspective';
    const eye = flip ? Mat4.apply(flip, cam.eye) : cam.eye;
    return {
      matrix: flip ? Mat4.mul(matrix, flip) : matrix,
      w: v.w,
      h: v.h,
      near: cam.near,
      eye: isPerspective ? eye : null,
      toward: turned(cam.toward(1)),
      right: turned(cam.right),
      up: turned(cam.up ?? [0, 1, 0])
    };
  }

  /** the draw lists of one node with paint, opacity or a streak */
  #special(node, k, bias, cam, grid) {
    const batches = new Map(), copies = new Map(), facing = new Map(), statics = [];
    const push = this.#pusher(batches, copies);
    push.facing = this.#pusher(facing);
    push.facing.grid = grid;
    if(node instanceof MeshNode && !node.dynamic) {
      const place = node.copy(this);
      if(place) push.copy(node.sheet.tex, place.mesh, place.matrix);
      else statics.push({ tex: node.sheet.tex, mesh: node.mesh(this) });
    } else node.emit?.(push, k, this.#list(), bias, cam);
    const { x, y, z } = node.position, eye = cam.eye;
    return { node, batches, copies, facing, statics, distance: Math.hypot(x - eye[0], y - eye[1], z - eye[2]) };
  }

  #drawSpecial(item) {
    for(const { tex, mesh } of item.statics) this.#draw(tex, mesh.vao, mesh.count);
    this.#drawCopies(item.copies);
    this.#drawBatches(item.batches);
    this.#drawFacing(item);
  }

  /** Node.paint and Node.fogged for the next draws; null = none, full fog */
  #paint(node) {
    const [r, g, b] = node ? Num.color(node.paintColor) : [0, 0, 0];
    this.#gl.uniform4f(this.#lit.u.uPaint, r, g, b, node?.paint ?? 0);
    this.#gl.uniform1f(this.#lit.u.uFogged, node?.fogged ?? 1);
  }

  /** see-through nodes, far to near: their depth first, so no inner side shows; before them their streaks */
  #ghosts(L) {
    const gl = this.#gl, u = this.#lit.u;
    const list = L.specials.filter(({ node }) => node.opacity < 1 || node.streak).sort((a, b) => b.distance - a.distance);
    if(!list.length) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1i(u.uUnlit, 0);
    gl.uniform1f(u.uAlphaCut, 0.5);
    for(const item of list) {
      const { node } = item;
      this.#paint(node);
      if(node.streak) this.#streak(item);
      if(node.opacity >= 1 || node.opacity <= 0) continue;
      gl.colorMask(false, false, false, false);
      this.#drawSpecial(item);
      gl.colorMask(true, true, true, true);
      gl.uniform1f(u.uOpacity, node.opacity);
      this.#drawSpecial(item);
      gl.uniform1f(u.uOpacity, 1);
    }
    this.#paint(null);
    gl.disable(gl.BLEND);
  }

  /** Node.streak: the node drawn again and again along the way it came, each time fainter; one layer a pixel per copy */
  #streak(item) {
    const gl = this.#gl, u = this.#lit.u, { by, samples = 10, opacity = 0.5 } = item.node.streak;
    if(gl.isEnabled(gl.STENCIL_TEST)) return;                    // inside a mirror the stencil is taken
    gl.enable(gl.STENCIL_TEST);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.depthMask(false);
    for(let i = samples; i >= 1; i--) {
      const part = i / samples;
      gl.stencilFunc(gl.NOTEQUAL, i, 0xFF);
      gl.uniform3f(u.uPull, -by[0] * part, -by[1] * part, -by[2] * part);
      gl.uniform1f(u.uOpacity, opacity * item.node.opacity * (1 - part) ** 1.5);
      this.#drawSpecial(item);
    }
    gl.uniform3f(u.uPull, 0, 0, 0);
    gl.uniform1f(u.uOpacity, 1);
    gl.depthMask(true);
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.disable(gl.STENCIL_TEST);
  }

  /** true when a sprite casts no real shadow: it stands outside the sun's area or past its limits */
  #isPastSun(sprite, sun, cam) {
    const { x, y, z } = sprite.feet3;
    if(!Renderer.#inside(this.#sunPlanes, { min: [x, y, z], max: [x, y, z] })) return true;
    return !this.#casts(sprite, sprite.worldBox(cam), sun, cam);
  }

  /** the node, or the stand-in its `lod` picks for its size on screen; null = hidden. `push` draws the one fading out */
  #shown(node, box, cam, h, ss, push = null) {
    const lod = node.lod, fade = node.scene?.lodFade ?? 0;
    const level = lod.pick(box ? this.#pixels(box, cam, h, ss) : Infinity, cam, this.time, fade);
    if(push) {
      const part = lod.fading(cam, this.time, fade);
      push.fade = part ? -part.amount : 1;
      if(part?.node?.emit && part.node !== node) part.node.emit(push, 1, [], [0, 0, 0], cam);
      else if(part?.node) this.#copyOf(node, push);
      push.fade = part ? part.amount : 1;
    }
    lod.drawn = this.frames;
    if(!level) return node;
    return level.hide ? null : level.node ?? node;
  }

  #copyOf(node, push) {
    const place = node instanceof MeshNode ? node.copy(this) : null;
    if(place) push.copy(node.sheet.tex, place.mesh, place.matrix);
    else if(node.emit && !(node instanceof MeshNode)) node.emit(push, 1, [], [0, 0, 0]);
  }

  #addMap(statics, map, oblique, isOut) {
    for(const mesh of map.meshes(this, oblique)) {
      if(isOut(mesh.box)) this.stats.culled++;
      else statics.push({ tex: map.sheet.tex, mesh, sway: null, box: mesh.box });
    }
  }

  /** wind for swaying sprites and meshes: scene.wind = { amount (world units, 1.5), speed (2) }; mode 0 turns it off */
  #wind(scene, mode, node = null) {
    const u = this.#lit.u, w = scene.wind ?? {}, amount = (w.amount ?? 1.5) * (typeof node?.sway === 'number' ? node.sway : 1);
    this.#gl.uniform4f(u.uSway, amount, w.speed ?? 2, this.time, mode);
    if(mode === 2) { const e = node.extent; this.#gl.uniform2f(u.uSwayY, e.min[1], e.max[1]); }
  }

  #litPlain = null;
  #litRich = null;                                  // made when a scene first needs it
  #hasRepeat = false;                               // a repeating texture was made

  /** the lit program for a pass: the longer one only for cone lights and repeating textures */
  #pickLit(scene) {
    const isRich = this.#hasRepeat || scene.nodes.some(node => node instanceof Light && node.cone > 0 && node.visible);
    if(isRich) this.#litRich ??= this.#program(Renderer.#LIT_VS, Renderer.#LIT_FS.replace('#define RICH 0', '#define RICH 1'));
    this.#lit = isRich ? this.#litRich : this.#litPlain;
    return this.#lit;
  }

  /** camera, fog, sun, lights and the shadow grid for the lit program */
  #setup3D(scene, cam, vp) {
    const gl = this.#gl, u = this.#lit.u;
    gl.uniformMatrix4fv(u.uViewProj, false, vp);
    gl.uniform1i(u.uSmooth, this.#texel);
    gl.uniform3fv(u.uAmbient, Num.color(scene.ambient).slice(0, 3));
    const fog = scene.fog;
    gl.uniform4fv(u.uFog, fog ? [...Num.color(fog.color ?? scene.background).slice(0, 3), 1] : [0, 0, 0, 0]);
    gl.uniform2f(u.uFogRange, fog?.near ?? 0, fog?.far ?? 1000);
    gl.uniform3fv(u.uEye, cam.eye);
    gl.uniform4f(u.uClip, 0, 0, 0, 1);
    gl.uniform4f(u.uReveal, 0, 0, 1, 0);
    gl.uniform4f(u.uFlat, 0, 0, 0, 0);
    gl.uniform4f(u.uPaint, 0, 0, 0, 0);
    gl.uniform1f(u.uOpacity, 1);
    gl.uniform1f(u.uFogged, 1);
    gl.uniform1i(u.uShadowMap, 2);
    gl.uniform1i(u.uSpotMap, 3);
    gl.uniform1i(u.uReliefMap, 4);
    this.#tile(this.white);
    const sun = scene.sun;
    if(sun) {
      const d = sun.dir ?? [-0.4, 1, 0.6], l = Math.hypot(...d) || 1;
      gl.uniform3fv(u.uSunDir, d.map(v => v / l));
      gl.uniform3fv(u.uSunColor, Num.color(sun.color ?? '#FFFFFF').slice(0, 3).map(c => c * (sun.intensity ?? 1)));
    } else gl.uniform3fv(u.uSunColor, [0, 0, 0]);
    gl.uniform1i(u.uTex, 0);
    gl.uniform1i(u.uOcc, 1);

    // lights nearest to what the camera looks at
    const lights = scene.nodes.filter(n => n instanceof Light && n.visible && n.level > 0)
      .sort((a, b) => a.position.dist(cam.at) - b.position.dist(cam.at)).slice(0, Renderer.MAX_LIGHTS);
    const lp = new Float32Array(Renderer.MAX_LIGHTS * 4), lc = new Float32Array(Renderer.MAX_LIGHTS * 3);
    const cones = new Float32Array(Renderer.MAX_LIGHTS * 4), softs = new Float32Array(Renderer.MAX_LIGHTS);
    lights.forEach((l, i) => {
      lp.set([l.position.x, l.position.y, l.position.z, l.radius], i * 4);
      lc.set(Num.color(l.color).slice(0, 3).map(c => c * l.level), i * 3);
      cones.set(l.cone > 0 ? [...l.way, Math.cos(Num.rad(l.cone / 2))] : [0, 0, 0, -2], i * 4);
      softs[i] = l.cone > 0 ? Math.cos(Num.rad(l.cone / 2 * (1 - Num.clamp(l.soft, 0.01, 1)))) : 0;
    });
    gl.uniform1i(u.uLightCount, lights.length);
    gl.uniform4fv(u.uLightPos, lp);
    gl.uniform3fv(u.uLightColor, lc);
    gl.uniform4fv(u.uLightCone, cones);
    gl.uniform1fv(u.uLightSoft, softs);
    this.#spot = lights.find(l => l.cone > 0 && l.shadows) ?? null;
    const index = this.#spot ? lights.indexOf(this.#spot) : -1;
    this.#lamps = { count: lights.length, place: lp, color: lc, cone: cones, soft: softs, index, spot: null };
    gl.uniform1i(u.uSpot, index);

    // shadows: the map's occupancy grid plus solid nodes stamped in (worked out once a frame, uploaded when it changed)
    const map = scene.maps?.[0] ?? null;
    gl.activeTexture(gl.TEXTURE1);
    if(map) {
      const seen = this.#occSeen;
      if(seen.frame !== this.frames || seen.map !== map) Object.assign(seen, { frame: this.frames, map, grid: map.occupancy() });
      const g = seen.grid;
      if(seen.version !== g.version || seen.uploaded !== map || seen.epoch !== this.epoch) {
        this.#uploadOcc(g.w, g.h, g.open);
        Object.assign(seen, { version: g.version, uploaded: map, epoch: this.epoch });
      } else gl.bindTexture(gl.TEXTURE_2D, this.#occ);
      gl.uniform4f(u.uGrid, g.ox, g.oz, g.cell, g.height);
      gl.uniform2i(u.uGridSize, g.w, g.h);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, this.#occ);
      gl.uniform2i(u.uGridSize, 0, 0);
    }
    return map;
  }

  /** solid pass: static meshes, pulled flats, sprites */
  #opaque(L, cam, map) {
    const gl = this.#gl, u = this.#lit.u;
    gl.uniform1i(u.uUnlit, 0);
    gl.uniform1f(u.uAlphaCut, 0.5);
    gl.uniform3f(u.uPull, 0, 0, 0);
    gl.uniform4f(u.uSway, 0, 0, 0, 0);
    for(const { tex, mesh, sway } of L.statics) {
      if(sway) this.#wind(L.scene, 2, sway);
      this.#draw(tex, mesh.vao, mesh.count);
      if(sway) gl.uniform4f(u.uSway, 0, 0, 0, 0);
    }
    this.#drawCopies(L.staticCopies);
    if(L.sway.size) {
      this.#wind(L.scene, 1);
      this.#drawBatches(L.sway);
      gl.uniform4f(u.uSway, 0, 0, 0, 0);
    }
    if(L.flats.size) {
      // a wall's top covers the floor row behind it in these views; pulling flats toward the eye by the wall's
      // height keeps keys, grates and stairs readable. No depth write, so upright sprites still stand over them.
      gl.depthMask(false);
      gl.uniform3fv(u.uPull, this.#flatPull(cam, map));
      this.#drawBatches(L.flats);
      gl.uniform3f(u.uPull, 0, 0, 0);
      gl.depthMask(true);
    }
    this.#drawCopies(L.copies);
    this.#drawBatches(L.batches);
    this.#drawFacing(L);
    for(const item of L.specials) {
      if(item.node.opacity < 1) continue;
      this.#paint(item.node);
      this.#drawSpecial(item);
      this.#paint(null);
    }
  }

  /** sprites turned fully to the camera (billboard: 'camera') */
  #drawFacing(L) {
    if(!L.facing.size) return;
    const gl = this.#gl, u = this.#lit.u;
    gl.uniform1f(u.uFacing, 1);
    this.#drawBatches(L.facing);
    gl.uniform1f(u.uFacing, 0);
  }

  /** blended pass: blob shadows, debug boxes, effects (alpha, then additive) */
  #transparent(L, boxes) {
    const gl = this.#gl, u = this.#lit.u;
    this.#ghosts(L);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1i(u.uUnlit, 1);
    gl.uniform1f(u.uAlphaCut, 0.004);
    this.#drawBatches(new Map([[this.blob, L.shadows], [this.white, boxes ?? []]]));
    this.#drawBatches(L.alpha);
    if(L.add.size) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      this.#drawBatches(L.add);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.depthMask(true);
  }

  /**
   * scene.reveal (2.5d / 3d): true or { node (default the player), radius (logical px, 28), mode: 'dither' | 'silhouette'
   * | 'both' (default 'dither'), color ('#8BE9FD'), alpha (0.6) }. Dither: walls and props between the eye and the node
   * are dithered away around it. Silhouette: the hidden parts of the node show through them as one flat color.
   */
  #reveal(scene, cam, vp, v) {
    const r = scene.reveal;
    if(!r) return null;
    const o = r === true ? {} : r, node = o.node ?? scene.player;
    if(!node?.visible) return null;
    const mode = o.mode ?? 'dither', f = node.feet3 ?? node.position, h = (node.h ?? 0) * (cam.stretch ?? 1) / 2;
    const pull = cam.toward((cam.bias ?? 0) + 6), p = Mat4.apply(vp, [f.x + pull[0], f.y + h + pull[1], f.z + pull[2]]);
    if(Math.abs(p[0]) > 1.5 || Math.abs(p[1]) > 1.5 || p[2] < -1 || p[2] > 1) return null;
    const ss = v.ss ?? 1, rgb = Num.color(o.color ?? '#8BE9FD');
    return {
      node, z: p[2] * 0.5 + 0.5, dither: mode !== 'silhouette', silhouette: mode !== 'dither',
      at: [(p[0] * 0.5 + 0.5) * v.tw, (p[1] * 0.5 + 0.5) * v.th, (o.radius ?? 28) * ss, Math.max(1, Math.round(ss))],
      color: [rgb[0], rgb[1], rgb[2], o.alpha ?? 0.6]
    };
  }

  /** the revealed node again where something hides it (depth greater), as a flat color */
  #silhouette(scene, cam, reveal) {
    const gl = this.#gl, u = this.#lit.u, L = this.#lists3D(scene, cam, n => n === reveal.node);
    gl.depthFunc(gl.GREATER);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(u.uAlphaCut, 0.5);
    gl.uniform4fv(u.uFlat, reveal.color);
    this.#drawCopies(L.copies);
    this.#drawBatches(L.batches);
    this.#drawFacing(L);
    this.#drawBatches(L.flats);
    gl.uniform4f(u.uFlat, 0, 0, 0, 0);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
  }

  /** one flat quad in the lit program (unlit, white texture): mirror glass and stencil masks */
  #glass(quad, tint) {
    const gl = this.#gl, verts = [];
    pushQuad(verts, ...quad, [0, 0, 1, 1], [0, 0, 0], tint);
    gl.uniform1i(this.#lit.u.uUnlit, 1);
    gl.uniform1f(this.#lit.u.uAlphaCut, 0);
    this.#drawBatches(new Map([[this.white, verts]]));
  }

  /**
   * Mirrors: the visible part of each glass goes into the stencil, depth there is pushed back, the room is drawn
   * again through the reflection-through-plane matrix (cut at the glass), then the glass tint goes over it.
   */
  #mirrors(scene, cam, vp, map, v) {
    const eye = cam.eye, gl = this.#gl, u = this.#lit.u;
    const near = m => Math.hypot(m.position.x - eye[0], m.position.y - eye[1], m.position.z - eye[2]);
    const planes = Renderer.#planes(vp);
    const list = scene.nodes.filter(n => n instanceof Mirror && n.visible && !n.onlyIn && n.faces(eye) && Renderer.#inside(planes, n.box()))
      .sort((a, b) => near(a) - near(b)).slice(0, Mirror.max);
    if(!list.length) return;
    gl.enable(gl.STENCIL_TEST);
    gl.stencilMask(0xFF);
    for(const m of list) {
      const quad = m.corners();
      gl.useProgram(this.#lit);
      gl.stencilFunc(gl.ALWAYS, 1, 0xFF);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.colorMask(false, false, false, false);
      gl.depthMask(false);
      this.#glass(quad, Renderer.WHITE);
      gl.stencilFunc(gl.EQUAL, 1, 0xFF);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      gl.depthFunc(gl.ALWAYS);
      gl.depthMask(true);
      gl.useProgram(this.#far);
      gl.bindVertexArray(this.#emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.colorMask(true, true, true, true);
      gl.depthFunc(gl.LEQUAL);

      const R = m.reflection(), rvp = Mat4.mul(vp, R);
      gl.useProgram(this.#lit);
      gl.uniformMatrix4fv(u.uViewProj, false, rvp);
      gl.uniform3fv(u.uEye, Mat4.apply(R, eye));
      gl.uniform4fv(u.uClip, m.plane());
      const RL = this.#lists3D(scene, cam, n => m.shows(n), Renderer.#planes(rvp), v, R);   // its own list: it shows what is behind the camera
      this.#opaque(RL, cam, map);
      this.#transparent(RL, null);

      gl.uniformMatrix4fv(u.uViewProj, false, vp);
      gl.uniform3fv(u.uEye, eye);
      gl.uniform4f(u.uClip, 0, 0, 0, 1);
      gl.depthFunc(gl.ALWAYS);
      this.#glass(quad, m.tint);                                  // also writes the glass depth for what draws after
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      gl.clear(gl.STENCIL_BUFFER_BIT);
    }
    gl.disable(gl.STENCIL_TEST);
  }

  /** the shadow map of this pass's cone light, and what the shaders need to read it */
  #castSpot(scene, cam) {
    const gl = this.#gl, u = this.#lit.u, light = this.#spot, view = Renderer.#spotView(light);
    const fbo = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    const map = this.#shadowMap('spot', light.shadowMap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    this.#castInto(map, this.#spotSeen, view, scene, cam);
    const { shadowNear: near, shadowBias: bias, shadowSoft: softness } = light;
    gl.uniformMatrix4fv(u.uSpotMat, false, view.mat);
    gl.uniform3f(u.uSpotSet, near, bias, softness);

    this.#lamps.spot = { index: this.#lamps.index, map: map.tex, matrix: view.mat, near, bias, softness };
  }

  /** one scene through one camera into the bound target. v: { cam, w, h, ss, tw, th, flip (views), main (mirrors) } */
  #render3D(scene, boxes, v) {
    const gl = this.#gl, p = this.#pickLit(scene), u = p.u, cam = v.cam, R = v.reflect ? Mat4.reflect(v.reflect) : null;
    const vp = R ? Mat4.mul(this.#viewProj(cam, v), R) : this.#viewProj(cam, v);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    const map = this.#setup3D(scene, cam, vp);
    if(R) {                                                      // a reflection view (water): the world flipped through a plane
      gl.uniform3fv(u.uEye, Mat4.apply(R, cam.eye));
      gl.uniform4fv(u.uClip, v.reflect);
    }
    // sun shadows: depth from the sun first, then the main pass compares against it
    const sun = scene.sun, cast = this.#cast = !!sun?.shadows;
    const main = scene.viewCamera, size = sun?.shadowSize ?? 260;
    // one shadow map a frame, around the main camera: views and reflections near it reuse it (one far away draws its own)
    const near = main?.at && cam.at && Math.hypot(cam.at.x - main.at.x, cam.at.z - main.at.z) < size * 0.5;
    const sc = near ? main : cam, light = cast ? this.#sunMatrix(sun, sc) : null;
    this.#sunPlanes = light && Renderer.#planes(light.mat);
    const L = this.#lists3D(scene, cam, n => !n.onlyIn && (!R || n.reflected), Renderer.#planes(vp), v, R);
    if(cast) {
      const fbo = gl.getParameter(gl.FRAMEBUFFER_BINDING);         // before #shadowMap binds its own
      const sm = this.#shadowMap('sun', sun.shadowMap ?? 2048), { mat: lightMat, range, dir } = light;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      this.#castInto(sm, this.#sunSeen, { mat: lightMat, dir, limits: sun }, scene, sc);
      gl.uniformMatrix4fv(u.uShadowMat, false, lightMat);
      gl.uniform1f(u.uShadowSoft, sun.shadowSoft ?? 1);
      gl.uniform1f(u.uShadowBias, (sun.shadowBias ?? 0.3) / range);
      gl.uniform1f(u.uShadowFade, (sun.shadowFade ?? 0) / (2 * size));
    }
    gl.uniform1i(u.uShadowOn, cast ? 1 : 0);
    if(this.#spot) this.#castSpot(scene, sc);
    this.#bindShadows();

    const reveal = v.main && !R ? this.#reveal(scene, cam, vp, v) : null;
    if(reveal?.dither) gl.uniform4fv(u.uReveal, reveal.at);
    gl.uniform1f(u.uRevealZ, reveal?.z ?? 0);
    this.#opaque(L, cam, map);
    gl.uniform4f(u.uReveal, 0, 0, 1, 0);
    if(reveal?.silhouette) this.#silhouette(scene, cam, reveal);
    if(v.main) this.#mirrors(scene, cam, vp, map, v);
    if(!R) this.#surfaces(scene, v, vp, cam, '3d');

    let box = null;
    if(boxes) {
      box = [];
      for(const it of scene.boxes(null, this.white)) {
        const y = 0.6, zN = -it.y, zS = -(it.y - it.h);
        pushQuad(box, [it.x, y, zN], [it.x + it.w, y, zN], [it.x + it.w, y, zS], [it.x, y, zS], [0, 0, 1, 1], [0, 1, 0], it.tint);
      }
    }
    this.#transparent(L, box);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
  }
  //#endregion

  #resize() {
    const { clientWidth, clientHeight } = this.canvas;
    const most = Math.sqrt(this.maxPixels / Math.max(1, clientWidth * clientHeight));
    const dpr = Math.min((devicePixelRatio || 1) / Math.max(1, this.pixelSize), most);
    if(this.pixelSize > 1 && !this.canvas.style.imageRendering) this.canvas.style.imageRendering = 'pixelated';
    const cw = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const ch = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if(this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width  = cw;
      this.canvas.height = ch;
    }
    if(this.fill) this.w = Math.max(1, Math.round(this.h * cw / ch));
  }

  /** where the game view sits on the canvas (letterboxed; whole multiples when pixelPerfect) */
  #fit() {
    const cw = this.canvas.width, ch = this.canvas.height;
    let s = Math.min(cw / this.w, ch / this.h);
    if(this.pixelPerfect && s >= 1) s = Math.floor(s);
    const vw = Math.round(this.w * s), vh = Math.round(this.h * s);
    return { x: Math.floor((cw - vw) / 2), y: Math.floor((ch - vh) / 2), w: vw, h: vh };
  }

  /** a View's camera into its back texture (every `every` frames), then that becomes the one sheets read */
  #renderView(scene, view, mode) {
    if(!view.enabled || (view.texture.gl && this.frames % view.every)) return;
    this.stats.views++;
    const m = view.match;                                         // a fraction of the main frame, same framing (water reflections)
    if(m) view.size = [this.w * this.ss * m, this.h * this.ss * m];
    const gl = this.#gl, [w, h] = view.size.map(n => Math.max(1, Math.round(n)));
    let pair = this.#views.get(view);
    if(pair && (pair.w !== w || pair.h !== h)) { [...pair.targets, pair.post].forEach(t => t && this.#freeTarget(t)); pair = null; }
    if(!pair) this.#views.set(view, pair = { w, h, i: 0, targets: [this.#renderTarget(w, h), this.#renderTarget(w, h)] });
    const t = pair.targets[pair.i], bg = Num.color(view.background ?? scene.background);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, w, h);
    gl.clearColor(bg[0], bg[1], bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const v = m ? { cam: view.camera, w: this.w, h: this.h, ss: this.ss * m, tw: w, th: h } : { cam: view.camera, w, h, ss: 1, tw: w, th: h };
    Object.assign(v, { flip: true, main: view.mirrors && !view.reflect, reflect: view.reflect });
    if(mode === '2d') this.#render2D(scene, false, v);
    else this.#render3D(scene, false, v);
    gl.disable(gl.BLEND);
    view.texture.gl = t.tex;
    pair.i = 1 - pair.i;
    // its camera's post effects, into a third target the screens read
    const fx = !view.reflect && view.camera.effects ? Effects.resolve(view.camera.effects) : null;
    if(fx) {
      pair.post ??= this.#renderTarget(w, h);
      this.#postFx(fx, t.tex, t.depth, w, h, { fbo: pair.post.fbo, rect: [0, 0, w, h], logical: m ? [this.w, this.h] : [w, h], mode, camera: view.camera });
      view.texture.gl = pair.post.tex;
    }
  }

  /** Draws the scene stack into the render target, then post-processes it onto the canvas (see Effects). */
  render(scenes, { bright = 1, boxes = false, mode = '2d', dt = 0 } = {}) {
    const gl = this.#gl, t0 = performance.now(), st = this.stats;
    st.draws = st.verts = st.passes = st.views = st.culled = 0;
    if(this.lost || gl.isContextLost()) return;      // nothing draws until 'restore'
    this.#resize();
    this.time += dt;
    const fit = this.screenRect = this.#fit();
    if(this.auto) this.ss = fit.h / this.h;
    const tw = Math.max(1, Math.round(this.w * this.ss)), th = Math.max(1, Math.round(this.h * this.ss));
    this.#targets(tw, th);
    for(const scene of scenes) for(const view of scene.views) this.#renderView(scene, view, mode);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#ms?.fbo ?? this.#fbo);
    gl.viewport(0, 0, tw, th);
    const bg = Num.color(scenes[0]?.background ?? '#000000');
    gl.clearColor(bg[0], bg[1], bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

    const screen = { minX: 0, maxX: this.w, minY: -this.h, maxY: 0 };
    const screenProj = Mat4.ortho(0, this.w, -this.h, 0);
    for(const scene of scenes) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const v = { cam: scene.viewCamera, w: this.w, h: this.h, ss: this.ss, tw, th, main: true };
      if(mode === '2d') this.#render2D(scene, boxes, v);
      else this.#render3D(scene, boxes, v);
      gl.enable(gl.BLEND);
      this.#pass(screenProj, scene.collect(screen, true));
    }

    gl.disable(gl.BLEND);
    if(this.#ms) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.#ms.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.#fbo);
      gl.blitFramebuffer(0, 0, tw, th, 0, 0, tw, th, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }

    // effects: the top scene's view camera, else that scene's, else the engine's
    const top = scenes.at(-1), cam = top?.viewCamera ?? null, fx = Effects.resolve(cam?.effects ?? top?.effects ?? this.effects);
    this.frames++;
    if((fx.passes?.length || fx.dof || fx.ssao) && this.#ms) {   // passes that read depth: resolve it too
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.#ms.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.#fbo);
      gl.blitFramebuffer(0, 0, tw, th, 0, 0, tw, th, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    }
    this.#postFx(fx, this.#target, this.#depth, tw, th, {
      rect: [fit.x, fit.y, fit.w, fit.h], logical: [this.w, this.h], bright: bright * (top?.dim ?? 1), dt, mode, camera: cam
    });
    for(const f of this.#lease) this.#floats.put(f);
    this.#lease.length = 0;
    st.ms = performance.now() - t0;                  // CPU time spent issuing the frame (not GPU time)
  }

  /** true when the present shader would leave every pixel as it is (dither alone does nothing: it needs steps or a palette) */
  #isPlain(fx) {
    const added = ['bloom', 'tiltShift', 'dof', 'ssao', 'lut', 'lens', 'chroma', 'pixelate', 'vignette', 'scanlines', 'grain', 'posterize'];
    const scaled = ['exposure', 'contrast', 'saturation'];
    const isWhite = Num.color(fx.tint ?? '#FFFFFF').slice(0, 3).every(part => part === 1);
    return isWhite && !fx.palette?.length && !added.some(name => fx[name]) && scaled.every(name => (fx[name] ?? 1) === 1);
  }

  /**
   * post effects from `src` into `fbo` (null = the canvas, cleared first): custom passes, bloom, then grading and the
   * rest in the present shader, drawn into rect. Used by the main frame and by views with camera effects.
   */
  #postFx(fx, src, depth, tw, th, { fbo = null, rect, logical, bright = 1, dt = 0, mode = '2d', camera = null }) {
    const gl = this.#gl, bloom = fx.bloom;
    // custom post passes (plugins, e.g. reshade.js): pass.draw(ctx) -> the texture the next step reads
    if(fx.passes?.length) {
      const ctx = { gl, depth, w: tw, h: th, time: this.time, dt, frame: this.frames, mode, camera };
      for(const pass of fx.passes) src = pass.draw({ ...ctx, color: src }) ?? src;
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }
    if(bloom) {
      const b = this.#bloomBufs(), [b0, b1] = b.bufs;
      this.#fullscreen(this.#bright, src, b0.fbo, b.w, b.h, u => gl.uniform1f(u.uThreshold, bloom.threshold ?? 0.6));
      for(let i = 0; i < (bloom.passes ?? 2); i++) {
        this.#fullscreen(this.#blur, b0.tex, b1.fbo, b.w, b.h, u => gl.uniform2f(u.uDir, (bloom.radius ?? 1) / b.w, 0));
        this.#fullscreen(this.#blur, b1.tex, b0.fbo, b.w, b.h, u => gl.uniform2f(u.uDir, 0, (bloom.radius ?? 1) / b.h));
      }
    }

    // depth-aware steps need a 3d camera; tilt-shift works in every mode
    const opt = v => v === true ? {} : v || null, cam3 = mode !== '2d' && camera?.near !== undefined ? camera : null;
    const tilt = opt(fx.tiltShift), dof = cam3 && opt(fx.dof), ssao = cam3 && opt(fx.ssao);
    const near = cam3?.near ?? 1, far = cam3?.far ?? 1000, ortho = cam3 && cam3.projection !== 'perspective' ? 1 : 0;
    let blurTex = null, aoTex = null;
    if(tilt || dof) {                                // a blurred copy the present pass mixes in where it's out of focus
      const b = this.#postBufs('blur', tw, th), [b0, b1] = b.bufs, r = fx.blurRadius ?? 1.5;
      let from = src;
      for(let i = 0; i < (fx.blurPasses ?? 2); i++) {
        this.#fullscreen(this.#blur, from, b0.fbo, b.w, b.h, u => gl.uniform2f(u.uDir, r / b.w, 0));
        this.#fullscreen(this.#blur, b0.tex, b1.fbo, b.w, b.h, u => gl.uniform2f(u.uDir, 0, r / b.h));
        from = b1.tex;
      }
      blurTex = b1.tex;
    }
    if(ssao) {
      const a = this.#postBufs('ao', tw, th), [a0, a1] = a.bufs;
      this.#fullscreen(this.#ao, depth, a0.fbo, a.w, a.h, u => {
        gl.uniform3f(u.uDepthParams, near, far, ortho);
        gl.uniform2f(u.uTexel, 1 / tw, 1 / th);
        gl.uniform3f(u.uAoSet, (ssao.radius ?? 10) * (tw / logical[0]), ssao.bias ?? 0.5, ssao.range ?? 24);
      });
      this.#fullscreen(this.#blur, a0.tex, a1.fbo, a.w, a.h, u => gl.uniform2f(u.uDir, 1 / a.w, 0));
      this.#fullscreen(this.#blur, a1.tex, a0.fbo, a.w, a.h, u => gl.uniform2f(u.uDir, 0, 1 / a.h));
      aoTex = a0.tex;
    }
    const lut = fx.lut ? this.#lutTex(fx.lut) : null;

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    if(!fbo) {
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    if(this.#isPlain(fx)) {
      this.#fullscreen(this.#copy, src, fbo, 0, 0, u => {
        gl.viewport(...rect);
        gl.uniform1f(u.uBright, bright);
      });
      this.#letGo();
      return;
    }
    // every sampler of the present pass gets a valid 2d texture (never the shadow map's compare texture)
    const units = [bloom ? this.#bloom.bufs[0].tex : this.white.gl, blurTex ?? this.white.gl, (dof || ssao) ? depth : this.white.gl,
                   aoTex ?? this.white.gl, lut?.gl ?? this.white.gl];
    units.forEach((t, i) => { gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    const pal = (fx.palette ?? []).slice(0, 16).map(c => Num.color(c).slice(0, 3));
    this.#fullscreen(this.#present, src, fbo, 0, 0, u => {
      gl.viewport(...rect);
      gl.uniform1i(u.uBloomTex, 1);
      gl.uniform1i(u.uBlurTex, 2);
      gl.uniform1i(u.uDepthTex, 3);
      gl.uniform1i(u.uAoTex, 4);
      gl.uniform1i(u.uLutTex, 5);
      gl.uniform4f(u.uTilt, tilt?.focus ?? 0.5, tilt?.width ?? 0.15, tilt?.soft ?? 0.25, tilt ? 1 : 0);
      gl.uniform4f(u.uDof, dof?.focus ?? (cam3?.rig === 'first' ? 80 : cam3?.distance ?? 400), dof?.range ?? 150, dof?.blur ?? 1, dof ? 1 : 0);
      gl.uniform3f(u.uDepthParams, near, far, ortho);
      gl.uniform1f(u.uAo, ssao ? ssao.strength ?? 0.8 : 0);
      gl.uniform2f(u.uLut, fx.lutSize ?? lut?.size ?? 16, lut ? fx.lutMix ?? 1 : 0);
      gl.uniform1f(u.uBright, bright);
      gl.uniform2f(u.uSize, tw, th);
      gl.uniform2f(u.uLogical, ...logical);
      gl.uniform1f(u.uTime, this.time);
      gl.uniform1f(u.uLens, fx.lens ?? 0);
      gl.uniform1f(u.uChroma, fx.chroma ?? 0);
      gl.uniform1f(u.uPixelate, fx.pixelate ?? 0);
      gl.uniform1f(u.uExposure, fx.exposure ?? 1);
      gl.uniform1f(u.uContrast, fx.contrast ?? 1);
      gl.uniform1f(u.uSaturation, fx.saturation ?? 1);
      gl.uniform3fv(u.uTint, Num.color(fx.tint ?? '#FFFFFF').slice(0, 3));
      gl.uniform1f(u.uBloom, bloom ? bloom.strength ?? 0.8 : 0);
      gl.uniform1f(u.uVignette, fx.vignette ?? 0);
      gl.uniform1f(u.uScanlines, fx.scanlines ?? 0);
      gl.uniform1f(u.uGrain, fx.grain ?? 0);
      gl.uniform1f(u.uPosterize, fx.posterize ?? 0);
      gl.uniform1f(u.uDither, fx.dither ? 1 : 0);
      gl.uniform1i(u.uPalCount, pal.length);
      if(pal.length) gl.uniform3fv(u.uPal, pal.flat());
    });
    this.#letGo();
  }

  /** after the last step: no texture stays bound that the next frame draws into */
  #letGo() {
    const gl = this.#gl;
    for(let i = 1; i <= 5; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(null);
  }
}

/** growable Float32Array that draw lists reuse frame after frame (no per-frame arrays or copies) */
Renderer.Floats = class Floats {
  data = new Float32Array(VERT * 96);
  length = 0;

  /** makes room for n more floats and counts them; returns the (maybe new) data array to write at length - n */
  reserve(n) {
    const need = this.length + n;
    if(need > this.data.length) {
      let cap = this.data.length * 2;
      while(cap < need) cap *= 2;
      const d = new Float32Array(cap);
      d.set(this.data.subarray(0, this.length));
      this.data = d;
    }
    this.length = need;
    return this.data;
  }

  /** appends a plain or typed vertex list */
  raw(verts) {
    const d = this.reserve(verts.length);
    d.set(verts, this.length - verts.length);
  }

  clear() { this.length = 0; }

  static vert(d, o, p, u, w, n, t, r0, r1, r2, r3) {
    d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = u; d[o + 4] = w;
    d[o + 5] = n[0]; d[o + 6] = n[1]; d[o + 7] = n[2];
    d[o + 8] = t[0]; d[o + 9] = t[1]; d[o + 10] = t[2]; d[o + 11] = t[3];
    d[o + 12] = r0; d[o + 13] = r1; d[o + 14] = r2; d[o + 15] = r3;
    return o + 16;
  }
};

/**
 * Post effects, set on the engine (engine.effects), per scene (scene.effects wins) or per camera (camera.effects wins
 * while that camera is the main view, see Scene.watch; a View's camera effects apply to its picture):
 * a preset name, or { preset, lens, chroma, pixelate, exposure, contrast, saturation, tint,
 * bloom: { strength, threshold, radius, passes } | true, vignette, scanlines, grain, posterize, dither, palette: ['#hex', ...],
 * tiltShift: { focus (screen y, 0 bottom .. 1 top), width, soft } | true, dof: { focus (distance from the eye; default the
 * camera distance), range, blur } | true (2.5d / 3d), blurRadius, blurPasses, ssao: { radius (px), strength, bias, range } |
 * true (2.5d / 3d), lut: sheet name | image | canvas (a size x size strip, see Effects.lut), lutMix, lutSize,
 * passes: [{ draw(ctx) -> texture }] } (custom passes before bloom / grading: ctx = { gl, color, depth, w, h, time, dt, frame, mode, camera }).
 */
class Effects {
  static presets = {
    none     : {},
    crt      : { lens: 0.12, scanlines: 0.35, chroma: 0.0025, vignette: 0.45, bloom: { strength: 0.5, threshold: 0.55 }, contrast: 1.1 },
    cinematic: { vignette: 0.5, contrast: 1.1, saturation: 0.92, tint: '#FFF4E6', bloom: { strength: 0.35, threshold: 0.8 }, grain: 0.03 },
    dreamy   : { bloom: { strength: 0.7, threshold: 0.6, radius: 1.6 }, saturation: 0.85, contrast: 0.95, vignette: 0.25, lens: -0.04 },
    noir     : { saturation: 0, contrast: 1.35, vignette: 0.6, grain: 0.09 },
    vhs      : { chroma: 0.006, scanlines: 0.2, grain: 0.07, saturation: 1.25, lens: 0.04, vignette: 0.3 },
    retro    : { posterize: 6, dither: true, pixelate: 2 },
    gameboy  : { palette: ['#0F380F', '#306230', '#8BAC0F', '#9BBC0F'], dither: true },
    dracula  : { palette: ['#282A36', '#44475A', '#6272A4', '#8BE9FD', '#50FA7B', '#FFB86C', '#FF79C6', '#BD93F9', '#FF5555', '#F1FA8C', '#F8F8F2'], dither: true },
    miniature: { tiltShift: { focus: 0.45, width: 0.12, soft: 0.3 }, saturation: 1.2, contrast: 1.05, vignette: 0.2 }
  };

  /**
   * a LUT strip (size x size slices side by side, blue across slices) from a color function
   * fn([r, g, b]) -> [r, g, b] (0..1): fx.lut = Effects.lut(([r, g, b]) => [r * 1.1, g, b * 0.9])
   */
  static lut(fn, size = 16) {
    const cv = document.createElement('canvas'), n = size;
    cv.width = n * n;
    cv.height = n;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(n * n, n);
    for(let b = 0; b < n; b++) {
      for(let g = 0; g < n; g++) {
        for(let r = 0; r < n; r++) {
          const [R, G, B] = fn([r / (n - 1), g / (n - 1), b / (n - 1)]), i = (g * n * n + b * n + r) * 4;
          img.data[i] = Num.clamp(R, 0, 1) * 255; img.data[i + 1] = Num.clamp(G, 0, 1) * 255; img.data[i + 2] = Num.clamp(B, 0, 1) * 255; img.data[i + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }

  /** preset name / object -> flat settings (bloom: true becomes the default bloom) */
  static resolve(fx) {
    if(!fx) return {};
    if(typeof fx === 'string') fx = { preset: fx };
    const out = { ...(fx.preset ? Effects.presets[fx.preset] : {}), ...fx };
    if(out.bloom === true) out.bloom = {};
    if(!out.bloom || out.bloom.strength === 0) out.bloom = null;
    return out;
  }
}
//#endregion

//#region [ Sprites ]
/** A loaded sprite sheet: texture, frame size, clips. Frames count left to right, top to bottom. */
class Sheet {
  constructor(name, def, tex, img) {
    this.name   = name;
    this.tex    = tex;
    this.img    = img ?? null;                       // source image / canvas (skins, outlines, context restore)
    const [fw, fh] = def.frame ?? (img ? [img.width, img.height] : [16, 16]);
    this.fw     = fw;
    this.fh     = fh;
    this.cols   = Math.max(1, Math.floor(tex.w / fw));
    this.pivot  = def.pivot ?? [0.5, 0];
    this.box    = def.box ?? null;
    this.feet   = def.feet ?? (this.box ? this.box[1] + this.box[3] : fh);   // 2.5d: row standing on the ground
    this.flat   = !!def.flat;                        // 2.5d: lies on the ground instead of standing
    this.block  = def.block ?? null;                 // 2.5d: a box (doors in wall gaps): { height, top: frame | [frame per frame, null = none] }
    this.shadow = !!def.shadow;                      // 2.5d: blob shadow under the feet
    this.evenPixels = !!def.evenPixels;              // billboard 'camera': whole size steps (see SpriteNode.evenPixels)
    this.clips  = {};
    for(const [n, c] of Object.entries(def.clips ?? {})) this.clips[n] = Sheet.clip(c);
    this.first  = Object.keys(this.clips)[0] ?? null;
  }

  /** 3 | [0, 1, 5] | '2-5' | '4-0' | '0-2,7' -> frame list */
  static frames(f) {
    if(typeof f === 'number') return [f];
    if(Array.isArray(f)) return f;
    return f.split(',').flatMap(part => {
      const [a, b] = part.split('-').map(Number);
      if(b === undefined) return [a];
      const out = [], s = a <= b ? 1 : -1;
      for(let i = a; i !== b + s; i += s) out.push(i);
      return out;
    });
  }

  /** clip def: frames shorthand, or { frames, fps = 1, loop = !next, next, events: { frame: 'name' } } */
  static clip(def) {
    if(Array.isArray(def) || typeof def !== 'object') def = { frames: def };
    return {
      frames: Sheet.frames(def.frames),
      fps   : def.fps ?? 1,
      loop  : def.loop ?? !def.next,
      next  : def.next ?? null,
      events: def.events ?? {}
    };
  }

  /** @param {number} inset texels shaved off each edge (stops seams between map tiles) */
  uv(frame, flip = false, inset = 0) {
    const sx = (frame % this.cols) * this.fw, sy = Math.floor(frame / this.cols) * this.fh;
    const tw = this.tex.w, th = this.tex.h;
    let u0 = (sx + inset) / tw, u1 = (sx + this.fw - inset) / tw;
    if(flip) [u0, u1] = [u1, u0];
    return [u0, (sy + inset) / th, u1, (sy + this.fh - inset) / th];
  }
}

/** Returned by play(): `done` resolves when a non-looping clip ends. */
class Action {
  #resolve;
  constructor(name, speed) {
    this.name  = name;
    this.speed = speed;
    this.done  = new Promise(r => this.#resolve = r);
  }
  finish() { this.onDone?.(this); this.#resolve(this); }
}
//#endregion

//#region [ Nodes ]
class Behavior {
  obj = null;
  enabled = true;
  get scene() { return this.obj.scene; }
  onAttach() {}
  onUpdate(dt) {}
  onDetach() {}
}

/**
 * What a node shows instead of itself while it is small on screen (see Node.lod). Switching back waits until it is 10%
 * larger than the limit, so it never flickers at it.
 */
class Lod {
  static MARGIN = 1.1;
  /** frame it was last drawn in (the renderer sets it) */
  drawn = -1;
  #views = new WeakMap();                           // camera -> { at: level index (-1 = the node), from, since }
  #now = null;

  /** levels: { below (px), node | sprite (+ frame, clip) | hide, every }; fixed: the stand-ins stay where they are */
  constructor(node, levels, { fixed = false } = {}) {
    if(levels instanceof Lod) ({ levels, fixed } = levels);
    this.node = node;
    this.fixed = fixed;
    this.levels = [...levels].sort((a, b) => b.below - a.below).map(level => Lod.#ready(level));
  }

  static #ready(level) {
    if(!level.sprite || level.node) return level;
    const { frame, clip } = level;
    return { ...level, node: new SpriteNode(Beyond.sheet(level.sprite), { frame, clip, billboard: true }) };
  }

  /** the level for that size (null = the node itself), remembered per camera */
  pick(px, camera, time = 0, fade = 0) {
    const first = !this.#views.has(camera);
    if(first) this.#views.set(camera, { at: -1, from: null, since: -Infinity });
    const view = this.#views.get(camera);
    let at = -1;
    this.levels.forEach((level, i) => {
      const limit = i <= view.at ? level.below * Lod.MARGIN : level.below;
      if(px < limit) at = i;
    });
    if(at !== view.at) {
      const isFading = fade > 0 && !first;
      Object.assign(view, { from: isFading ? view.at : null, at, since: time });
    }
    this.#now = this.levels[at] ?? null;
    if(this.#now?.node && !this.fixed) this.#stand(this.#now);
    return this.#now;
  }

  /** while a switch fades: { node: the one going out, amount: 0..1 }, else null */
  fading(camera, time, fade) {
    const view = this.#views.get(camera);
    if(!view || view.from === null) return null;
    const amount = (time - view.since) / fade;
    if(!(amount < 1)) { view.from = null; return null; }
    const level = this.levels[view.from];
    if(level?.node && !this.fixed) this.#stand(level);
    return { node: level ? (level.hide ? null : level.node ?? this.node) : this.node, amount: Math.max(amount, 0.001) };
  }

  #stand({ node: standIn, scale = 1 }) {
    const { node } = this, { x, y, z } = node.position;
    standIn.position.set(x, y, z);
    standIn.drawnBody = node.drawnBody;
    if(standIn instanceof SpriteNode) return;
    standIn.rotY = node.rotY ?? 0;
    standIn.scale = (node.scale ?? 1) * scale;
    standIn.tiltX = node.tiltX ?? 0;
    standIn.tiltZ = node.tiltZ ?? 0;
  }

  /** the level on screen now; null = the node itself */
  get now() { return this.#now; }

  /** animates the stand-in on screen */
  update(dt) {
    const standIn = this.#now?.node;
    standIn?.update(dt);
    standIn?.animate?.(dt);
  }

  dispose() { for(const { node } of this.levels) node?.dispose(); }
}

class Node {
  position = new Vec3();
  visible = true;
  screen = false;
  data = {};
  scene = null;
  order = 0;
  onlyIn = null;                                    // 'mirror' or a mirror's name: drawn only in reflections (the mirror trick)
  #tags = new Set();
  #behaviors = [];
  #pending = [];
  #hooks = [];
  #disposed = false;

  /** 2.5d / 3d: false draws it every frame, even when its worldBox is out of view */
  cull = true;
  /** 2.5d / 3d: false = it casts no shadow */
  castShadow = true;
  /** 2.5d / 3d: false = mirrors and the water's reflection leave it out (dust, rain, the lamp you carry) */
  reflected = true;
  /** 2.5d / 3d: how much of scene.fog lies over it, 0 (none: a sky, a far beacon) to 1 */
  fogged = 1;
  /** its own time: 0 freezes it, 0.5 is half speed (see Scene.freeze) */
  timeScale = 1;
  /** 0 (clear) to 1 (solid) */
  opacity = 1;
  /** 0..1: how much of paintColor covers it, in light and shadow alike (hit flashes: a black shape turns white too) */
  paint = 0;
  paintColor = '#FFFFFF';
  /** 2.5d / 3d: { by: [x, y, z], samples: 10, opacity: 0.5 } smears it back along `by`, the way it just moved; null = off */
  streak = null;
  #lod = null;
  #drawnBody = null;

  /**
   * How it is drawn, apart from where it stands: { lean, nod, turn, squash, shift, pivot } moves the picture only, so
   * bounds, collisions and picks stay as they are. Sprites and dynamic meshes; null = off. Set it with a plain object.
   */
  get drawnBody() { return this.#drawnBody; }
  set drawnBody(look) {
    const isReady = !look || look instanceof Node.DrawnBody;
    this.#drawnBody = isReady ? look ?? null : Object.assign(new Node.DrawnBody(), look);
  }

  /** the values of Node.drawnBody; they change freely while the game runs */
  static DrawnBody = class DrawnBody {
    /** degrees, tips it sideways around the pivot, the same way as a sprite's angle and a mesh's tiltZ */
    lean = 0;
    /** degrees, tips a mesh forward or back like tiltX (sprites don't use it) */
    nod = 0;
    /** degrees around the upright axis; sprites get narrower and show mirrored from behind, like a card */
    turn = 0;
    /** size factors [x, y, z] from the pivot */
    squash = [1, 1, 1];
    /** moves the picture, in world units [x, y, z] */
    shift = [0, 0, 0];
    /** the point that stays in place, from the node's position, along the node's own axes */
    pivot = [0, 0, 0];

    /** a separate one with the same values */
    copy() {
      const { lean, nod, turn, squash, shift, pivot } = this;
      return Object.assign(new DrawnBody(), { lean, nod, turn, squash: [...squash], shift: [...shift], pivot: [...pivot] });
    }

    /** a point of a sprite: along its width and height, from the node */
    #point(across, along) {
      const [pivotX, pivotY] = this.pivot;
      const x = (across - pivotX) * this.squash[0] * Math.cos(Num.rad(this.turn));
      const y = (along - pivotY) * this.squash[1];
      const cos = Math.cos(Num.rad(this.lean));
      const sin = Math.sin(Num.rad(this.lean));
      return [pivotX + x * cos - y * sin, pivotY + x * sin + y * cos];
    }

    /** 2d: the item of a sprite that stands at x, y; null when it is too thin to see */
    item(item, x, y) {
      const [pivotX, pivotY] = this.pivot;
      const [shiftX, shiftY] = this.shift;
      const wide = this.squash[0] * Math.cos(Num.rad(this.turn));
      const high = Math.abs(this.squash[1]);
      const w = item.w * Math.abs(wide);
      const h = item.h * high;
      if(w < 1e-6 || h < 1e-6) return null;
      const isBehind = wide < 0;
      const nearEdge = item.x - x - pivotX + (isBehind ? item.w : 0);
      const left = nearEdge * wide;
      const top = (item.y - y - pivotY) * high;
      const cos = Math.cos(item.angle);
      const sin = Math.sin(item.angle);
      const turnedX = x + pivotX * cos - pivotY * sin + shiftX;
      const turnedY = y + pivotX * sin + pivotY * cos + shiftY;
      const { u0, u1 } = item;
      const sides = isBehind ? { u0: u1, u1: u0 } : { u0, u1 };
      const angle = item.angle + Num.rad(this.lean);
      return { ...item, ...sides, x: turnedX + left, y: turnedY + top, w, h, angle, px: -left / w, py: top / h };
    }

    /** 2.5d / 3d: corners of a sprite's quad, moved in the plane of its width (right) and height (up); k = height factor */
    corners(corners, origin, right, up, k = 1) {
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      return corners.map(corner => {
        const gap = corner.map((value, axis) => value - origin[axis]);
        const [across, along] = this.#point(dot(gap, right), dot(gap, up) / k);
        return origin.map((value, axis) => value + right[axis] * across + up[axis] * along * k + this.shift[axis]);
      });
    }

    /** how far from the node a picture of this reach can get */
    reach(size) {
      const most = Math.max(...this.squash.map(Math.abs), 1);
      const pivot = Math.hypot(...this.pivot);
      return (size + pivot) * most + pivot + Math.hypot(...this.shift);
    }
  };

  /**
   * 2.5d / 3d: cheaper stand-ins for when it is small on screen: [{ below, node | sprite | hide, every }, ...].
   * `below`: its longest side on screen, in px. The builders' `lod` option also takes `model` names and 'auto'.
   */
  get lod() { return this.#lod; }
  set lod(levels) {
    this.#lod?.dispose();
    this.#lod = levels ? new Lod(this, levels) : null;
  }

  /**
   * 2.5d / 3d: the world box { min, max } around all it draws, written into `out`; null = unknown, so it always draws.
   * A class that draws more than its parent (its own emit) needs its own worldBox to be skipped out of view.
   */
  worldBox(cam, out) { return null; }

  /** true when this node lives on the xz ground (2.5d / 3d world, not pinned to the screen) */
  get is3d() { return !this.screen && !!this.scene && this.scene.engine?.mode !== '2d'; }

  /** ground-plane coordinates: x right, y north (2d: position.y, 2.5d: -position.z) */
  get gx() { return this.position.x; }
  get gy() { return this.is3d ? -this.position.z : this.position.y; }

  /** at(x, y, z) or at([x, y, z]) (a map spot, a node's position list) */
  at(x, y, z = this.position.z) {
    if(Array.isArray(x)) [x, y, z = this.position.z] = x;
    this.position.set(x, y, z);
    return this;
  }
  tag(...tags) { for(const t of tags) this.#tags.add(t); return this; }
  has(tag) { return this.#tags.has(tag); }
  /** a copy of the node's tags (inspectors, saves) */
  get tags() { return [...this.#tags]; }

  /** Attaches a behavior; opts are assigned onto it before onAttach (which waits until the node is in a scene). */
  use(Cls, opts = {}) {
    const b = new Cls();
    b.obj = this;
    Object.assign(b, opts);
    this.#behaviors.push(b);
    if(this.scene) b.onAttach();
    else this.#pending.push(b);
    return this;
  }

  /** the scene calls this when the node joins it: behaviors used before that attach now */
  attached() { for(const b of this.#pending.splice(0)) b.onAttach(); }
  behavior(Cls) { return this.#behaviors.find(b => b instanceof Cls) ?? null; }
  behaviors(Cls = Behavior) { return this.#behaviors.filter(b => b instanceof Cls); }

  set onUpdate(fn) { this.#hooks.push(fn); }

  update(dt) {
    for(const b of this.#behaviors) if(b.enabled) b.onUpdate(dt);
    for(const h of this.#hooks) h(dt, this);
    this.#lod?.update(dt);
  }

  /**
   * frees what the node holds: behaviors' onDetach, then free() (GPU buffers, DOM). The scene calls it for every
   * node when it goes away (go / pop); destroy() calls it too. Runs once. Plugins override free(), not this.
   */
  dispose() {
    if(this.#disposed) return;
    this.#disposed = true;
    for(const b of this.#behaviors) b.onDetach();
    this.#lod?.dispose();
    this.free();
  }

  /** subclasses release GPU / DOM resources here (the renderer is this.scene?.engine?.renderer) */
  free() {}

  destroy() {
    this.dispose();
    this.scene?.remove(this);
  }

  bounds() { return null; }
  draw(view, screen, push) {}
}

class SpriteNode extends Node {
  flipX = false;
  tint = [1, 1, 1, 1];
  solid = false;
  #clip = null;
  #name = null;
  #index = 0;
  #time = 0;
  #action = null;
  #ended = false;
  #frame = 0;
  #box = null;

  /**
   * 2.5d / 3d: position is the feet point in the world and the sprite turns to the camera. true = it turns left and
   * right and stays upright, so a camera looking down sees it at an angle; 'camera' = it also tilts, and always shows
   * at its drawn shape (sprites with `sway` stay upright)
   */
  billboard = false;
  /** billboard width factor: negative mirrors it; tween it through 0 for a paper card turn */
  scaleX = 1;
  /** 2d: degrees counter-clockwise around the pivot */
  angle = 0;
  /** 2d: size factor around the pivot */
  scale = 1;
  /** height factor from the pivot (billboards: from the feet); with scaleX it squashes and stretches */
  scaleY = 1;
  /** 2d: true lets scaleX set the drawn width around the pivot (negative mirrors); off by default */
  scaleX2d = false;
  /** 2d: true draws it unlit in a lit scene, at its own colors (lamps, glowing animals); off by default */
  glow = false;
  /** 2d: 'add' adds its colors to what is under it (light shafts, sparks); default 'alpha' */
  blend = 'alpha';
  /** billboard drop shadow height (world y of the ground under it); null = no shadow */
  shadowY = null;
  /** 2.5d / 3d upright sprites: true sways the top in scene.wind (grass, banners); MeshNode takes a number (x amount) */
  sway = false;
  /**
   * billboard 'camera': true keeps every pixel of the art the same size on screen (3, 2, 1, 1/2, 1/3... screen pixels),
   * so it never looks uneven far away; its size then changes in steps. Off by default
   */
  evenPixels = false;

  /**
   * @param {{screen?: boolean, frame?: number, clip?: string, billboard?: boolean | 'camera', evenPixels?: boolean}} opts
   * screen: pinned to the view
   */
  constructor(sheet, { screen = false, frame = 0, clip, billboard = false, evenPixels } = {}) {
    super();
    this.billboard = billboard;
    this.evenPixels = evenPixels ?? sheet.evenPixels;
    this.sheet  = sheet;
    this.screen = screen;
    this.#box   = sheet.box;
    this.pivot  = new Vec2(...sheet.pivot);
    this.feet   = sheet.feet;
    this.flat   = sheet.flat;
    this.block  = sheet.block;
    this.shadow = sheet.shadow;
    this.#frame = frame;
    const first = clip ?? (frame ? null : sheet.first);
    if(first) this.play(first);
  }

  /** a still copy of it as it looks now, outside the scene (afterimages) */
  twin() {
    const { x, y, z } = this.position;
    const copy = new SpriteNode(this.sheet, { frame: this.frame, billboard: this.billboard });
    const { flipX, tint, scaleX, scaleY, angle, scale, scaleX2d, glow, blend, paint, paintColor, opacity, pivot } = this;
    copy.frame = this.frame;
    copy.at(x, y, z);
    return Object.assign(copy, {
      flipX, tint: [...tint], scaleX, scaleY, angle, scale, scaleX2d, glow, blend, paint, paintColor, opacity, pivot,
      drawnBody: this.drawnBody?.copy()
    });
  }

  get w() { return this.sheet.fw; }
  get h() { return this.sheet.fh; }
  get clip() { return this.#name; }

  /** setting a box also moves the 2.5d feet row to its bottom */
  get box() { return this.#box; }
  set box(b) {
    this.#box = b;
    if(b) this.feet = b[1] + b[3];
  }
  get frame() { return this.#clip ? this.#clip.frames[this.#index] : this.#frame; }
  set frame(f) { this.#clip = null; this.#name = null; this.#frame = f; }

  /** Plays a clip; the same name again is ignored unless restart is set. */
  play(name, { restart = false, speed = 1 } = {}) {
    if(name === this.#name && !restart) return this.#action;
    const clip = this.sheet.clips[name];
    if(!clip) { console.warn(`beyond: sprite '${this.sheet.name}' has no clip '${name}'`); return null; }
    this.#name   = name;
    this.#clip   = clip;
    this.#index  = 0;
    this.#time   = 0;
    this.#ended  = false;
    this.#action = new Action(name, speed);
    return this.#action;
  }

  animate(dt) {
    const c = this.#clip;
    if(!c || this.#ended) return;
    this.#time += dt * this.#action.speed;
    const span = 1 / c.fps;
    while(this.#time >= span) {
      this.#time -= span;
      if(this.#index < c.frames.length - 1) {
        this.#index++;
        const ev = c.events[c.frames[this.#index]];
        if(ev) this.onAnim?.(ev, this);
      } else if(c.loop) this.#index = 0;
      else {
        const action = this.#action;
        this.#time = 0;
        if(c.next) this.play(c.next);
        else this.#ended = true;                     // holds the last frame; finish() fires once
        action.finish();
        return;
      }
    }
  }

  /** the frame laid flat on the ground plane: left / top edges in ground coordinates */
  get left() { return this.gx - (this.billboard ? 0.5 : this.pivot.x) * this.w; }
  get top() { return this.gy + (this.billboard ? 0.5 : 1 - this.pivot.y) * this.h; }
  get center() { return new Vec2(this.left + this.w / 2, this.top - this.h / 2); }

  /** 2.5d world point where the sprite stands (middle of its feet row) */
  get feet3() { return this.billboard ? new Vec3(this.position.x, this.position.y, this.position.z) : new Vec3(this.left + this.w / 2, this.position.y, -(this.top - this.feet)); }

  /** box is [x, y, w, h] in texels from the frame's top-left, y down (as drawn in the image); no box = the whole frame */
  bounds(dx = 0, dy = 0) {
    const [bx, by, bw, bh] = this.box ?? [0, 0, this.w, this.h];
    const l = this.left + bx + dx, t = this.top - by + dy;
    return { minX: l, maxX: l + bw, minY: t - bh, maxY: t };
  }

  overlaps(other) {
    const a = this.bounds(), b = other.bounds();
    return !!(a && b) && Box.overlap(a, b);
  }

  /** Moves on the ground plane per axis (dy = north); an axis is cancelled when it would hit a solid (unless it starts inside one). */
  move(dx, dy) {
    const hit = { x: false, y: false }, s = this.scene, stuck = s?.blocked(this, this.bounds());     // already inside a solid: free to get out
    if(dx) {
      if(!stuck && s?.blocked(this, this.bounds(dx, 0))) hit.x = true;
      else this.position.x += dx;
    }
    if(dy) {
      if(!stuck && s?.blocked(this, this.bounds(0, dy))) hit.y = true;
      else if(this.is3d) this.position.z -= dy;
      else this.position.y += dy;
    }
    return hit;
  }

  /** 2D input onto the mode's ground plane: xy in 2d, xz in 2.5d / 3d. */
  walk(v, dist) { return this.move(v.x * dist, v.y * dist); }

  draw(view, screen, push) {
    if(!this.visible || this.screen !== screen) return;
    const sx = this.scaleX2d ? this.scaleX : 1;
    const mirrored = sx < 0;
    const { drawnBody } = this;
    const whole = this.scale === 1 && Math.abs(sx) === 1 && this.scaleY === 1 && !drawnBody;
    const k = this.scale, w = this.w * k * Math.abs(sx), h = this.h * k * this.scaleY;
    const px = mirrored ? 1 - this.pivot.x : this.pivot.x, py = 1 - this.pivot.y;
    const l = this.gx - px * w, t = this.gy + py * h, r = Renderer.snap && whole && !this.angle ? Math.round : v => v;
    const x = r(l), y = r(t), m = this.angle ? Math.hypot(w, h) : 0;
    const far = drawnBody ? drawnBody.reach(Math.hypot(w, h)) : m;
    if(x - far > view.maxX || x + w + far < view.minX || y + far < view.minY || y - h - far > view.maxY) return;
    const [u0, v0, u1, v1] = this.sheet.uv(this.frame, this.flipX !== mirrored);
    const [red, green, blue, alpha] = this.tint;
    const tint = this.opacity < 1 ? [red, green, blue, alpha * this.opacity] : this.tint;
    const look = { tint, glow: this.glow, blend: this.blend };
    if(this.paint > 0) look.paint = [...Num.color(this.paintColor).slice(0, 3), this.paint];
    const item = { tex: this.sheet.tex, x, y, w, h, u0, v0, u1, v1, z: this.position.z, order: this.order, angle: Num.rad(this.angle), px, py, ...look };
    const shown = drawnBody ? drawnBody.item(item, this.gx, this.gy) : item;
    if(shown) push(shown);
  }

  worldBox(cam, out = { min: [0, 0, 0], max: [0, 0, 0] }) {
    const { min, max } = out;
    const { x, y, z } = this.position;
    const grown = this.billboard === 'camera' && this.evenPixels ? 1.5 : 1;       // the most a size step adds
    const height = this.h * grown * Math.max(cam?.stretch ?? 1, 1) * Math.max(this.scaleY, 1);
    if(this.billboard) {
      const lean = this.billboard === 'camera' ? this.h * grown : 0;
      const reach = this.w * grown * Math.max(Math.abs(this.scaleX) / 2, 0.35) + lean;
      min[0] = x - reach;
      max[0] = x + reach;
      min[1] = Math.min(y, y - lean, this.shadowY ?? y);
      max[1] = Math.max(y + height, (this.shadowY ?? y) + 1);
      min[2] = z - reach;
      max[2] = z + reach;
      return this.#withDrawnBody(out, cam);
    }
    const left = this.left;
    const top = this.top;
    min[0] = left;
    max[0] = left + this.w;
    min[1] = this.shadow ? Math.min(y, 0) : y;                    // its round shadow lies on the ground, however high it is
    max[1] = Math.max(y + Math.max(height, this.block?.height ?? 0), 1);
    min[2] = -Math.max(top, top - this.feet + 3);
    max[2] = -Math.min(top - this.h, top - this.feet - 2);
    return this.#withDrawnBody(out, cam);
  }

  /** the box grown by all its drawn body can cover */
  #withDrawnBody(box, cam) {
    if(!this.drawnBody) return box;
    const high = this.h * Math.max(cam?.stretch ?? 1, 1) * Math.max(this.scaleY, 1);
    const reach = this.drawnBody.reach(Math.hypot(this.w * Math.max(Math.abs(this.scaleX), 1), high));
    const { x, y, z } = this.position;
    [x, y, z].forEach((middle, axis) => {
      box.min[axis] = Math.min(box.min[axis], middle - reach);
      box.max[axis] = Math.max(box.max[axis], middle + reach);
    });
    return box;
  }

  /** `push` that takes the corners through the drawn body first; right and up: the plane of the picture */
  #throughBody(push, [bx, by, bz], right, up, k) {
    const { drawnBody } = this;
    if(!drawnBody) return push;
    const { x, y, z } = this.position;
    const origin = [x + bx, y + by, z + bz];
    return (tex, p0, p1, p2, p3, ...rest) => push(tex, ...drawnBody.corners([p0, p1, p2, p3], origin, right, up, k), ...rest);
  }

  /** billboard: 'camera': the feet stay, the top leans along the camera's up vector; the normal leads from it to the upright top */
  #emitFacing(push, corner, up, uprightHeight, uv) {
    const feet = this.position.y;
    const even = this.evenPixels && push.grid ? this.#evenStep(push.grid, corner(-1, feet), corner(1, feet), up) : null;
    const size = even?.size ?? 1;
    const bottomLeft = even?.left ?? corner(-1, feet);
    const bottomRight = even?.right ?? corner(1, feet);
    const [ux, uy, uz] = up.map(v => v * this.h * size * this.scaleY);
    const lean = ([x, y, z]) => [x + ux, y + uy, z + uz];
    const toUpright = [-ux, uprightHeight * size - uy, -uz];
    push(this.sheet.tex, lean(bottomLeft), lean(bottomRight), bottomRight, bottomLeft, uv, toUpright, this.tint);
  }

  /**
   * evenPixels: the size factor that makes one texel a whole number of screen pixels (or 1/2, 1/3... of one), and the
   * bottom corners at that size, moved onto the pixel grid. null when the sprite is behind the camera or has no width
   */
  #evenStep({ matrix, w, h }, left, right, up) {
    const onScreen = ([x, y, z]) => {
      const depth = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
      const [px, py] = Mat4.apply(matrix, [x, y, z]);
      return { x: (px + 1) * w / 2, y: (py + 1) * h / 2, depth };
    };
    const middle = left.map((v, i) => (v + right[i]) / 2);
    const start = onScreen(middle);
    const above = onScreen(middle.map((v, i) => v + up[i]));
    const texel = Math.hypot(above.x - start.x, above.y - start.y);        // screen pixels one texel covers
    const width = right.map((v, i) => v - left[i]);
    const reach = Math.hypot(...width);
    if(start.depth <= 0 || !texel || !reach) return null;

    const isSmall = texel < 1;
    const parts = isSmall ? Math.round(1 / texel) : 1;                     // texels that share a pixel
    const step = isSmall ? 1 / parts : Math.round(texel);
    const size = step / texel;
    // with an even number of texels per pixel its middle falls between two of them: half a texel aside, it never does
    const aside = parts % 2 === 0 ? step / 2 : 0;
    const cornerX = start.x - reach * step / 2;
    const moveX = (Math.round(cornerX) + aside - cornerX) / texel;
    const moveY = (Math.round(start.y) + aside - start.y) / texel;
    const side = Math.sign(this.scaleX);
    const at = half => middle.map((v, i) => v + width[i] * size * half + width[i] / reach * side * moveX + up[i] * moveY);
    return { size, left: at(-0.5), right: at(0.5) };
  }

  /** 2.5d: upright quad at the feet row (height stretched by k), or flat on the ground */
  emit(push, k, shadows, [bx, by, bz] = [0, 0, 0], cam = null) {
    if(!this.visible || this.screen) return;
    const uv = this.sheet.uv(this.frame, this.flipX), tex = this.sheet.tex;
    if(this.billboard && cam) {
      const [rx, , rz] = cam.right, hw = this.w / 2 * this.scaleX, p = this.position, H = this.h * k * this.scaleY;
      const q = (s, y) => [p.x + rx * hw * s + bx, y + by, p.z + rz * hw * s + bz];
      const side = [rx, 0, rz], shift = [bx, by, bz];
      if(this.billboard === 'camera' && cam.up && push.facing && !this.sway) this.#emitFacing(this.#throughBody(push.facing, shift, side, cam.up, 1), q, cam.up, H, uv);
      else this.#throughBody(this.sway && push.sway ? push.sway : push, shift, side, [0, 1, 0], k)(tex, q(-1, p.y + H), q(1, p.y + H), q(1, p.y), q(-1, p.y), uv, [0, 0, 0], this.tint);
      if(this.shadowY !== null) {
        const rw = this.w * 0.35, y = this.shadowY + 0.1, rd = this.w * 0.2;
        pushQuad(shadows, [p.x - rw, y, p.z - rd], [p.x + rw, y, p.z - rd], [p.x + rw, y, p.z + rd], [p.x - rw, y, p.z + rd], [0, 0, 1, 1]);
      }
      return;
    }
    const L = this.left, R = L + this.w, T = this.top, base = this.position.y;
    if(this.block) {
      // a box on the ground footprint: the frame on its four sides (transparent frames vanish), `top` on its lid
      const y0 = base, y1 = base + (this.block.height ?? this.h), zN = -T, zS = -(T - this.h), t = this.tint, b = this.block;
      const side = (p0, p1, n) => push(tex, [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], [p1[0], y0, p1[1]], [p0[0], y0, p0[1]], uv, n, t);
      side([L, zS], [R, zS], [0, 0, 1]);
      side([R, zN], [L, zN], [0, 0, -1]);
      side([L, zN], [L, zS], [-1, 0, 0]);
      side([R, zS], [R, zN], [1, 0, 0]);
      const top = Array.isArray(b.top) ? b.top[this.frame] : b.top;
      if(top !== null) push(tex, [L, y1, zN], [R, y1, zN], [R, y1, zS], [L, y1, zS], top === undefined ? uv : this.sheet.uv(top), [0, 1, 0], t);
      return;
    }
    if(this.flat) {
      const y = base + 0.2, zN = -T, zS = -(T - this.h);
      this.#throughBody(push.flat ?? push, [0, 0, 0], [1, 0, 0], [0, 0, -1], 1)(tex, [L, y, zN], [R, y, zN], [R, y, zS], [L, y, zS], uv, [0, 1, 0], this.tint);
      return;
    }
    const z = -(T - this.feet), H = this.h * k;
    const q = (x, y) => [x + bx, y + by, z + bz];
    this.#throughBody(this.sway && push.sway ? push.sway : push, [bx, by, bz], [1, 0, 0], [0, 1, 0], k)(tex, q(L, base + H), q(R, base + H), q(R, base), q(L, base), uv, [0, 0, 0], this.tint);
    if(this.shadow) {
      const cx = L + this.w / 2, rw = this.w * 0.4, y = 0.15;
      pushQuad(shadows, [cx - rw, y, z - 3], [cx + rw, y, z - 3], [cx + rw, y, z + 2], [cx - rw, y, z + 2], [0, 0, 1, 1]);
    }
  }
}

/** Scene.backdrop: a repeating parallax layer (2d) */
class Backdrop extends Node {
  factor = 0.5;
  factorY = 1;                                      // repeat 'x' layers keep their world height (1) unless set lower
  y = 0;
  repeat = 'x';
  frame = 0;
  z = -100;
  tint = [1, 1, 1, 1];

  constructor(sheet, opts) { super(); this.sheet = sheet; Object.assign(this, opts); }

  draw(view, screen, push) {
    if(!this.visible || screen) return;
    const s = this.sheet, w = s.fw, h = s.fh, k = this.factor, ky = this.repeat === 'xy' ? k : this.factorY, [u0, v0, u1, v1] = s.uv(this.frame);
    const ox = view.minX * (1 - k), oy = view.minY * (1 - ky);
    const x0 = Math.floor((view.minX - ox) / w) * w + ox;
    const ys = [];                                                  // tops of the rows to draw
    if(this.repeat === 'xy') for(let y = Math.floor((view.minY - oy) / h) * h + oy; y < view.maxY + h; y += h) ys.push(y + h);
    else ys.push(this.y + h + oy);
    for(const top of ys) for(let x = x0; x < view.maxX; x += w) {
      push({ tex: s.tex, x: Renderer.snap ? Math.round(x) : x, y: Renderer.snap ? Math.round(top) : top, w, h, u0, v0, u1, v1, tint: this.tint, z: this.z, order: this.order });
    }
  }
}

/**
 * A light that shines all around, or with `cone` along `dir` (2.5d / 3d: flashlights, headlights, street lamps). `level`
 * is the current output after flicker; tween `intensity` to fade it.
 */
class Light extends Node {
  color = '#FFFFFF';
  intensity = 1;
  radius = 96;
  flicker = 0;
  level = 1;
  height = 32;                                       // 2d: height over the picture plane (normal-mapped sprites read the angle)
  /** 2.5d / 3d: degrees from side to side of a cone of light; 0 = it shines all around */
  cone = 0;
  /** the way a cone points: [x, y, z] of any length */
  dir = [0, -1, 0];
  /** 0..1: how much of the cone fades toward its edge */
  soft = 0.35;
  /** a cone casts shadows of everything in it, anywhere (one light at a time: the nearest that asks for it) */
  shadows = false;
  /** pixels of its shadow map along one side */
  shadowMap = 1024;
  /** world units a shadow starts behind its caster (more: no stripes on lit faces; less: no gap at the feet) */
  shadowBias = 1.2;
  /** blur of the shadow's edge, in pixels of the map */
  shadowSoft = 1;
  /** nothing nearer to the light than this casts a shadow (the hand that holds the lamp) */
  shadowNear = 4;
  #target = null;
  #follow = null;
  #height = 0;
  #t = Math.random() * 100;

  /** sticks to a node's feet (or position), `height` above it; height may be [dx, dy, dz] */
  follow(node, height = 12) {
    this.#follow = node;
    this.#height = height;
    return this;
  }

  /** keeps a cone pointed at a node or a place [x, y, z]; null = `dir` counts again */
  aim(target) {
    this.#target = target;
    return this;
  }

  /** the way a cone points now, length 1 */
  get way() {
    const { x, y, z } = this.position, target = this.#target;
    const at = Array.isArray(target) ? target : target && [target.position.x, target.position.y, target.position.z];
    const way = at ? [at[0] - x, at[1] - y, at[2] - z] : this.dir;
    const length = Math.hypot(...way);
    return length ? way.map(part => part / length) : [0, -1, 0];
  }

  /** set (duration 0) or tween light props: color, intensity, radius, flicker, cone, soft */
  to(props, duration = 0) {
    if(!duration) { Object.assign(this, props); return this; }
    const { color, ...rest } = props;
    if(color) this.color = color;
    this.scene?.tween(this, rest, { duration });
    return this;
  }

  update(dt) {
    super.update(dt);
    this.#t += dt;
    if(this.#follow) {
      const n = this.#follow, f = n.is3d ? n.feet3 ?? n.position : n.position;
      const off = [].concat(this.#height);                         // height, [dx, dy] (2d) or [dx, dy, dz]
      const [dx, dy, dz] = off.length === 3 ? off : off.length === 2 ? [off[0], off[1], 0] : [0, off[0], 0];
      this.position.set(f.x + dx, f.y + dy, f.z + dz);
    }
    const n = Math.sin(this.#t * 7.3) * 0.5 + Math.sin(this.#t * 13.1 + 1.7) * 0.3 + Math.sin(this.#t * 23.7) * 0.2;
    this.level = this.intensity * (1 - this.flicker * (0.5 + 0.5 * n));
  }
}

/**
 * Tilemap built from an image: each pixel is one tile.
 * def: { src, sheet, legend: [x, y, w, h], blank, split, z = 1, solid, tiles: { frame: { solid, box, tag } }, walls }
 * - legend: a block of the image whose pixel (x, y) stands for the sheet cell (x, y); it is
 *           not part of the map, and each layer starts at its first row with tiles
 * - split : a full row of this color starts the next layer (z + 1 per row)
 * - walls (2.5d): { height (one tile), faces: [frames that are wall fronts], face, side }
 *   built as 3/4 art: tops lift one row south onto their footprint, fronts stand on their row's
 *   south edge; face / side texture the fronts and sides the art doesn't draw (perspective only)
 */
class Tilemap extends Node {
  static OCC = 4;                                      // shadow grid cells per tile side

  static parse(def, sheet, img) {
    const W = img.width, H = img.height;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0);
    const px = cx.getImageData(0, 0, W, H).data;         // throws on a tainted image
    const hex = (x, y) => {
      const i = (y * W + x) * 4;
      return '#' + [px[i], px[i + 1], px[i + 2]].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
    };
    const blank = (def.blank ?? '#FFFFFF').toUpperCase();
    const split = def.split?.toUpperCase();
    const [lx, ly, lw, lh] = def.legend;
    const palette = {};
    for(let y = 0; y < lh; y++) {
      for(let x = 0; x < lw; x++) {
        const c = hex(lx + x, ly + y);
        if(c !== blank && !(c in palette)) palette[c] = x + y * sheet.cols;
      }
    }

    const tiles = [], unknown = new Set();
    let z = def.z ?? 1, top = null;
    for(let y = 0; y < H; y++) {
      if(split) {
        let full = true;
        for(let x = 0; x < W && full; x++) full = hex(x, y) === split;
        if(full) { z++; top = null; continue; }
      }
      for(let x = 0; x < W; x++) {
        if(x >= lx && x < lx + lw && y >= ly && y < ly + lh) continue;   // the legend is not map
        const c = hex(x, y);
        if(c === blank) continue;
        const frame = palette[c];
        if(frame === undefined) { unknown.add(c); continue; }
        top ??= y;
        tiles.push({ frame, col: x, row: y - top, z });
      }
    }
    if(unknown.size) console.warn(`beyond: map '${def.src}' has colors outside the legend:`, [...unknown]);
    return tiles;
  }

  #grid = new Map();
  #chunks = new Map();                                 // 'cx,cy' -> { mesh: { [oblique]: mesh | null }, box }
  #epoch = -1;
  #dirty = null;                                       // chunk keys to rebuild, or 'all'
  #keys = null;
  #low = null;
  #occ = null;

  constructor({ def, sheet, tiles }) {
    super();
    this.def = def;
    this.sheet = sheet;
    this.tw = sheet.fw;
    this.th = sheet.fh;
    this.cols = 0;
    this.rows = 0;
    this.marks = {};
    for(const t of tiles) if(t.spot) (this.marks[t.spot] ??= []).push([t.col, t.row]);
    this.zones = tiles.filter(t => t.trigger);
    // cells without a frame are kept when they block or carry a tag: invisible walls, collision shapes from importers
    this.tiles = tiles.filter(t => t.frame !== undefined || t.solid || t.tag).map(t => {
      const p = def.tiles?.[t.frame] ?? {}, hidden = t.frame === undefined;
      const tile = {
        ...t,
        solid : t.solid ?? p.solid ?? (hidden ? false : def.solid) ?? false,
        box   : t.box ?? p.box ?? [0, 0, this.tw, this.th],
        tag   : t.tag ?? p.tag ?? null,
        uv    : hidden ? null : sheet.uv(t.frame),
        hidden
      };
      this.cols = Math.max(this.cols, t.col + 1);
      this.rows = Math.max(this.rows, t.row + 1);
      const key = t.col + ',' + t.row;
      if(!this.#grid.has(key)) this.#grid.set(key, []);
      this.#grid.get(key).push(tile);
      return tile;
    });
  }

  /** map space (x right, y down, world units from the map's top-left) -> world position */
  world(x, y) {
    return this.is3d ? [this.position.x + x, this.position.y, this.position.z + y]
                     : [this.position.x + x, this.position.y - y];
  }

  /** world positions (bottom middle of the cell, where a sprite stands) of a text map's marks */
  spots(name) { return (this.marks[name] ?? []).map(([c, r]) => this.world((c + 0.5) * this.tw, (r + 1) * this.th)); }
  spot(name) { return this.spots(name)[0]; }

  /** grid games: the cell under a world point, a cell's spot (where a sprite stands), solid cells */
  cell(x, y) {
    const gy = this.is3d ? -y : y;                     // 2.5d: pass the world z as y
    return [Math.floor((x - this.gx) / this.tw), Math.floor((this.gy - gy) / this.th)];
  }
  place(c, r) { return this.world((c + 0.5) * this.tw, (r + 1) * this.th); }
  solid(c, r) { return (this.#grid.get(c + ',' + r) ?? []).some(t => t.solid); }

  /** ground-plane rect the map covers (Camera2D.bounds) */
  get area() { return { minX: this.gx, maxX: this.gx + this.cols * this.tw, minY: this.gy - this.rows * this.th, maxY: this.gy }; }

  /**
   * Text map: rows of characters, key: { char: frame | { frame, solid, tag, box, spot, trigger } | [layers] }.
   * A `spot` marks the cell for spots(name) (with or without a tile); a `trigger` makes a zone there
   * (see Scene.tilemap); unknown chars are blank.
   */
  static rows(def) {
    const tiles = [], key = def.key ?? {}, rows = def.rows;
    rows.forEach((line, row) => [...line].forEach((ch, col) => {
      for(const k of [].concat(key[ch] ?? [])) {
        const t = typeof k === 'number' ? { frame: k } : { ...k };
        tiles.push({ ...t, col, row, z: t.z ?? def.z ?? 0 });
        // autotile: auto(n) picks the frame from neighbours with a char in `join` (default: the same char)
        if(t.auto) {
          const join = t.join ?? ch, at = (c, r) => join.includes(rows[r]?.[c] ?? '\0');
          const n = { up: at(col, row - 1), down: at(col, row + 1), left: at(col - 1, row), right: at(col + 1, row) };
          n.mask = (n.up ? 1 : 0) | (n.right ? 2 : 0) | (n.down ? 4 : 0) | (n.left ? 8 : 0);
          tiles.at(-1).frame = t.auto(n);
        }
      }
    }));
    return tiles;
  }

  /** tile list map: def.cells = [{ frame, col, row, z, solid, tag, box, spot, trigger, oneway, slope, ladder }] */
  static list(def) { return def.cells.map(t => ({ ...t, z: t.z ?? def.z ?? 0 })); }

  tileBounds(t) {
    const [bx, by, bw, bh] = t.box;
    const l = this.gx + t.col * this.tw + bx, top = this.gy - t.row * this.th - by;
    return { minX: l, maxX: l + bw, minY: top - bh, maxY: top };
  }

  #near(b, fn) {
    const ox = this.gx, oy = this.gy;
    const c0 = Math.floor((b.minX - ox) / this.tw), c1 = Math.floor((b.maxX - ox) / this.tw);
    const r0 = Math.floor((oy - b.maxY) / this.th), r1 = Math.floor((oy - b.minY) / this.th);
    for(let r = r0; r <= r1; r++) {
      for(let c = c0; c <= c1; c++) {
        for(const t of this.#grid.get(c + ',' + r) ?? []) if(fn(t)) return true;
      }
    }
    return false;
  }

  /**
   * does box b hit a solid tile? slope tiles block under their surface; oneway tiles block only `node` coming down
   * onto them from above (not while node.dropping)
   */
  hits(b, node = null) {
    return this.#near(b, t => {
      if(!t.solid && !t.oneway && !t.slope) return false;
      const tb = this.tileBounds(t);
      if(!Box.overlap(b, tb)) return false;
      if(t.slope) return Tilemap.underSlope(b, tb, t.slope);
      if(t.oneway && !t.solid) return Tilemap.fromAbove(node, b, tb.maxY);
      return true;
    });
  }

  /** any tile under box b that passes fn (ladders, water, hazards) */
  any(b, fn) { return this.#near(b, t => fn(t) && Box.overlap(b, this.tileBounds(t))); }

  /** a oneway surface at `top` blocks node only when it stands at or above it and b goes below */
  static fromAbove(node, b, top) {
    if(!node || node.dropping) return false;
    const now = node.bounds?.();
    return !!now && now.minY >= top - 0.01 && b.minY < top;
  }

  /** slope: '/' (rises to the right), '\\' (rises to the left) or [left, right] heights as 0..1 of the tile */
  static underSlope(b, tb, slope) {
    const [hl, hr] = slope === '/' ? [0, 1] : slope === '\\' ? [1, 0] : slope;
    const w = tb.maxX - tb.minX, h = tb.maxY - tb.minY, at = x => tb.minY + (hl + (hr - hl) * (x - tb.minX) / w) * h;
    const x0 = Math.max(b.minX, tb.minX), x1 = Math.min(b.maxX, tb.maxX);
    return b.minY < Math.max(at(x0), at(x1)) - 1e-6;
  }

  tagged(b, tag) {
    const out = [];
    this.#near(b, t => { if(t.tag === tag && Box.overlap(b, this.tileBounds(t))) out.push(t); });
    return out;
  }

  draw(view, screen, push) {
    if(screen || !this.visible) return;
    const ox = this.position.x, oy = this.position.y;
    for(const t of this.tiles) {
      if(t.hidden) continue;
      const x = ox + t.col * this.tw, y = oy - t.row * this.th;
      if(x > view.maxX || x + this.tw < view.minX || y < view.minY || y - this.th > view.maxY) continue;
      const [u0, v0, u1, v1] = t.uv;
      push({ tex: this.sheet.tex, x, y, w: this.tw, h: this.th, u0, v0, u1, v1, tint: Renderer.WHITE, z: t.z, order: this.order });
    }
  }

  boxes(view, push) {
    for(const t of this.tiles) {
      if(!t.solid && !t.tag) continue;
      const b = this.tileBounds(t);
      if(view && (b.minX > view.maxX || b.maxX < view.minX || b.maxY < view.minY || b.minY > view.maxY)) continue;
      push(b, t.solid ? [0, 0, 1, 0.33] : [1, 0.8, 0, 0.5]);
    }
  }

  //#region [ 2.5d ]
  get wallHeight() { return this.def.walls?.height ?? this.th; }

  static CHUNK = 16;                                   // 2.5d mesh chunk side in cells: an edit rebuilds only nearby chunks

  /** 2.5d meshes, one per CHUNK x CHUNK cells: [{ vao, count, box }] (box = world extent, for culling) */
  meshes(renderer, oblique = false) {
    if(this.#epoch !== renderer.epoch) { this.#chunks.clear(); this.#epoch = renderer.epoch; this.#dirty = null; }
    if(this.#dirty) {
      for(const k of this.#dirty === 'all' ? [...this.#chunks.keys()] : this.#dirty) {
        const ch = this.#chunks.get(k);
        if(ch) for(const m of Object.values(ch.mesh)) renderer.free(m);
        this.#chunks.delete(k);
      }
      this.#dirty = null;
    }
    const out = [];
    for(const k of this.#chunkKeys()) {
      let ch = this.#chunks.get(k);
      if(!ch) this.#chunks.set(k, ch = { mesh: {}, box: {} });
      if(!(oblique in ch.mesh)) {
        const [cx, cy] = k.split(',').map(Number), verts = this.#build(oblique, cx, cy);
        ch.mesh[oblique] = verts.length ? renderer.mesh(verts) : null;
        ch.box[oblique] = verts.length ? Tilemap.#extent(verts) : null;
      }
      const m = ch.mesh[oblique];
      if(m) out.push({ vao: m.vao, count: m.count, box: ch.box[oblique] });
    }
    return out;
  }

  /** frees the 2.5d meshes */
  free() {
    const r = this.scene?.engine?.renderer;
    if(r) for(const ch of this.#chunks.values()) for(const m of Object.values(ch.mesh)) r.free(m);
    this.#chunks.clear();
  }

  /** chunks that hold cells (or the wall tops lifted one row south of them) */
  #chunkKeys() {
    if(this.#keys) return this.#keys;
    const K = Tilemap.CHUNK, keys = new Set();
    for(const key of this.#grid.keys()) {
      const [c, r] = key.split(',').map(Number), cx = Math.floor(c / K);
      keys.add(cx + ',' + Math.floor(r / K));
      keys.add(cx + ',' + Math.floor((r + 1) / K));
    }
    return this.#keys = [...keys];
  }

  /** marks the chunks an edit at (c, r) can change: its neighbours, and the rows its wall top and faces reach */
  #touch(c, r) {
    if(this.#dirty === 'all') return;
    const K = Tilemap.CHUNK, set = this.#dirty ??= new Set();
    for(let y = r - 1; y <= r + 2; y++) for(let x = c - 1; x <= c + 1; x++) set.add(Math.floor(x / K) + ',' + Math.floor(y / K));
  }

  /** lowest layer (the floor); walls and faces are read relative to it */
  #lowZ() {
    if(this.#low === null) {
      let low = Infinity;
      for(const t of this.tiles) if(t.z < low) low = t.z;
      this.#low = low === Infinity ? 0 : low;
    }
    return this.#low;
  }

  static #extent(v) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for(let i = 0; i < v.length; i += VERT) {
      for(let a = 0; a < 3; a++) {
        const x = v[i + a];
        if(x < min[a]) min[a] = x;
        if(x > max[a]) max[a] = x;
      }
    }
    return { min, max };
  }

  /** tiles on a cell (all layers) */
  at(c, r) { return this.#grid.get(c + ',' + r) ?? []; }

  /**
   * changes a cell while the game runs (digging, farming, doors): a frame, a tile object { frame, solid, tag, box },
   * a list of them (layers), or null to empty it. 2.5d meshes and shadows rebuild on the next frame.
   */
  set(c, r, t) {
    const key = c + ',' + r, old = new Set(this.at(c, r)), list = [];
    this.tiles = this.tiles.filter(x => !old.has(x));
    for(const k of [].concat(t ?? [])) {
      const d = typeof k === 'number' ? { frame: k } : { ...k }, p = this.def.tiles?.[d.frame] ?? {}, hidden = d.frame === undefined;
      const tile = { ...d, col: c, row: r, z: d.z ?? 0, solid: d.solid ?? p.solid ?? (hidden ? false : this.def.solid) ?? false,
                     box: d.box ?? p.box ?? [0, 0, this.tw, this.th], tag: d.tag ?? p.tag ?? null, uv: hidden ? null : this.sheet.uv(d.frame), hidden };
      this.tiles.push(tile);
      list.push(tile);
    }
    const low = this.#lowZ();
    this.#grid.set(key, list);
    this.cols = Math.max(this.cols, c + 1);
    this.rows = Math.max(this.rows, r + 1);
    this.#occ = null;
    this.#keys = null;
    this.#low = null;
    if(this.#lowZ() !== low) this.#dirty = 'all';                 // the floor layer changed: every wall reads differently
    else this.#touch(c, r);
    return this;
  }

  /**
   * Reads the map as 3/4 pixel art (walls one tile tall):
   * - a wall-top tile is drawn one row above its footprint, so its top lies one row further south;
   * - a wall-front tile (walls.faces) is the upright face on its own row's south edge.
   * Fronts and tops then meet with no gap, and the oblique view matches the 2d map pixel for pixel.
   * oblique = true skips faces that view can't show (sides, fronts the art doesn't draw).
   */
  #build(oblique, cx, cy) {
    if(this.def.walls?.blocks) return this.#blocks(oblique, cx, cy);
    const K = Tilemap.CHUNK, c0 = cx * K, r0 = cy * K;
    const w = this.def.walls ?? {}, H = this.wallHeight, faces = new Set(w.faces ?? []);
    const tw = this.tw, th = this.th, ox = this.position.x, oz = this.position.z, y0 = this.position.y, yT = y0 + H;
    const out = [], uv = f => this.sheet.uv(f, false, 0.01), low = this.#lowZ();
    const isFace = t => t.solid && !t.hidden && t.z === low && faces.has(t.frame);
    const cell = (c, r) => this.#grid.get(c + ',' + r);
    const faceAt = (c, r) => (cell(c, r) ?? []).some(isFace);
    // the wall top lifted onto (c, r) comes from the wall cell north of it
    const topAt = (c, r) => {
      const solids = (cell(c, r - 1) ?? []).filter(t => t.solid && !t.hidden);
      return (solids.find(t => t.z !== low) ?? solids.find(t => !isFace(t)))?.frame;
    };
    const up = [0, 1, 0], sideF = w.side ?? w.face, frontF = w.face;

    for(let r = r0; r < r0 + K; r++) {
      for(let c = c0; c < c0 + K; c++) {
        const xL = ox + c * tw, xR = xL + tw, zN = oz + r * th, zS = zN + th, list = cell(c, r);
        if(list) {
          for(const t of list) {
            if(t.solid || t.hidden) continue;
            const y = y0 + (t.z === low ? 0 : 0.2);
            pushQuad(out, [xL, y, zN], [xR, y, zN], [xR, y, zS], [xL, y, zS], uv(t.frame), up);
          }
          const face = list.find(isFace);
          if(face) pushQuad(out, [xL, yT, zS], [xR, yT, zS], [xR, y0, zS], [xL, y0, zS], uv(face.frame), [0, 0, 1]);
        }
        const frame = topAt(c, r);
        if(frame === undefined) continue;
        pushQuad(out, [xL, yT, zN], [xR, yT, zN], [xR, yT, zS], [xL, yT, zS], uv(frame), up);
        if(oblique) continue;
        if(frontF !== undefined && !faceAt(c, r) && topAt(c, r + 1) === undefined) {
          pushQuad(out, [xL, yT, zS], [xR, yT, zS], [xR, y0, zS], [xL, y0, zS], uv(frontF), [0, 0, 1]);
        }
        if(sideF === undefined) continue;
        if(topAt(c + 1, r) === undefined) pushQuad(out, [xR, yT, zS], [xR, yT, zN], [xR, y0, zN], [xR, y0, zS], uv(sideF), [1, 0, 0]);
        if(topAt(c - 1, r) === undefined) pushQuad(out, [xL, yT, zN], [xL, yT, zS], [xL, y0, zS], [xL, y0, zN], uv(sideF), [-1, 0, 0]);
      }
    }
    return out;
  }

  /**
   * walls: { blocks: true, height, top, side }: every solid tile is a block standing on its own
   * footprint (top = its frame or walls.top, sides = walls.side); open tiles are the floor.
   */
  #blocks(oblique, cx, cy) {
    const K = Tilemap.CHUNK, w = this.def.walls, H = this.wallHeight, tw = this.tw, th = this.th;
    const ox = this.position.x, oz = this.position.z, y0 = this.position.y, out = [], uv = f => this.sheet.uv(f, false, 0.01);
    const solid = (c, r) => (this.#grid.get(c + ',' + r) ?? []).some(t => t.solid && !t.hidden);
    for(let r = cy * K; r < cy * K + K; r++) {
      for(let c = cx * K; c < cx * K + K; c++) {
        for(const t of this.#grid.get(c + ',' + r) ?? []) {
          if(t.hidden) continue;
          const xL = ox + c * tw, xR = xL + tw, zN = oz + r * th, zS = zN + th;
          if(!t.solid) { pushQuad(out, [xL, y0, zN], [xR, y0, zN], [xR, y0, zS], [xL, y0, zS], uv(t.frame), [0, 1, 0]); continue; }
          const yT = y0 + H, s = uv(w.side ?? t.frame);
          pushQuad(out, [xL, yT, zN], [xR, yT, zN], [xR, yT, zS], [xL, yT, zS], uv(w.top ?? t.frame), [0, 1, 0]);
          if(!solid(c, r + 1)) pushQuad(out, [xL, yT, zS], [xR, yT, zS], [xR, y0, zS], [xL, y0, zS], s, [0, 0, 1]);
          if(oblique) continue;
          if(!solid(c, r - 1)) pushQuad(out, [xR, yT, zN], [xL, yT, zN], [xL, y0, zN], [xR, y0, zN], s, [0, 0, -1]);
          if(!solid(c + 1, r)) pushQuad(out, [xR, yT, zS], [xR, yT, zN], [xR, y0, zN], [xR, y0, zS], s, [1, 0, 0]);
          if(!solid(c - 1, r)) pushQuad(out, [xL, yT, zN], [xL, yT, zS], [xL, y0, zS], [xL, y0, zN], s, [-1, 0, 0]);
        }
      }
    }
    return out;
  }

  #stamp(data, w, b, value) {
    const cell = this.tw / Tilemap.OCC, ox = this.gx, oy = this.gy;
    const c0 = Math.max(0, Math.round((b.minX - ox) / cell)), c1 = Math.min(w, Math.round((b.maxX - ox) / cell));
    const r0 = Math.max(0, Math.round((oy - b.maxY) / cell)), r1 = Math.round((oy - b.minY) / cell);
    for(let r = r0; r < r1; r++) for(let c = c0; c < c1; c++) {
      const i = r * w + c;
      if(i < data.length) data[i] = value;
    }
  }

  static OPEN = 24;                                     // farthest wall the shadow grid measures, in its cells

  /** for every cell, how many cells away the nearest solid one is (0 = itself, OPEN = none that near) */
  static #openness(solid, w, h) {
    const open = new Uint8Array(w * h);
    for(let i = 0; i < open.length; i++) open[i] = solid[i] ? 0 : Tilemap.OPEN;
    // two sweeps: from the top left, then back, each cell takes the best of the neighbors already done, plus one
    const sweep = (start, end, step) => {
      for(let r = start; r !== end; r += step) {
        for(let n = 0; n < w; n++) {
          const c = step > 0 ? n : w - 1 - n, i = r * w + c;
          let best = open[i];
          if(!best) continue;
          const before = c - step, hasBefore = before >= 0 && before < w;
          const after = c + step, hasAfter = after >= 0 && after < w;
          const row = r - step, hasRow = row >= 0 && row < h;
          if(hasBefore) best = Math.min(best, open[r * w + before] + 1);
          if(hasRow) best = Math.min(best, open[row * w + c] + 1);
          if(hasRow && hasBefore) best = Math.min(best, open[row * w + before] + 1);
          if(hasRow && hasAfter) best = Math.min(best, open[row * w + after] + 1);
          open[i] = best;
        }
      }
    };
    sweep(0, h, 1);
    sweep(h - 1, -1, -1);
    return open;
  }

  /** the cells box b covers in the shadow grid: [first col, last col, first row, last row], the last ones not included */
  #cellsOf(b, w, h) {
    const cell = this.tw / Tilemap.OCC, ox = this.gx, oy = this.gy;
    return [
      Math.max(0, Math.round((b.minX - ox) / cell)), Math.min(w, Math.round((b.maxX - ox) / cell)),
      Math.max(0, Math.round((oy - b.maxY) / cell)), Math.min(h, Math.round((oy - b.minY) / cell))
    ];
  }

  /** a solid box added to the openness grid: only the cells near it change */
  #closeNear(open, w, h, b) {
    const [c0, c1, r0, r1] = this.#cellsOf(b, w, h), reach = Tilemap.OPEN;
    if(c1 <= c0 || r1 <= r0) return;
    for(let r = Math.max(0, r0 - reach); r < Math.min(h, r1 + reach); r++) {
      const down = r < r0 ? r0 - r : r >= r1 ? r - r1 + 1 : 0;
      for(let c = Math.max(0, c0 - reach); c < Math.min(w, c1 + reach); c++) {
        const across = c < c0 ? c0 - c : c >= c1 ? c - c1 + 1 : 0, away = Math.max(down, across), i = r * w + c;
        if(away < open[i]) open[i] = away;
      }
    }
  }

  /**
   * shadow grid: solid tiles, plus solid nodes of the scene (shut doors block light). `version` changes only when
   * the grid does, so the renderer uploads it only then. `data`: 255 = solid; `open`: cells to the nearest solid one.
   */
  occupancy() {
    const R = Tilemap.OCC, w = this.cols * R, h = this.rows * R;
    if(!this.#occ) {
      const base = new Uint8Array(w * h);
      for(const t of this.tiles) if(t.solid) this.#stamp(base, w, this.tileBounds(t), 255);
      const baseOpen = Tilemap.#openness(base, w, h);
      this.#occ = { base, baseOpen, data: new Uint8Array(w * h), open: new Uint8Array(w * h), key: null, version: 0 };
    }
    const o = this.#occ, boxes = [];
    for(const n of this.scene?.nodes ?? []) {
      if(!n.solid || n.occludes === false) continue;
      const b = n.bounds();
      if(b) boxes.push(b);
    }
    const key = boxes.map(b => `${b.minX},${b.minY},${b.maxX},${b.maxY}`).join(';');
    if(key !== o.key) {
      o.data.set(o.base);
      o.open.set(o.baseOpen);
      for(const b of boxes) {
        this.#stamp(o.data, w, b, 255);
        this.#closeNear(o.open, w, h, b);
      }
      o.key = key;
      o.version = ++this.#occVersion;               // unique across rebuilds of #occ too
    }
    return { data: o.data, open: o.open, w, h, ox: this.position.x, oz: this.position.z, cell: this.tw / R, height: this.position.y + this.wallHeight, version: o.version };
  }
  #occVersion = 0;
  //#endregion
}

/**
 * Triangle mesh in the world (pos3 uv2 normal3 tint4 rect4 per vertex, see pushQuad).
 * Static meshes upload once; dynamic ones are re-emitted each frame with position, rotY and scale.
 */
class MeshNode extends Node {
  rotY = 0;
  scale = 1;
  /** [x, y, z] size factors along its own axes, on top of scale (squash and stretch); dynamic meshes; null = none */
  stretch = null;
  /**
   * 3d: lines along its edges, as wide on screen near and far: a color, or { color, width: 1 (px of the resolution),
   * angle: 25 (degrees two faces must differ to get a line), open: true (also around surfaces that aren't closed) }
   */
  edges = null;
  solid = false;
  frames = null;                                    // animated voxel models: vertex lists played at fps
  fps = 6;
  /**
   * dynamic meshes: true = its vertices are read again every frame, so they can be edited in place. It starts true for
   * vertices you pass to `new MeshNode`, and turns true when you read `verts`. false = they stay on the GPU and only the
   * place, turn and scale are sent (much faster); after an edit call rebuild().
   */
  live = true;
  #verts = [];
  #gpu = new Map();                                 // vertex list -> its mesh on the GPU
  #edited = false;
  #renderer = null;
  #base = null;                                     // static copy of a model: { verts, at, rotY } until its own vertices are needed
  #matrix = new Float32Array(COPY);
  #boxes = new WeakMap();                           // vertex list -> local box
  #mesh = null;
  #old = null;
  #extent = null;
  #foot = null;
  #hull = null;
  #ft = 0;
  #fi = 0;

  update(dt) {
    super.update(dt);
    if(!this.frames) return;
    this.#ft += dt;
    const i = Math.floor(this.#ft * this.fps) % this.frames.length;
    if(i === this.#fi) return;
    this.#fi = i;
    this.#verts = this.frames[i];                   // each frame is uploaded once, then only swapped
    if(!this.dynamic) this.#extent = this.#foot = this.#hull = null;
  }

  /** opts: dynamic (moves, turns, scales), live (see live) */
  constructor(sheet, verts, { dynamic = false, live = true } = {}) {
    super();
    this.sheet = sheet;
    this.#verts = verts;
    this.dynamic = dynamic;
    this.live = live;
  }

  /** a static copy of a model standing at `at`, turned by rotY; copies of one model share its vertices */
  static placed(sheet, verts, at, rotY = 0) {
    const node = new MeshNode(sheet, null);
    node.#base = { verts, at: [...at], rotY };
    MeshNode.#place(node.#matrix, at[0], at[1], at[2], rotY, 1);
    return node;
  }

  /** the vertex list, yours to edit: a dynamic mesh is live from then on, a static one takes edits until it is drawn (or rebuild()) */
  get verts() {
    if(this.#base || !this.live) this.#verts = Array.from(this.#own);      // other nodes may use the same list
    this.#base = null;
    this.live = true;
    return this.#verts;
  }
  set verts(list) {
    this.#base = null;
    this.#verts = list;
    this.live = true;
  }

  /** the vertices where they stand, without making them the user's */
  get #own() {
    if(this.#base && !this.#verts) this.#verts = MeshNode.#bake(this.#base);
    return this.#verts;
  }

  static #bake({ verts, at, rotY }) {
    const out = new Float32Array(verts);
    const c = Math.cos(Num.rad(rotY)), s = Math.sin(Num.rad(rotY));
    for(let i = 0; i < out.length; i += VERT) {
      const x = verts[i], z = verts[i + 2], nx = verts[i + 5], nz = verts[i + 7];
      out[i] = x * c + z * s + at[0];
      out[i + 1] = verts[i + 1] + at[1];
      out[i + 2] = -x * s + z * c + at[2];
      out[i + 5] = nx * c + nz * s;
      out[i + 7] = -nx * s + nz * c;
    }
    return out;
  }

  /** the numbers of one copy (see COPY): roll around z, then pitch around x, then the turn around y, then the place */
  static #place(m, x, y, z, rotY, scale, tiltX = 0, tiltZ = 0, stretch = null) {
    const c = Math.cos(Num.rad(rotY)), s = Math.sin(Num.rad(rotY));
    const cx = Math.cos(Num.rad(tiltX)), sx = Math.sin(Num.rad(tiltX));
    const cz = Math.cos(Num.rad(tiltZ)), sz = Math.sin(Num.rad(tiltZ));
    m[0] = (c * cz + s * sz * sx) * scale;
    m[1] = (s * cz * sx - c * sz) * scale;
    m[2] = s * cx * scale;
    m[3] = x;
    m[4] = sz * cx * scale;
    m[5] = cz * cx * scale;
    m[6] = -sx * scale;
    m[7] = y;
    m[8] = (c * sz * sx - s * cz) * scale;
    m[9] = (s * sz + c * cz * sx) * scale;
    m[10] = c * cx * scale;
    m[11] = z;
    m[12] = scale ? 1 / scale : 0;
    m[13] = 1;
    m[14] = stretch ? 1 : 0;
    if(stretch) for(let i = 0; i < 12; i++) if(i % 4 < 3) m[i] *= stretch[i % 4];
    return m;
  }

  /**
   * the numbers of one copy for push.copy (a node's own `emit`), written into `out` from `offset` on.
   * place: { at: [x, y, z], rotY, tiltX, tiltZ, scale, stretch: [x, y, z], tint: a color the copy's own is multiplied with }
   */
  static matrix({ at = [0, 0, 0], rotY = 0, tiltX = 0, tiltZ = 0, scale = 1, stretch = null, tint = null } = {}, out = new Float32Array(COPY), offset = 0) {
    const m = MeshNode.#place(MeshNode.#inner, ...at, rotY, scale, tiltX, tiltZ, stretch);
    m[15] = 0;
    if(tint) {
      const [red, green, blue] = Num.color(tint).map(part => Math.round(Num.clamp(part, 0, 1) * 255));
      m[15] = 1 + red * 65536 + green * 256 + blue;
    }
    out.set(m, offset);
    m[15] = 0;
    return out;
  }

  static #inner = new Float32Array(COPY);
  static #outer = new Float32Array(COPY);

  /** the numbers of a dynamic mesh as it stands now, its drawn body included */
  #placeNow() {
    const { position: { x, y, z }, rotY, scale, tiltX, tiltZ, stretch, drawnBody } = this;
    const m = this.#matrix;
    if(!drawnBody) return MeshNode.#place(m, x, y, z, rotY, scale, tiltX, tiltZ, stretch);
    const { lean, nod, turn, squash, shift, pivot } = drawnBody;
    const [pivotX, pivotY, pivotZ = 0] = pivot;
    const inner = MeshNode.#place(MeshNode.#inner, 0, 0, 0, 0, scale, tiltX, tiltZ, stretch);
    const outer = MeshNode.#place(MeshNode.#outer, 0, 0, 0, rotY + turn, 1, nod, lean, [squash[0], squash[1], squash[2] ?? 1]);
    for(let row = 0; row < 12; row += 4) {
      for(let column = 0; column < 3; column++) {
        m[row + column] = outer[row] * inner[column] + outer[row + 1] * inner[4 + column] + outer[row + 2] * inner[8 + column];
      }
    }
    // the pivot turns with the node, but not with the drawn body
    const cos = Math.cos(Num.rad(rotY)), sin = Math.sin(Num.rad(rotY));
    const kept = [pivotX * cos + pivotZ * sin, pivotY, pivotZ * cos - pivotX * sin];
    [x, y, z].forEach((place, axis) => {
      const row = axis * 4;
      const moved = outer[row] * pivotX + outer[row + 1] * pivotY + outer[row + 2] * pivotZ;
      m[row + 3] = place + (shift[axis] ?? 0) + kept[axis] - moved;
    });
    m[12] = scale ? 1 / scale : 0;
    m[13] = 1;
    m[14] = 1;
    return m;
  }

  /** the mesh it shares with its copies and where it stands: { mesh, matrix }; null = it draws its own vertices */
  copy(renderer) {
    if(this.dynamic) {
      if(this.live) return null;
      this.#placeNow();
      return { mesh: this.#upload(renderer, this.#verts), matrix: this.#matrix };
    }
    if(!this.#base || this.frames) return null;
    return { mesh: this.#upload(renderer, this.#base.verts), matrix: this.#matrix };
  }

  #upload(renderer, verts) {
    this.#renderer = renderer;
    let mesh = this.#gpu.get(verts);
    if(mesh && mesh.epoch !== renderer.epoch) mesh = null;
    if(this.#edited) {                              // edited in place: a buffer of its own, written again
      this.#edited = false;
      if(mesh && !mesh.key && mesh.count === verts.length / VERT) renderer.rewrite(mesh, verts);
      else {
        renderer.free(mesh);
        this.#gpu.set(verts, mesh = renderer.mesh(verts));
      }
    } else if(!mesh) this.#gpu.set(verts, mesh = renderer.share(verts));
    return mesh;
  }

  #dropUploads() {
    for(const mesh of this.#gpu.values()) this.#renderer?.free(mesh);
    this.#gpu.clear();
  }

  worldBox(cam, out = { min: [0, 0, 0], max: [0, 0, 0] }) {
    if(!this.dynamic) return this.extent;
    if(this.live) return null;                      // its vertices may have moved since the last look
    const { min, max } = MeshNode.#localBox(this.#verts, this.#boxes);
    const m = this.#placeNow();
    for(let a = 0; a < 3; a++) {
      let low = m[a * 4 + 3], high = low;
      for(let b = 0; b < 3; b++) {
        const one = m[a * 4 + b] * min[b], two = m[a * 4 + b] * max[b];
        low += Math.min(one, two);
        high += Math.max(one, two);
      }
      out.min[a] = low;
      out.max[a] = high;
    }
    return out;
  }

  static #localBox(verts, known) {
    let box = known.get(verts);
    if(!box) known.set(verts, box = MeshNode.#measure(verts));
    return box;
  }

  static #measure(verts) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for(let i = 0; i < verts.length; i += VERT) {
      for(let a = 0; a < 3; a++) {
        const value = verts[i + a];
        if(value < min[a]) min[a] = value;
        if(value > max[a]) max[a] = value;
      }
    }
    return { min, max };
  }

  mesh(renderer) {
    if(this.#old) { renderer.free(this.#old); this.#old = null; }
    if(this.frames) {                               // animated static model: every frame on the GPU, picked by index
      if(this.#frameMeshes?.[0]?.epoch !== renderer.epoch || this.#frameMeshes.length !== this.frames.length) {
        for(const m of this.#frameMeshes ?? []) renderer.free(m);
        this.#frameMeshes = this.frames.map(f => renderer.mesh(f));
      }
      return this.#frameMeshes[this.#fi];
    }
    if(this.#mesh?.epoch !== renderer.epoch) this.#mesh = renderer.mesh(this.#own);
    return this.#mesh;
  }

  /** a movable copy of it as it looks now, outside the scene, that shares its vertices (afterimages) */
  twin() {
    const verts = this.#base ? this.#base.verts : this.live ? Array.from(this.#own) : this.#verts;
    const copy = new MeshNode(this.sheet, verts, { dynamic: true, live: false });
    const { x, y, z } = this.position;
    const [baseX, baseY, baseZ] = this.#base?.at ?? [0, 0, 0];
    const { scale, tiltX, tiltZ, paint, paintColor, opacity } = this;
    const rotY = this.#base ? this.#base.rotY : this.rotY;
    const stretch = this.stretch ? [...this.stretch] : null;
    return Object.assign(copy.at(x + baseX, y + baseY, z + baseZ), {
      rotY, scale, stretch, tiltX, tiltZ, paint, paintColor, opacity, edges: this.edges, drawnBody: this.drawnBody?.copy()
    });
  }

  /** frees the uploaded mesh */
  free() {
    const r = this.scene?.engine?.renderer;
    if(r) { r.free(this.#mesh); r.free(this.#old); for(const m of this.#frameMeshes ?? []) r.free(m); }
    this.#mesh = this.#old = this.#frameMeshes = null;
    this.#dropUploads();
  }
  #frameMeshes = null;
  static #modelBoxes = new WeakMap();

  /** swaps the vertices, or with the same list takes its edits; they upload on the next frame */
  rebuild(verts) {
    verts ??= this.#own;
    if(this.#base || verts !== this.#verts) this.#dropUploads();
    this.#edited = true;                            // may be edited again: never shared with other nodes
    this.#base = null;
    this.#verts = verts;
    this.#boxes.delete(verts);
    if(this.#mesh) this.#old = this.#mesh;
    this.#mesh = this.#extent = this.#foot = this.#hull = null;
    return this;
  }

  /** local min / max corners of the vertices (unscaled) */
  get extent() {
    if(this.#extent) return this.#extent;
    if(this.#base && !this.#base.rotY) {
      const { verts, at } = this.#base, { min, max } = MeshNode.#localBox(verts, MeshNode.#modelBoxes);
      return this.#extent = { min: min.map((v, i) => v + at[i]), max: max.map((v, i) => v + at[i]) };
    }
    return this.#extent = MeshNode.#measure(this.#own);
  }

  /**
   * local x / z box of what stands on the ground: the vertices in the lowest quarter of the model's height, so a
   * tree blocks with its trunk, not its canopy (unscaled)
   */
  get footprint() {
    if(this.#foot) return this.#foot;
    const { min: lo, max: hi } = this.extent, top = lo[1] + Math.max((hi[1] - lo[1]) * 0.25, 1e-3);
    const min = [Infinity, 0, Infinity], max = [-Infinity, 0, -Infinity], verts = this.#own;
    for(let i = 0; i < verts.length; i += VERT) {
      if(verts[i + 1] > top) continue;
      for(const a of [0, 2]) { min[a] = Math.min(min[a], verts[i + a]); max[a] = Math.max(max[a], verts[i + a]); }
    }
    return this.#foot = min[0] === Infinity ? this.extent : { min, max };
  }

  /** local [x, z] convex outline of the footprint's vertices (unscaled), so a turned crate blocks turned */
  get hull() {
    if(this.#hull) return this.#hull;
    const { min: lo, max: hi } = this.extent, top = lo[1] + Math.max((hi[1] - lo[1]) * 0.25, 1e-3), pts = [], verts = this.#own;
    for(let i = 0; i < verts.length; i += VERT) if(verts[i + 1] <= top) pts.push([verts[i], verts[i + 2]]);
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    // monotone chain: lower then upper half, dropping right turns
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = list => {
      const h = [];
      for(const q of list) { while(h.length > 1 && cross(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); }
      h.pop();
      return h;
    };
    const hull = pts.length > 2 ? [...half(pts), ...half(pts.slice().reverse())] : [];
    if(hull.length > 2) return this.#hull = hull;
    const { min, max } = this.footprint;
    return this.#hull = [[min[0], min[2]], [max[0], min[2]], [max[0], max[2]], [min[0], max[2]]];
  }

  /** the footprint outline on the ground plane ([x, y] with y = -z), placed, scaled and turned by rotY */
  outline() {
    const k = this.scale, p = this.position, r = Num.rad(this.rotY), c = Math.cos(r), s = Math.sin(r);
    const [wide, , deep] = this.stretch ?? [1, 1, 1];
    return this.hull.map(([hullX, hullZ]) => [hullX * wide, hullZ * deep]).map(([x, z]) => [p.x + (x * c + z * s) * k, -(p.z + (-x * s + z * c) * k)]);
  }

  /** ground-plane box (solid models block sprites with it): the full extent in 2d, the footprint outline's in 2.5d / 3d */
  bounds() {
    const k = this.scale, p = this.position;
    if(!this.is3d) { const { min, max } = this.extent; return { minX: p.x + min[0] * k, maxX: p.x + max[0] * k, minY: p.y + min[1] * k, maxY: p.y + max[1] * k }; }
    const o = this.outline(), xs = o.map(q => q[0]), ys = o.map(q => q[1]);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  }

  /** 2.5d / 3d: exact test of box b against the turned outline (separating axes; touching edges don't count) */
  touchesBox(b) {
    if(!this.is3d) return true;
    const o = this.outline(), box = [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]];
    const axes = [[1, 0], [0, 1], ...o.map((q, i) => { const n = o[(i + 1) % o.length]; return [q[1] - n[1], n[0] - q[0]]; })];
    for(const [ax, ay] of axes) {
      const span = pts => pts.reduce(([lo, hi], [x, y]) => { const d = x * ax + y * ay; return [Math.min(lo, d), Math.max(hi, d)]; }, [Infinity, -Infinity]);
      const [a0, a1] = span(o), [b0, b1] = span(box);
      if(a1 <= b0 + 1e-6 || b1 <= a0 + 1e-6) return false;
    }
    return true;
  }

  /**
   * Triangles from Wavefront OBJ text (v, vt, vn, f, usemtl; polygons are fanned; faces without vn get a flat normal).
   * opts: scale, at [x, y, z] and rotY (baked in), uv (the sheet frame's rect vt maps into),
   * colors { material: '#hex' } or mtl text (newmtl / Kd), tint for everything else.
   */
  static obj(text, { scale = 1, at = [0, 0, 0], rotY = 0, uv = [0, 0, 1, 1], colors = {}, mtl = '', tint = '#FFFFFF' } = {}) {
    const pal = { ...MeshNode.#mtl(mtl), ...Object.fromEntries(Object.entries(colors).map(([k, c]) => [k, Num.color(c)])) };
    const v = [], vt = [], vn = [], out = [], [u0, v0, u1, v1] = uv;
    const c = Math.cos(Num.rad(rotY)), s = Math.sin(Num.rad(rotY)), rect = [Math.min(u0, u1), Math.min(v0, v1), Math.max(u0, u1), Math.max(v0, v1)];
    const turn = ([x, y, z]) => [x * c + z * s, y, -x * s + z * c];
    let color = Num.color(tint);
    const pick = (list, i) => list[i < 0 ? list.length + i : i - 1];
    for(const line of text.split('\n')) {
      const [k, ...a] = line.trim().split(/\s+/);
      if(k === 'v') { const [x, y, z] = turn(a.slice(0, 3).map(Number)); v.push([x * scale + at[0], y * scale + at[1], z * scale + at[2]]); } else if(k === 'vt') vt.push(a.map(Number));
      else if(k === 'vn') vn.push(turn(a.slice(0, 3).map(Number)));
      else if(k === 'usemtl') color = pal[a[0]] ?? Num.color(tint);
      else if(k === 'f') {
        const pts = a.map(t => { const [i, j, n] = t.split('/').map(Number); return { p: pick(v, i), t: j ? pick(vt, j) : null, n: n ? pick(vn, n) : null }; });
        const [p0, p1, p2] = pts.map(q => q.p), e1 = p1.map((x, i) => x - p0[i]), e2 = p2.map((x, i) => x - p0[i]);
        const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...fn) || 1;
        const vert = q => {
          const [tu, tv] = q.t ?? [0.5, 0.5], n = q.n ?? fn.map(x => x / l);
          out.push(...q.p, u0 + tu * (u1 - u0), v0 + (1 - tv) * (v1 - v0), ...n, ...color, ...rect);
        };
        for(let i = 1; i < pts.length - 1; i++) { vert(pts[0]); vert(pts[i]); vert(pts[i + 1]); }
      }
    }
    return out;
  }

  static #mtl(text) {
    const out = {};
    let name = null;
    for(const line of text.split('\n')) {
      const [k, ...a] = line.trim().split(/\s+/);
      if(k === 'newmtl') name = a[0];
      else if(k === 'Kd' && name) out[name] = [...a.slice(0, 3).map(Number), 1];
    }
    return out;
  }

  tiltX = 0;                                        // dynamic meshes: degrees around their own x (pitch) and z (roll), e.g. Float
  tiltZ = 0;

  emit(push) {
    if(!this.dynamic || !this.visible) return;
    if(push.gpu && !this.live) {
      const { mesh, matrix } = this.copy(push.gpu);
      push.copy(this.sheet.tex, mesh, matrix);
      return;
    }
    if(this.drawnBody) {
      this.#emitPlaced(push, this.#placeNow());
      return;
    }
    const c = Math.cos(Num.rad(this.rotY)), s = Math.sin(Num.rad(this.rotY)), k = this.scale, p = this.position;
    const tilt = this.tiltX || this.tiltZ, ax = Num.rad(this.tiltX), az = Num.rad(this.tiltZ);
    const cx = Math.cos(ax), sx = Math.sin(ax), cz = Math.cos(az), sz = Math.sin(az);
    // roll around z, then pitch around x (both local), then the turn around y
    const local = (x, y, z) => { const x1 = x * cz - y * sz, y1 = x * sz + y * cz; return [x1, y1 * cx - z * sx, y1 * sx + z * cx]; };
    const src = this.#verts, n = src.length, [wide, high, deep] = this.stretch ?? [1, 1, 1];
    const [out, o] = push.reserve ? push.reserve(this.sheet.tex, n) : [new Array(n), 0];   // write straight into the frame's list
    for(let i = 0; i < n; i += VERT) {
      let x = src[i] * k * wide, y = src[i + 1] * k * high, z = src[i + 2] * k * deep;
      let nx = src[i + 5], ny = src[i + 6], nz = src[i + 7];
      if(this.stretch) {
        const length = Math.hypot(nx, ny, nz);
        nx /= wide;
        ny /= high;
        nz /= deep;
        const now = Math.hypot(nx, ny, nz) || 1;
        nx *= length / now;
        ny *= length / now;
        nz *= length / now;
      }
      if(tilt) { [x, y, z] = local(x, y, z); [nx, ny, nz] = local(nx, ny, nz); }
      const j = o + i;
      out[j]     = p.x + x * c + z * s;
      out[j + 1] = p.y + y;
      out[j + 2] = p.z - x * s + z * c;
      out[j + 3] = src[i + 3];
      out[j + 4] = src[i + 4];
      out[j + 5] = nx * c + nz * s;
      out[j + 6] = ny;
      out[j + 7] = -nx * s + nz * c;
      for(let q = 8; q < VERT; q++) out[j + q] = src[i + q];
    }
    if(!push.reserve) push.raw(this.sheet.tex, out);
  }

  //#region [ Edge lines ]
  static #STILL = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  static #edgeLists = new WeakMap();                // vertex list -> { angle, open, list }

  /** draws its edge lines for one view; the renderer calls it when `edges` is set */
  emitEdges(push, lens) {
    const look = typeof this.edges === 'object' && !Array.isArray(this.edges) ? this.edges : { color: this.edges };
    const { color = '#000000', width = 1, angle = 25, open = true } = look;
    const [red, green, blue, alpha = 1] = Num.color(color);
    const ink = [red, green, blue, alpha * this.opacity];
    if(ink[3] <= 0 || !width) return;
    const isPlaced = !this.dynamic && this.#base && !this.frames;
    const verts = isPlaced ? this.#base.verts : this.#own;
    const matrix = this.dynamic ? this.#placeNow() : isPlaced ? this.#matrix : MeshNode.#STILL;
    const tex = this.scene.engine.renderer.white;
    const turnNormal = MeshNode.#normalTurner(matrix);
    for(const edge of this.#edgeList(verts, angle, open)) {
      const from = MeshNode.#through(matrix, edge.from);
      const to = MeshNode.#through(matrix, edge.to);
      const pull = MeshNode.#edgePull(from, edge.normals.map(turnNormal), lens);
      if(pull === null) continue;
      const corners = MeshNode.#edgeQuad(from, to, width / 2, pull, lens);
      if(corners) push(tex, ...corners, [0, 0, 1, 1], Renderer.ZERO3, ink);
    }
  }

  static #through(m, [x, y, z]) {
    return [0, 4, 8].map(row => m[row] * x + m[row + 1] * y + m[row + 2] * z + m[row + 3]);
  }

  /** turns normals like the numbers of a copy turn its points; right for squashed and mirrored copies too */
  static #normalTurner(m) {
    const cross = ([ax, ay, az], [bx, by, bz]) => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const right = [m[0], m[4], m[8]];
    const up = [m[1], m[5], m[9]];
    const back = [m[2], m[6], m[10]];
    const sides = [cross(up, back), cross(back, right), cross(right, up)];
    const size = right[0] * sides[0][0] + right[1] * sides[0][1] + right[2] * sides[0][2];
    const sign = size < 0 ? -1 : 1;
    return normal => {
      const out = [0, 1, 2].map(axis => sides[0][axis] * normal[0] + sides[1][axis] * normal[1] + sides[2][axis] * normal[2]);
      const length = Math.hypot(...out) || 1;
      return out.map(part => part / length * sign);
    };
  }

  /** the lines of a vertex list: [{ from, to, normals: [one or two faces] }] */
  #edgeList(verts, angle, open) {
    const known = this.live && this.dynamic ? null : MeshNode.#edgeLists.get(verts);
    if(known?.angle === angle && known.open === open) return known.list;
    const list = MeshNode.#findEdges(verts, Math.cos(Num.rad(angle)), open);
    MeshNode.#edgeLists.set(verts, { angle, open, list });
    return list;
  }

  static #findEdges(verts, limit, open) {
    const sides = new Map();
    const key = point => point.map(value => Math.round(value * 1e4)).join(' ');
    for(let i = 0; i + 3 * VERT <= verts.length; i += 3 * VERT) {
      const points = [0, 1, 2].map(k => [0, 1, 2].map(axis => verts[i + k * VERT + axis]));
      const normal = MeshNode.#faceNormal(points, [verts[i + 5], verts[i + 6], verts[i + 7]]);
      if(!normal) continue;
      for(let k = 0; k < 3; k++) {
        const from = points[k];
        const to = points[(k + 1) % 3];
        const name = [key(from), key(to)].sort().join('|');
        if(!sides.has(name)) sides.set(name, { from, to, normals: [] });
        sides.get(name).normals.push(normal);
      }
    }
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const list = [];
    for(const { from, to, normals: [first, ...others] } of sides.values()) {
      if(!others.length && open) list.push({ from, to, normals: [first] });
      const other = others.find(normal => dot(first, normal) < limit);
      if(other) list.push({ from, to, normals: [first, other] });
    }
    return list;
  }

  /** the way a triangle faces (its vertices' normal says which side is out); null for one with no area */
  static #faceNormal([a, b, c], outside) {
    const ab = b.map((value, axis) => value - a[axis]);
    const ac = c.map((value, axis) => value - a[axis]);
    const cross = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const length = Math.hypot(...cross);
    if(length < 1e-9) return null;
    const isInside = cross[0] * outside[0] + cross[1] * outside[1] + cross[2] * outside[2] < 0;
    return cross.map(part => part / length * (isInside ? -1 : 1));
  }

  /**
   * how far a line comes toward the viewer, in half line widths, so the faces beside it (and the ground it stands on)
   * don't cut into it; null when both faces look away
   */
  static #edgePull(point, normals, { eye, toward }) {
    const view = eye ? eye.map((value, axis) => value - point[axis]) : toward;
    const length = Math.hypot(...view) || 1;
    const facing = normals.map(normal => (normal[0] * view[0] + normal[1] * view[1] + normal[2] * view[2]) / length);
    if(facing.length > 1 && facing.every(part => part <= 0)) return null;
    const slopes = facing.map(part => Math.sqrt(Math.max(1 - part * part, 0)) / Math.max(Math.abs(part), 0.1));
    return Math.max(...slopes) + 0.5;
  }

  /** the corners of one line in the world, `half` px to each side; null when it lies behind the viewer */
  static #edgeQuad(from, to, half, pull, lens) {
    const { matrix: m, w, h, near, eye, toward, right, up } = lens;
    const depth = ([x, y, z]) => m[3] * x + m[7] * y + m[11] * z + m[15];
    let deepFrom = depth(from);
    let deepTo = depth(to);
    if(eye) {
      const least = near * 1.01;
      if(deepFrom < least && deepTo < least) return null;
      const cut = part => from.map((value, axis) => value + (to[axis] - value) * part);
      const part = (least - deepFrom) / (deepTo - deepFrom);
      if(deepFrom < least) [from, deepFrom] = [cut(part), least];
      else if(deepTo < least) [to, deepTo] = [cut(part), least];
    }
    const onScreen = ([x, y, z], deep) => [
      (m[0] * x + m[4] * y + m[8] * z + m[12]) / deep * w / 2,
      (m[1] * x + m[5] * y + m[9] * z + m[13]) / deep * h / 2
    ];
    const [fromX, fromY] = onScreen(from, deepFrom);
    const [toX, toY] = onScreen(to, deepTo);
    const length = Math.hypot(toX - fromX, toY - fromY);
    if(length < 1e-6) return null;
    const alongX = (toX - fromX) / length * half;
    const alongY = (toY - fromY) / length * half;
    // px on screen that one world unit to the camera's right and up makes, at depth 1
    const wide = [0, 1].map(row => (m[row] * right[0] + m[row + 4] * right[1] + m[row + 8] * right[2]) * (row ? h : w) / 2);
    const high = [0, 1].map(row => (m[row] * up[0] + m[row + 4] * up[1] + m[row + 8] * up[2]) * (row ? h : w) / 2);
    const area = wide[0] * high[1] - high[0] * wide[1];
    const corner = (point, deep, moveX, moveY) => {
      const sideways = (moveX * high[1] - moveY * high[0]) / area * deep;
      const upward = (moveY * wide[0] - moveX * wide[1]) / area * deep;
      const place = point.map((value, axis) => value + right[axis] * sideways + up[axis] * upward);
      const closer = half * deep / Math.sqrt(Math.abs(area)) * pull;
      const view = eye ? eye.map((value, axis) => value - place[axis]) : toward;
      const far = eye ? Math.hypot(...view) : 1;
      return place.map((value, axis) => value + view[axis] / far * closer);
    };
    return [
      corner(from, deepFrom, -alongX - alongY, -alongY + alongX),
      corner(from, deepFrom, -alongX + alongY, -alongY - alongX),
      corner(to, deepTo, alongX + alongY, alongY - alongX),
      corner(to, deepTo, alongX - alongY, alongY + alongX)
    ];
  }
  //#endregion

  /** writes its vertices through the numbers of #placeNow */
  #emitPlaced(push, m) {
    const src = this.#verts;
    const count = src.length;
    const [out, start] = push.reserve ? push.reserve(this.sheet.tex, count) : [new Array(count), 0];
    const right = [m[0], m[4], m[8]];
    const up = [m[1], m[5], m[9]];
    const back = [m[2], m[6], m[10]];
    const cross = ([ax, ay, az], [bx, by, bz]) => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const sideX = cross(up, back);
    const sideY = cross(back, right);
    const sideZ = cross(right, up);
    const isMirrored = right[0] * sideX[0] + right[1] * sideX[1] + right[2] * sideX[2] < 0;
    for(let i = 0; i < count; i += VERT) {
      const at = start + i;
      const [nx, ny, nz] = [src[i + 5], src[i + 6], src[i + 7]];
      const normal = sideX.map((value, axis) => value * nx + sideY[axis] * ny + sideZ[axis] * nz);
      const length = Math.hypot(nx, ny, nz) / (Math.hypot(...normal) || 1) * (isMirrored ? -1 : 1);
      for(let axis = 0; axis < 3; axis++) {
        const row = axis * 4;
        out[at + axis] = m[row] * src[i] + m[row + 1] * src[i + 1] + m[row + 2] * src[i + 2] + m[row + 3];
        out[at + 5 + axis] = normal[axis] * length;
      }
      out[at + 3] = src[i + 3];
      out[at + 4] = src[i + 4];
      for(let q = 8; q < VERT; q++) out[at + q] = src[i + q];
    }
    if(!push.reserve) push.raw(this.sheet.tex, out);
  }

  /**
   * Cube faces for a set of voxels; faces between two voxels are skipped.
   * A voxel with `color` ('#hex' or [r, g, b, a]) is a flat colored cube (no sheet needed); `tint` tints a textured one.
   * opts: ao (0..1 corner darkening, 0 = off), solid (x, y, z) => bool for neighbours outside this list (chunks)
   * @param {Sheet} sheet
   * @param {Array<{x, y, z, top, side, bottom?}>} voxels frames per face: top, bottom, north (-z), south (+z),
   *   east (+x), west (-x); walls fall back to side, then all, then top; top / bottom to all, then side
   * @param {number} unit world size of one voxel
   * @param {number[]} origin offset of the local origin (dynamic meshes rotate around it)
   */
  static voxels(sheet, voxels, unit = 16, origin = [0, 0, 0], { ao = 0, solid = null } = {}) {
    const key = (x, y, z) => x + ',' + y + ',' + z, filled = new Set(voxels.map(v => key(v.x, v.y, v.z)));
    const has = solid ?? ((x, y, z) => filled.has(key(x, y, z)));
    const out = [], u = unit, [ox, oy, oz] = origin;
    const faces = [
      // neighbour offset, normal, corners (unit cube, top-left first as seen from outside)
      [[0, 1, 0], [0, 1, 0], [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], 'top'],
      [[0, -1, 0], [0, -1, 0], [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]], 'bottom'],
      [[0, 0, 1], [0, 0, 1], [[0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1]], 'south'],
      [[0, 0, -1], [0, 0, -1], [[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]], 'north'],
      [[1, 0, 0], [1, 0, 0], [[1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 1]], 'east'],
      [[-1, 0, 0], [-1, 0, 0], [[0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0]], 'west']
    ];
    const frameOf = (v, kind) => kind === 'top' || kind === 'bottom' ? v[kind] ?? v.all ?? v.side : v[kind] ?? v.side ?? v.all ?? v.top;
    for(const v of voxels) {
      const color = v.color ? (typeof v.color === 'string' ? Num.color(v.color) : v.color) : v.tint ?? Renderer.WHITE;
      for(const [[dx, dy, dz], n, corners, kind] of faces) {
        if(has(v.x + dx, v.y + dy, v.z + dz)) continue;
        const uv = v.color || !sheet?.uv ? [0, 0, 1, 1] : sheet.uv(frameOf(v, kind), false, 0.01);
        const pts = corners.map(([cx, cy, cz]) => [(v.x + cx) * u - ox, (v.y + cy) * u - oy, (v.z + cz) * u - oz]);
        if(!ao) { pushQuad(out, ...pts, uv, n, color); continue; }
        // corner occlusion: the two side neighbours and the diagonal one in the layer in front of the face
        const axes = [0, 1, 2].filter(a => !n[a]), front = [v.x + dx, v.y + dy, v.z + dz];
        const shade = corners.map(c => {
          const [a, b] = axes.map(i => { const d = [0, 0, 0]; d[i] = c[i] ? 1 : -1; return d; });
          const at = d => has(front[0] + d[0], front[1] + d[1], front[2] + d[2]);
          const s1 = at(a), s2 = at(b), occ = s1 && s2 ? 3 : s1 + s2 + at([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
          return 1 - ao * occ / 3;
        });
        MeshNode.#quad(out, pts, uv, n, shade.map(k => [color[0] * k, color[1] * k, color[2] * k, color[3]]));
      }
    }
    return out;
  }

  /** every cube of `size` voxels a side -> one voxel with their mean color (or the look most of them have) */
  static merge(voxels, size) {
    if(size === 1) return voxels;
    const cells = new Map();
    for(const v of voxels) {
      const [x, y, z] = [v.x, v.y, v.z].map(c => Math.floor(c / size)), key = `${x},${y},${z}`;
      if(!cells.has(key)) cells.set(key, { x, y, z, parts: [] });
      cells.get(key).parts.push(v);
    }
    const enough = size * size * size / 4;                        // a thin trunk stays, a lone corner goes
    const full = [...cells.values()].filter(cell => cell.parts.length >= enough);
    return (full.length ? full : [...cells.values()]).map(({ x, y, z, parts }) => ({ ...MeshNode.#blend(parts), x, y, z }));
  }

  static #blend(parts) {
    const colored = parts.filter(v => v.color);
    if(colored.length * 2 < parts.length) return parts.find(v => !v.color);
    const sum = [0, 0, 0, 0];
    for(const { color } of colored) {
      const rgba = typeof color === 'string' ? Num.color(color) : color;
      for(let i = 0; i < 4; i++) sum[i] += rgba[i] ?? 1;
    }
    return { color: sum.map(value => value / colored.length) };
  }

  /** quad with one tint per corner; splits along the brighter diagonal so ao gradients stay smooth */
  static #quad(out, p, [u0, v0, u1, v1], n, t) {
    const r = [Math.min(u0, u1), Math.min(v0, v1), Math.max(u0, u1), Math.max(v0, v1)], uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    const v = i => out.push(...p[i], ...uv[i], ...n, ...t[i], ...r);
    const flip = t[0][0] + t[2][0] < t[1][0] + t[3][0];
    for(const i of flip ? [0, 1, 3, 1, 2, 3] : [0, 1, 2, 0, 2, 3]) v(i);
  }

  /**
   * Voxels from text layers (bottom layer first; each layer is rows north to south, chars west to east):
   * { palette: { char: '#hex' | frame | { top, side, ... } }, layers: [[rows], ...] }. '.' and ' ' are empty.
   */
  static layers({ palette, layers }) {
    const out = [];
    layers.forEach((rows, y) => rows.forEach((line, z) => [...line].forEach((ch, x) => {
      const p = palette[ch];
      if(p === undefined) return;
      out.push({ x, y, z, ...(typeof p === 'string' ? { color: p } : typeof p === 'number' ? { all: p } : p) });
    })));
    return out;
  }

  /** MagicaVoxel .vox (base64 or bytes), first model -> colored voxels (vox z is up; y becomes depth) */
  static vox(data) {
    const bin = typeof data === 'string' ? Uint8Array.from(atob(data), c => c.charCodeAt(0)) : new Uint8Array(data);
    const dv = new DataView(bin.buffer, bin.byteOffset), id = i => String.fromCharCode(...bin.subarray(i, i + 4));
    let size = null, cells = null, pal = null;
    for(let i = 8; i < bin.length;) {
      const name = id(i), len = dv.getInt32(i + 4, true), kids = dv.getInt32(i + 8, true), body = i + 12;
      if(name === 'SIZE' && !size) size = [0, 4, 8].map(o => dv.getInt32(body + o, true));
      else if(name === 'XYZI' && !cells) cells = Array.from({ length: dv.getInt32(body, true) }, (_, k) => bin.subarray(body + 4 + k * 4, body + 8 + k * 4));
      else if(name === 'RGBA') pal = Array.from({ length: 256 }, (_, k) => [...bin.subarray(body + k * 4, body + k * 4 + 4)].map(c => c / 255));
      i = body + len + (name === 'MAIN' ? 0 : kids);
    }
    return (cells ?? []).map(([x, y, z, c]) => ({ x, y: z, z: size[1] - 1 - y, color: pal?.[c - 1] ?? [0.7, 0.7, 0.7, 1] }));
  }
}

/** decaying random offset (camera shake) */
class Shake {
  offset = [0, 0];
  #s = 0;
  #t = 0;
  #d = 1;
  start(strength, duration) { this.#s = Math.max(this.#s * this.#t / this.#d, strength); this.#t = this.#d = duration; }
  update(dt) {
    if(this.#t <= 0) { this.offset = [0, 0]; return; }
    this.#t = Math.max(0, this.#t - dt);
    const k = this.#s * this.#t / this.#d;
    this.offset = [(Math.random() * 2 - 1) * k, (Math.random() * 2 - 1) * k];
  }
}

/**
 * What both cameras share: parts, small classes that change the view after the camera moved (see plugins/camerawork.js).
 * A part has onUpdate(dt) and writes into `extra`, which is added to the camera and starts from 0 every step, so
 * effects add up and never drift.
 */
class CameraRig {
  /** added to the view this step: x, y, z (world units), yaw, pitch, roll, fov (degrees), distance, zoom (2d) */
  extra = CameraRig.none();
  #parts = [];

  static none() { return { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 0, distance: 0, zoom: 0 }; }

  /** attaches a part; opts are assigned onto it before onAttach() */
  use(Cls, opts = {}) {
    const part = new Cls();
    part.camera = this;
    Object.assign(part, opts);
    this.#parts.push(part);
    part.onAttach?.();
    return this;
  }

  /** the first part of a class, or null */
  part(Cls) { return this.#parts.find(part => part instanceof Cls) ?? null; }

  /** takes the parts of a class off */
  drop(Cls) {
    this.#parts = this.#parts.filter(part => !(part instanceof Cls));
    return this;
  }

  /** runs the parts; each camera calls it at the end of its update */
  runParts(dt) {
    if(!this.#parts.length) return;
    Object.assign(this.extra, CameraRig.none());
    for(const part of this.#parts) if(part.enabled !== false) part.onUpdate?.(dt);
  }
}

class Camera2D extends CameraRig {
  position = new Vec2();
  zoom = 1;                                          // 2 = everything twice as big
  target = null;
  effects = null;                                    // post effects seen through this camera (see Effects); null = the scene's

  lag = 0;                                           // 0 = locked; else damping rate
  offset = [0, 0];
  bounds = null;                                     // { minX, maxX, minY, maxY }: the view stays inside (see Tilemap.area)
  deadzone = [0, 0];                                 // [w, h] box the target moves in before the view follows
  lookahead = 0;                                     // px the view leads in the direction the target moves
  #ahead = 0;
  #last = null;

  follow(node, { lag = this.lag, offset = this.offset } = {}) {
    Object.assign(this, { target: node, lag, offset });
    this.update();
    return this;
  }

  update(dt = 0) {
    this.shaking.update(dt);
    this.#track(dt);
    this.runParts(dt);
  }

  #track(dt) {
    if(!this.target) return;
    const c = this.target.center ?? this.target.position;
    let x = c.x + this.offset[0], y = c.y + this.offset[1];
    if(this.lookahead && dt) {
      const vx = this.#last === null ? 0 : (c.x - this.#last) / dt;
      this.#ahead = Num.damp(this.#ahead, Num.clamp(vx * 0.4, -this.lookahead, this.lookahead), 3, dt);
      x += this.#ahead;
    }
    this.#last = c.x;
    const [dw, dh] = this.deadzone, p = this.position;
    if(dw) x = x > p.x + dw / 2 ? x - dw / 2 : x < p.x - dw / 2 ? x + dw / 2 : p.x;
    if(dh) y = y > p.y + dh / 2 ? y - dh / 2 : y < p.y - dh / 2 ? y + dh / 2 : p.y;
    if(!this.lag || !dt) this.position.set(x, y);
    else this.position.set(Num.damp(this.position.x, x, this.lag, dt), Num.damp(this.position.y, y, this.lag, dt));
  }

  /**
   * Sub-pixel phase of the followed sprite's drawn corner. The view snaps with this phase so the sprite keeps a
   * steady screen pixel: rounding the sprite and the view apart makes it jitter by 1 px while the camera lags
   * or the follow point has a half pixel (odd widths).
   */
  #phase() {
    const t = this.target;
    if(!Renderer.snap || !t || t.left === undefined || (t.scale ?? 1) !== 1 || t.angle) return [0, 0];
    return [t.left - Math.round(t.left), t.top - Math.round(t.top)];
  }

  view(w, h) {
    const r = Renderer.snap ? Math.round : v => v, [fx, fy] = this.#phase(), zoom = Math.max(this.zoom + this.extra.zoom, 0.01);
    if(zoom !== 1) {
      w /= zoom;
      h /= zoom;
    }
    let x = r(this.position.x + this.extra.x - w / 2 - fx), y = r(this.position.y + this.extra.y + h / 2 - fy);
    const b = this.bounds;
    if(b) {
      x = b.maxX - b.minX <= w ? r((b.minX + b.maxX - w) / 2) : Num.clamp(x, b.minX, b.maxX - w);
      y = b.maxY - b.minY <= h ? r((b.minY + b.maxY + h) / 2) : Num.clamp(y, b.minY + h, b.maxY);
    }
    const [sx, sy] = this.shaking.offset;
    return { minX: x + sx, maxX: x + w + sx, minY: y - h + sy, maxY: y + sy };
  }

  /** shakes the view by up to `strength` px, fading over `duration` seconds */
  shake(strength = 4, duration = 0.3) { this.shaking.start(strength, duration); return this; }
  shaking = new Shake();
}

/**
 * Diorama camera.
 * - 'perspective': looks at `at` from `distance`, tilted down by `pitch`, turned by `yaw` (degrees).
 * - 'ortho'      : orthographic at yaw / pitch, `size` world units tall (Fez-style side views).
 * - 'oblique'    : pixel-exact 3/4 view for pixel art: 1 world unit = 1 pixel on the ground and on
 *                  upright faces (screen y = height - depth), snapped to the pixel grid. No scaling,
 *                  so texels never squash or tear; depth still sorts and lights still work in 3D.
 */
class Camera3D extends CameraRig {
  at = new Vec3();
  target = null;
  effects = null;                                    // post effects seen through this camera (see Effects); null = the scene's
  projection = 'perspective';
  fov = 28;
  /** 'perspective': the least degrees seen from side to side; on a narrow, upright screen the fov grows until they fit (0 = off) */
  across = 0;
  #fovNow = null;
  pitch = 50;
  yaw = 0;
  distance = 400;
  near = 10;
  far = 4000;
  lag = 0;                                           // 0 = locked; else damping rate (8 = soft)
  offset = [0, 0, 0];                                // added to the followed point (look above the head, ...)
  /**
   * null = fixed angles; 'orbit' = drag to turn, wheel to zoom; 'first' = the eye sits at the target
   * (+ offset) and the mouse looks around (pointer lock, or drag)
   */
  rig = null;
  sensitivity = 0.25;                                // degrees per mouse px
  pitchRange = [-80, 85];
  zoomRange = [40, 1200];
  keys = null;                                       // orbit: [left, right] actions that turn the view
  turnSpeed = 120;                                   // degrees per second for those keys

  follow(node, { lag = this.lag, offset = this.offset } = {}) {
    this.target = node;
    this.lag = lag;
    this.offset = offset;
    const [x, y, z] = this.#goal();
    this.at.set(x, y, z);
    if(this.rig === 'first') this.#look();
    return this;
  }

  /** camera presets for the 3d rigs: orbit({ yaw, pitch, distance }) / first({ height }) */
  orbit(opts = {}) { Object.assign(this, { rig: 'orbit', projection: 'perspective' }, opts); return this; }
  first({ height = 12, ...opts } = {}) {
    Object.assign(this, { rig: 'first', projection: 'perspective', offset: [0, height, 0], pitch: 0, bias: 0 }, opts);
    Input.lockOnClick();
    return this;
  }

  #goal() {
    const f = this.target.feet3 ?? this.target.position, [ox, oy, oz] = this.offset;
    return [f.x + ox, f.y + oy, f.z + oz];
  }

  /** the fov of the last picture: `fov`, or more where `across` asks for it */
  get fovNow() { return this.across && this.#fovNow ? this.#fovNow : this.fov; }

  /** fov that shows `across` degrees from side to side in a view this wide; never under `fov`, never over 120 */
  #fovFor(aspect) {
    if(!this.across) return this.fov;
    const needed = 2 * Math.atan(Math.tan(Num.rad(Math.min(this.across, 160)) / 2) / aspect) * 180 / Math.PI;
    return this.#fovNow = Math.max(this.fov, Math.min(needed, 120));
  }

  /** the point it looks at with this step's `extra` */
  get focus() { return [this.at.x + this.extra.x, this.at.y + this.extra.y, this.at.z + this.extra.z]; }
  #yawNow() { return Num.rad(this.yaw + this.extra.yaw); }
  #pitchNow() { return Num.rad(this.pitch + this.extra.pitch); }

  /** first person: keep the eye on the goal point, `at` one unit along the view */
  #look() {
    const [x, y, z] = this.#goal(), p = Num.rad(this.pitch), w = Num.rad(this.yaw);
    this.distance = 1;
    this.at.set(x - Math.sin(w) * Math.cos(p), y - Math.sin(p), z - Math.cos(w) * Math.cos(p));
  }

  #steer(dt) {
    const m = Input.mouse;
    if(this.rig === 'first') Input.lockOnClick();
    if(this.keys) this.yaw += ((Input.down(this.keys[0]) ? 1 : 0) - (Input.down(this.keys[1]) ? 1 : 0)) * this.turnSpeed * dt;
    if(this.rig === 'orbit' && m.wheel) this.distance = Num.clamp(this.distance * 1.15 ** m.wheel, ...this.zoomRange);
    if(!(m.locked || Input.pointer.down) || (!m.dx && !m.dy)) return;
    this.yaw -= m.dx * this.sensitivity;
    this.pitch = Num.clamp(this.pitch + m.dy * this.sensitivity, ...this.pitchRange);
  }

  /** world ray under a screen point (logical px from the top-left of a w x h view): { origin, dir } */
  ray(sx, sy, w, h) {
    const inv = Mat4.invert(this.matrix(w, h)), x = sx / w * 2 - 1, y = 1 - sy / h * 2;
    const a = Mat4.apply(inv, [x, y, -1]), b = Mat4.apply(inv, [x, y, 1]);
    return { origin: a, dir: b.map((v, i) => v - a[i]) };
  }

  /** ground-plane unit vector the camera looks along (x, z) */
  get forward() { const y = Num.rad(this.yaw + this.extra.yaw); return [-Math.sin(y), 0, -Math.cos(y)]; }

  /** shakes the view by up to `strength` screen px, fading over `duration` seconds */
  shake(strength = 4, duration = 0.3) { this.shaking.start(strength, duration); return this; }
  shaking = new Shake();
  roll = 0;                                          // degrees around the view axis (dutch angle)

  /** roll and shake applied in clip space, so they work with every projection */
  #post(m, w, h) {
    const [sx, sy] = this.shaking.offset;
    if(!this.roll && !this.extra.roll && !sx && !sy) return m;
    const a = Num.rad(this.roll + this.extra.roll), c = Math.cos(a), s = Math.sin(a), k = w / h;
    return Mat4.mul(new Float32Array([c, s * k, 0, 0, -s / k, c, 0, 0, 0, 0, 1, 0, sx * 2 / w, -sy * 2 / h, 0, 1]), m);
  }

  update(dt = 0) {
    this.shaking.update(dt);
    if(this.rig) this.#steer(dt);
    this.#track(dt);
    this.runParts(dt);
  }

  #track(dt) {
    if(!this.target) return;
    if(this.rig === 'first') { this.#look(); return; }
    const [x, y, z] = this.#goal();
    if(!this.lag || !dt) { this.at.set(x, y, z); return; }
    this.at.set(Num.damp(this.at.x, x, this.lag, dt), Num.damp(this.at.y, y, this.lag, dt), Num.damp(this.at.z, z, this.lag, dt));
  }

  get eye() {
    const p = Num.rad(this.pitch + this.extra.pitch), y = Num.rad(this.yaw + this.extra.yaw), d = this.distance + this.extra.distance;
    const [ax, ay, az] = this.focus;
    return [ax + Math.sin(y) * Math.cos(p) * d, ay + Math.sin(p) * d, az + Math.cos(y) * Math.cos(p) * d];
  }

  /** world units upright sprites are pulled toward the viewer, so feet in front of a wall front stay in front */
  bias = 8;

  /** offset that moves a point `d` toward the viewer without moving it on screen */
  toward(d = this.bias) {
    if(this.projection === 'oblique') return [0, d, d];          // keeps screen y = y - z
    const e = this.eye, [ax, ay, az] = this.focus, v = [e[0] - ax, e[1] - ay, e[2] - az], l = Math.hypot(...v) || 1;
    return v.map(c => c / l * d);
  }

  /** view height in world units for 'ortho' (1 unit = 1 pixel when it equals the resolution height) */
  size = 180;

  /** camera's right vector on the ground plane (billboards spread along it) */
  get right() { const y = Num.rad(this.yaw + this.extra.yaw); return [Math.cos(y), 0, -Math.sin(y)]; }

  /** camera's up vector in the world; null in 'oblique', where upright sprites already show at their drawn shape */
  get up() {
    if(this.projection === 'oblique') return null;
    const pitch = Num.rad(this.pitch + this.extra.pitch), yaw = Num.rad(this.yaw + this.extra.yaw);
    return [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)];
  }

  /** height factor for upright sprites so they keep their drawn proportions */
  get stretch() {
    if(this.projection === 'oblique' || this.projection === 'ortho' || this.rig === 'first') return 1;
    return Math.min(1 / Math.cos(Num.rad(this.pitch + this.extra.pitch)), 2);
  }

  /** @param {number} w view width in pixels  @param {number} h  @param {number} ss supersample (pixel grid = 1/ss) */
  matrix(w, h, ss = 1) { return this.#post(this.#base(w, h, ss), w, h); }

  #base(w, h, ss) {
    if(this.projection === 'oblique') {
      // snapped with the followed sprite's sub-pixel phase, so it keeps a steady pixel (no 1 px jitter while lagging)
      const snap = v => Math.round(v * ss) / ss, R = this.far, t = this.target, sprite = t?.left !== undefined && !t.billboard && t.feet !== undefined;
      const fx = sprite ? t.left - snap(t.left) : 0, sy = sprite ? t.position.y + t.top - t.feet : 0, fy = sprite ? sy - snap(sy) : 0;
      const ax = snap(this.at.x - fx) + fx, az = snap(this.at.z), ay = az + snap(this.at.y - this.at.z - fy) + fy;
      // screen x = x, screen y = y - z, depth: larger y + z is nearer the viewer
      return new Float32Array([
        2 / w, 0, 0, 0,
        0, 2 / h, -1 / R, 0,
        0, -2 / h, -1 / R, 0,
        -ax * 2 / w, (az - ay) * 2 / h, (az + ay) / R, 1
      ]);
    }
    if(this.projection === 'ortho') {
      const hh = this.size / 2, hw = hh * w / h, px = this.size / h / ss;     // world units per target pixel
      const snap = v => Math.round(v / px) * px, at = this.focus.map(snap);
      const p = this.#pitchNow(), y = this.#yawNow(), d = this.distance + this.extra.distance;
      const eye = [at[0] + Math.sin(y) * Math.cos(p) * d, at[1] + Math.sin(p) * d, at[2] + Math.cos(y) * Math.cos(p) * d];
      return Mat4.mul(Mat4.ortho(-hw, hw, -hh, hh, this.near, this.far), Mat4.lookAt(eye, at));
    }
    const proj = Mat4.perspective(Num.rad(this.#fovFor(w / h) + this.extra.fov), w / h, this.near, this.far);
    return Mat4.mul(proj, Mat4.lookAt(this.eye, this.focus));
  }
}
//#endregion

//#region [ Views and mirrors ]
/**
 * Another camera drawn into a texture: TV screens, security feeds, picture in picture, minimaps.
 * opts: camera (a Camera3D / Camera2D, or props for a new one over the engine's camera settings, without its rig),
 * size [w, h] px, every (frames between redraws), background, mirrors (draw mirrors in it too, default false),
 * reflect (a plane [nx, ny, nz, d]: the camera sees the world flipped through it, cut below it; water reflections),
 * match (0..1: size and framing follow the main frame at that fraction, for screen-space lookups; overrides size),
 * effects (post effects on its picture, set on its camera: camera.effects; not on reflect views).
 * Read it with view.texture (a sheet texture), view.sheet (sprites: new SpriteNode(view.sheet)) or view.screen(...).
 */
class View {
  enabled = true;

  constructor(scene, { camera = {}, size = [160, 90], every = 1, background = null, mirrors = false, reflect = null, match = 0, effects = null } = {}) {
    this.scene = scene;
    this.match = match;
    this.size = size;
    this.every = Math.max(1, every);
    this.background = background;
    this.mirrors = mirrors;
    this.reflect = reflect;
    if(camera instanceof Camera3D || camera instanceof Camera2D) this.camera = camera;
    else if(scene.engine?.mode === '2d') this.camera = Object.assign(new Camera2D(), camera);
    else {
      const { rig, keys, ...base } = scene.engine?.camera ?? {};
      this.camera = Object.assign(new Camera3D(), base, camera);
    }
    if(effects) this.camera.effects = effects;
    this.texture = { gl: null, w: size[0], h: size[1] };   // gl swaps between two targets each redraw
    this.sheet = new Sheet('view', { frame: size, pivot: [0.5, 0.5] }, this.texture);
  }

  /**
   * a panel showing the view in the 3d world, standing on `at` (its bottom middle), facing rotY (0 = toward +z).
   * size [w, h] world units; glow: unlit like a screen (default); dynamic: can move and turn later. Returns the MeshNode.
   */
  screen({ at = [0, 0, 0], size = [32, 18], rotY = 0, glow = true, dynamic = false } = {}) {
    const [w, h] = size, r = dynamic ? 0 : Num.rad(rotY), c = Math.cos(r), s = Math.sin(r), k = glow ? 2 : 1;
    const o = dynamic ? [0, 0, 0] : at, q = (side, y) => [o[0] + c * w / 2 * side, o[1] + y, o[2] - s * w / 2 * side];
    const verts = [];
    pushQuad(verts, q(-1, h), q(1, h), q(1, 0), q(-1, 0), [0, 0, 1, 1], [s * k, 0, c * k]);
    const node = this.scene.add(new MeshNode(this.sheet, verts, { dynamic, live: false }));
    if(dynamic) { node.at(...at); node.rotY = rotY; }
    return node;
  }

  /** stops drawing it, drops it from the scene and frees its GPU targets */
  remove() {
    this.scene.views = this.scene.views.filter(v => v !== this);
    this.scene.engine?.renderer.freeView(this);
    this.texture.gl = null;
  }
}

/**
 * A flat mirror. 2.5d / 3d: the room is drawn again, reflected through its plane, inside its rectangle.
 * position = middle of the glass; size [w, h] world units; facing: rotY (degrees, 0 = toward +z) or normal [x, y, z]
 * (puddles on the floor: [0, 1, 0]). Place it on a wall's face. tint: [r, g, b, a] or '#hex' over the reflection
 * (dirty or colored glass, alpha = how much); hide: tags left out of the reflection (a vampire: ['player']);
 * name: nodes with onlyIn = this name (or 'mirror') appear only in it, never in the room (the mirror trick: a ghost,
 * a changed room). Mirror.max mirrors draw per frame, nearest first; mirrors don't show other mirrors.
 * 2d: a reflection strip under a line at position.y (water, a wet floor): size [w, h] downward from it, what stands
 * above flipped into it, colored by tint's rgb, at `strength` opacity.
 */
class Mirror extends Node {
  static max = 4;
  size = [32, 48];
  strength = 0.5;
  rotY = 0;
  normal = null;
  tint = [0.85, 0.92, 1, 0.12];
  hide = [];
  name = '';

  constructor({ at, ...opts } = {}) {
    super();
    Object.assign(this, opts);
    if(typeof this.tint === 'string') this.tint = Num.color(this.tint);
    if(at) this.at(...at);
  }

  /** unit normal the glass faces */
  get n() {
    if(this.normal) { const l = Math.hypot(...this.normal) || 1; return this.normal.map(v => v / l); }
    const r = Num.rad(this.rotY);
    return [Math.sin(r), 0, Math.cos(r)];
  }
  #d() { const n = this.n, p = this.position; return -(n[0] * p.x + n[1] * p.y + n[2] * p.z); }

  /** right and up on the glass */
  #basis() {
    const n = this.n, ref = Math.abs(n[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0];
    const r = [ref[1] * n[2] - ref[2] * n[1], ref[2] * n[0] - ref[0] * n[2], ref[0] * n[1] - ref[1] * n[0]], l = Math.hypot(...r) || 1;
    const right = r.map(v => v / l);
    return [right, [n[1] * right[2] - n[2] * right[1], n[2] * right[0] - n[0] * right[2], n[0] * right[1] - n[1] * right[0]]];
  }

  /** glass corners (top-left, top-right, bottom-right, bottom-left), a hair in front of the wall */
  corners() {
    const n = this.n, [r, u] = this.#basis(), [w, h] = this.size, p = this.position;
    const c = [p.x + n[0] * 0.2, p.y + n[1] * 0.2, p.z + n[2] * 0.2];
    const at = (sx, sy) => c.map((v, i) => v + r[i] * w / 2 * sx + u[i] * h / 2 * sy);
    return [at(-1, 1), at(1, 1), at(1, -1), at(-1, -1)];
  }

  /** world box around the glass (culling) */
  box() {
    const q = this.corners();
    return { min: [0, 1, 2].map(i => Math.min(...q.map(p => p[i]))), max: [0, 1, 2].map(i => Math.max(...q.map(p => p[i]))) };
  }

  faces(eye) { const n = this.n; return n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2] + this.#d() > 0; }

  /** clip plane for the reflected room: keeps what is in front of the glass (and off the wall it hangs on) */
  plane() { return [...this.n, this.#d() - 0.5]; }

  /** reflection through the glass plane (column-major) */
  reflection() { return Mat4.reflect([...this.n, this.#d()]); }

  /** is node drawn in this mirror? */
  shows(node) {
    if(node === this || this.hide.some(t => node.has(t))) return false;
    if(!node.reflected) return false;
    return !node.onlyIn || node.onlyIn === 'mirror' || node.onlyIn === this.name;
  }
}
//#endregion

//#region [ Scene ]
/**
 * Uniform grid over ground-plane boxes (x right, y north), rebuilt at the start of each step, so collision
 * queries only look at nearby nodes. Nodes bigger than BIG cells sit in a list every query sees.
 */
class SpatialHash {
  static MIN = 32;                                  // scenes with fewer nodes scan them all (cheaper)
  static BIG = 64;                                  // cells a node may cover before it goes in the always list
  #cells = new Map();
  #big = [];
  #all = [];

  constructor(cell) { this.cell = cell; }

  clear() { this.#cells.clear(); this.#big.length = 0; this.#all.length = 0; }

  #range(b, pad) {
    const s = this.cell;
    return [Math.floor((b.minX - pad) / s), Math.floor((b.maxX + pad) / s), Math.floor((b.minY - pad) / s), Math.floor((b.maxY + pad) / s)];
  }

  insert(n) {
    if(n instanceof Tilemap) return;
    const b = n.bounds();
    if(!b || !isFinite(b.minX)) return;
    this.#all.push(n);
    const [c0, c1, r0, r1] = this.#range(b, 0);
    if((c1 - c0 + 1) * (r1 - r0 + 1) > SpatialHash.BIG) { this.#big.push(n); return; }
    for(let r = r0; r <= r1; r++) {
      for(let c = c0; c <= c1; c++) {
        const k = c * 65536 + r;
        const list = this.#cells.get(k);
        if(list) list.push(n);
        else this.#cells.set(k, [n]);
      }
    }
  }

  /** nodes whose box (at the last rebuild) lies within pad of b; a query wider than the scene gets every node */
  query(b, pad = 0) {
    const [c0, c1, r0, r1] = this.#range(b, pad);
    if((c1 - c0 + 1) * (r1 - r0 + 1) > this.#cells.size) return new Set(this.#all);
    const out = new Set(this.#big);
    for(let r = r0; r <= r1; r++) for(let c = c0; c <= c1; c++) for(const n of this.#cells.get(c * 65536 + r) ?? []) out.add(n);
    return out;
  }
}

class Scene {
  engine = null;
  name = '';
  nodes = [];
  camera = new Camera2D();
  clock = new Clock();
  background = '#000000';
  ambient = '#FFFFFF';                              // 2.5d light with no lamps around
  sun = null;                                       // 2.5d: { dir: toward the sun, color, intensity }
  player = null;                                    // the controlled node: switches, pickups and chasers look at it
  effects = null;                                   // post effects for this scene (see Effects); null = the engine's
  fog = null;                                       // 2.5d / 3d: { color (default: background), near, far } in world units
  cull = true;                                      // 2.5d / 3d: skip what is out of view (and out of the sun's area)
  lodFade = 0;                                      // seconds a node's `lod` switch cross-fades (0 = at once)
  nearFirst = false;                                // 2.5d / 3d: static meshes near the camera draw first (faster where walls hide walls)
  busy = false;                                     // true during cut(): controls stop reading input
  signals = {};                                     // id -> Device (switches register here; gates read them)
  grid = null;                                      // VoxelGrid of solid voxels (3d bodies and rays)
  views = [];                                       // other cameras drawn into textures (see View)
  watching = null;                                  // a View or camera the main view shows instead of `camera` (see watch)
  dim = 1;                                          // main view brightness (watch fades through it)
  autoBounds = true;                                // 2d: the first tilemap becomes camera.bounds (unless set)
  hashCell = 64;                                    // spatial hash cell (ground units) for collision queries; 0 = off
  hashMargin = 24;                                  // how far a node may move within a step and still be found
  #order = 0;
  #events = {};
  #disposers = [];
  #hash = null;
  #maps = [];

  get time() { return this.clock; }

  /** is the device (or trigger) with this id on? */
  signal(id) { return !!this.signals[id]?.on; }

  /** listens to a scene event (triggers, pickups, portals or your own emit); returns the function that stops it */
  on(name, fn) {
    (this.#events[name] ??= []).push(fn);
    return () => this.#events[name] = this.#events[name].filter(f => f !== fn);
  }
  emit(name, ...args) { for(const fn of this.#events[name] ?? []) fn(...args); }

  /** invisible zone at a world point running a Trigger (a Portal when opts has go / to); returns the node */
  trigger(at, opts = {}) {
    const Cls = opts.go || opts.to ? Portal : Trigger;
    return this.add(new Node()).at(...at).use(Cls, { flat: true, ...opts });
  }

  /** hands control to node: its Control behaviors wake, every other node's sleep; the camera follows it */
  control(node, follow = {}) {
    this.player = node;
    for(const n of this.nodes) for(const c of n.behaviors(Control)) c.active = n === node;
    this.camera.follow(node, follow);
    return node;
  }

  /** fade out, run fn (may change scene), fade back in; input-driven controls pause meanwhile */
  async cut(fn, { out = 0.4, hold = 0, back = 0.25 } = {}) {
    const engine = this.engine;
    this.busy = true;
    await engine.fade(0, out);
    if(hold) await engine.clock.wait(hold);
    await fn?.();
    this.busy = false;
    await engine.fade(1, back);
  }

  /**
   * Ground-plane ray (2d / 2.5d): walks from (x, y) along (dx, dy) and stops at the first solid
   * tile or solid node. @returns {{ x, y, dist } | null}
   */
  ray(x, y, dx, dy, max = 400, step = 2, ignore = null, tag = null) {
    const l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, ex = x + ux * max, ey = y + uy * max;
    const span = { minX: Math.min(x, ex) - 1, maxX: Math.max(x, ex) + 1, minY: Math.min(y, ey) - 1, maxY: Math.max(y, ey) + 1 };
    const targets = [], solids = [];                   // what the segment can hit, with boxes taken once
    for(const n of this.#candidates(span)) {
      if(n === ignore || !n.visible || n instanceof Tilemap || n.scene !== this) continue;
      const isTarget = tag && n.has(tag);
      if(!isTarget && !n.solid) continue;
      const o = n.bounds();
      if(o) (isTarget ? targets : solids).push([n, o]);
    }
    for(let d = step; d <= max; d += step) {
      const px = x + ux * d, py = y + uy * d, b = { minX: px - 0.5, maxX: px + 0.5, minY: py - 0.5, maxY: py + 0.5 };
      const hit = targets.find(([, o]) => Box.overlap(b, o));
      if(hit) return { x: px, y: py, dist: d, node: hit[0] };
      if(this.#maps.some(m => m.hits(b)) || solids.some(([n, o]) => Box.overlap(b, o) && (!n.touchesBox || n.touchesBox(b)))) {
        return { x: px, y: py, dist: d, node: null };
      }
    }
    return null;
  }

  /** ground-plane shot from a node along the camera's view (3d) or its facing: first `tag` node hit before a wall */
  shoot(from, tag, max = 400) {
    const c = from.center, f = this.camera.forward ?? [from.behavior(Control)?.facing ?? 1, 0, 0];
    return this.ray(c.x, c.y, f[0], -f[2], max, 2, from, tag)?.node ?? null;
  }

  /** line of sight between two sprites' centers (ground plane) */
  sees(a, b, max = Infinity) {
    const p = a.center, q = b.center, dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
    if(d > max) return false;
    const hit = this.ray(p.x, p.y, dx, dy, d, 2, a);
    return !hit || (b.bounds() && Box.overlap({ minX: hit.x, maxX: hit.x, minY: hit.y, maxY: hit.y }, b.bounds()));
  }

  add(...nodes) {
    for(const n of nodes) {
      n.scene = this;
      n.order = this.#order++;
      this.nodes.push(n);
      if(n instanceof Tilemap) this.#maps.push(n);
      this.#hash?.insert(n);
      n.attached?.();
    }
    return nodes[0];
  }

  /** runs fn(scene) once when the scene goes away (go / pop): DOM, listeners, GL objects; returns fn */
  onDispose(fn) { this.#disposers.push(fn); return fn; }

  /**
   * called by the engine when the scene leaves the stack: every node's dispose(), views freed, post passes of this
   * scene (not shared with the engine's effects) get dispose(gl), then onDispose callbacks and Beyond's 'exit' event
   */
  dispose() {
    const r = this.engine?.renderer;
    for(const n of this.nodes) n.dispose();
    for(const v of this.views.slice()) v.remove();
    if(r) {
      const shared = new Set(Effects.resolve(this.engine.effects).passes ?? []);
      const mine = [this.effects, this.camera?.effects, ...this.views.map(v => v.camera?.effects)].flatMap(fx => Effects.resolve(fx).passes ?? []);
      for(const p of new Set(mine)) if(!shared.has(p)) p.dispose?.(r.gl);
    }
    for(const fn of this.#disposers.splice(0)) fn(this);
    Beyond.emit('exit', this);
  }

  /**
   * visible nodes (no tilemaps) whose box overlaps b, optionally with `tag` (or passing a filter function);
   * uses the scene's spatial hash, so it stays cheap with many nodes
   */
  near(b, tag = null) {
    const out = [];
    if(!b) return out;
    const keep = typeof tag === 'function' ? tag : tag ? n => n.has(tag) : null;
    for(const n of this.#candidates(b)) {
      if(!n.visible || n.scene !== this || (keep && !keep(n))) continue;
      const o = n.bounds();
      if(o && Box.overlap(b, o)) out.push(n);
    }
    return out;
  }

  remove(node) {
    const i = this.nodes.indexOf(node);
    if(i >= 0) this.nodes.splice(i, 1);
    if(node instanceof Tilemap) this.#maps = this.#maps.filter(m => m !== node);
    node.scene = null;
  }

  /** the scene's tilemaps, in the order they were added */
  get maps() { return this.#maps; }

  /** nodes that may overlap b: from the spatial hash on busy scenes, else every node */
  #candidates(b) {
    return this.#hash ? this.#hash.query(b, this.hashMargin) : this.nodes;
  }

  /** rebuilds the spatial hash from where nodes stand at the start of a step (small scenes skip it) */
  #rehash() {
    if(!this.hashCell || this.nodes.length < SpatialHash.MIN) { this.#hash = null; return; }
    if(this.#hash?.cell !== this.hashCell) this.#hash = new SpatialHash(this.hashCell);
    this.#hash.clear();
    for(const n of this.nodes) this.#hash.insert(n);
  }

  /** a sprite of a declared sheet; opts: frame, clip, screen, billboard, at ([x, y(, z)]), lod (see Node.lod) */
  sprite(name, { at, lod, ...opts } = {}) {
    const s = this.add(new SpriteNode(Beyond.sheet(name), opts));
    if(lod) s.lod = lod;
    return at ? s.at(at) : s;
  }
  /**
   * adds a map; key entries with `trigger: 'event' | { event, radius, once, id, go, to }` become zones (map.triggers);
   * a portal's `to` may name a spot of this map
   */
  tilemap(name) {
    const map = this.add(new Tilemap(Beyond.map(name)));
    if(this.#maps.length === 1 && this.autoBounds && this.engine?.mode === '2d' && this.camera instanceof Camera2D) this.camera.bounds ??= map.area;
    map.triggers = map.zones.map(({ col, row, trigger }) => {
      const o = typeof trigger === 'string' ? { event: trigger } : { ...trigger };
      if(typeof o.to === 'string') o.to = map.spot(o.to);
      return this.trigger(map.world((col + 0.5) * map.tw, (row + 0.5) * map.th), { radius: Math.min(map.tw, map.th) / 2, ...o });
    });
    return map;
  }
  light(opts = {}) { return this.add(Object.assign(new Light(), opts)); }

  /** another camera drawn into a texture (see View): TV screens, security feeds, picture in picture, minimaps */
  view(opts = {}) {
    const v = new View(this, opts);
    this.views.push(v);
    return v;
  }

  /** a mirror (see Mirror); 2d: a reflection strip under a water or floor line */
  mirror(opts = {}) { return this.add(new Mirror(opts)); }

  /**
   * voxel mesh: voxels = [{ x, y, z, top, side, bottom, ... } | { x, y, z, color }]; sheetName null for colored voxels.
   * unit = world size of one voxel; ao = corner darkening (0..1). Static voxels are solid by default:
   * they join scene.grid for 3d bodies and rays.
   */
  voxels(sheetName, voxels, { unit = 16, dynamic = false, origin, solid = !dynamic, ao = 0 } = {}) {
    const sheet = this.#sheet(sheetName);
    if(solid) (this.grid ??= new VoxelGrid(unit)).add(voxels);
    return this.add(new MeshNode(sheet, MeshNode.voxels(sheet, voxels, unit, origin, { ao }), { dynamic, live: false }));
  }
  #sheet(name) { return name ? Beyond.sheet(name) : { tex: this.engine.renderer.white }; }

  /** a model's vertices, built once for every node that uses them with the same options */
  static #template(model, key, build) {
    let known = Scene.#templates.get(model);
    if(!known) Scene.#templates.set(model, known = new Map());
    if(!known.has(key)) known.set(key, new Float32Array(build()));
    return known.get(key);
  }
  static #templates = new WeakMap();

  /**
   * a voxel model declared with Beyond.voxelModel, anchored at its bottom middle.
   * opts: at, unit (world size of one voxel), dynamic, rotY, solid (fills scene.grid cells it covers), ao,
   * lod: 'auto' (merges voxels that would be under 3 px; { auto: px } for another limit) or levels
   * [{ below, model | sprite | node | hide }] (see Node.lod; a `model` is drawn as tall as this one, or with its own `unit`).
   * Static models are baked where they stand.
   */
  voxelModel(name, { at = [0, 0, 0], unit = 4, dynamic = false, rotY = 0, solid = false, ao = 0.35, fps = 6, lod = null } = {}) {
    const m = Beyond.voxelDef(name), sheet = this.#sheet(m.sheet), [w, , d] = m.size;
    const origin = dynamic || !m.frames ? [w * unit / 2, 0, d * unit / 2] : [w * unit / 2 - at[0], -at[1], d * unit / 2 - at[2]];
    const build = voxels => MeshNode.voxels(sheet, voxels, unit, origin, { ao });
    const own = m.frames && !dynamic;                             // static animated models bake each frame where they stand
    const frames = own ? m.frames.map(build) : m.frames?.map((f, i) => Scene.#template(m, `${unit} ${ao} ${i}`, () => build(f)));
    const verts = frames?.[0] ?? Scene.#template(m, `${unit} ${ao}`, () => build(m.voxels));
    const node = this.add(dynamic || own ? new MeshNode(sheet, verts, { dynamic, live: false }) : MeshNode.placed(sheet, verts, at));
    if(frames) { node.frames = frames; node.fps = fps; }
    if(dynamic) node.at(...at).rotY = rotY;
    node.solid = solid;
    if(solid && !dynamic) this.#fill(node);
    if(lod) {
      const levels = lod === 'auto' || lod.auto ? this.#coarse(m, { unit, ao, fps, limit: lod.auto ?? 3 }) : this.#standIns(lod, m.size[1] * unit);
      this.#setLod(node, levels, dynamic ? null : { at, rotY: 0 });
    }
    return node;
  }

  #setLod(node, levels, place) {
    if(place) {
      for(const { node: standIn, scale = 1 } of levels) {
        standIn?.at(...place.at);
        if(standIn && !(standIn instanceof SpriteNode)) Object.assign(standIn, { rotY: place.rotY, scale });
      }
    }
    node.lod = new Lod(node, levels, { fixed: !!place });
  }

  /** levels that name a voxel or OBJ model (`model`) or a sheet (`sprite`) -> levels with a node to draw */
  #standIns(levels, height) {
    return levels.map(level => {
      if(level.sprite && !level.node) return { ...level, node: new SpriteNode(Beyond.sheet(level.sprite), { frame: level.frame, clip: level.clip, billboard: true }) };
      if(!level.model || level.node) return level;
      if(Beyond.hasModel(level.model)) return { ...level, node: this.#objCopy(level.model) };
      const m = Beyond.voxelDef(level.model);
      return { ...level, node: this.#voxelCopy(m, { unit: level.unit ?? height / m.size[1] }) };
    });
  }

  #objCopy(name) {
    const m = Beyond.modelDef(name), opts = { ...m.opts, uv: m.uv };
    const verts = Scene.#template(m, `${opts.scale ?? 1} ${opts.tint}`, () => MeshNode.obj(m.text, opts));
    return new MeshNode(m.sheet, verts, { dynamic: true, live: false });
  }

  /** a movable voxel model outside the scene; merge: voxels per side that become one */
  #voxelCopy(m, { unit, ao = 0.35, fps = 6, merge = 1 }) {
    const sheet = this.#sheet(m.sheet), [w, , d] = m.size, origin = [w * unit / 2, 0, d * unit / 2];
    const lists = m.frames ?? [m.voxels];
    const frames = lists.map((voxels, i) => Scene.#template(m, `${unit} ${ao} ${i} merge ${merge}`, () => {
      return MeshNode.voxels(sheet, MeshNode.merge(voxels, merge), unit * merge, origin, { ao });
    }));
    const node = new MeshNode(sheet, frames[0], { dynamic: true, live: false });
    if(m.frames) Object.assign(node, { frames, fps });
    return node;
  }

  /** levels of a voxel model with 2, 4, 8... voxels merged, each used while its voxels stay under `limit` px */
  #coarse(m, { unit, ao, fps, limit }) {
    const side = Math.max(...m.size), levels = [];
    for(let merge = 2; side / merge >= 2; merge *= 2) {
      levels.push({ below: side / merge * limit, node: this.#voxelCopy(m, { unit, ao, fps, merge }) });
    }
    return levels;
  }

  /** an editable voxel world (see VoxelWorld): sheetName null for colored voxels */
  voxelWorld(sheetName, voxels = [], opts = {}) { return this.add(new VoxelWorld(this, this.#sheet(sheetName), voxels, opts)); }

  /**
   * voxel under a screen point (logical px; default: the pointer, or the view's middle when the mouse is locked):
   * { cell: [x, y, z], normal, point, dist, place: the empty cell in front of the hit face } | null
   */
  pickVoxel(at = null, max = 2000) {
    if(!this.grid) return null;
    const r = this.engine.renderer, p = at ?? (Input.mouse.locked ? { sx: r.w / 2, sy: r.h / 2 } : Input.pointer);
    const { origin, dir } = this.camera.ray(p.sx, p.sy, r.w, r.h);
    const hit = this.grid.ray(origin, dir, max);
    if(!hit) return null;
    return { ...hit, place: hit.cell.map((c, i) => c + hit.normal[i]) };
  }

  /** solid static mesh: its cells (past a small overhang) join scene.grid */
  #fill(node) {
    if(!this.grid) return;
    const u = this.grid.unit, e = u * 0.2, { min, max } = node.extent, cells = [];
    const lo = a => Math.floor((min[a] + e) / u), hi = a => Math.ceil((max[a] - e) / u);
    for(let x = lo(0); x < hi(0); x++) for(let y = lo(1); y < hi(1); y++) for(let z = lo(2); z < hi(2); z++) cells.push({ x, y, z });
    this.grid.add(cells);
  }

  /**
   * 3D model declared with Beyond.model. opts: at [x, y, z], rotY, scale, tint, dynamic (moves / spins: Pickup, ...),
   * solid (blocks 2.5d sprites with its ground box; in a voxel world its cells also join scene.grid).
   * lod: levels [{ below, model | sprite | node | hide, scale }] (see Node.lod).
   * Static models are baked where they stand: give `at` here, not with .at() afterwards.
   */
  model(name, { at = [0, 0, 0], rotY = 0, scale = 1, tint, dynamic = false, solid = false, lod = null } = {}) {
    const m = Beyond.modelDef(name), opts = { ...m.opts, scale: (m.opts.scale ?? 1) * scale, tint: tint ?? m.opts.tint, uv: m.uv };
    const verts = Scene.#template(m, `${opts.scale} ${opts.tint}`, () => MeshNode.obj(m.text, opts));
    const node = this.add(dynamic ? new MeshNode(m.sheet, verts, { dynamic, live: false }) : MeshNode.placed(m.sheet, verts, at, rotY));
    if(dynamic) node.at(...at).rotY = rotY;
    node.solid = solid;
    if(solid && !dynamic) this.#fill(node);
    if(lod) {
      const { min, max } = node.extent;
      this.#setLod(node, this.#standIns(lod, max[1] - min[1]), dynamic ? null : { at, rotY });
    }
    return node;
  }
  query(tag) { return this.nodes.filter(n => n.has(tag)); }

  /** topmost visible 2d sprite whose frame covers world point (x, y); `tag` filters */
  pick(x, y, tag) {
    let best = null;
    for(const n of this.nodes) {
      if(!(n instanceof SpriteNode) || !n.visible || n.screen || (tag && !n.has(tag))) continue;
      const l = n.left, t = n.top;
      if(x < l || x >= l + n.w || y > t || y <= t - n.h) continue;
      if(!best || n.position.z > best.position.z || (n.position.z === best.position.z && n.order > best.order)) best = n;
    }
    return best;
  }

  /** nodes (and map tiles) with `tag` whose box overlaps node's box */
  overlaps(node, tag) {
    const b = node.bounds();
    if(!b) return [];
    const out = [];
    for(const m of this.#maps) out.push(...m.tagged(b, tag));
    for(const n of this.#candidates(b)) {
      if(n === node || n instanceof Tilemap || n.scene !== this || !n.has(tag)) continue;
      const o = n.bounds();
      if(o && Box.overlap(b, o)) out.push(n);
    }
    return out;
  }
  touches(node, tag) { return this.overlaps(node, tag).length > 0; }

  blocked(node, b) { return !!this.blocker(node, b); }

  /** what blocks box b for node: a tilemap, the first solid node, or null */
  blocker(node, b) {
    if(!b) return null;
    for(const m of this.#maps) if(m !== node && m.hits(b, node)) return m;   // maps block even when hidden
    for(const n of this.#candidates(b)) {
      if(n === node || !n.visible || !(n.solid || n.oneway) || n instanceof Tilemap || n.scene !== this) continue;
      const o = n.bounds();
      if(!o || !Box.overlap(b, o)) continue;
      if(!n.solid && !Tilemap.fromAbove(node, b, o.maxY)) continue;        // oneway node (a platform you jump through)
      if(!n.touchesBox || n.touchesBox(b)) return n;
    }
    return null;
  }

  /** stops some nodes for a moment while the rest goes on (hit stop on the two that touch); timed in steps of the scene */
  freeze(nodes, seconds = 0.06, scale = 0) {
    for(const node of [].concat(nodes)) {
      const until = this.clock.now + seconds;
      const isFrozen = node.frozenUntil > this.clock.now;
      const before = isFrozen ? node.timeBefore : node.timeScale;
      Object.assign(node, { timeScale: scale, timeBefore: before, frozenUntil: Math.max(until, isFrozen ? node.frozenUntil : 0) });
      if(isFrozen) continue;
      this.clock.add(() => {
        if(this.clock.now < node.frozenUntil - 1e-6) return false;
        node.timeScale = node.timeBefore;
        node.frozenUntil = 0;
        return true;
      });
    }
  }

  /** camera shake (2d px / 3d screen px) */
  shake(strength = 4, duration = 0.3) { this.camera.shake(strength, duration); }

  wait(seconds) { return this.clock.wait(seconds); }
  tween(target, props, opts) { return this.clock.tween(target, props, opts); }
  go(name, data) { return this.engine.go(name, data); }
  push(name, data) { return this.engine.push(name, data); }
  pop(result) { return this.engine.pop(result); }

  step(dt) {
    const sdt = dt * this.clock.scale;
    this.#rehash();
    for(const n of this.nodes.slice()) n.update(sdt * n.timeScale);
    this.onUpdate?.(sdt);
    for(const n of this.nodes) n.animate?.(sdt * n.timeScale);
    this.clock.tick(dt);
    this.camera.update(sdt);
    for(const v of this.views) v.camera.update(sdt);
    const w = this.watching;
    if(w && w !== this.camera && !(w instanceof View) && !this.views.some(v => v.camera === w)) w.update(sdt);
  }

  /** the camera the main view draws from now: the watched View's or camera, else scene.camera */
  get viewCamera() { const w = this.watching; return w instanceof View ? w.camera : w ?? this.camera; }

  /**
   * shows the main view from another viewpoint: a View (a security camera, the TV feed), any Camera3D / Camera2D,
   * or null for scene.camera again. fade: seconds of a dip through black (half out, half in); 0 = a hard cut.
   * Its camera's effects come with it. Controls, picking and sound keep using scene.camera. Resolves when done.
   */
  watch(target = null, { fade = 0 } = {}) {
    if(!fade) { this.watching = target; this.dim = 1; return Promise.resolve(); }
    return new Promise(done => this.tween(this, { dim: 0 }, {
      duration: fade / 2, onComplete: () => { this.watching = target; this.tween(this, { dim: 1 }, { duration: fade / 2, onComplete: done }); }
    }));
  }

  /**
   * 2d parallax backdrop: a sprite frame repeated across the view, moving at `factor` of the camera
   * (0 = fixed to the screen, 1 = with the world). opts: factor, factorY, y (world y of its bottom), repeat 'x' | 'xy',
   * frame, z (draw order, behind by default), tint
   */
  backdrop(name, opts = {}) { return this.add(new Backdrop(Beyond.sheet(name), opts)); }

  collect(view, screen, keep = null) {
    const items = [];
    const push = it => items.push(it);
    for(const n of this.nodes) if(!keep || keep(n)) n.draw(view, screen, push);
    return items.sort((a, b) => a.z - b.z || a.order - b.order);
  }

  /** collision boxes as ground-plane rects (view = null: all) */
  boxes(view, white) {
    const items = [];
    const push = (b, tint) => items.push({ tex: white, x: b.minX, y: b.maxY, w: b.maxX - b.minX, h: b.maxY - b.minY,
                                           u0: 0, v0: 0, u1: 1, v1: 1, tint });
    for(const n of this.nodes) {
      if(n instanceof Tilemap) n.boxes(view, push);
      else if(!n.screen) {
        const b = n.bounds();
        if(b) push(b, n.solid ? [0, 0, 1, 0.33] : [0, 1, 0.5, 0.4]);
      }
    }
    return items;
  }
}
//#endregion

//#region [ Engine ]
class Beyond {
  static #defs = { sprites: {}, maps: {}, scenes: {}, spriteDefaults: {}, models: {}, voxels: {} };
  /** optional plugin files (beyond/plugins/*.js) register here: name -> version */
  static plugins = {};
  static #sheets = {};
  static #maps = {};
  static #models = {};
  static #bus = {};

  //#region [ Versions ]
  /**
   * engine version (semver). Minor and patch updates never break code written for an older 1.x:
   * names, options, defaults, presets, events and saved data stay; old names keep working (see deprecated).
   */
  static version = '1.1.1';
  /** the version a game was written for (new Beyond({ compat })); null = this version's behavior */
  static compat = null;
  static #warned = new Set();
  static #owners = {};

  /** -1, 0 or 1: how version a compares to version b ('1.2' equals '1.2.0') */
  static compare(a, b) {
    const left = String(a).split('.');
    const right = String(b).split('.');
    for(let i = 0; i < 3; i++) {
      const x = Number(left[i] ?? 0);
      const y = Number(right[i] ?? 0);
      if(x !== y) return x < y ? -1 : 1;
    }
    return 0;
  }

  /** true when the game pinned compat to a version older than v: a behavior changed in v keeps its old form */
  static before(v) {
    if(!this.compat) return false;
    return this.compare(this.compat, v) < 0;
  }

  /** false (and a warning, once) when this engine is older than the version some code needs */
  static need(version, who = 'this code') {
    if(this.compare(this.version, version) >= 0) return true;
    this.#warn(`${who} needs beyond ${version}, this is ${this.version}`);
    return false;
  }

  /** marks an old name that still works; warns once per name */
  static deprecated(old, now) {
    this.#warn(`${old} is deprecated, use ${now}`);
  }

  static #warn(text) {
    if(this.#warned.has(text)) return;
    this.#warned.add(text);
    console.warn('beyond: ' + text);
  }

  /**
   * registers a plugin file: Beyond.plugins[name] = version, checks the engine it needs (core) and claims the
   * methods it adds ({ Scene: ['fire'], Beyond: ['gltf'] }) or wraps on purpose (wraps, same shape).
   * Warns when two files add the same method or a plugin overwrites an engine one without saying so.
   */
  static plugin(name, version, { core = null, adds = {}, wraps = {} } = {}) {
    this.plugins[name] = version;
    if(core) this.need(core, `plugin ${name}`);
    for(const type of Object.keys(adds)) this.#claim(name, type, adds[type], false);
    for(const type of Object.keys(wraps)) this.#claim(name, type, wraps[type], true);
  }

  static #claim(plugin, type, names, wrap) {
    const target = type === 'Beyond' ? this : this[type]?.prototype;
    if(!target) {
      this.#warn(`plugin ${plugin} adds to unknown ${type}`);
      return;
    }
    for(const method of names) {
      const key = type + '.' + method;
      const owner = this.#owners[key];
      if(owner) this.#warn(`plugins ${owner} and ${plugin} both add ${key}`);
      else if(!wrap && method in target) this.#warn(`plugin ${plugin} overwrites the engine's ${key}`);
      this.#owners[key] = plugin;
    }
  }

  /** which plugin added each method: { 'Scene.fire': 'action' } */
  static get owners() { return { ...this.#owners }; }

  /**
   * puts classes on the namespace too (Beyond.Scene, Beyond.Emitter), so code can reach them by one stable name;
   * the global names stay
   */
  static expose(types) {
    for(const name of Object.keys(types)) {
      const type = types[name];
      const taken = Object.hasOwn(this, name) && this[name] !== type;
      if(taken) this.#warn(`Beyond.${name} is taken`);
      else this[name] = type;
    }
  }
  //#endregion

  /**
   * engine-wide events for plugins: 'render' (engine, after each frame is drawn), 'pause' / 'resume' (engine),
   * 'lost' / 'restore' (renderer: the GL context went away / came back, rebuild GL objects), 'exit' (scene, disposed).
   * Returns the function that stops listening.
   */
  static on(name, fn) {
    (this.#bus[name] ??= []).push(fn);
    return () => this.#bus[name] = this.#bus[name].filter(f => f !== fn);
  }
  static emit(name, ...args) { for(const fn of this.#bus[name] ?? []) fn(...args); }

  //#region [ Setup registry ]
  static sprites(defs) { Object.assign(this.#defs.sprites, defs); }
  static spriteDefaults(d) { Object.assign(this.#defs.spriteDefaults, d); }
  /**
   * declare a map: text rows + key, a painted image (src + legend), or a tile list
   * (cells: [{ frame, col, row, z, solid, tag, box, spot, trigger }], e.g. from an importer).
   * Text and list maps declared after the game started (generated levels) are ready at once.
   */
  static tilemap(name, def) {
    this.#defs.maps[name] = def;
    const tiles = def.rows ? Tilemap.rows(def) : def.cells ? Tilemap.list(def) : null;
    if(tiles && this.#sheets[def.sheet]) this.#maps[name] = { def, sheet: this.#sheets[def.sheet], tiles };
  }
  static scene(name, def) { this.#defs.scenes[name] = def; }
  static hasScene(name) { return !!this.#defs.scenes[name]; }
  /**
   * 3D model from Wavefront OBJ text (keep it in a .js file so pages run from file://):
   * { obj, mtl?, colors?: { material: '#hex' }, tint?, scale?, sheet?, frame? } (sheet + frame texture the vt coords)
   */
  static model(name, def) { this.#defs.models[name] = def; }
  /**
   * voxel model: { palette, layers } text layers (see MeshNode.layers), { vox: base64 } (MagicaVoxel)
   * or { voxels: [...] }; sheet: a sprite sheet when the palette uses frames
   */
  static voxelModel(name, def) { this.#defs.voxels[name] = def; }
  static voxelDef(name) {
    const def = this.#defs.voxels[name];
    if(!def) throw new Error(`beyond: no voxel model '${name}' (declare it with Beyond.voxelModel)`);
    if(!def.parsed) {
      const one = d => d.voxels ?? (d.vox ? MeshNode.vox(d.vox) : MeshNode.layers({ palette: def.palette, ...d }));
      const frames = def.frames?.map(f => one(Array.isArray(f) ? { layers: f } : f)) ?? null, voxels = frames?.[0] ?? one(def);
      const all = frames ? frames.flat() : voxels;
      const size = [0, 1, 2].map(a => Math.max(0, ...all.map(v => [v.x, v.y, v.z][a] + 1)));
      def.parsed = { voxels, frames, size, sheet: def.sheet ?? null };
    }
    return def.parsed;
  }
  static files(map) { Object.assign(Assets.files, map); }
  static audio(defs) { Sound.define(defs); }

  static sheet(name) {
    const s = this.#sheets[name];
    if(!s) throw new Error(`beyond: no sprite '${name}' (declare it with Beyond.sprites)`);
    return s;
  }
  static hasModel(name) { return !!this.#models[name]; }
  static modelDef(name) {
    const m = this.#models[name];
    if(!m) throw new Error(`beyond: no model '${name}' (declare it with Beyond.model)`);
    return m;
  }
  static map(name) {
    const m = this.#maps[name];
    if(!m) throw new Error(`beyond: no tilemap '${name}' (declare it with Beyond.tilemap)`);
    return m;
  }
  static get paths() {
    const d = this.#defs;
    return [...Object.values(d.sprites).map(s => s.src), ...Object.values(d.maps).map(m => m.src), ...Sound.paths].filter(Boolean);
  }
  //#endregion

  clock = new Clock();
  screen = { bright: 1 };
  debug = { boxes: false };
  stack = [];
  lockstep = false;                                 // true: one fixed step per frame at most (see Replay)
  #hooks = [];
  #running = false;
  #auto = false;
  #last = 0;
  #acc = 0;
  #step = 1 / 60;

  /**
   * mode: '2d' (xy, ortho) or '2.5d' (xz ground, 3d camera, lights)
   * camera: props copied onto each scene's Camera3D, e.g. { projection: 'oblique' } for pixel-exact art
   * render: 'pixel' (default) | 'smooth' | 'hd' | 'hd-pixel' or { ...Renderer opts } (see Beyond.renders);
   *         its keys can also be given flat (smooth, supersample, msaa, filter, mipmaps, fill, snap)
   * effects: post effects (see Effects), also settable later on engine.effects or per scene
   */
  constructor({ canvas, mode = '2d', resolution = [320, 180], fps = 60, camera = {}, render = 'pixel', effects = null, autoPause = true, debug = null, compat = null, ...flat } = {}) {
    const r = { ...Beyond.renders.pixel, ...(typeof render === 'string' ? Beyond.renders[render] : render), ...flat };
    this.canvas   = canvas;
    this.mode     = mode;
    this.camera   = camera;
    this.#step    = 1 / fps;
    this.renderName = typeof render === 'string' ? render : 'custom';
    Renderer.snap = r.snap;
    this.renderer = new Renderer(canvas, resolution, r.pixelPerfect, r);
    this.renderer.effects = effects;
    Beyond.current = this;                           // the running engine (handy from the console)
    Beyond.compat = compat;                          // the version this game was written for (see Beyond.before)
    Input.listen();
    Input.listenPointer(canvas, (x, y) => this.toWorld(x, y));
    this.#watchFocus(autoPause);
    this.debug.keys = debug ?? new URLSearchParams(location.search).has('debug');
    Beyond.on('restore', r => { if(r === this.renderer) this.#reupload(); });
  }

  /** after a GL context restore: every sheet's texture again from its kept image (same tex objects, new GL handles) */
  #reupload() {
    const d = Beyond.#defs;
    for(const [name, sheet] of Object.entries(Beyond.#sheets)) {
      const t = sheet.img && this.#texture(name, sheet.img);
      Object.assign(sheet.tex, t ?? this.renderer.placeholder(sheet.tex.w, sheet.tex.h));
    }
    this.#normals();
    for(const s of this.stack) for(const v of s.views) v.texture.gl = null;
  }

  /** the texture of a declared sheet: its filter, and whether it repeats (a repeating sheet's normal map does too) */
  #texture(name, img) {
    const { sprites, spriteDefaults } = Beyond.#defs, defOf = key => ({ ...spriteDefaults, ...sprites[key] });
    const def = defOf(name), repeat = !!def.repeat || Object.keys(sprites).some(key => sprites[key].normal === name && defOf(key).repeat);
    return this.renderer.texture(img, def.filter ?? (def.art || def.draw ? 'nearest' : undefined), { repeat });
  }

  get scene() { return this.stack.at(-1) ?? null; }
  /** post effects for every scene without its own (preset name or settings, see Effects) */
  get effects() { return this.renderer.effects; }
  set effects(fx) { this.renderer.effects = fx; }
  set onUpdate(fn) { this.#hooks.push(fn); }

  async start(name, data) {
    await this.#load();
    this.#running = true;
    this.#last = performance.now();
    requestAnimationFrame(t => this.#frame(t));
    return this.go(name, data);
  }

  async #load() {
    const d = Beyond.#defs;
    const images = [...new Set([...Object.values(d.sprites).map(s => s.src), ...Object.values(d.maps).map(m => m.src)])].filter(Boolean);
    await Assets.prepare(images);

    const loaded = {};
    await Promise.all(images.map(async p => loaded[p] = await Assets.image(p)));
    const failed = new Set();

    for(const [name, raw] of Object.entries(d.sprites)) {
      const def = { ...d.spriteDefaults, ...raw };
      let img = def.art ? Beyond.#art(def) : def.draw ? Beyond.#drawn(def) : loaded[def.src];
      if(img && def.border) img = Beyond.#outline(img, def);
      let tex = img && this.#texture(name, img);
      if(!tex) {
        failed.add(def.src);
        const [w, h] = def.frame ?? [16, 16];
        tex = this.renderer.placeholder(img?.width ?? w, img?.height ?? h);
      }
      Beyond.#sheets[name] = new Sheet(name, def, tex, img);
    }
    this.#normals();

    for(const [name, def] of Object.entries(d.maps)) {
      const sheet = Beyond.sheet(def.sheet);
      let tiles = [];
      try {
        if(def.rows) tiles = Tilemap.rows(def);
        else if(def.cells) tiles = Tilemap.list(def);
        else if(loaded[def.src]) tiles = Tilemap.parse(def, sheet, loaded[def.src]);
        else failed.add(def.src);
      } catch { failed.add(def.src); }
      Beyond.#maps[name] = { def, sheet, tiles };
    }

    for(const [name, { obj, sheet, frame = 0, ...opts }] of Object.entries(d.models)) {
      const s = sheet ? Beyond.sheet(sheet) : { tex: this.renderer.white };
      Beyond.#models[name] = { text: obj, sheet: s, uv: sheet && !s.tex.repeat ? s.uv(frame, false, 0.01) : [0, 0, 1, 1], opts };
    }

    await Sound.load();
    const locked = Assets.local ? [...failed].filter(path => loaded[path]) : [];      // there, but WebGL can't read them
    if(locked.length) {
      console.warn(`beyond: opened from disk without an up to date ${Assets.BUNDLE}, could not use`, [...failed]);
      Overlay.offerBundle(images);
    } else if(failed.size) {
      console.warn('beyond: could not use', [...failed]);
      Overlay.note(`Could not use ${failed.size} file(s); they show as magenta.<br><small>${[...failed].join('<br>')}</small>`, 6000);
    }
  }

  /**
   * normal maps (2d sprites, and meshes with a `repeat` sheet): def.normal = another sheet's name (same frame layout, OpenGL
   * convention: green up), or 'auto' to emboss one from the art (height = alpha x brightness, per frame; def.normalStrength, 2)
   */
  #normals() {
    const d = Beyond.#defs;
    for(const [name, raw] of Object.entries(d.sprites)) {
      const def = { ...d.spriteDefaults, ...raw }, sheet = Beyond.#sheets[name];
      if(!def.normal || !sheet) continue;
      if(def.normal === 'auto') {
        sheet.normalImg ??= sheet.img && Beyond.#emboss(sheet.img, def);
        if(!sheet.normalImg) { console.warn(`beyond: sprite '${name}' can't make an auto normal map (no readable image)`); continue; }
        const t = this.#texture(name, sheet.normalImg);
        sheet.tex.normal = sheet.tex.normal ? Object.assign(sheet.tex.normal, t) : t;
      } else {
        const other = Beyond.#sheets[def.normal];
        if(other) sheet.tex.normal = other.tex;
        else console.warn(`beyond: sprite '${name}' names a normal map sheet '${def.normal}' that isn't declared`);
      }
    }
  }

  /** normal map from an image: Sobel of alpha x luminance inside each frame cell (no bleeding between frames) */
  static #emboss(img, def) {
    const w = img.width, h = img.height, [fw, fh] = def.frame ?? [w, h], k = def.normalStrength ?? 2;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0);
    let data;
    try { data = ctx.getImageData(0, 0, w, h); } catch { return null; }
    const px = data.data, H = new Float32Array(w * h);
    for(let i = 0; i < w * h; i++) H[i] = px[i * 4 + 3] / 255 * (0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2]) / 255;
    const at = (x, y, cx, cy) => H[Num.clamp(y, cy, cy + fh - 1) * w + Num.clamp(x, cx, cx + fw - 1)];
    for(let y = 0; y < h; y++) {
      for(let x = 0; x < w; x++) {
        const cx = Math.floor(x / fw) * fw, cy = Math.floor(y / fh) * fh, i = (y * w + x) * 4;
        const dx = at(x + 1, y - 1, cx, cy) + 2 * at(x + 1, y, cx, cy) + at(x + 1, y + 1, cx, cy) - at(x - 1, y - 1, cx, cy) - 2 * at(x - 1, y, cx, cy) - at(x - 1, y + 1, cx, cy);
        const dy = at(x - 1, y + 1, cx, cy) + 2 * at(x, y + 1, cx, cy) + at(x + 1, y + 1, cx, cy) - at(x - 1, y - 1, cx, cy) - 2 * at(x, y - 1, cx, cy) - at(x + 1, y - 1, cx, cy);
        const nx = -dx * k, ny = dy * k, l = Math.hypot(nx, ny, 1);          // image rows go down, world y goes up
        px[i] = (nx / l * 0.5 + 0.5) * 255;
        px[i + 1] = (ny / l * 0.5 + 0.5) * 255;
        px[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      }
    }
    ctx.putImageData(data, 0, 0);
    return cv;
  }

  /** paper cut-out look: a 1 px outline (def.border = color or true for white) around each frame's shape */
  static #outline(img, def) {
    const w = img.width, h = img.height, [fw, fh] = def.frame ?? [w, h];
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0);
    let data;
    try { data = ctx.getImageData(0, 0, w, h); } catch { return img; }   // tainted: keep it plain
    const px = data.data, src = new Uint8ClampedArray(px), [r, g, b] = Num.color(def.border === true ? '#FFFFFF' : def.border).map(c => c * 255);
    for(let y = 0; y < h; y++) {
      for(let x = 0; x < w; x++) {
        if(src[(y * w + x) * 4 + 3] > 0) continue;
        const same = (nx, ny) => nx >= 0 && ny >= 0 && nx < w && ny < h &&
                                 Math.floor(nx / fw) === Math.floor(x / fw) && Math.floor(ny / fh) === Math.floor(y / fh);
        const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => same(x + dx, y + dy) && src[((y + dy) * w + x + dx) * 4 + 3] > 0);
        if(!near) continue;
        const i = (y * w + x) * 4;
        px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
      }
    }
    ctx.putImageData(data, 0, 0);
    return cv;
  }

  /**
   * pixel art written as text: def.art = [frame, ...], each frame a list of equal-length strings;
   * def.palette = { char: '#RRGGBB' } (any other char is clear). Frames go left to right.
   */
  static #art(def) {
    const frames = def.art, fh = frames[0].length, fw = frames[0][0].length;
    def.frame ??= [fw, fh];
    const cv = document.createElement('canvas');
    cv.width = fw * frames.length;
    cv.height = fh;
    const ctx = cv.getContext('2d');
    frames.forEach((rows, f) => rows.forEach((line, y) => [...line].forEach((ch, x) => {
      const c = def.palette?.[ch];
      if(!c) return;
      ctx.fillStyle = c;
      ctx.fillRect(f * fw + x, y, 1, 1);
    })));
    return cv;
  }

  /** sheet drawn by code: def.size = [w, h], def.draw(ctx, w, h) paints it once at load */
  static #drawn(def) {
    const [w, h] = def.size ?? def.frame ?? [16, 16];
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    def.draw(cv.getContext('2d'), w, h);
    return cv;
  }

  /**
   * world point -> page px ({ x, y } for position:fixed DOM over the canvas; null before the first frame).
   * 2d: (x, y); 2.5d / 3d: (x, y, z). behind: true when a 3d point is behind the camera.
   */
  toScreen(x, y, z = 0) {
    const r = this.renderer, v = r.screenRect, rect = this.canvas.getBoundingClientRect(), scene = this.scene;
    if(!v || !rect.width || !scene) return null;
    let nx, ny, behind = false;
    if(this.mode === '2d') {
      const view = scene.camera.view(r.w, r.h);
      nx = (x - view.minX) / (view.maxX - view.minX);
      ny = (view.maxY - y) / (view.maxY - view.minY);
    } else {
      const m = scene.camera.matrix(r.w, r.h, r.ss), w = m[3] * x + m[7] * y + m[11] * z + m[15], p = Mat4.apply(m, [x, y, z]);
      behind = w <= 0;
      nx = (p[0] + 1) / 2;
      ny = (1 - p[1]) / 2;
    }
    const dpr = this.canvas.width / rect.width;
    return { x: rect.left + (v.x + nx * v.w) / dpr, y: rect.top + (this.canvas.height - v.y - v.h + ny * v.h) / dpr, behind };
  }

  /** client (CSS) coordinates -> logical screen px (sx, sy from the top-left) and 2d world (x, y) */
  toWorld(clientX, clientY) {
    const v = this.renderer.screenRect, rect = this.canvas.getBoundingClientRect();
    if(!v || !rect.width) return { x: 0, y: 0, sx: 0, sy: 0 };
    const dpr = this.canvas.width / rect.width;
    const px = (clientX - rect.left) * dpr, py = (clientY - rect.top) * dpr;
    const sx = (px - v.x) / v.w * this.renderer.w;
    const sy = (py - (this.canvas.height - v.y - v.h)) / v.h * this.renderer.h;
    if(this.mode !== '2d' || !this.scene) return { x: sx, y: sy, sx, sy };
    const view = this.scene.camera.view(this.renderer.w, this.renderer.h);
    const zoom = (this.scene.camera.zoom ?? 1) + (this.scene.camera.extra?.zoom ?? 0);
    return { x: view.minX + sx / zoom, y: view.maxY - sy / zoom, sx, sy };
  }

  async go(name, data) {
    Hud.clear();
    while(this.stack.length) this.#exit(this.stack.pop());
    return this.#enter(name, data);
  }
  push(name, data) { return this.#enter(name, data); }
  pop(result) {
    const s = this.stack.pop();
    if(s) this.#exit(s);
    this.scene?.onResume?.(result);
  }

  #enter(name, data) {
    const def = Beyond.#defs.scenes[name];
    if(!def) throw new Error(`beyond: no scene '${name}'`);
    const scene = typeof def === 'function' ? new def() : Object.assign(new Scene(), def);
    scene.engine = this;
    scene.name = name;
    if(this.mode !== '2d') scene.camera = Object.assign(new Camera3D(), this.camera);
    scene.setup?.(scene);
    scene.onEnter?.(data);
    this.stack.push(scene);
    return scene;
  }

  #exit(scene) {
    scene.onExit?.();
    scene.clock.clear();
    scene.dispose();
  }

  /** Screen brightness: 0 black, 1 normal. Runs on the engine clock, so it spans scene changes. */
  fade(to, duration = 0.4) {
    return this.clock.tween(this.screen, { bright: to }, { duration, ease: 'linear' }).done;
  }

  /** halts steps and drawing; sounds pause, held keys are dropped ('pause' event: Sfx / Music suspend too) */
  stop() {
    if(!this.#running) return;
    this.#running = false;
    Input.clear();
    Sound.pauseAll();
    Beyond.emit('pause', this);
  }
  resume() {
    if(this.#running) return;
    this.#running = true;
    this.#auto = false;
    this.#last = performance.now();
    this.#acc = 0;
    Sound.resumeAll();
    Beyond.emit('resume', this);
    requestAnimationFrame(t => this.#frame(t));
  }
  get running() { return this.#running; }

  /** runs n fixed steps without drawing (fast-forward, headless replays) */
  advance(steps = 1) { for(let i = 0; i < steps; i++) this.#update(this.#step); }

  /** one fixed step and one frame by hand (a stopped engine: inspectors, tests, hidden pages) */
  step(steps = 1) {
    for(let i = 0; i < steps; i++) this.#update(this.#step);
    this.renderer.render(this.stack, { bright: this.screen.bright, boxes: this.debug.boxes, mode: this.mode, dt: this.#step * steps });
    Beyond.emit('render', this);
  }

  /**
   * reloads every declared sprite, map, model and sound (after setup files were re-run: hot reload), frees the old
   * textures, then restarts the current scene with `data`
   */
  async reload(data) {
    const old = Object.values(Beyond.#sheets).flatMap(s => s.normalImg ? [s.tex, s.tex.normal] : [s.tex]);
    await this.#load();
    for(const t of old) this.renderer.drop(t);
    const s = this.scene;
    if(s) await this.go(s.name, data);
  }

  /** autoPause: true pauses while the tab is hidden; 'blur' also while the window is out of focus */
  #watchFocus(mode) {
    if(!mode) return;
    const away = () => { if(this.#running) { this.stop(); this.#auto = true; } };
    const back = () => { if(this.#auto && !document.hidden && (mode !== 'blur' || document.hasFocus())) this.resume(); };
    document.addEventListener('visibilitychange', () => document.hidden ? away() : back());
    if(mode === 'blur') { addEventListener('blur', away); addEventListener('focus', back); }
  }

  #frameDt = 0;
  #frame(t) {
    if(!this.#running) return;
    this.#frameDt = Math.min((t - this.#last) / 1000, 0.25);
    this.#acc += this.#frameDt;
    this.#last = t;
    if(this.lockstep) {                              // at most one step a frame (replays: async scripts resume alike)
      if(this.#acc >= this.#step) {
        this.#update(this.#step);
        this.#acc = Math.min(this.#acc - this.#step, this.#step);
      }
    } else {
      while(this.#acc >= this.#step) {
        this.#update(this.#step);
        this.#acc -= this.#step;
      }
    }
    this.renderer.render(this.stack, { bright: this.screen.bright, boxes: this.debug.boxes, mode: this.mode, dt: this.#frameDt });
    Beyond.emit('render', this);
    requestAnimationFrame(t => this.#frame(t));
  }

  #update(dt) {
    Input.beginStep();
    if(this.debug.keys && Input.pressed('F9')) this.debug.boxes = !this.debug.boxes;
    this.clock.tick(dt);
    this.scene?.step(dt);
    for(const h of this.#hooks) h(dt);
    Input.endStep();
  }
}

Beyond.sprites.defaults = d => Beyond.spriteDefaults(d);
Beyond.audio.groups = g => Sound.groups(g);
Beyond.Scene = Scene;
Beyond.Behavior = Behavior;
//#endregion

//#region [ Kit ]
// Ready-made parts so a game is mostly data: boot presets, HUD text, controllers (top-down, platformer,
// paper / Fez, voxel 3d), devices (switch / gate signals), pickups, a chaser, a voxel grid with rays, undo history.

/** Text over the canvas (DOM). at: top-left | top | top-right | bottom-left | bottom | bottom-right | center (a banner) */
class Hud {
  static #root = null;
  static #els = {};
  static #html = {};
  static #POS = {
    'top-left'    : 'top:8px;left:10px',
    top           : 'top:8px;left:50%;transform:translateX(-50%);text-align:center',
    'top-right'   : 'top:8px;right:10px;text-align:right',
    'bottom-left' : 'bottom:8px;left:10px',
    bottom        : 'bottom:8px;left:50%;transform:translateX(-50%);text-align:center',
    'bottom-right': 'bottom:8px;right:10px;text-align:right',
    center        : 'top:50%;left:50%;transform:translate(-50%,-50%);text-align:center;background:#282A36;border:3px solid #F8F8F2;' +
                    'box-shadow:5px 5px 0 #000;padding:14px 24px;text-shadow:none;font-size:18px'
  };

  static set(name, html, at = 'top-left') {
    if(!this.#root) {
      this.#root = document.createElement('div');
      this.#root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:10;color:#F8F8F2;' +
        'font:bold 14px/1.35 ui-monospace,Consolas,monospace;text-shadow:1px 1px 0 #000,-1px 1px 0 #000,1px -1px 0 #000,-1px -1px 0 #000';
      document.body.append(this.#root);
    }
    let el = this.#els[name];
    if(!el) {
      el = this.#els[name] = document.createElement('div');
      el.style.cssText = 'position:absolute;white-space:pre;' + (this.#POS[at] ?? this.#POS['top-left']);
      this.#root.append(el);
    }
    if(this.#html[name] !== html) {                 // per-step updates with the same text cost nothing
      el.innerHTML = html;
      this.#html[name] = html;
    }
    el.hidden = false;
    return el;
  }
  static hide(name) { if(this.#els[name]) this.#els[name].hidden = true; }
  static clear() { for(const el of Object.values(this.#els)) el.remove(); this.#els = {}; this.#html = {}; }
}

/**
 * Base of the player controllers: reads input only while `active` and the scene isn't busy.
 * Animation: states idle / walk / air play clips of the same name (or clips[state]); '{f}' in a
 * clip name becomes r / l. turn: 'flip' (mirror, default), 'card' (billboard width through 0,
 * default for billboards), 'clip' (default with '{f}'), 'none'.
 */
class Control extends Behavior {
  active = true;
  facing = 1;
  clips = {};
  turn = null;
  card = 1;
  axis = 'move';
  get live() { return this.active && !this.scene?.busy; }
  show(state) { Control.showState(this, state); }

  /** plays a state's clip on b.obj (when its sheet has it) and shows b.facing: Control and the ai plugin's Steer use it */
  static showState(b, state) {
    const s = b.obj;
    if(!(s instanceof SpriteNode)) return;
    const raw = b.clips?.[state] ?? state, name = raw.replace('{f}', b.facing > 0 ? 'r' : 'l');
    if(s.sheet.clips[name]) s.play(name);
    const turn = b.turn ?? (raw !== name ? 'clip' : s.billboard ? 'card' : 'flip');
    if(turn === 'flip') s.flipX = b.facing < 0;
    else if(turn === 'card' && b.card !== b.facing) {
      b.card = b.facing;
      s.scene.tween(s, { scaleX: b.facing }, { duration: 0.16, ease: 'inOutQuad' });
    }
  }
}

/** Walks on the ground plane with an axis2 input (2d and 2.5d). */
class TopDown extends Control {
  speed = 60;
  moving = false;
  relative = false;                                 // 3d camera: up walks where the camera looks (first person)
  accel = null;                                     // units per second it gains each second; null = full speed at once
  brake = null;                                     // the same for slowing down (default: accel)
  /** speed now on the ground plane; only used with accel */
  velocity = new Vec2();

  /** gains and loses speed instead of starting and stopping at once */
  #glide(m, dt) {
    const length = Math.max(Math.hypot(m.x, m.y), 1), v = this.velocity;
    const goalX = m.x / length * this.speed, goalY = m.y / length * this.speed;
    const isMoving = goalX !== 0 || goalY !== 0;
    const step = (isMoving ? this.accel : this.brake ?? this.accel) * dt;
    const gapX = goalX - v.x, gapY = goalY - v.y, gap = Math.hypot(gapX, gapY);
    if(gap <= step) v.set(goalX, goalY);
    else v.set(v.x + gapX / gap * step, v.y + gapY / gap * step);
    if(!v.x && !v.y) return;
    const hit = this.obj.walk(v, dt);
    if(hit?.x) v.x = 0;
    if(hit?.y) v.y = 0;
  }

  onUpdate(dt) {
    if(!this.live) return;
    let m = Input.axis(this.axis);
    const l = Math.hypot(m.x, m.y), cam = this.scene.camera;
    if(m.x) this.facing = Math.sign(m.x);
    this.moving = l > 0;
    if(l && this.relative && cam.forward) {
      const [fx, , fz] = cam.forward, [rx, , rz] = cam.right;
      m = { x: rx * m.x + fx * m.y, y: -(rz * m.x + fz * m.y) };
    }
    if(this.accel !== null) this.#glide(m, dt);
    else if(l) {
      this.#alignOnTurn(m);
      this.obj.walk({ x: m.x / l, y: m.y / l }, this.speed * dt * (Input.analog ? Math.min(l, 1) : 1));
    } else this.#heading = '';
    this.show(l ? 'walk' : 'idle');
  }

  #heading = '';

  /**
   * pixel-snapped 2d: each new heading starts from a whole pixel, so on a diagonal x and y cross pixel edges on
   * the same step and the sprite slides in a clean line instead of a 1 px stair wobble
   */
  #alignOnTurn(m) {
    const heading = Math.sign(m.x) + ',' + Math.sign(m.y);
    if(heading === this.#heading) return;
    this.#heading = heading;
    if(!Renderer.snap || !(this.scene.camera instanceof Camera2D)) return;
    const p = this.obj.position;
    p.set(Math.round(p.x), Math.round(p.y));
  }
}

/** Shared jump feel: coyote time, jump buffer, short hop on release, capped fall. Units are the body's own. */
class Jumper extends Control {
  speed = 90;
  gravity = 900;
  jumpV = 300;
  maxFall = 420;
  cut = 0.4;                                        // share of jumpV kept when the key is let go early
  coyote = 0.08;
  buffer = 0.12;
  jumpKey = 'jump';
  fallY = -Infinity;                                // below this: onFall(), or respawn() when there's none
  /** units per second gained each second when steering; null = full speed at once, and no speed survives a step */
  accel = null;
  brake = null;                                     // lost each second with no input or against the motion (default: accel)
  airAccel = null;                                  // the same in the air (default: accel, brake)
  airBrake = null;
  /** true: speed above `speed` (launches, slides, lifts) stays while steering along it and fades by `drag` */
  keepSpeed = false;
  drag = 0;
  carrySpeed = false;                               // true: a jump from a moving platform adds the platform's speed
  launched = false;                                 // in the air after launch(): letting go of jump doesn't cut the rise
  vx = 0;
  vy = 0;
  grounded = false;
  safe = null;                                      // last point it stood on
  start = null;
  #c = 0;
  #b = 0;
  #up = [0, 1, 0];
  #right = [1, 0, 0];
  #back = [0, 0, 1];

  //#region [ Gravity direction ]
  /**
   * The way it falls, [x, y] or [x, y, z]; [0, -1] = down. Platformer (one of the four sides) and Body3D (any way)
   * stand, walk and jump on whatever lies there. vx and vy (and vz) then count along the body: vx along its right,
   * vy up from its ground. A change keeps the speed it has in the world.
   */
  get down() { return this.#up.map(part => part ? -part : 0); }
  set down([x, y, z = 0]) {
    const length = Math.hypot(x, y, z);
    if(!length) return;
    const up = [x, y, z].map(part => part ? -part / length : 0);
    if(up.every((part, axis) => Math.abs(part - this.#up[axis]) < 1e-9)) return;
    const speed = this.worldVelocity;
    this.#up = up;
    [this.#right, this.#back] = Jumper.#sides(up);
    [this.vx, this.vy] = this.toBody(speed);
    if(this.vz !== undefined) this.vz = this.toBody(speed)[2];
    this.grounded = false;
    this.ground = null;
  }

  /** right and back of a body whose up is `up`: the world's own, tipped over the short way; on a ceiling right stays right */
  static #sides([x, y, z]) {
    if(y < -1 + 1e-9) return [[1, 0, 0], [0, 0, -1]];
    const k = 1 / (1 + y);
    return [[1 - x * x * k, -x, -x * z * k], [-x * z * k, -z, 1 - z * z * k]];
  }

  /** true while it falls some other way than down */
  get isTurned() { return this.#up[1] !== 1; }
  /** its up, right and back in the world, [x, y, z] */
  get upWay() { return [...this.#up]; }
  get rightWay() { return [...this.#right]; }
  get backWay() { return [...this.#back]; }
  /** degrees its up leans from the world's in the picture (counterclockwise): a sprite's angle, a mesh's tiltZ */
  get upAngle() { return Math.atan2(-this.#up[0], this.#up[1]) * 180 / Math.PI; }

  /** its speed in the world, whatever way it falls: [x, y, z] */
  get worldVelocity() { return this.toWorld([this.vx, this.vy, this.vz ?? 0]); }

  /** a move or speed along the body (right, up, back) as one in the world, and the other way round */
  toWorld([along, up, back = 0]) {
    return [0, 1, 2].map(axis => this.#right[axis] * along + this.#up[axis] * up + this.#back[axis] * back);
  }
  toBody([x, y, z = 0]) {
    return [this.#right, this.#up, this.#back].map(way => way[0] * x + way[1] * y + way[2] * z);
  }
  //#endregion

  get state() { return !this.grounded ? 'air' : this.vx ? 'walk' : 'idle'; }

  /** jump input + gravity; call once per step before moving */
  jump(dt) {
    this.#b = Input.pressed(this.jumpKey) ? this.buffer : Math.max(0, this.#b - dt);
    this.#c = this.grounded ? this.coyote : Math.max(0, this.#c - dt);
    if(this.grounded && this.vy <= 0) this.launched = false;
    if(this.#b > 0 && this.#c > 0) {
      this.vy = this.jumpV;
      if(this.carrySpeed) this.#addLift();
      this.grounded = false;
      this.#b = this.#c = 0;
      this.onJump?.(this);
    }
    if(!this.launched && !Input.down(this.jumpKey) && this.vy > this.jumpV * this.cut) this.vy = this.jumpV * this.cut;
    if(!this.grounded) this.vy = Math.max(this.vy - this.gravity * dt, -this.maxFall);
  }

  /** the platform's speed joins the jump: sideways always, up only when it rises */
  #addLift() {
    const speed = this.ground?.mover?.velocity ?? [0, 0];
    const [liftX, liftY] = this.isTurned ? this.toBody(speed) : speed;
    this.vx += liftX;
    this.vy += Math.max(liftY, 0);
    if(liftY > 0) this.launched = true;
  }

  /** throws the body: ramps, springs, knockback, dashes. Its speed lasts when accel (and keepSpeed) are set */
  launch(vx, vy) {
    this.vx = vx;
    this.vy = vy;
    if(vy <= 0) return;
    this.grounded = false;
    this.launched = true;
  }

  /** speed `now` moved toward `goal` for this step, by accel, brake or drag; `goal` at once when accel is null */
  approach(now, goal, dt) {
    if(this.accel === null) return goal;
    const isSteering = goal !== 0 && now * goal >= 0;
    if(isSteering && this.keepSpeed && Math.abs(now) > Math.abs(goal)) return Num.approach(now, goal, this.drag * dt);
    const gain = this.grounded ? this.accel : this.airAccel ?? this.accel;
    const loss = this.grounded ? this.brake ?? this.accel : this.airBrake ?? this.brake ?? this.accel;
    return Num.approach(now, goal, (isSteering ? gain : loss) * dt);
  }

  /** left / right from the axis; sets vx and facing */
  steer(dt = 1 / 60) {
    const { x, y } = Input.axis(this.axis);
    const push = this.isTurned ? this.toBody([x, y])[0] : x;     // on a wall, up and down walk along it
    const dir = Math.sign(push);
    this.vx = this.approach(this.vx, (Input.analog ? push : dir) * this.speed, dt);
    if(dir) this.facing = dir;
    return dir;
  }

  /** fallY, or (left at -Infinity) the bottom of the scene's first tilemap in 2d */
  get fallLine() {
    if(this.fallY !== -Infinity) return this.fallY;
    const m = this.scene?.maps?.[0];
    return m && !this.obj.is3d ? m.area.minY : -Infinity;
  }

  checkFall(y) {
    if(y >= this.fallLine || this.scene.busy) return;
    if(this.onFall) this.onFall(this);
    else this.respawn();
  }

  /** fade, back to the last safe point (or start), camera snaps there */
  respawn() {
    return this.scene.cut(() => {
      this.place(this.safe ?? this.start);
      this.scene.camera.follow(this.obj);
    }, { out: 0.25 });
  }
  place(p) {}
}

/**
 * 2d side-view body on solid tiles / solid nodes. Pixels; y up. Walks up slopes and small steps (climb), sticks to
 * slopes going down (snap), climbs ladders (tiles with `ladder: true` or nodes tagged 'ladder', up / down on the axis),
 * drops through oneway floors (down + jump) and rides moving platforms (nodes with a Mover). With `down` on another side
 * it does the same on walls and ceilings; ladders and oneway floors only work the usual way up.
 */
class Platformer extends Jumper {
  climb = 1.2;                                      // px it may rise per px walked (slopes up to ~50°, 1 px steps)
  snap = 1.5;                                       // px per px walked it sticks down onto a slope or step below
  ladderSpeed = 60;
  ground = null;                                    // what it stands on: a Tilemap, a node (a platform) or null
  climbing = false;
  #drop = 0;

  get down() { return super.down; }
  /** the side of the four that is nearest to it */
  set down([x, y]) { super.down = Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)]; }

  /** a move along the body, its box moved the same way, and how far it falls below the line */
  #move(along, up) {
    if(!this.isTurned) return this.obj.move(along, up);
    const [x, y] = this.toWorld([along, up]);
    const hit = this.obj.move(x, y);
    return this.upWay[0] ? { x: hit.y, y: hit.x } : hit;
  }
  #box(along, up) {
    if(!this.isTurned) return this.obj.bounds(along, up);
    const [x, y] = this.toWorld([along, up]);
    return this.obj.bounds(x, y);
  }
  #checkEdge() {
    const { x, y } = this.obj.position;
    if(!this.isTurned) return this.checkFall(y);
    const height = this.toBody([x, y])[1];
    const area = this.scene?.maps?.[0]?.area;
    if(this.fallY !== -Infinity || !area) return this.checkFall(height);
    const [upX, upY] = this.upWay;
    const edge = upX ? (upX > 0 ? area.minX : -area.maxX) : -area.maxY;
    return height < edge ? this.checkFall(-Infinity) : null;
  }

  get state() { return this.climbing ? 'climb' : super.state; }

  onAttach() { this.start ??= [this.obj.position.x, this.obj.position.y]; }
  place([x, y]) { this.obj.at(x, y); this.vx = this.vy = 0; this.grounded = this.climbing = false; }

  onUpdate(dt) {
    if(!this.live) return;
    const o = this.obj, s = this.scene, axis = Input.axis(this.axis);
    if(this.#drop > 0 && (this.#drop -= dt) <= 0) o.dropping = false;
    if(!this.isTurned && this.#ladders(dt, axis)) return;
    if(!this.isTurned && this.grounded && axis.y < -0.5 && Input.pressed(this.jumpKey) && this.#onOneway()) {
      o.dropping = true;                             // down + jump: fall through the floor for a moment
      this.#drop = 0.25;
      this.grounded = false;
      this.vy = -30;
    } else {
      this.steer(dt);
      this.jump(dt);
    }
    if(this.#walk(this.vx * dt) && this.accel !== null) this.vx = 0;     // kept speed ends at a wall
    if(this.grounded && !s.blocked(o, this.#box(0, -0.5))) this.grounded = false;
    if(!this.grounded && this.#slide(0, this.vy * dt)) {
      if(this.vy < 0) this.grounded = true;
      this.vy = 0;
    }
    this.ground = this.grounded ? s.blocker(o, this.#box(0, -0.5)) : null;
    this.ground?.mover?.carry(o);
    if(this.grounded) this.safe = [o.position.x, o.position.y];
    this.show(this.state);
    this.#checkEdge();
  }

  /** on a ladder: up / down climbs it (no gravity), jump lets go; true while climbing */
  #ladders(dt, axis) {
    const o = this.obj, b = o.bounds(), on = !!b && (this.scene.maps.some(m => m.any(b, t => t.ladder)) || this.scene.near(b, 'ladder').length > 0);
    if(!on) return this.climbing = false;
    if(!this.climbing && Math.abs(axis.y) > 0.5) { this.climbing = true; this.vy = 0; }
    if(!this.climbing) return false;
    if(Input.pressed(this.jumpKey)) {
      this.climbing = false;
      this.vy = this.jumpV * 0.6;
      return false;
    }
    this.vx = axis.x * this.speed * 0.5;
    if(axis.x) this.facing = Math.sign(axis.x);
    this.#walk(this.vx * dt);
    this.#slide(0, axis.y * this.ladderSpeed * dt);
    this.grounded = false;
    this.show('climb');
    this.checkFall(o.position.y);
    return true;
  }

  /** standing on a oneway tile or node? */
  #onOneway() {
    const o = this.obj, b = o.bounds(0, -0.5);
    return this.scene.maps.some(m => m.any(b, t => t.oneway && !t.solid)) || (!!this.ground && this.ground.oneway && !this.ground.solid);
  }

  /** horizontal move in steps of at most 1 px: lifts over slopes and small steps, then settles onto what is below */
  #walk(dx) {
    if(!dx) return false;
    const o = this.obj, s = this.scene, n = Math.ceil(Math.abs(dx)), sx = dx / n, rise = Math.abs(sx) * this.climb + 0.01;
    for(let i = 0; i < n; i++) {
      if(!this.#move(sx, 0).x) {
        if(this.grounded && this.vy <= 0) this.#settle(Math.abs(sx) * this.snap + 0.01);
        continue;
      }
      if(!this.grounded || s.blocked(o, this.#box(sx, rise))) {      // a wall: creep up to it
        for(let k = 1; k <= 4; k++) this.#move(sx / 2 ** k, 0);
        return true;
      }
      this.#move(0, rise);                                              // a slope or a step: up, across, back down
      this.#move(sx, 0);
      this.#settle(rise);
    }
    return false;
  }

  /** moves down onto ground closer than d px (slopes, steps); leaves it in the air past a ledge */
  #settle(d) {
    const o = this.obj, s = this.scene;
    if(s.blocked(o, this.#box(0, -0.01)) || !s.blocked(o, this.#box(0, -d))) return;
    let lo = 0, hi = d;
    for(let k = 0; k < 8; k++) {
      const m = (lo + hi) / 2;
      if(s.blocked(o, this.#box(0, -m))) hi = m;
      else lo = m;
    }
    this.#move(0, -lo);
  }

  /** moves in steps of at most 1 px, then creeps up to a wall; true when blocked */
  #slide(dx, dy) {
    const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))), sx = dx / n, sy = dy / n;
    for(let i = 0; i < n; i++) {
      const h = this.#move(sx, sy);
      if(!h.x && !h.y) continue;
      for(let k = 1; k <= 4; k++) this.#move(sx / 2 ** k, sy / 2 ** k);
      return true;
    }
    return false;
  }
}

//#region [ Paper (Fez) ]
/**
 * Fez-style world: voxels flattened along the current view, the body moves in that 2D plane.
 * Every top surface at any depth is a one-way floor; blocks at the body's depth or in front are walls;
 * landing snaps the depth onto that surface; after a turn the body is pushed in front of what it overlaps.
 * Units: blocks. h = along the view's right, y = feet height, d = depth toward the camera.
 */
class PaperWorld {
  static VIEWS = [
    { right: [1, 0],  toward: [0, 1],  name: 'FRONT' },
    { right: [0, -1], toward: [1, 0],  name: 'RIGHT' },
    { right: [-1, 0], toward: [0, -1], name: 'BACK' },
    { right: [0, 1],  toward: [-1, 0], name: 'LEFT' }
  ];
  static project(view, x, z) {
    const { right: [rx, rz], toward: [tx, tz] } = PaperWorld.VIEWS[view];
    return { h: rx * x + rz * z, d: tx * x + tz * z };
  }
  static unproject(view, h, d) {
    const { right: [rx, rz], toward: [tx, tz] } = PaperWorld.VIEWS[view];
    return { x: rx * h + tx * d, z: rz * h + tz * d };
  }

  view = 0;
  turning = false;
  onTurn = null;                                    // (view, name) after each turn

  /** opts: unit (world px per block), keys [left, right] actions, lift (camera pitch mid-turn), duration */
  constructor(scene, sheetName, voxels, { unit = 16, keys = ['turnL', 'turnR'], lift = 18, duration = 0.45 } = {}) {
    Object.assign(this, { scene, unit, keys, lift, duration });
    this.mesh = scene.voxels(sheetName, voxels, { unit, solid: false });
    this.layers = PaperWorld.VIEWS.map((_, v) => PaperWorld.#flatten(voxels, v));
    const hook = scene.add(new Node());
    hook.onUpdate = () => {
      if(Input.pressed(keys[0])) this.turn(-1);
      else if(Input.pressed(keys[1])) this.turn(1);
    };
  }

  get name() { return PaperWorld.VIEWS[this.view].name; }
  get layer() { return this.layers[this.view]; }

  /** per (h cell, y): frontmost block depth (walls) and frontmost top-surface depth (floors) */
  static #flatten(voxels, view) {
    const walls = new Map(), floors = new Map(), filled = new Set(voxels.map(v => v.x + ',' + v.y + ',' + v.z));
    for(const v of voxels) {
      const { h, d } = PaperWorld.project(view, v.x + 0.5, v.z + 0.5), key = Math.floor(h) + ',' + v.y;
      walls.set(key, Math.max(walls.get(key) ?? -Infinity, d));
      if(!filled.has(v.x + ',' + (v.y + 1) + ',' + v.z)) floors.set(key, Math.max(floors.get(key) ?? -Infinity, d));
    }
    return { walls, floors };
  }

  /** quarter turn of the camera (with a pitch lift that shows depth); bodies keep their 3D point */
  async turn(dir) {
    const scene = this.scene, cam = scene.camera;
    if(this.turning || scene.busy) return;
    this.turning = scene.busy = true;
    const from = cam.yaw, to = from + dir * 90, pitch = cam.pitch;
    await scene.tween(cam, { yaw: to }, {
      duration: this.duration, ease: 'inOutQuad',
      onUpdate: () => cam.pitch = pitch + Math.sin(Math.PI * (cam.yaw - from) / (to - from)) * this.lift
    }).done;
    cam.pitch = pitch;
    const bodies = scene.nodes.map(n => n.behavior(PaperBody)).filter(Boolean), points = bodies.map(b => b.point);
    this.view = (this.view + dir + 4) % 4;
    bodies.forEach((b, i) => b.turned(points[i]));
    this.turning = scene.busy = false;
    this.onTurn?.(this.view, this.name);
  }
}

class PaperBody extends Jumper {
  world = null;                                     // PaperWorld
  speed = 5.5;
  gravity = 34;
  jumpV = 12.5;
  maxFall = 18;
  fallY = -8;
  half = 0.3;
  tall = 0.6;
  lift = 0;                                         // sprite y offset in px (art with empty rows under the feet)
  h = 0;
  y = 0;
  d = 0;

  get view() { return this.world.view; }
  get point() { const { x, z } = PaperWorld.unproject(this.view, this.h, this.d); return [x, this.y, z]; }

  onAttach() {
    const u = this.world.unit;
    this.obj.reach = (p, r) => this.reach([p.x / u, p.y / u, p.z / u], r / u);
    if(this.start) this.place(this.start);
  }

  place([x, y, z]) {
    ({ h: this.h, d: this.d } = PaperWorld.project(this.view, x, z));
    this.y = y;
    this.vx = this.vy = 0;
    this.grounded = false;
    this.#unstick();
    this.#sync();
  }

  /** the world turned: same 3D point, new 2D frame */
  turned(point) { this.place(point); this.grounded = this.#ground(this.h, this.y) !== undefined; }

  /** overlap with a block-unit point in the current view (depth ignored, like everything in Fez) */
  reach([x, y, z], r = 0.25) {
    const { h } = PaperWorld.project(this.view, x, z);
    return this.h + this.half > h - r && this.h - this.half < h + r && this.y + this.tall > y - r && this.y < y + r;
  }

  #sync() { const [x, y, z] = this.point, u = this.world.unit; this.obj.at(x * u, y * u + this.lift, z * u); }

  #cols(h) { const out = []; for(let c = Math.floor(h - this.half); c <= Math.floor(h + this.half - 1e-6); c++) out.push(c); return out; }
  #rows(y) { const out = []; for(let r = Math.floor(y + 1e-6); r <= Math.floor(y + this.tall - 1e-6); r++) out.push(r); return out; }
  #wall(c, r) { const d = this.world.layer.walls.get(c + ',' + r); return d !== undefined && d >= this.d - 0.5; }
  #blocked(h, y) { return this.#cols(h).some(c => this.#rows(y).some(r => this.#wall(c, r))); }

  /** depth of the frontmost surface right under the feet, or undefined */
  #ground(h, y) {
    if(Math.abs(y - Math.round(y)) > 1e-4) return undefined;
    let best;
    for(const c of this.#cols(h)) {
      const r = Math.round(y) - 1;
      for(const d of [this.world.layer.floors.get(c + ',' + r), this.#wall(c, r) ? this.d : undefined]) {
        if(d !== undefined && (best === undefined || d > best)) best = d;
      }
    }
    return best;
  }

  #unstick() {
    let front = -Infinity;
    for(const c of this.#cols(this.h)) for(const r of this.#rows(this.y)) front = Math.max(front, this.world.layer.walls.get(c + ',' + r) ?? -Infinity);
    if(front >= this.d - 0.5) this.d = front + 1;
  }

  onUpdate(dt) {
    if(!this.live) return;
    this.steer();
    this.jump(dt);
    if(this.vx) {
      const nh = this.h + this.vx * dt;
      if(!this.#blocked(nh, this.y)) this.h = nh;
      else {
        const edge = this.vx > 0 ? Math.floor(nh + this.half) - this.half - 1e-4 : Math.floor(nh - this.half) + 1 + this.half + 1e-4;
        if(!this.#blocked(edge, this.y)) this.h = edge;
      }
    }
    if(this.grounded && this.#ground(this.h, this.y) === undefined) this.grounded = false;
    if(this.grounded) this.safe = this.point;
    else this.#fall(dt);
    this.#sync();
    this.show(this.state);
    this.checkFall(this.y);
  }

  #fall(dt) {
    const ny = this.y + this.vy * dt;
    if(this.vy > 0) {
      if(!this.#blocked(this.h, ny)) { this.y = ny; return; }
      this.vy = 0;
      this.y = Math.floor(ny + this.tall) - this.tall - 1e-4;
      return;
    }
    for(let t = Math.floor(this.y + 1e-6); t > ny; t--) {             // tops crossed on the way down
      const g = this.#ground(this.h, t);
      if(g === undefined) continue;
      Object.assign(this, { y: t, vy: 0, grounded: true, d: g });       // depth snap onto that surface
      this.#unstick();
      return;
    }
    this.y = ny;
  }
}
//#endregion

//#region [ 3d ]
/** Solid voxel cells (cell x, y, z spans [x * unit, (x + 1) * unit) in the world). */
class VoxelGrid {
  cells = new Set();
  constructor(unit = 16) { this.unit = unit; }

  add(voxels) { for(const v of voxels) this.cells.add(v.x + ',' + v.y + ',' + v.z); return this; }
  remove(x, y, z) { this.cells.delete(x + ',' + y + ',' + z); }
  has(x, y, z) { return this.cells.has(x + ',' + y + ',' + z); }

  /** any solid cell inside the world box [min, max) */
  hits([x0, y0, z0], [x1, y1, z1]) {
    const u = this.unit, f = v => Math.floor(v / u), g = v => Math.floor((v - 1e-6) / u);
    for(let x = f(x0); x <= g(x1); x++) for(let y = f(y0); y <= g(y1); y++) for(let z = f(z0); z <= g(z1); z++) {
      if(this.has(x, y, z)) return true;
    }
    return false;
  }

  /** grid walk from o along d (world units): { dist, point, cell, normal } | null */
  ray(o, d, max = 2000) {
    const u = this.unit, l = Math.hypot(...d) || 1, dir = d.map(v => v / l);
    const cell = o.map(v => Math.floor(v / u)), step = dir.map(Math.sign);
    const tMax = dir.map((v, i) => v ? ((cell[i] + (v > 0 ? 1 : 0)) * u - o[i]) / v : Infinity);
    const tDelta = dir.map(v => v ? Math.abs(u / v) : Infinity);
    let t = 0, normal = [0, 0, 0];
    while(t <= max) {
      if(this.has(...cell)) return { dist: t, point: o.map((v, i) => v + dir[i] * t), cell: [...cell], normal };
      const i = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : (tMax[1] < tMax[2] ? 1 : 2);
      t = tMax[i];
      cell[i] += step[i];
      tMax[i] += tDelta[i];
      normal = [0, 0, 0];
      normal[i] = -step[i];
    }
    return null;
  }
}

/**
 * Editable voxel world split into chunk meshes: set / remove / get cells at runtime; only the touched chunks
 * (and their neighbours across a border) rebuild, on the next step. Cells join scene.grid right away,
 * so bodies, rays and pickVoxel see every edit.
 */
class VoxelWorld extends Node {
  cells = new Map();
  #byChunk = new Map();
  #meshes = new Map();
  #dirty = new Set();

  /** opts: unit (world size of a voxel), chunk (voxels per chunk side), ao (corner darkening 0..1) */
  constructor(scene, sheet, voxels = [], { unit = 16, chunk = 16, ao = 0 } = {}) {
    super();
    Object.assign(this, { scene, sheet, unit, chunk, ao });
    this.grid = scene.grid ??= new VoxelGrid(unit);
    for(const v of voxels) this.set(v.x, v.y, v.z, v);
    this.flush();
  }

  #chunkOf(x, y, z) { const c = this.chunk; return Math.floor(x / c) + ',' + Math.floor(y / c) + ',' + Math.floor(z / c); }

  get voxels() { return [...this.cells.values()]; }
  get(x, y, z) { return this.cells.get(x + ',' + y + ',' + z) ?? null; }
  has(x, y, z) { return this.cells.has(x + ',' + y + ',' + z); }

  /** v: '#hex' color, a frame number (every face), or a voxel { top, side, color, ... } */
  set(x, y, z, v) {
    const k = x + ',' + y + ',' + z, c = this.#chunkOf(x, y, z);
    const cell = { ...(typeof v === 'string' ? { color: v } : typeof v === 'number' ? { all: v } : v), x, y, z };
    this.cells.set(k, cell);
    if(!this.#byChunk.has(c)) this.#byChunk.set(c, new Map());
    this.#byChunk.get(c).set(k, cell);
    this.grid.add([cell]);
    this.#touch(x, y, z);
    return cell;
  }

  remove(x, y, z) {
    const k = x + ',' + y + ',' + z;
    if(!this.cells.delete(k)) return false;
    this.#byChunk.get(this.#chunkOf(x, y, z))?.delete(k);
    this.grid.remove(x, y, z);
    this.#touch(x, y, z);
    return true;
  }

  #touch(x, y, z) {
    for(const dx of [-1, 0, 1]) for(const dy of [-1, 0, 1]) for(const dz of [-1, 0, 1]) this.#dirty.add(this.#chunkOf(x + dx, y + dy, z + dz));
  }

  /** rebuilds the touched chunk meshes now (update() does it every step) */
  flush() {
    for(const c of this.#dirty) {
      const list = [...(this.#byChunk.get(c)?.values() ?? [])];
      let mesh = this.#meshes.get(c);
      if(!list.length && !mesh) continue;
      const verts = MeshNode.voxels(this.sheet, list, this.unit, [0, 0, 0], { ao: this.ao, solid: (x, y, z) => this.has(x, y, z) });
      if(mesh) mesh.rebuild(verts);
      else this.#meshes.set(c, mesh = this.scene.add(new MeshNode(this.sheet, verts)));
    }
    this.#dirty.clear();
  }

  update(dt) {
    super.update(dt);
    if(this.#dirty.size) this.flush();
  }
}

/**
 * Upright body in a voxel world (scene.grid): walks along the camera's ground axes, jumps, falls.
 * Works with the orbit rig (third person, billboard sprite) and the first rig (camera at the head).
 */
class VoxelBody extends Jumper {
  speed = 70;
  gravity = 560;
  jumpV = 200;
  maxFall = 420;
  radius = 5;
  height = 14;
  fallY = -120;
  moving = false;

  onAttach() { this.start ??= [this.obj.position.x, this.obj.position.y, this.obj.position.z]; }
  place([x, y, z]) { this.obj.at(x, y, z); this.vx = this.vy = 0; this.grounded = false; }

  #box(x, y, z) { const r = this.radius; return [[x - r, y, z - r], [x + r, y + this.height, z + r]]; }
  #free(x, y, z) { return !this.scene.grid?.hits(...this.#box(x, y, z)); }

  /** moves one axis in steps of at most 1 unit; true when blocked */
  #slide(i, dist) {
    if(!dist) return false;
    const p = this.obj.position, n = Math.ceil(Math.abs(dist)), s = dist / n;
    for(let k = 0; k < n; k++) {
      const q = [p.x, p.y, p.z];
      q[i] += s;
      if(this.#free(...q)) { p.set(...q); continue; }
      for(let j = 1; j <= 4; j++) {
        const r = [p.x, p.y, p.z];
        r[i] += s / 2 ** j;
        if(this.#free(...r)) p.set(...r);
      }
      return true;
    }
    return false;
  }

  onUpdate(dt) {
    if(!this.live) return;
    const m = Input.axis(this.axis), cam = this.scene.camera, [fx, , fz] = cam.forward, [rx, , rz] = cam.right;
    let x = rx * m.x + fx * m.y, z = rz * m.x + fz * m.y;
    const l = Math.hypot(x, z);
    if(l > 1) { x /= l; z /= l; }
    if(m.x) this.facing = Math.sign(m.x);
    this.moving = l > 0;
    this.vx = l ? this.speed : 0;
    this.jump(dt);
    this.#slide(0, x * this.speed * dt);
    this.#slide(2, z * this.speed * dt);
    const p = this.obj.position;
    if(this.grounded && this.#free(p.x, p.y - 0.5, p.z)) this.grounded = false;
    if(!this.grounded && this.#slide(1, this.vy * dt)) {
      if(this.vy < 0) this.grounded = true;
      this.vy = 0;
    }
    if(this.grounded) this.safe = [p.x, p.y, p.z];
    if('shadowY' in this.obj) this.obj.shadowY = this.scene.grid?.ray([p.x, p.y + 0.5, p.z], [0, -1, 0], 400)?.point[1] ?? null;
    this.show(this.state);
    this.checkFall(p.y);
  }
}
//#endregion

//#region [ Things ]
/** Switches and gates share this: an on / off state with clips, sounds and a glow light. */
class Device extends Behavior {
  id = null;                                        // switches register as scene.signals[id]
  on = false;
  clips = {};                                       // { init, on, off }
  sounds = {};                                      // { on, off }
  light = null;                                     // { at: [dx, y, dz], radius, fade, off: { color, intensity }, on: { ... } }
  box = null;
  #glow = null;

  onAttach() {
    if(this.id) this.scene.signals[this.id] = this;
    if(this.box) this.obj.box = this.box;
    if(this.clips.init) this.obj.play(this.clips.init);
    const L = this.light;
    if(!L) return;
    const f = this.obj.feet3 ?? this.obj.position, [dx, y, dz] = L.at ?? [0, 8, 0];
    this.#glow = this.scene.light({ radius: L.radius ?? 48, flicker: L.flicker ?? 0, ...L.off }).at(f.x + dx, y, f.z + dz);
  }

  set(on) {
    if(on === this.on) return;
    this.on = on;
    const k = on ? 'on' : 'off';
    if(this.clips[k]) this.obj.play(this.clips[k]);
    if(this.sounds[k]) Sound.play(this.sounds[k]);
    this.#glow?.to(this.light[k], this.light.fade ?? 0);
    this.onChange?.(on, this);
  }
}

/** mode 'toggle': the player presses `key` while on it; 'hold': on while any node tagged `by` stands on it */
class Switch extends Device {
  mode = 'toggle';
  key = 'use';
  by = 'player';

  onUpdate() {
    if(this.mode === 'hold') { this.set(this.scene.touches(this.obj, this.by)); return; }
    const p = this.scene.player;
    if(p && !this.scene.busy && Input.pressed(this.key) && this.obj.overlaps(p)) this.set(!this.on);
  }
}

/** Open (on) while `when` holds: a switch id, a list of ids (any one), or a function. Solid while shut. */
class Gate extends Device {
  when = null;

  onAttach() { super.onAttach(); this.obj.solid = true; }

  onUpdate() {
    const w = this.when;
    this.set(typeof w === 'function' ? !!w() : [].concat(w ?? []).some(id => this.scene.signal(id)));
    this.obj.solid = !this.on;
  }
}

/**
 * Moves its node along `points` ([x, y(, z)], ping-pong or `loop`) at `speed` units/s, waiting `wait` s at each
 * end; `by: [dx, dy]` is a two-point path from where it starts. Platformer bodies standing on it ride along
 * (moving platforms, lifts). Make the node solid, or `oneway` to jump up through it. `delta` = last step's move.
 */
class Mover extends Behavior {
  points = [];
  by = null;
  speed = 30;
  wait = 0.5;
  loop = false;
  delta = [0, 0, 0];
  velocity = [0, 0, 0];                             // units per second now
  #i = 0;
  #dir = 1;
  #hold = 0;
  #riders = new Set();

  onAttach() {
    const p = this.obj.position, by = this.by;
    if(!this.points.length) this.points = [[p.x, p.y, p.z], by ? [p.x + by[0], p.y + by[1], p.z + (by[2] ?? 0)] : [p.x, p.y, p.z]];
    this.points = this.points.map(q => [q[0], q[1], q[2] ?? p.z]);
    this.obj.mover = this;
  }

  /** a body standing on it this step (Platformer calls it) */
  carry(node) { this.#riders.add(node); }

  onUpdate(dt) {
    const p = this.obj.position, riders = [...this.#riders];
    this.#riders.clear();
    this.delta = [0, 0, 0];
    this.velocity = [0, 0, 0];
    if(this.points.length < 2) return;
    if(this.#hold > 0) { this.#hold -= dt; return; }
    const next = this.#next(), [tx, ty, tz] = this.points[next];
    const dx = tx - p.x, dy = ty - p.y, dz = tz - p.z, d = Math.hypot(dx, dy, dz), step = this.speed * dt;
    const k = d <= step ? 1 : step / d, mx = dx * k, my = dy * k, mz = dz * k;
    if(d <= step) { this.#i = next; this.#hold = this.wait; }
    if(my > 0) for(const r of riders) r.move(0, my);             // going up: riders first, so it never closes on them
    p.set(p.x + mx, p.y + my, p.z + mz);
    for(const r of riders) r.move(mx, my > 0 ? 0 : my);
    this.delta = [mx, my, mz];
    if(dt > 0) this.velocity = this.delta.map(way => way / dt);
  }

  #next() {
    const n = this.points.length;
    if(this.loop) return (this.#i + 1) % n;
    if(this.#i + this.#dir >= n || this.#i + this.#dir < 0) this.#dir = -this.#dir;
    return this.#i + this.#dir;
  }
}

/**
 * Fires when the player (or `by`: a node, or a tag for every visible node with it) comes within `radius`,
 * or overlaps the node's box with `box: true`. onEnter / onExit (who, trigger), onStay (who, dt, trigger);
 * `event` is emitted on the scene on enter (scene.on(event, (who, trigger) => ...)). With an `id` it is a
 * signal gates can read: on while occupied, or for good once it fired with `once`.
 */
class Trigger extends Behavior {
  radius = 10;
  box = false;
  by = null;
  once = false;
  event = null;
  id = null;
  flat = false;                                     // 2.5d / 3d: ground distance only (zones on the floor)
  on = false;
  fired = false;
  onEnter = null;
  onExit = null;
  onStay = null;
  #inside = new Set();

  /** 2.5d ground point: billboards (and plain nodes) at their position, flat sprites at their middle, upright ones at their feet */
  static ground(n) {
    if(n.billboard || !(n instanceof SpriteNode)) return n.position;
    if(n.flat) { const c = n.center; return { x: c.x, z: -c.y }; }
    return n.feet3;
  }

  static near(p, o, r, flat = false) {
    if(p.reach) return p.reach(o.position, r);
    if(!p.is3d) { const a = p.center ?? p.position, b = o.center ?? o.position; return Math.hypot(a.x - b.x, a.y - b.y) <= r; }
    if(flat || (p instanceof SpriteNode && o instanceof SpriteNode)) { const a = Trigger.ground(p), b = Trigger.ground(o); return Math.hypot(a.x - b.x, a.z - b.z) <= r; }
    const a = p.billboard || !p.feet3 ? p.position : p.feet3, b = o.position, h = (p.h ?? 0) / 2;
    return Math.hypot(a.x - b.x, a.y + h - b.y, a.z - b.z) <= r;
  }

  onAttach() { if(this.id) this.scene.signals[this.id] = this; }

  get who() {
    const b = this.by;
    if(!b) return this.scene.player ? [this.scene.player] : [];
    return typeof b === 'string' ? this.scene.query(b).filter(n => n.visible) : [b];
  }

  touches(n) { return this.box ? !!this.obj.overlaps?.(n) : Trigger.near(n, this.obj, this.radius, this.flat); }

  onUpdate(dt) {
    if(this.fired && this.once) return;
    const who = this.who;
    for(const n of who) {
      const was = this.#inside.has(n), now = this.touches(n);
      if(now && !was) {
        this.#inside.add(n);
        this.fired = this.on = true;
        this.enter(n);
        if(this.once) return;
      } else if(was && !now) {
        this.#inside.delete(n);
        this.onExit?.(n, this);
      } else if(now) this.onStay?.(n, dt, this);
    }
    // whoever left the scene, got hidden or stopped counting (another player) is out too
    if(this.#inside.size) {
      const live = new Set(who);
      for(const n of this.#inside) if(!live.has(n) || n.scene !== this.scene) { this.#inside.delete(n); this.onExit?.(n, this); }
    }
    this.on = this.#inside.size > 0;
  }

  enter(n) {
    this.onEnter?.(n, this);
    if(this.event) this.scene.emit(this.event, n, this);
  }
}

/** Trigger that moves who enters: `go` to another scene (with `data`), or `to` a point in the body's own units (its place()) */
class Portal extends Trigger {
  go = null;
  data = undefined;
  to = null;
  fade = 0.3;

  enter(n) {
    super.enter(n);
    const s = this.scene;
    if(s.busy) return;
    s.cut(() => {
      if(this.go) return s.go(this.go, this.data);
      const body = n.behaviors().find(b => b.place && b.place !== Jumper.prototype.place);
      if(body) body.place(this.to);
      else n.at(...this.to);
      s.camera.follow(n);
    }, { out: this.fade });
  }
}

/** Trigger that fires once: meshes spin / bob and fly off, sprites hop away; `vanish: false` leaves it in place (goals, flags) */
class Pickup extends Trigger {
  once = true;
  spin = 0;                                         // degrees per second (meshes)
  bob = 0;                                          // height of the idle bob
  vanish = true;
  taken = false;
  onTouch = null;                                   // right away
  onTake = null;                                    // after the take animation
  #base = null;
  #t = Math.random() * 6;

  onUpdate(dt) {
    const o = this.obj;
    this.#t += dt;
    this.#base ??= o.position.y;
    if(this.spin && 'rotY' in o) o.rotY += this.spin * dt;
    if(this.taken) return;
    if(this.bob) o.position.y = this.#base + Math.sin(this.#t * 3) * this.bob;
    super.onUpdate(dt);
  }

  enter(n) { this.take(n); }

  async take(who = this.scene.player) {
    if(this.taken) return;
    this.taken = this.fired = this.on = true;
    this.onTouch?.(this.obj, this);
    super.enter(who);
    const o = this.obj, s = this.scene;
    if(!this.vanish) { this.onTake?.(o, this); return; }
    if(o instanceof MeshNode) {
      s.tween(o, { rotY: o.rotY + 720 }, { duration: 1.2, ease: 'outQuad' });
      await s.tween(o.position, { y: o.position.y + 28 }, { duration: 0.6, ease: 'outBack' }).done;
      await s.tween(o, { scale: 0 }, { duration: 0.35, ease: 'inQuad' }).done;
    } else await s.tween(o.position, { y: o.position.y + (o.is3d ? 10 : 8) }, { duration: 0.2, ease: 'outQuad' }).done;
    o.visible = false;
    this.onTake?.(o, this);
  }
}

/** Walks toward the player while it is seen (or was seen within `memory` seconds); ground plane (2d / 2.5d). */
class Chase extends Behavior {
  speed = 40;
  range = 120;
  sight = true;
  memory = 1.5;
  target = null;
  chasing = false;
  facing = 1;
  clips = {};
  turn = null;
  card = 1;
  onCatch = null;
  #seen = 0;

  onUpdate(dt) {
    const t = this.target ?? this.scene.player;
    if(!t || this.scene.busy) return;
    const a = this.obj.center, b = t.center, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    this.#seen = d <= this.range && (!this.sight || this.scene.sees(this.obj, t, this.range)) ? this.memory : this.#seen - dt;
    this.chasing = this.#seen > 0 && d > 1;
    if(this.chasing) {
      this.obj.walk({ x: dx / d, y: dy / d }, this.speed * dt);
      if(Math.abs(dx) > 1) this.facing = Math.sign(dx);
    }
    Control.showState(this, this.chasing ? 'walk' : 'idle');
    if(this.obj.overlaps(t)) this.onCatch?.(t, this);
  }
}

/**
 * Reuses objects instead of making new ones (particles, bullets, sparks): get() hands back a freed object
 * (or make()s one), reset(obj, ...args) readies it; put(obj) frees it again. (water.js owns the name Pool.)
 */
class ObjectPool {
  #free = [];
  constructor(make, reset = null, limit = 1024) { this.make = make; this.reset = reset; this.limit = limit; }
  get(...args) {
    const o = this.#free.pop() ?? this.make(...args);
    this.reset?.(o, ...args);
    return o;
  }
  put(o) { if(this.#free.length < this.limit) this.#free.push(o); }
  get size() { return this.#free.length; }
}

/** Undo stack of deep-copied states. */
class History {
  #stack = [];
  constructor(limit = 500) { this.limit = limit; }
  push(state) { this.#stack.push(structuredClone(state)); if(this.#stack.length > this.limit) this.#stack.shift(); }
  pop() { return this.#stack.pop() ?? null; }
  clear() { this.#stack = []; }
  get size() { return this.#stack.length; }
}
//#endregion

//#region [ Boot ]
/**
 * render presets: pixel = crisp low-res art scaled by whole steps; smooth = pixel art that stays clean when
 * rotated / in perspective; hd = the screen's own pixels, msaa, linear filtering with mipmaps, no snapping;
 * hd-pixel = hd geometry but nearest-filtered sprites (sharp pixel art in a high-res world)
 */
Beyond.renders = {
  pixel     : { pixelPerfect: true, smooth: false, supersample: 1, msaa: 0, filter: 'nearest', mipmaps: false, fill: false, snap: true },
  smooth    : { pixelPerfect: false, smooth: true, supersample: 3, snap: true },
  hd        : { pixelPerfect: false, supersample: 'auto', msaa: 4, filter: 'linear', mipmaps: true, fill: true, snap: false },
  'hd-pixel': { pixelPerfect: false, supersample: 'auto', msaa: 4, filter: 'nearest', fill: true, snap: false }
};

/** view presets for Beyond.run */
Beyond.presets = {
  '2d'   : { mode: '2d' },
  oblique: { mode: '2.5d', camera: { projection: 'oblique' } },
  diorama: { mode: '2.5d', camera: { projection: 'perspective', pitch: 50 } },
  side   : { mode: '2.5d', camera: { projection: 'ortho', pitch: 0, distance: 800, near: 10, far: 2000, bias: 300 } },
  orbit  : { mode: '2.5d', camera: { rig: 'orbit', projection: 'perspective', fov: 55, pitch: 22, distance: 150, near: 2, bias: 2 } },
  first  : { mode: '2.5d', camera: { rig: 'first', projection: 'perspective', fov: 70, pitch: 0, near: 1, bias: 0, offset: [0, 11, 0] } },
  iso    : { mode: '2.5d', camera: { projection: 'ortho', pitch: 35.264, yaw: 45, distance: 1200, near: 1, far: 4000, bias: 4 } },
  top    : { mode: '2.5d', camera: { projection: 'ortho', pitch: 89.9, yaw: 0, distance: 1200, near: 1, far: 4000, bias: 0 } }
};

/**
 * One call boot: full-window canvas (made when the page has none), preset view, start scene.
 * view: 2d | oblique | diorama | side (Fez ortho) | orbit (third person) | first (first person) | iso (isometric ortho) | top (straight down)
 * render: pixel | smooth | hd | hd-pixel (see Beyond.renders); effects: see Effects; ?render= / ?fx= in the url override both
 */
Beyond.run = (scene, { view = '2d', canvas, data, ...opts } = {}) => {
  if(!document.getElementById('beyond-css')) {
    const st = document.createElement('style');
    st.id = 'beyond-css';
    st.textContent = 'html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas.beyond{display:block;width:100vw;height:100vh}';
    document.head.append(st);
  }
  const q = new URLSearchParams(location.search);                // ?render=hd&fx=crt previews any game another way
  if(q.get('render')) opts.render = q.get('render');
  if(q.get('fx')) opts.effects = q.get('fx');
  canvas ??= document.querySelector('canvas') ?? document.body.appendChild(document.createElement('canvas'));
  canvas.classList.add('beyond');
  const p = Beyond.presets[view] ?? Beyond.presets['2d'], resolution = opts.resolution ?? [320, 180];
  const camera = { ...(p.camera?.projection === 'ortho' ? { size: resolution[1] } : {}), ...p.camera, ...opts.camera };
  const engine = new Beyond({ canvas, ...p, ...opts, resolution, camera });
  engine.start(scene, data).catch(e => Beyond.fail(e));
  return engine;
};

/** shows a boot / scene error on the page too (file:// players rarely have the console open) */
Beyond.fail = e => {
  console.error(e);
  const msg = String(e?.message ?? e).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  Overlay.note(`<b style="color:#FF5555">Beyond error</b><br>${msg}<br><small>details in the console</small>`, 15000);
};

/** every public engine class (and the vertex helpers) on the namespace too; plugins expose theirs */
Beyond.expose({
  Vec2, Vec3, Mat4, Num, Box,
  Tween, Clock, Input, Store, Assets, Overlay, Sound,
  Renderer, Effects, Sheet, Action, Behavior,
  Node, SpriteNode, Backdrop, Light, Tilemap, MeshNode,
  Shake, CameraRig, Camera2D, Camera3D, View, Mirror, SpatialHash, Scene, Hud,
  Control, TopDown, Jumper, Platformer, PaperWorld, PaperBody,
  VoxelGrid, VoxelWorld, VoxelBody,
  Device, Switch, Gate, Mover, Trigger, Portal, Pickup, Chase, ObjectPool, History,
  pushQuad, VERT
});
//#endregion
//#endregion
