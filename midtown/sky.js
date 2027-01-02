// A small genetic search for a shape with the same floor area and a better daylight score.
// A mass is a list of [z0, z1, area, polygons], in the lot's own coordinates and unit.
const ringArea = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };
export const areaOf = (polys) => polys.reduce((s, p) => s + p.reduce((t, r, i) => t + (i ? -1 : 1) * ringArea(r), 0), 0);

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

// measure(mass) is the daylight score from 0 to 1. Fitness takes off a little for height, so that equal scores go to the lower shape.
export function* search(make, measure, rnd = Math.random, size = 40, generations = 30) {
  const fit = (v) => { const m = make(v); return { v, m, s: m ? measure(m.mass) : 0, f: 0 }; };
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
