/* Everything heavy, away from the page: turns the part into cubes, runs solver.wasm and draws the surface.
   Messages in: init, plan, run, stop, finish. Out: ready, plan, step, done, fail. Lengths in mm, forces in N, stresses in MPa. */
'use strict';
let X = null, stop = false, job = null;
const SOFT = 1e-6, LOOSE = 1e-4; // stiffness of empty cubes, when analysing and while searching
const CX = [0, 1, 1, 0, 0, 1, 1, 0], CY = [0, 0, 1, 1, 0, 0, 1, 1], CZ = [0, 0, 0, 0, 1, 1, 1, 1];
const F32 = (p, n) => new Float32Array(X.memory.buffer, p, n), F64 = (p, n) => new Float64Array(X.memory.buffer, p, n), I32 = (p, n) => new Int32Array(X.memory.buffer, p, n);
const need = p => { if (!p) throw Error('memory'); return p };

/* Stiffness of a cube of side 1 and modulus 1. Nine extra bending shapes inside the cube are solved out,
   so thin members bend as they should instead of locking. */
function cube(nu) {
  const k = 1 / ((1 + nu) * (1 - 2 * nu)), a = k * (1 - nu), b = k * nu, g = .5 / (1 + nu), N = 33, K = new Float64Array(N * N), q = 1 / Math.sqrt(3);
  const D = [[a, b, b, 0, 0, 0], [b, a, b, 0, 0, 0], [b, b, a, 0, 0, 0], [0, 0, 0, g, 0, 0], [0, 0, 0, 0, g, 0], [0, 0, 0, 0, 0, g]];
  for (const x of [-q, q]) for (const y of [-q, q]) for (const z of [-q, q]) {
    const B = Array.from({ length: 6 }, () => new Float64Array(N));
    const put = (n, dx, dy, dz) => { B[0][n] = dx; B[1][n + 1] = dy; B[2][n + 2] = dz; B[3][n] = dy; B[3][n + 1] = dx; B[4][n + 1] = dz; B[4][n + 2] = dy; B[5][n] = dz; B[5][n + 2] = dx };
    for (let i = 0; i < 8; i++) { const sx = CX[i] * 2 - 1, sy = CY[i] * 2 - 1, sz = CZ[i] * 2 - 1;
      put(i * 3, sx * (1 + sy * y) * (1 + sz * z) / 4, sy * (1 + sx * x) * (1 + sz * z) / 4, sz * (1 + sx * x) * (1 + sy * y) / 4) }
    put(24, -4 * x, 0, 0); put(27, 0, -4 * y, 0); put(30, 0, 0, -4 * z);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { let s = 0; for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) s += B[r][i] * D[r][c] * B[c][j]; K[i * N + j] += s / 8 }
  }
  for (let p = N - 1; p >= 24; p--) for (let i = 0; i < p; i++) { const f = K[i * N + p] / K[p * N + p]; for (let j = 0; j < p; j++) K[i * N + j] -= f * K[p * N + j] }
  const out = new Float64Array(576); for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) out[i * 24 + j] = (K[i * N + j] + K[j * N + i]) / 2;
  return out;
}

/* ---------- the part as cubes ---------- */
// Where vertical lines through a grid of points cross the surface, then which points lie inside.
function inside(tri, o, h, nx, ny, nz) {
  const head = new Int32Array(nx * ny).fill(-1); let next = new Int32Array(1 << 16), zs = new Float32Array(1 << 16), n = 0;
  const jx = h * 1.37e-4, jy = h * 2.11e-4;
  for (let t = 0; t < tri.length; t += 9) {
    const ax = tri[t], ay = tri[t + 1], az = tri[t + 2], bx = tri[t + 3], by = tri[t + 4], bz = tri[t + 5], cx = tri[t + 6], cy = tri[t + 7], cz = tri[t + 8];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (!area) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - o[0] - jx) / h)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - o[0] - jx) / h));
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - o[1] - jy) / h)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - o[1] - jy) / h));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = o[0] + i * h + jx, y = o[1] + j * h + jy;
      const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area, v = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      if (n === zs.length) { const a = new Int32Array(n * 2), b = new Float32Array(n * 2); a.set(next); b.set(zs); next = a; zs = b }
      zs[n] = az + u * (bz - az) + v * (cz - az); next[n] = head[j * nx + i]; head[j * nx + i] = n++;
    }
  }
  const out = new Uint8Array(nx * ny * nz), row = []; let odd = 0, hit = 0;
  for (let c = 0; c < nx * ny; c++) {
    row.length = 0; for (let e = head[c]; e >= 0; e = next[e]) row.push(zs[e]);
    if (!row.length) continue;
    hit++; if (row.length & 1) odd++;
    row.sort((a, b) => a - b);
    for (let r = 0; r + 1 < row.length; r += 2) { const a = Math.max(0, Math.ceil((row[r] - o[2]) / h)), b = Math.min(nz - 1, Math.floor((row[r + 1] - o[2]) / h)); for (let k = a; k <= b; k++) out[k * nx * ny + c] = 1 }
  }
  return { out, odd: hit ? odd / hit : 1 };
}
function box(tri) { const a = [1e30, 1e30, 1e30], b = [-1e30, -1e30, -1e30]; for (let i = 0; i < tri.length; i++) { const d = i % 3; if (tri[i] < a[d]) a[d] = tri[i]; if (tri[i] > b[d]) b[d] = tri[i] } return [a, b] }
function cubes(tri, h) {
  const [a, b] = box(tri), n = [0, 1, 2].map(d => Math.max(1, Math.round((b[d] - a[d]) / h))), o = n.map((c, d) => (a[d] + b[d] - c * h) / 2);
  if (n[0] * n[1] * n[2] > 6e7) throw Error('memory');
  const { out, odd } = inside(tri, o.map(v => v + h / 2), h, ...n);
  let count = 0; for (const v of out) count += v;
  return { h, o, n, grid: out, odd, count };
}
// Points spread evenly over some faces: calls f(x, y, z, area, normal).
function over(tri, face, wanted, gap, f) {
  for (let t = 0, q = 0; t < tri.length; t += 9, q++) { if (!wanted.has(face[q])) continue;
    const e = [0, 1, 2].map(d => tri[t + 3 + d] - tri[t + d]), g = [0, 1, 2].map(d => tri[t + 6 + d] - tri[t + d]);
    const N = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], A = Math.hypot(...N); if (!A) continue;
    const m = Math.min(400, Math.max(1, Math.ceil(Math.max(Math.hypot(...e), Math.hypot(...g), Math.hypot(e[0] - g[0], e[1] - g[1], e[2] - g[2])) / gap))), nn = N.map(v => v / A);
    const at = (u, v) => f(tri[t] + u * e[0] + v * g[0], tri[t + 1] + u * e[1] + v * g[1], tri[t + 2] + u * e[2] + v * g[2], A / 2 / m / m, nn);
    for (let i = 0; i < m; i++) for (let j = 0; j < m - i; j++) { at((i + 1 / 3) / m, (j + 1 / 3) / m); if (j < m - i - 1) at((i + 2 / 3) / m, (j + 2 / 3) / m) } }
}

