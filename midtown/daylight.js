// The daylight evaluation of Midtown, Zoning Resolution 81-27: the chart and its score.
// Vantage points stand on the street centreline, 250 ft from the lot's far edge, one looking each way (81-273(b)).
// The chart is the view from there, drawn on the upright plane of the street line, so it is measured in feet along the street and feet up.
// A mass is a list of [z0, z1, area, polygons] in the lot's own coordinates, in feet. Or { tri: [x, y, z, ...] } for a surveyed building.
export const VANTAGE = 250, PASS = 75, EACH = 66, TOP = 84;
const BOUNDARY = 100, CELLS = 50, DEGS = 20, TAN = Array.from({ length: 91 }, (_, d) => Math.tan(d * Math.PI / 180));
// Extra weight of a blocked square beyond the profile curve, by 2 degrees and by 25 ft from the far lot line (81-274(a)(4)).
const WEIGHT = [[.5, .5, .5, 0, 0, 0, 0, 0], [1.5, 1, .5, .5, 0, 0, 0, 0], [2.5, 2, 1.5, 1, .5, 0, 0, 0], [3.5, 3, 2.5, 2, 1.5, 1, 0, 0], [4.5, 4, 3.5, 3, 2.5, 2, 1.5, 0],
  [5.5, 5, 4.5, 4, 3.5, 3, 2.5, 0], [6.5, 6, 5.5, 5, 4.5, 4, 3.5, 0], [7.5, 7, 6.5, 6, 5.5, 5, 4.5, 4], [8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5]];
// The profile curve from 72 to 90 degrees, in feet along the street, read off the city's three charts.
const CURVE = {
  60: [244.7, 211.2, 185.6, 165.5, 149.2, 135.8, 124.6, 115.1, 106.9, 99.8, 93.6, 88.1, 83.2, 78.9, 74.9, 71.4, 68.1, 64.8, 61.5],
  80: [246.8, 220.2, 198.7, 180.9, 166, 153.3, 142.5, 133, 124.8, 117.5, 111, 105.1, 99.9, 95.2, 90.9, 86.9, 83.3, 79.6, 75.9],
  100: [248, 225.8, 207.3, 191.5, 178, 166.2, 155.9, 146.8, 138.7, 131.4, 124.9, 118.9, 113.5, 108.6, 104.1, 100, 96.1, 92.2, 88.3] };
const curveOf = (w) => CURVE[w <= 70 ? 60 : w <= 90 ? 80 : 100];
const at = (c, d) => { const i = Math.min(17, Math.floor(d)); return c[i] + (c[i + 1] - c[i]) * (d - i); };
export const up = (half, deg) => half * TAN[deg];

// Two viewpoints for every street front. f is the front's length on the centreline, c its near end, t its direction.
export function vantages(fronts) {
  return fronts.flatMap((e, i) => [0, 1].map((side) => {
    const [x, y] = e.t, k = side ? -1 : 1, far = side ? 0 : e.f, half = e.w / 2, h = VANTAGE - e.f;
    return { front: i, side, n: e.n, l: e.l, w: e.w, half, wide: e.f > VANTAGE, x: e.c[0] + x * (far - k * VANTAGE), y: e.c[1] + y * (far - k * VANTAGE),
      d: [x * k, y * k], s: [-y, x], near: h, edge: h * half / (half + BOUNDARY), curve: curveOf(e.w) };
  }));
}
// Where a point of the building falls on the chart.
const see = (v, x, y) => { const a = x - v.x, b = y - v.y; return [a * v.d[0] + b * v.d[1], a * v.s[0] + b * v.s[1]]; };
const EPS = 1e-6, NEAR = .01;

