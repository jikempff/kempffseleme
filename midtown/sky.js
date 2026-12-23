// The sky a pedestrian keeps, and a small genetic search for a shape that gives back more of it.
// A mass is a list of [z0, z1, area, polygons], in the lot's own coordinates and unit.
const RAD = Math.PI / 180, EYE = 5, AZ = [];
for (let a = -60; a <= 60; a += 10) AZ.push(a * RAD);
// Light from high in the sky counts most: full weight from 70 degrees up, 0.3 below.
export const ALT = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90].map((a) => ({ a: a * RAD, w: a >= 70 ? 1 : 0.3 }));
const TOTAL = ALT.reduce((s, r) => s + r.w, 0) * AZ.length;

const ringArea = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };
export const areaOf = (polys) => polys.reduce((s, p) => s + p.reduce((t, r, i) => t + (i ? -1 : 1) * ringArea(r), 0), 0);

// Three points on the centreline of every street the lot faces.
export function observers(lot, streets, eye) {
  const pts = lot.flatMap((p) => p[0]), out = [];
  for (const s of streets) {
    const tx = -s.o[1], ty = s.o[0], at = pts.map((p) => (p[0] - s.p[0]) * tx + (p[1] - s.p[1]) * ty);
    const lo = Math.min(...at), hi = Math.max(...at);
    for (const k of [0.15, 0.5, 0.85]) {
      const u = lo + (hi - lo) * k;
      out.push({ x: s.p[0] + s.o[0] * s.w / 2 + tx * u, y: s.p[1] + s.o[1] * s.w / 2 + ty * u, z: eye ?? EYE, n: Math.atan2(-s.o[1], -s.o[0]) });
    }
  }
  return out;
}

// Every wall crossed in one direction, as [distance, bottom, top].
function crossings(mass, o, az) {
  const dx = Math.cos(o.n + az), dy = Math.sin(o.n + az), out = [];
  for (const [z0, z1, , polys] of mass) for (const p of polys) for (const r of p) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) continue;
    const ax = a[0] - o.x, ay = a[1] - o.y, t = (ax * ey - ay * ex) / den, u = (ax * dy - ay * dx) / den;
    if (t > 1e-6 && u >= 0 && u <= 1) out.push([t, z0, z1]);
  }
  return out;
}
// Distance along the ground at which a ray meets a wall, or Infinity for open sky.
function meets(walls, o, alt) {
  const k = Math.tan(alt); let best = Infinity;
  if (alt > 89 * RAD) return best;
  for (const [t, z0, z1] of walls) { const z = o.z + t * k; if (z >= z0 && z <= z1 && t < best) best = t; }
  return best;
}
export function rays(mass, o) {
  const out = [];
  for (const az of AZ) { const w = crossings(mass, o, az); for (const r of ALT) out.push({ x: Math.cos(o.n + az), y: Math.sin(o.n + az), alt: r.a, w: r.w, hit: meets(w, o, r.a) }); }
  return out;
}
// Weighted share of open sky at the worst of the observers.
export function sky(mass, obs) {
  let share = 2, at = null;
  for (const o of obs) { const s = rays(mass, o).reduce((t, r) => t + (r.hit === Infinity ? r.w : 0), 0) / TOTAL; if (s < share) { share = s; at = o; } }
  return { share, at };
}

/* ---------- the search ---------- */
function half(r, nx, ny, c) { // keep the side where x*nx + y*ny <= c
  const out = [];
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], da = a[0] * nx + a[1] * ny - c, db = b[0] * nx + b[1] * ny - c;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
export const LOWER = 5; // floors that always stay as wide as the rules allow
const LEAST = 0.2;      // smallest plate, as a share of the lot

// Genes, all 0 to 1: height of the break, tower width, tower depth, and where the tower stands.
// The tower is the legal floor plate cut by a rectangle, so no shape can leave the legal envelope.
export function maker({ legal, lot, streets, floor, target, lotArea, cap }) {
  const o = streets[0].o, t = [-o[1], o[0]], pts = lot.flatMap((p) => p[0]);
  const ext = (n) => { const v = pts.map((p) => p[0] * n[0] + p[1] * n[1]); return [Math.min(...v), Math.max(...v)]; };
  const [u0, u1] = ext(t), [v0, v1] = ext(o), low = Math.min(LOWER * floor, cap);
  return (g) => {
    const brk = low + Math.round(g[0] * (cap - low) / floor) * floor;
    const w = (u1 - u0) * (0.4 + 0.6 * g[1]), d = (v1 - v0) * (0.4 + 0.6 * g[2]);
    const a = u0 + (u1 - u0 - w) * g[3], b = v0 + (v1 - v0 - d) * g[4];
    const cut = (polys) => polys.map((p) => p.map((r) => {
      let q = half(r, t[0], t[1], a + w); q = half(q, -t[0], -t[1], -a); q = half(q, o[0], o[1], b + d); return half(q, -o[0], -o[1], -b);
    }).filter((r) => r.length > 2 && ringArea(r) > 1)).filter((p) => p.length);
    const out = []; let sum = 0;
    for (const [z0, z1, , polys] of legal) for (const [lo, hi, tower] of [[z0, Math.min(z1, brk), false], [Math.max(z0, brk), z1, true]]) {
      if (hi - lo < 1e-6) continue;
      const ps = tower ? cut(polys) : polys, ar = areaOf(ps);
      if (tower && ar < LEAST * lotArea) return null;
      const need = (target - sum) * floor / ar;
      if (need <= hi - lo + 1e-6) { out.push([lo, lo + need, ar, ps]); return { mass: out, cap: lo + need }; }
      out.push([lo, hi, ar, ps]); sum += ar * (hi - lo) / floor;
    }
    return null; // the envelope closes before the floor area is used
  };
}
export const floorArea = (mass, floor) => mass.reduce((s, m) => s + areaOf(m[3]) * (m[1] - m[0]) / floor, 0);

// Fitness is open sky, less a little for height, so that equal skies go to the lower shape.
export function* search(make, obs, rnd = Math.random, size = 40, generations = 30) {
  const fit = (v) => { const m = make(v); return { v, m, s: m ? sky(m.mass, obs).share : 0, f: 0 }; };
  // The plain stack is in the first generation, so the result is never worse than it.
  const plain = [1, 1, 1, 0, 0], h0 = make(plain)?.cap ?? 1;
  const rate = (x) => { x.f = x.m ? x.s - 0.02 * (x.m.cap / h0 - 1) : -1; return x; };
  let pop = [plain, ...Array.from({ length: size * 8 }, () => Array.from({ length: 5 }, rnd))].map(fit).map(rate);
  for (let gen = 0; ; gen++) {
    pop.sort((a, b) => b.f - a.f); pop.length = size;
    yield { gen, of: generations, best: pop[0] };
    if (gen === generations) return;
    const pick = () => pop[Math.floor(rnd() ** 2 * size)].v;
    pop = pop.slice(0, 2).concat(Array.from({ length: size - 2 }, () => {
      // A few newcomers every generation keep the search from settling too early.
      if (rnd() < 0.15) return rate(fit(Array.from({ length: 5 }, rnd)));
      const a = pick(), b = pick();
      return rate(fit(a.map((x, i) => { let y = rnd() < 0.5 ? x : b[i]; if (rnd() < 0.3) y += (rnd() + rnd() + rnd() - 1.5) * (rnd() < 0.5 ? 0.6 : 0.1); return Math.min(1, Math.max(0, y)); })));
    }));
  }
}