const tick = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r() }; c.port2.postMessage(0) });
class Say extends Error {}

async function run(m) {
  const t0 = performance.now(), { tri, face, h, nu } = m;
  job = null; stop = false; X.reset();
  const v = cubes(tri, h), [nx, ny, nz] = v.n, { o, grid } = v;
  if (!v.count) throw new Say('The voxels are larger than the part. Use a smaller voxel.');
  const cell = (i, j, k) => i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : i + (j + k * ny) * nx;
  // how many cubes touch each grid node: 1 to 7 is the surface
  const sx = nx + 1, sy = sx * (ny + 1), touch = new Uint8Array(sy * (nz + 1)), fix = new Uint8Array(touch.length);
  for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) if (grid[q]) for (let a = 0; a < 8; a++) touch[i + CX[a] + (j + CY[a]) * sx + (k + CZ[a]) * sy]++;
  const about = (x, y, z, f) => { const i = Math.round((x - o[0]) / h), j = Math.round((y - o[1]) / h), k = Math.round((z - o[2]) / h);
    for (let c = Math.max(0, k - 1); c <= Math.min(nz, k + 1); c++) for (let b = Math.max(0, j - 1); b <= Math.min(ny, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx, i + 1); a++) {
      const p = a + b * sx + c * sy, t = touch[p]; if (t && t < 8) f(p, Math.hypot(o[0] + a * h - x, o[1] + b * h - y, o[2] + c * h - z)) } };
  let held = 0;
  over(tri, face, new Set(m.supports), h / 2, (x, y, z) => about(x, y, z, (p, d) => { if (d < .9 * h && !fix[p]) { fix[p] = 1; held++ } }));
  if (held < 3) throw new Say('The support is smaller than a voxel. Use a smaller voxel or a larger face.');
  // zones that stay solid, measured from the faces inwards
  const all = m.optimise ? m.cases.flat() : [], keep = new Set([...m.keep, ...(m.optimise ? m.supports : []), ...all.filter(l => !l.at).map(l => l.face)]), seeds = new Set();
  const within = l => (x, y, z) => !l.at || Math.hypot(x - l.at[0], y - l.at[1], z - l.at[2]) <= Math.max(l.r, h * .9);
  const seed = (x, y, z, A, n) => { const c = cell(Math.floor((x - n[0] * h / 2 - o[0]) / h), Math.floor((y - n[1] * h / 2 - o[1]) / h), Math.floor((z - n[2] * h / 2 - o[2]) / h)); if (c >= 0) seeds.add(c) };
  over(tri, face, keep, h / 2, seed); for (const l of all) if (l.at) { const near = within(l); over(tri, face, new Set([l.face]), h / 2, (x, y, z, A, n) => { if (near(x, y, z)) seed(x, y, z, A, n) }) }
  const deep = Math.max(m.depth / h - .5, 0), dm = Math.floor(deep), ball = [];
  for (let c = -dm; c <= dm; c++) for (let b = -dm; b <= dm; b++) for (let a = -dm; a <= dm; a++) if (a * a + b * b + c * c <= deep * deep + 1e-9) ball.push([a, b, c]);
  for (const s of seeds) { const i = s % nx, j = Math.floor(s / nx) % ny, k = Math.floor(s / nx / ny); for (const [a, b, c] of ball) { const q = cell(i + a, j + b, k + c); if (q >= 0 && grid[q]) grid[q] = 2 } }
  // Mirrored: the cube grid sits in the middle of the part, so every cube has a twin on the other side.
  const sides = m.optimise ? (m.mirror || []).map((v, d) => v ? d : -1).filter(d => d >= 0) : [], twin = (q, d) => { const i = q % nx, j = Math.floor(q / nx) % ny, k = Math.floor(q / nx / ny); return d === 0 ? cell(nx - 1 - i, j, k) : d === 1 ? cell(i, ny - 1 - j, k) : cell(i, j, nz - 1 - k) };
  for (const d of sides) for (let q = 0; q < grid.length; q++) if (grid[q] === 2) { const t = twin(q, d); if (grid[t]) grid[t] = 2 }
  let solid = 0; for (const g of grid) if (g === 2) solid++;

  const nc = m.cases.length, pg = need(X.take(grid.length)), pf = need(X.take(fix.length));
  new Uint8Array(X.memory.buffer, pg, grid.length).set(grid); new Uint8Array(X.memory.buffer, pf, fix.length).set(fix);
  F64(X.matrix(), 576).set(cube(nu));
  if (X.setup(nx, ny, nz, pg, pf, nc) < 0) throw Error('memory');
  const ne = X.count(0), nn = X.count(1), ids = I32(X.nodes(), touch.length).slice(), cells = I32(X.cells(), grid.length).slice();
  // A force is shared out by area. A pressure pushes square to the face at every point. A twist turns around the middle of the loaded area.
  const loads = m.cases.map(c => { const f = new Float64Array(nn * 3);
    for (const l of c) { const w = new Map(), P = new Map(), near = within(l); let sum = 0;
      over(tri, face, new Set([l.face]), h / 2, (x, y, z, A, n) => { if (!near(x, y, z)) return; let best = -1, d0 = 1.5 * h; about(x, y, z, (p, d) => { if (d < d0) { d0 = d; best = p } }); if (best < 0) return; w.set(best, (w.get(best) || 0) + A); sum += A;
        if (l.kind === 'pressure') for (let d = 0; d < 3; d++) f[ids[best] * 3 + d] -= n[d] * l.size / 1000 * A });
      if (!sum) throw new Say('A loaded face or patch is smaller than a voxel. Use a smaller voxel.');
      if (l.kind === 'force') for (const [p, A] of w) for (let d = 0; d < 3; d++) f[ids[p] * 3 + d] += l.force[d] * A / sum;
      if (l.kind === 'twist') { const k = l.axis, mid = [0, 0, 0], spot = p => [o[0] + p % sx * h, o[1] + Math.floor(p % sy / sx) * h, o[2] + Math.floor(p / sy) * h]; for (const [p, A] of w) spot(p).forEach((v, d) => mid[d] += v * A / sum); let arm = 0;
        for (const [p, A] of w) { const r = spot(p).map((v, d) => v - mid[d]), t = [k[1] * r[2] - k[2] * r[1], k[2] * r[0] - k[0] * r[2], k[0] * r[1] - k[1] * r[0]]; arm += A * (t[0] ** 2 + t[1] ** 2 + t[2] ** 2); P.set(p, t.map(v => v * A)) }
        if (!(arm > 0)) throw new Say('The twisted area is too small for these voxels. Use a smaller voxel or a larger patch.');
        for (const [p, t] of P) for (let d = 0; d < 3; d++) f[ids[p] * 3 + d] += t[d] * l.size * 1000 / arm } }
    return f });
  // own weight: every cube hangs on its eight corners, as heavy as it is full
  const en = new Int32Array(m.weight ? ne * 8 : 0), heavy = (m.weight || 0) * h ** 3 / 8; if (heavy) for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) if (cells[q] >= 0) for (let a = 0; a < 8; a++) en[cells[q] * 8 + a] = ids[i + CX[a] + (j + CY[a]) * sx + (k + CZ[a]) * sy];
  const load = () => { const rho = F32(X.density(), ne); loads.forEach((f, c) => { const to = F64(X.force(c), nn * 3); to.set(f); if (heavy) for (let e = 0; e < ne; e++) for (let a = 0; a < 8; a++) to[en[e * 8 + a] * 3 + 2] -= heavy * rho[e] }) };
  const physical = a => F32(X.density(), ne).set(a);
  // displacements in mm and stresses in MPa for the field now in place
  const results = () => m.cases.map((_, c) => { const u = F64(X.moved(c), nn * 3), move = new Float32Array(nn), p = job0; X.stress(c, nu, p); const vm = F32(p, ne).slice();
    for (let i = 0; i < nn; i++) move[i] = Math.hypot(u[i * 3], u[i * 3 + 1], u[i * 3 + 2]) / (m.E * h);
    for (let e = 0; e < ne; e++) vm[e] /= h * h; return { vm, move, work: X.work(c) / (m.E * h) } });
  const pairs = sides.map(d => { const t = new Int32Array(ne); for (let q = 0; q < cells.length; q++) if (cells[q] >= 0) { const p = cells[twin(q, d)]; t[cells[q]] = p >= 0 ? p : cells[q] } return t });
  const even = at => { const a = F32(at, ne); for (const t of pairs) for (let e = 0; e < ne; e++) if (t[e] > e) a[e] = a[t[e]] = (a[e] + a[t[e]]) / 2 };
  const job0 = need(X.take(ne * 4));
  const solveAll = async (tol, most) => { let n = 0; for (let c = 0; c < nc; c++) { const t = X.solve(c, tol, most); if (t < 0 || X.left() > Math.max(tol * 50, .05)) throw new Say('The part is not held firmly enough by its supports. Hold another face.'); n += t; await tick() } return n };

  physical(new Float32Array(ne).fill(1)); load(); if (X.assemble(1, SOFT) < 0) throw new Say('The part is not held by its supports. Hold another face.');
  await solveAll(1e-6, 400);
  const before = results(), full = new Float32Array(ne).fill(1);
  job = { m, v, ne, nn, ids, cells, before, tri, fields: new Map(), density: full, dims: [nx, ny, nz] };
  const first = (performance.now() - t0) / 1000;
  if (!m.optimise) { postMessage({ type: 'done', only: true, before: pack(before, full, m), elements: ne, seconds: first, odd: v.odd }); return }

  if (solid / ne > m.share * .98) throw new Say(`The zones that stay solid already take ${Math.round(solid / ne * 100)} % of the part. Keep more material or make those zones thinner.`);
  if (X.filter(0, Math.max(m.radius / h, 1.01)) < 0 || X.filter(1, 1.3) < 0) throw Error('memory');
  X.begin(m.share);
  const base = before.map(r => r.work), curve = [];
  let rim = 0, it = 0; // rim counts the last steps, with the small filter
  const limit = 75, still = () => curve.at(-1) < curve.at(-4) * 1.015;
  for (it = 1; it <= limit; it++) {
    const p = Math.min(3, 1 + Math.floor((it - 1) / 2) * .2); // half-solid material gets weaker slowly
    if (rim ? rim++ >= 8 : it > 26 && (still() || it > 46)) { if (rim) break; rim = 1 }
    X.assemble(p, LOOSE); if (heavy) load();
    const steps = await solveAll(1e-2, 120);
    let s = 0; for (let c = 0; c < nc; c++) { const w = X.work(c) / (m.E * h); s += base[c] / w; X.gain(c, 1 / (base[c] * m.E * h), p, LOOSE); if (heavy) X.hang(c, 1 / (base[c] * m.E * h), heavy) }
    curve.push(s / nc); even(X.gains()); X.step(.2, rim ? 1 : 0); even(X.density());
    const rho = F32(X.density(), ne).slice();
    const say = { type: 'step', it, stiffness: s / nc, rim, steps, seconds: (performance.now() - t0) / 1000 };
    if (m.live !== false) say.mesh = surface(rho, h, .5, false);
    postMessage(say, say.mesh ? [say.mesh.pos.buffer, say.mesh.index.buffer] : []);
    await tick(); if (stop) break;
  }
  // Solid or empty: keep the same share, drop loose bits, then analyse the shape that will be exported.
  const rho = F32(X.density(), ne).slice(), cut = level(rho, m.share * ne), on = new Uint8Array(ne), piece = new Int32Array(ne).fill(-1), useful = [], solids = [];
  for (let e = 0; e < ne; e++) on[e] = rho[e] > cut ? 1 : 0;
  // A piece is useful when a load or a face marked to stay solid is on it. A held face that carries nothing is left out.
  const pushed = new Uint8Array(nn); for (const f of loads) for (let i = 0; i < nn; i++) if (f[i * 3] || f[i * 3 + 1] || f[i * 3 + 2]) pushed[i] = 1;
  const wanted = new Set(); over(tri, face, new Set(m.keep), h / 2, (x, y, z, A, n) => { const c = cell(Math.floor((x - n[0] * h / 2 - o[0]) / h), Math.floor((y - n[1] * h / 2 - o[1]) / h), Math.floor((z - n[2] * h / 2 - o[2]) / h)); if (c >= 0) wanted.add(c) });
  for (let s = 0; s < cells.length; s++) { if (cells[s] < 0 || !on[cells[s]] || piece[cells[s]] >= 0) continue; const id = useful.length, pile = [s]; piece[cells[s]] = id; useful.push(false); solids.push(false);
    while (pile.length) { const q = pile.pop(), i = q % nx, j = Math.floor(q / nx) % ny, k = Math.floor(q / nx / ny); if (grid[q] === 2) solids[id] = true; if (wanted.has(q)) useful[id] = true;
      if (!useful[id]) for (let a = 0; a < 8; a++) if (pushed[ids[i + CX[a] + (j + CY[a]) * sx + (k + CZ[a]) * sy]]) useful[id] = true;
      for (const p of [cell(i - 1, j, k), cell(i + 1, j, k), cell(i, j - 1, k), cell(i, j + 1, k), cell(i, j, k - 1), cell(i, j, k + 1)]) if (p >= 0) { const e = cells[p]; if (e >= 0 && on[e] && piece[e] < 0) { piece[e] = id; pile.push(p) } } } }
  // the mirror image of a useful piece stays too, even when its own side carries no load
  for (const t of pairs) for (let e = 0; e < ne; e++) if (on[e] && on[t[e]] && useful[piece[e]]) useful[piece[t[e]]] = true;
  const pieces = useful.filter(Boolean).length, idle = solids.filter((s, i) => s && !useful[i]).length;
  const crisp = new Float32Array(ne); let kept = 0;
  for (let e = 0; e < ne; e++) { if (on[e] && useful[piece[e]]) { crisp[e] = 1; kept++ } else if (on[e]) rho[e] = 0 }
  physical(crisp); if (heavy) load(); X.assemble(1, SOFT); await solveAll(1e-5, 600);
  const after = results();
  Object.assign(job, { rho, crisp, after, cut });
  postMessage({ type: 'done', before: pack(before, full, m), after: pack(after, crisp, m), curve, pieces, idle, iterations: Math.min(it, limit), share: kept / ne, elements: ne, seconds: (performance.now() - t0) / 1000, odd: v.odd, stopped: stop });
}
const pack = (r, on) => r.map(c => { let s = 0, u = 0; for (let e = 0; e < on.length; e++) if (on[e] > .5 && c.vm[e] > s) s = c.vm[e];
  const act = active(on); for (let i = 0; i < c.move.length; i++) if (act[i] && c.move[i] > u) u = c.move[i];
  return { stress: s, move: u, work: c.work } });