// The building as upright strips [x0, x1, low at x0, low at x1, high at x0, high at x1]. From the ground, roofs hide behind walls.
function strips(v, mass) {
  const out = [], put = (a, b, z0, z1) => { let [d0, s0] = see(v, ...a), [d1, s1] = see(v, ...b);
    if (d0 <= NEAR && d1 <= NEAR) return;
    if (d0 < NEAR) { const t = (NEAR - d0) / (d1 - d0); d0 = NEAR; s0 += (s1 - s0) * t; } else if (d1 < NEAR) { const t = (NEAR - d1) / (d0 - d1); d1 = NEAR; s1 += (s0 - s1) * t; }
    if (s0 < .5 || s1 < .5) return;
    const x0 = d0 * v.half / s0, x1 = d1 * v.half / s1, k0 = v.half / s0, k1 = v.half / s1;
    out.push(x0 <= x1 ? [x0, x1, z0 * k0, z0 * k1, z1 * k0, z1 * k1] : [x1, x0, z0 * k1, z0 * k0, z1 * k1, z1 * k0]); };
  if (mass.tri) { const p = mass.tri; for (let i = 0; i < p.length; i += 9) {
    const q = []; for (let j = 0; j < 9; j += 3) { const [d, s] = see(v, p[i + j], p[i + j + 1]); if (d < NEAR || s < .5) break; q.push([d * v.half / s, p[i + j + 2] * v.half / s]); }
    if (q.length < 3) continue; q.sort((a, b) => a[0] - b[0]); const [a, b, c] = q;
    const t = c[0] - a[0] < EPS ? 0 : (b[0] - a[0]) / (c[0] - a[0]), m = a[1] + (c[1] - a[1]) * t, lo = Math.min(m, b[1]), hi = Math.max(m, b[1]);
    if (c[0] - a[0] < EPS) { const s = q.map((r) => r[1]); out.push([a[0], c[0], Math.min(...s), Math.min(...s), Math.max(...s), Math.max(...s)]); continue; }
    out.push([a[0], b[0], a[1], lo, a[1], hi], [b[0], c[0], lo, c[1], hi, c[1]]); } }
  else for (const [z0, z1, , polys] of mass) for (const p of polys) for (const r of p) for (let i = 0; i < r.length; i++) put(r[i], r[(i + 1) % r.length], z0, z1);
  return out;
}
// Marks every cell of a grid that any part of the building touches (81-274(a)(3)).
function touch(list, step, count, rows) {
  const n = rows.length - 1, hit = new Uint8Array(count * n);
  for (const [x0, x1, a0, a1, b0, b1] of list) {
    const w = x1 - x0, flat = w < EPS, i1 = Math.min(count - 1, Math.floor((x1 - EPS) / step));
    for (let i = Math.max(0, Math.floor((x0 + EPS) / step)); i <= i1; i++) {
      const u0 = flat ? 0 : Math.max(0, (i * step - x0) / w), u1 = flat ? 0 : Math.min(1, ((i + 1) * step - x0) / w);
      const A0 = a0 + (a1 - a0) * u0, A1 = a0 + (a1 - a0) * u1, B0 = b0 + (b1 - b0) * u0, B1 = b0 + (b1 - b0) * u1, top = Math.max(B0, B1), low = Math.min(A0, A1);
      if (top <= rows[0]) continue;
      for (let j = 0; j < n; j++) {
        if (hit[i * n + j] || rows[j] >= top - EPS || rows[j + 1] <= low + EPS) continue;
        // the stretch of this column where the strip is above the cell's floor, and the one where it is below its ceiling
        let p = 0, q = 1; const y = rows[j], z = rows[j + 1];
        if (B0 < y) p = Math.max(p, (y - B0) / (B1 - B0)); if (B1 < y) q = Math.min(q, (y - B0) / (B1 - B0));
        if (A0 > z) p = Math.max(p, (z - A0) / (A1 - A0)); if (A1 > z) q = Math.min(q, (z - A0) / (A1 - A0));
        if (p <= q + 1e-9) hit[i * n + j] = 1;
      }
    }
  }
  return hit;
}
// One chart: the blocked subsquares above 70 degrees, 5 ft by 1 degree, and the score they leave.
export function chart(v, mass) {
  const list = strips(v, mass), hit = touch(list, 5, CELLS, Array.from({ length: DEGS + 1 }, (_, j) => j === DEGS ? 1e9 : v.half * TAN[70 + j]));
  const i0 = Math.max(0, Math.ceil((v.edge - 2.5) / 5 - 1e-9)), avail = .1 * (CELLS - i0) * DEGS; let n = 0, profile = 0;
  for (let i = i0; i < CELLS; i++) for (let j = 0; j < DEGS; j++) if (hit[i * DEGS + j]) { n++;
    if (j >= 2 && i * 5 + 5 >= at(v.curve, j - 1.5)) { const c = Math.floor((250 - i * 5 - 2.5) / 25); if (c < 8) profile += WEIGHT[(j - 2) >> 1][c]; } }
  const low = touch(list, 25, 10, [0, 10, 20, 30, 40, 50, 60, 70].map((d) => v.half * TAN[d])); let open = 0;
  for (let i = Math.max(0, Math.ceil((v.edge - 12.5) / 25 - 1e-9)); i < 10; i++) for (let j = 0; j < 7; j++) if (!low[i * 7 + j]) open++;
  const parts = { available: avail, blocked: -.1 * n, credit: .3 * open, profile: -.1 * profile };
  return { hit, low, i0, parts, score: v.wide ? null : 100 * (avail - .1 * n + .3 * open - .1 * profile) / avail };
}
// Each street is the mean of its two views, and the lot is the mean of its streets by length (81-274(h)).
export function evaluate(mass, vs) {
  const views = vs.map((v) => chart(v, mass)), streets = []; let sum = 0, len = 0, whole = vs.length > 0;
  for (let i = 0; i < vs.length; i += 2) { if (vs[i].wide) { whole = false; streets.push(null); continue; }
    const s = (views[i].score + views[i + 1].score) / 2; streets.push(s); sum += s * vs[i].l; len += vs[i].l; }
  const score = len ? sum / len : null;
  return { views, streets, score, whole, passes: whole && score >= PASS && streets.every((s) => s >= EACH) };
}
// The lines of the building on the chart, as [x0, y0, x1, y1]. Each item is [point, point] with points [x, y, z].
export function trace(v, segs) {
  const out = [];
  for (const [a, b] of segs) { let p = see(v, a[0], a[1]), q = see(v, b[0], b[1]), za = a[2], zb = b[2];
    if (p[0] < 0 && q[0] < 0) continue;
    if (p[0] < 0 || q[0] < 0) { const t = p[0] / (p[0] - q[0]), m = [0, p[1] + (q[1] - p[1]) * t], z = za + (zb - za) * t; if (p[0] < 0) { p = m; za = z; } else { q = m; zb = z; } }
    if (p[1] < .5 || q[1] < .5) continue;
    out.push([p[0] * v.half / p[1], za * v.half / p[1], q[0] * v.half / q[1], zb * v.half / q[1]]); }
  return out;
}
