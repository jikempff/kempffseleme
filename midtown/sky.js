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
// Our limits for a building that could stand, in feet. They are assumptions and not rules.
export const SLIM = { side: 45, plate: 1600, share: 0.2, ratio: 12 }; // narrowest side and smallest plate of an upper floor, its least share of the lot, and the tallest height per width

// Genes, all 0 to 1: top of the base, top of the shoulder, tower width and depth, where the tower stands, how far the shoulder reaches out,
// and how many towers share the base: up to four, one for every 200 ft of the lot's longer side.
// Every upper floor is the legal floor plate cut by a rectangle, so no shape can leave the legal envelope.
export const GENES = 8;
export function maker({ legal, lot, streets, floor, target, lotArea, cap }) {
  const o = streets[0].o, t = [-o[1], o[0]], pts = lot.flatMap((p) => p[0]);
  const ext = (n) => { const v = pts.map((p) => p[0] * n[0] + p[1] * n[1]); return [Math.min(...v), Math.max(...v)]; };
  const [u0, u1] = ext(t), [v0, v1] = ext(o), W = u1 - u0, D = v1 - v0, most = Math.max(1, Math.min(4, Math.floor(Math.max(W, D) / 200))), low = Math.min(LOWER * floor, cap), storeys = (x) => Math.round(x / floor) * floor;
  const top = legal[legal.length - 1][1], side = (S, g) => { const m = Math.min(S, Math.max(SLIM.side, 0.3 * S)); return m + (S - m) * g; };
  const rect = (polys, a, w, b, d) => polys.map((p) => p.map((r) => {
    let q = half(r, t[0], t[1], a + w); q = half(q, -t[0], -t[1], -a); q = half(q, o[0], o[1], b + d); return half(q, -o[0], -o[1], -b);
  }).filter((r) => r.length > 2 && ringArea(r) > 1)).filter((p) => p.length);
  return (g) => {
    const b1 = low + storeys(g[0] * (cap - low)), b2 = b1 + storeys(g[1] * 0.6 * Math.max(0, Math.min(top, 3 * cap) - b1));
    // every tower has its own share of the lot; where there are several, 30 ft stay free on both sides of each
    const many = Math.min(most, 1 + Math.floor(g[7] * most)), along = W >= D, gap = many > 1 ? 30 : 0, cu = along ? W / many : W, cv = along ? D : D / many;
    const fu = along ? cu - 2 * gap : cu, fv = along ? cv : cv - 2 * gap, w = side(fu, g[2]), d = side(fv, g[3]), k = g[6];
    const cells = Array.from({ length: many }, (_, i) => { const mu = u0 + (along ? i * cu + gap : 0), mv = v0 + (along ? 0 : i * cv + gap), a = mu + (fu - w) * g[4], b = mv + (fv - d) * g[5];
      return { tower: [a, w, b, d], shoulder: [a + (mu - a) * k, w + (fu - w) * k, b + (mv - b) * k, d + (fv - d) * k] }; });
    const towers = (polys, part) => cells.flatMap((c) => rect(polys, ...c[part]));
    const out = []; let sum = 0;
    for (const [z0, z1, full, polys] of legal) for (const [lo, hi, tier] of [[z0, Math.min(z1, b1), 0], [Math.max(z0, b1), Math.min(z1, b2), 1], [Math.max(z0, b2), z1, 2]]) {
      if (hi - lo < 1e-6) continue;
      const ps = tier === 2 ? towers(polys, 'tower') : tier ? towers(polys, 'shoulder') : polys, ar = areaOf(ps);
      // a cut floor must still be a useful one; where the law itself leaves less, the legal plate stays
      if (tier && ar < 0.98 * (full || areaOf(polys)) && ar < Math.max(SLIM.plate * many, SLIM.share * lotArea)) return null;
      const need = (target - sum) * floor / ar;
      if (need <= hi - lo + 1e-6) { out.push([lo, lo + need, ar, ps]); const H = lo + need; return H > cap * 1.01 && H > SLIM.ratio * Math.min(w, d) ? null : { mass: out, cap: H }; }
      out.push([lo, hi, ar, ps]); sum += ar * (hi - lo) / floor;
    }
    return null; // the envelope closes before the floor area is used
  };
}
export const floorArea = (mass, floor) => mass.reduce((s, m) => s + areaOf(m[3]) * (m[1] - m[0]) / floor, 0);

// measure(mass) is the daylight score from 0 to 1, full marks at 0.9. Fitness adds up to a tenth for height, at 2.2 times the plain stack, so the
// result leans to slender buildings: a choice of this page.
export function* search(make, measure, rnd = Math.random, size = 40, generations = 30) {
  const fit = (v) => { const m = make(v); return { v, m, s: m ? measure(m.mass) : 0, f: 0 }; };
  // The plain stack is in the first generation, so there is always a result.
  const plain = [1, 0, 1, 1, 0, 0, 1, 0], h0 = make(plain)?.cap ?? 1;
  const rate = (x) => { x.f = x.m ? x.s + 0.1 * Math.min(1, Math.max(0, x.m.cap / h0 - 1) / 1.2) : -1; return x; };
  let pop = [plain, ...Array.from({ length: size * 8 }, () => Array.from({ length: GENES }, rnd))].map(fit).map(rate);
  for (let gen = 0; ; gen++) {
    pop.sort((a, b) => b.f - a.f); pop.length = size;
    yield { gen, of: generations, best: pop[0] };
    if (gen === generations) return;
    const pick = () => pop[Math.floor(rnd() ** 2 * size)].v;
    pop = pop.slice(0, 2).concat(Array.from({ length: size - 2 }, () => {
      // A few newcomers every generation keep the search from settling too early.
      if (rnd() < 0.15) return rate(fit(Array.from({ length: GENES }, rnd)));
      const a = pick(), b = pick();
      return rate(fit(a.map((x, i) => { let y = rnd() < 0.5 ? x : b[i]; if (rnd() < 0.3) y += (rnd() + rnd() + rnd() - 1.5) * (rnd() < 0.5 ? 0.6 : 0.1); return Math.min(1, Math.max(0, y)); })));
    }));
  }
}