// nodes that touch solid material
function active(on) { const nn = X.count(1), a = new Uint8Array(nn), { dims: [nx, ny, nz], cells, ids } = job || {}, sx = nx + 1, sy = sx * (ny + 1);
  for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) { const e = cells[q]; if (e >= 0 && on[e] > .5) for (let c = 0; c < 8; c++) a[ids[i + CX[c] + (j + CY[c]) * sx + (k + CZ[c]) * sy]] = 1 }
  return a }
function level(rho, want) { let lo = 0, hi = 1; for (let t = 0; t < 24; t++) { const c = (lo + hi) / 2; let n = 0; for (const r of rho) if (r > c) n++; if (n > want) lo = c; else hi = c } return Math.min(.95, Math.max(.05, (lo + hi) / 2)) }

/* ---------- the surface ---------- */
// Distance to the part on a grid of points (positive inside) and the nearest triangle, in a narrow band.
function field(g) {
  if (job.fields.has(g)) return job.fields.get(g);
  const { tri } = job, [a, b] = box(tri), n = [0, 1, 2].map(d => Math.ceil((b[d] - a[d]) / g) + 4), o = n.map((c, d) => (a[d] + b[d] - (c - 1) * g) / 2 + g * .0137);
  const [nx, ny, nz] = n, N = nx * ny * nz, band = 1.8 * g, D = new Float32Array(N).fill(band * band), T = new Int32Array(N).fill(-1);
  for (let t = 0, q = 0; t < tri.length; t += 9, q++) {
    const A = [tri[t], tri[t + 1], tri[t + 2]], B = [tri[t + 3], tri[t + 4], tri[t + 5]], C = [tri[t + 6], tri[t + 7], tri[t + 8]];
    const lo = [0, 1, 2].map(d => Math.max(0, Math.ceil((Math.min(A[d], B[d], C[d]) - band - o[d]) / g))), hi = [0, 1, 2].map(d => Math.min(n[d] - 1, Math.floor((Math.max(A[d], B[d], C[d]) + band - o[d]) / g)));
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let wx = uy * vz - uz * vy, wy = uz * vx - ux * vz, wz = ux * vy - uy * vx; const wl = Math.hypot(wx, wy, wz); if (!wl) continue; wx /= wl; wy /= wl; wz /= wl;
    for (let k = lo[2]; k <= hi[2]; k++) for (let j = lo[1]; j <= hi[1]; j++) { const py = o[1] + j * g, pz = o[2] + k * g;
      for (let i = lo[0]; i <= hi[0]; i++) { const px = o[0] + i * g, pl = (px - A[0]) * wx + (py - A[1]) * wy + (pz - A[2]) * wz; if (pl > band || pl < -band) continue;
        const d = near(px, py, pz, A, ux, uy, uz, vx, vy, vz), q2 = i + (j + k * ny) * nx; if (d < D[q2]) { D[q2] = d; T[q2] = q } } }
  }
  const s = inside(tri, o, g, nx, ny, nz).out; for (let i = 0; i < N; i++) D[i] = s[i] ? Math.sqrt(D[i]) : -Math.sqrt(D[i]);
  const f = { g, o, n, D, T }; job.fields.set(g, f); return f;
}
function near(px, py, pz, A, ux, uy, uz, vx, vy, vz) {  // squared distance from a point to a triangle
  const wx = px - A[0], wy = py - A[1], wz = pz - A[2], a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz, d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz, q = a * c - b * b;
  let s = (c * d - b * e) / q, t = (a * e - b * d) / q;
  const away = (s, t) => { const x = wx - s * ux - t * vx, y = wy - s * uy - t * vy, z = wz - s * uz - t * vz; return x * x + y * y + z * z }, one = v => v < 0 ? 0 : v > 1 ? 1 : v;
  if (s >= 0 && t >= 0 && s + t <= 1) return away(s, t);
  s = one((c + e * 0 - b + d - e) / (a + c - 2 * b)); // along the edge opposite the first corner
  const r = one((d - e + c - b) / (a + c - 2 * b));
  return Math.min(away(one(d / a), 0), away(0, one(e / c)), away(r, 1 - r));
}
// Values of cubes carried a few cubes past the part, so its own faces stay full.
function spread(val, layers = 3, mask) {
  const { dims: [nx, ny, nz], cells } = job, N = cells.length, out = new Float32Array(N); let has = new Uint8Array(N), rim = [];
  for (let q = 0; q < N; q++) { const e = cells[q]; if (e >= 0 && (!mask || mask[e] > .5)) { out[q] = val[e]; has[q] = 1 } }
  for (let l = 0; l < layers; l++) { rim = [];
    for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) { if (has[q]) continue; let s = 0, n = 0;
      for (let c = Math.max(0, k - 1); c <= Math.min(nz - 1, k + 1); c++) for (let b = Math.max(0, j - 1); b <= Math.min(ny - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) { const p = a + (b + c * ny) * nx; if (has[p]) { s += out[p]; n++ } }
      if (n) rim.push(q, s / n) }
    if (!rim.length) break;
    for (let r = 0; r < rim.length; r += 2) { out[rim[r]] = rim[r + 1]; has[rim[r]] = 1 } }
  return out;
}
function sampler(A) { const { dims: [nx, ny, nz], v: { o, h } } = job;
  return (x, y, z) => { let a = (x - o[0]) / h - .5, b = (y - o[1]) / h - .5, c = (z - o[2]) / h - .5; a = a < 0 ? 0 : a > nx - 1 ? nx - 1 : a; b = b < 0 ? 0 : b > ny - 1 ? ny - 1 : b; c = c < 0 ? 0 : c > nz - 1 ? nz - 1 : c;
    const i = Math.min(a | 0, Math.max(0, nx - 2)), j = Math.min(b | 0, Math.max(0, ny - 2)), k = Math.min(c | 0, Math.max(0, nz - 2)), dx = nx > 1 ? 1 : 0, dy = ny > 1 ? nx : 0, dz = nz > 1 ? nx * ny : 0, q = i + (j + k * ny) * nx; a -= i; b -= j; c -= k;
    const l = (p) => (A[p] * (1 - a) + A[p + dx] * a) * (1 - b) + (A[p + dy] * (1 - a) + A[p + dy + dx] * a) * b; return l(q) * (1 - c) + l(q + dz) * c } }
function blur(A) { const { dims: [nx, ny, nz] } = job; let a = A;
  for (const [d, n] of [[1, nx], [nx, ny], [nx * ny, nz]]) { const b = new Float32Array(a.length); for (let q = 0; q < a.length; q++) { const i = Math.floor(q / d) % n; b[q] = (a[i ? q - d : q] + 2 * a[q] + a[i < n - 1 ? q + d : q]) / 4 } a = b }
  return a }
// Dual contouring: one point per mixed cell, pulled onto the edges and corners of the part where it still shows.
function surface(rho, g, cut, organic, values, share) {
  const { o, n: [nx, ny, nz], D, T } = field(g), { tri } = job, N = nx * ny * nz, h = job.v.h;
  let A = spread(rho); if (values) A = blur(A); if (organic) A = blur(A);
  const S = sampler(A), R = new Float32Array(N); let full = 0;
  for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) if (D[q] > 0) { R[full++] = S(o[0] + i * g, o[1] + j * g, o[2] + k * g) }
  if (values && share < 1) cut = level(R.subarray(0, full), share * full);  // the surface holds the volume that was asked for
  for (let q = N - 1; q >= 0; q--) R[q] = D[q] > 0 ? R[--full] - cut : -1;
  // just outside the part the density is still needed, to find where it ends
  const dens = q => { if (D[q] > 0) return R[q]; const i = q % nx, j = Math.floor(q / nx) % ny, k = Math.floor(q / nx / ny); return S(o[0] + i * g, o[1] + j * g, o[2] + k * g) - cut };
  const On = q => D[q] > 0 && R[q] > 0, step = [1, nx, nx * ny], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const id = new Int32Array(N).fill(-1), corner = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  let pos = new Float32Array(3e4), free = [], wall = [], nv = 0; // free: 0 stays, 1 moves, 2 is a cut edge that slides along one wall of the part and follows only other cut edges, 3 is the end of such an edge and stays
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const q = i + (j + k * ny) * nx; let bits = 0; for (let c = 0; c < 8; c++) if (D[q + corner[c]] > 0 && R[q + corner[c]] > 0) bits |= 1 << c;
    if (!bits || bits === 255) continue;
    let mx = 0, my = 0, mz = 0, m = 0, part = 0, wx = 0, wy = 0, wz = 0, w0 = 0, bent = false; const P = [];
    for (const [a, b] of E) { const ia = bits >> a & 1, ib = bits >> b & 1; if (ia === ib) continue;
      const ci = ia ? a : b, co = ia ? b : a, qi = q + corner[ci], qo = q + corner[co]; let t = 2, own = false;
      if (D[qo] <= 0) { t = D[qi] / (D[qi] - D[qo]); own = true }
      const ro = dens(qo); if (ro <= 0) { const s = R[qi] / (R[qi] - ro); if (s < t) { t = s; own = false } }
      const x = (ci & 1) + ((co & 1) - (ci & 1)) * t, y = (ci >> 1 & 1) + ((co >> 1 & 1) - (ci >> 1 & 1)) * t, z = (ci >> 2) + ((co >> 2) - (ci >> 2)) * t;
      mx += x; my += y; mz += z; m++; if (own) part++;
      P.push(x, y, z, own ? (Math.abs(D[qi]) < Math.abs(D[qo]) ? T[qi] : T[qo]) : -1) }
    mx /= m; my /= m; mz /= m;
    if (part) { // least squares of the planes that meet here
      const w = .04; let a = w, b = 0, c = 0, d = w, e = 0, f = w, r0 = 0, r1 = 0, r2 = 0;
      for (let p = 0; p < P.length; p += 4) { let u, v, s; const t = P[p + 3];
        if (t >= 0) { const q9 = t * 9, e0 = tri[q9 + 3] - tri[q9], e1 = tri[q9 + 4] - tri[q9 + 1], e2 = tri[q9 + 5] - tri[q9 + 2], g0 = tri[q9 + 6] - tri[q9], g1 = tri[q9 + 7] - tri[q9 + 1], g2 = tri[q9 + 8] - tri[q9 + 2]; u = e1 * g2 - e2 * g1; v = e2 * g0 - e0 * g2; s = e0 * g1 - e1 * g0 }
        else { const x = o[0] + (i + P[p]) * g, y = o[1] + (j + P[p + 1]) * g, z = o[2] + (k + P[p + 2]) * g, l = h * .5; u = S(x + l, y, z) - S(x - l, y, z); v = S(x, y + l, z) - S(x, y - l, z); s = S(x, y, z + l) - S(x, y, z - l) }
        const l = Math.hypot(u, v, s) || 1; u /= l; v /= l; s /= l; if (t >= 0) { if (!wx && !wy && !wz) { wx = u; wy = v; wz = s; w0 = t * 9 } else if (u * wx + v * wy + s * wz < .97) bent = true } const dd = u * (P[p] - mx) + v * (P[p + 1] - my) + s * (P[p + 2] - mz);
        a += u * u; b += u * v; c += u * s; d += v * v; e += v * s; f += s * s; r0 += u * dd; r1 += v * dd; r2 += s * dd }
      const A0 = d * f - e * e, A1 = c * e - b * f, A2 = b * e - c * d, det = a * A0 + b * A1 + c * A2;
      const x = (A0 * r0 + A1 * r1 + A2 * r2) / det, y = (A1 * r0 + (a * f - c * c) * r1 + (b * c - a * e) * r2) / det, z = (A2 * r0 + (b * c - a * e) * r1 + (a * d - b * b) * r2) / det, one = v => v < 0 ? 0 : v > 1 ? 1 : v;
      mx = one(mx + x); my = one(my + y); mz = one(mz + z);
    }
    if (part && !bent) { const l = wx * (o[0] + (i + mx) * g - tri[w0]) + wy * (o[1] + (j + my) * g - tri[w0 + 1]) + wz * (o[2] + (k + mz) * g - tri[w0 + 2]); mx -= l * wx / g; my -= l * wy / g; mz -= l * wz / g } // exactly on the wall
    if (nv * 3 + 3 > pos.length) { const p = new Float32Array(pos.length * 2); p.set(pos); pos = p }
    pos[nv * 3] = o[0] + (i + mx) * g; pos[nv * 3 + 1] = o[1] + (j + my) * g; pos[nv * 3 + 2] = o[2] + (k + mz) * g; free.push(!part ? 1 : part === m ? 0 : bent ? 3 : 2); wall.push(wx, wy, wz); id[q] = nv++;
  }
  pos = pos.slice(0, nv * 3);
  const ix = [];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const q = i + (j + k * ny) * nx, a = On(q);
    for (let d = 0; d < 3; d++) { const b = On(q + step[d]); if (a === b) continue;
      const u = step[(d + 1) % 3], v = step[(d + 2) % 3]; let w = [id[q - u - v], id[q - v], id[q], id[q - u]]; if (!a) w = [w[3], w[2], w[1], w[0]];
      const far2 = (s, t) => (pos[s * 3] - pos[t * 3]) ** 2 + (pos[s * 3 + 1] - pos[t * 3 + 1]) ** 2 + (pos[s * 3 + 2] - pos[t * 3 + 2]) ** 2;
      if (far2(w[0], w[2]) <= far2(w[1], w[3])) ix.push(w[0], w[1], w[2], w[0], w[2], w[3]); else ix.push(w[0], w[1], w[3], w[1], w[2], w[3]) } }
  const index = values ? whole(pos, ix, nv) : new Uint32Array(ix);
  if (values) { // smooth, then push back, so that members keep their thickness
    const s = new Float32Array(nv * 3), c = new Uint16Array(nv);
    for (let r = 0; r < (organic ? 50 : 10); r++) { s.fill(0); c.fill(0);
      for (let t = 0; t < index.length; t += 3) for (let e = 0; e < 3; e++) { const a = index[t + e], b = index[t + (e + 1) % 3]; for (let d = 0; d < 3; d++) { if (free[a] !== 2 || free[b] > 1) s[a * 3 + d] += pos[b * 3 + d]; if (free[b] !== 2 || free[a] > 1) s[b * 3 + d] += pos[a * 3 + d] } if (free[a] !== 2 || free[b] > 1) c[a]++; if (free[b] !== 2 || free[a] > 1) c[b]++ }
      const w = r & 1 ? -.53 : .5; for (let i = 0; i < nv; i++) { if (!free[i] || free[i] === 3 || !c[i]) continue; const q = i * 3; let x = w * (s[q] / c[i] - pos[q]), y = w * (s[q + 1] / c[i] - pos[q + 1]), z = w * (s[q + 2] / c[i] - pos[q + 2]);
        if (free[i] === 2) { const k = x * wall[q] + y * wall[q + 1] + z * wall[q + 2]; x -= k * wall[q]; y -= k * wall[q + 1]; z -= k * wall[q + 2] } pos[q] += x; pos[q + 1] += y; pos[q + 2] += z } } }
  const mesh = { pos, index };
  if (values) mesh.values = values.map(A => { const f = sampler(A), r = new Float32Array(nv); for (let i = 0; i < nv; i++) r[i] = f(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); return r });
  return mesh;
}
// Leaves out specks that hang on to nothing. Hollows inside the shape count as negative volume and stay.
function whole(pos, ix, nv) {
  const up = Int32Array.from({ length: nv }, (_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i }, vol = new Map();
  for (let t = 0; t < ix.length; t += 3) { up[root(ix[t])] = root(ix[t + 1]); up[root(ix[t + 1])] = root(ix[t + 2]) }
  for (let t = 0; t < ix.length; t += 3) { const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3, r = root(ix[t]); vol.set(r, (vol.get(r) || 0) + pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])) }
  const most = Math.max(...vol.values()), out = []; for (let t = 0; t < ix.length; t += 3) { const v = vol.get(root(ix[t])); if (v < 0 || v > most * .05) out.push(ix[t], ix[t + 1], ix[t + 2]) }
  return new Uint32Array(out) }
function volume(t) { let v = 0; for (let i = 0; i < t.length; i += 9) v += t[i] * (t[i + 4] * t[i + 8] - t[i + 5] * t[i + 7]) - t[i + 1] * (t[i + 3] * t[i + 8] - t[i + 5] * t[i + 6]) + t[i + 2] * (t[i + 3] * t[i + 7] - t[i + 4] * t[i + 6]); return Math.abs(v / 6) }
// The finished surface of the part or of the optimised shape, with stress and movement at every point.
function finish({ which, organic }) {
  const after = which === 'after', r = after ? job.after : job.before, on = after ? job.crisp : job.density, h = job.v.h, { dims: [nx, ny, nz], cells, ids } = job, sx = nx + 1, sy = sx * (ny + 1);
  const size = g => { const [a, b] = box(job.tri); return [0, 1, 2].reduce((p, d) => p * ((b[d] - a[d]) / g + 4), 1) };
  const g = size(h / 2) < 7e6 ? h / 2 : h, vals = [];
  for (const c of r) { const mv = new Float32Array(job.ne); for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) { const e = cells[q]; if (e < 0) continue; let s = 0; for (let a = 0; a < 8; a++) s += c.move[ids[i + CX[a] + (j + CY[a]) * sx + (k + CZ[a]) * sy]]; mv[e] = s / 8 }
    vals.push(blur(spread(c.vm, 3, on)), spread(mv, 3, on)) }
  const want = after ? on.reduce((a, b) => a + b) / job.ne : 1, size3 = volume(job.tri); let mesh, vol, ask = want;
  // Flat triangles cut a little off round members: ask for slightly more until the volume is right.
  for (let t = 0; t < 3; t++) {
    mesh = surface(after ? job.rho : on, g, after ? job.cut : .5, after && organic, vals, ask); const { pos: p, index: x } = mesh; vol = 0;
    for (let t = 0; t < x.length; t += 3) { const a = x[t] * 3, b = x[t + 1] * 3, c = x[t + 2] * 3; vol += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]) }
    const miss = want - vol / 6 / size3; if (!after || Math.abs(miss) < .01 * want) break; ask = Math.min(.99, ask + miss);
  }
  const { pos: p, index: x } = mesh;
  const ao = shade(on, mesh);
  postMessage({ type: 'mesh', which, organic, volume: vol / 6, ao, ...mesh }, [ao.buffer, p.buffer, x.buffer, ...mesh.values.map(v => v.buffer)]);
}
// How much of the sky each point of the surface sees: dark where material stands in front of it.
function shade(on, { pos, index }) {
  const { dims: [nx, ny, nz], cells, v: { o, h } } = job, q = 5, X0 = nx + 2 * q, Y0 = ny + 2 * q, Z0 = nz + 2 * q, nv = pos.length / 3, N = new Float32Array(pos.length), out = new Float32Array(nv);
  let near = new Float32Array(X0 * Y0 * Z0); for (let k = 0, c = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, c++) if (cells[c] >= 0) near[i + q + (j + q + (k + q) * Y0) * X0] = on[cells[c]];
  const soft = A => { for (const [d, n] of [[1, X0], [X0, Y0], [X0 * Y0, Z0]]) { const B = new Float32Array(A.length); for (let c = 0; c < A.length; c++) { const i = Math.floor(c / d) % n; B[c] = (A[i ? c - d : c] + 2 * A[c] + A[i < n - 1 ? c + d : c]) / 4 } A = B } return A };
  near = soft(soft(near)); const far = soft(soft(soft(soft(soft(near)))));
  for (let t = 0; t < index.length; t += 3) { const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3], e = [0, 1, 2].map(d => pos[b + d] - pos[a + d]), g = [0, 1, 2].map(d => pos[c + d] - pos[a + d]), n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]]; for (const v of [a, b, c]) for (let d = 0; d < 3; d++) N[v + d] += n[d] }
  const at = (A, x, y, z) => { const a = Math.min(X0 - 2, Math.max(0, x)), b = Math.min(Y0 - 2, Math.max(0, y)), c = Math.min(Z0 - 2, Math.max(0, z)), i = a | 0, j = b | 0, k = c | 0, u = a - i, v = b - j, w = c - k, s = i + (j + k * Y0) * X0, l = s => (A[s] * (1 - u) + A[s + 1] * u) * (1 - v) + (A[s + X0] * (1 - u) + A[s + X0 + 1] * u) * v; return l(s) * (1 - w) + l(s + X0 * Y0) * w };
  for (let i = 0; i < nv; i++) { const n = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1, p = d => [0, 1, 2].map(a => (pos[i * 3 + a] + N[i * 3 + a] / n * d * h - o[a]) / h - .5 + q);
    out[i] = Math.max(.35, 1 - .9 * Math.max(0, at(near, ...p(1.6)) - .05) - 1.1 * Math.max(0, at(far, ...p(3.2)) - .05)) }
  return out }
// Cubes solved per second on this device: a short beam.
function speed() {
  X.reset(); const n = 16, g = need(X.take(n ** 3)), f = need(X.take((n + 1) ** 3)); new Uint8Array(X.memory.buffer, g, n ** 3).fill(1); new Uint8Array(X.memory.buffer, f, (n + 1) ** 2).fill(1);
  F64(X.matrix(), 576).set(cube(.3)); X.setup(n, n, n, g, f, 1); const ne = X.count(0), nn = X.count(1); F32(X.density(), ne).fill(1);
  const go = () => { F64(X.force(0), nn * 3).fill(0)[nn * 3 - 1] = 1; F64(X.moved(0), nn * 3).fill(0); const t = performance.now(); X.assemble(3, SOFT); const s = X.solve(0, 1e-9, 20); return (performance.now() - t) / s / ne };
  go(); return Math.min(go(), go()); // ms per cube and step
}
self.onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'init') { const bytes = m.bytes || await (await fetch(m.url)).arrayBuffer(); X = (await WebAssembly.instantiate(bytes, { env: { pow: Math.pow } })).instance.exports; postMessage({ type: 'ready', rate: speed() }) }
    if (m.type === 'stop') stop = true;
    if (m.type === 'run') await run(m);
    if (m.type === 'finish' && job) finish(m);
  } catch (e) { job = null; postMessage({ type: 'fail', text: e instanceof Say ? e.message : e.message === 'memory' || e instanceof RangeError ? 'This does not fit in the memory of the browser. Use a larger voxel.' : 'The calculation stopped: ' + e.message }) }
};
