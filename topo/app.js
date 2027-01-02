import * as THREE from 'three';
import { OrbitControls } from 'jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'jsm/environments/RoomEnvironment.js';

const $ = i => document.getElementById(i), V = (x, y, z) => new THREE.Vector3(x, y, z);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const HOLD = '#30d6ff', PUSH = '#ff00b1', FULL = '#3de059', VER = '?v=4';
const CDN = 'https://cdn.jsdelivr.net/npm/', still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const num = (n, d = 3) => !isFinite(n) ? '–' : n === 0 ? '0' : Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('en-US') : Math.abs(n) < 1e-3 ? n.toExponential(1) : String(+n.toPrecision(d));

/* ---------- materials: typical values, in MPa and g/cm³ ---------- */
const MATS = [['PLA', 3500, .36, 50, 1.24], ['PETG', 2100, .38, 45, 1.27], ['ABS', 2200, .37, 40, 1.05], ['Nylon PA12', 1700, .39, 45, 1.01], ['Resin', 2800, .38, 55, 1.18],
  ['Aluminium 6061-T6', 68900, .33, 276, 2.7], ['Steel S355', 210000, .3, 355, 7.85], ['Stainless steel 316L', 193000, .3, 205, 8], ['Titanium Ti-6Al-4V', 113800, .34, 880, 4.43], ['Timber, glulam GL24h', 11500, .3, 24, .42]];
const DIRS = [['down', 0, 0, -1], ['up', 0, 0, 1], ['left (−x)', -1, 0, 0], ['right (+x)', 1, 0, 0], ['front (−y)', 0, -1, 0], ['back (+y)', 0, 1, 0], ['into the face'], ['out of the face'], ['by x, y and z'], ['at an angle']];

/* ---------- examples: outlines pulled to a width, with a name on every face so that holds and loads follow the sliders ---------- */
const circle = (x, y, r, n = 48) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(-i / n * 2 * Math.PI), y + r * Math.sin(-i / n * 2 * Math.PI)]);
const rect = (x, y, w, d) => [[x - w / 2, y - d / 2], [x + w / 2, y - d / 2], [x + w / 2, y + d / 2], [x - w / 2, y + d / 2]];
function build() {
  const tri = [], face = [], add = (name, ...p) => { for (let i = 1; i + 1 < p.length; i++) { tri.push(...p[0], ...p[i], ...p[i + 1]); face.push(name) } };
  // a flat region with openings, laid out by at(u, v)
  const sheet = (name, out, holes, at) => { const v = l => l.map(p => new THREE.Vector2(...p)), all = [out, ...holes].flat(); for (const t of THREE.ShapeUtils.triangulateShape(v(out), holes.map(v))) { let [a, b, c] = t.map(i => all[i]); if ((b[0] - a[0]) * (c[1] - a[1]) < (b[1] - a[1]) * (c[0] - a[0])) [b, c] = [c, b]; add(name, at(...a), at(...b), at(...c)) } };
  return { tri, face, add, sheet };
}
// pts: [x, z, name of the face that starts here], anticlockwise. patches: { on: index of a point, shape: outline in u and v, name }.
function prism(pts, w, holes = [], patches = []) {
  const { tri, face, add, sheet } = build(), y = w / 2, rings = holes.map(([x, z, r]) => circle(x, z, r));
  sheet('front', pts, rings, (x, z) => [x, -y, z]); { const n = tri.length; sheet('rear', pts, rings, (x, z) => [x, y, z]); for (let t = n; t < tri.length; t += 9) for (let c = 0; c < 3; c++) [tri[t + 3 + c], tri[t + 6 + c]] = [tri[t + 6 + c], tri[t + 3 + c]] }
  pts.forEach(([x, z, name], i) => { const [X, Z] = pts[(i + 1) % pts.length], l = Math.hypot(X - x, Z - z), // corners in one line would be dropped by the triangulation, so each moves by a hair
      mine = patches.filter(p => p.on === i).map((p, k) => ({ ...p, shape: p.shape.map(([a, b], c) => [a + (k * 1.7 + c * .6) * l * 1e-5, b + (k * 1.3 + (c ^ 1) * .7) * l * 1e-5]) })), at = (u, v) => [u === l ? X : x + (X - x) * u / l, v === w ? -y : y - v, u === l ? Z : z + (Z - z) * u / l];
    sheet(name || 'side' + i, [[0, 0], [l, 0], [l, w], [0, w]], mine.map(p => p.shape), at); mine.forEach(p => sheet(p.name, p.shape, [], at)) });
  rings.forEach((r, h) => r.forEach((p, i) => { const q = r[(i + 1) % r.length]; add(holes[h][3], [p[0], y, p[1]], [q[0], y, q[1]], [q[0], -y, q[1]], [p[0], -y, p[1]]) }));
  return { tri: new Float32Array(tri), face };
}
// A square tube that can narrow towards the top.
function mast(w0, w1, wall, h) {
  const { tri, face, add } = build(), ring = (w, z) => rect(0, 0, w, w).map(p => [...p, z]), a = ring(w0, 0), b = ring(w1, h), c = ring(w0 - wall * 2, 0), d = ring(w1 - wall * 2, h);
  for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; add('side' + i, a[i], a[n], b[n], b[i]); add('inside' + i, c[n], c[i], d[i], d[n]); add('foot', a[n], a[i], c[i], c[n]); add('top', b[i], b[n], d[n], d[i]) }
  return { tri: new Float32Array(tri), face };
}
const box = (l, w, h, names, patches) => prism([[0, 0, names[0]], [l, 0], [l, h, names[1]], [0, h]], w, [], patches);
// Feet of the chair: where the ground is touched, under a seat of l by w.
function feet4(kind, l, w, apart) { const s = Math.min(l, w) * .13, x = (l - s) / 2 * apart * .96, y = (w - s) / 2 * apart * .96, c = [l / 2, w / 2], spot = (a, b, i) => ({ on: 0, name: 'foot' + i, shape: rect(c[0] + a, c[1] + b, s, s) });
  return kind === 'four' ? [[-x, -y], [x, -y], [x, y], [-x, y]].map((p, i) => spot(...p, i)) : kind === 'three' ? [[-x, 0], [x, -y], [x, y]].map((p, i) => spot(...p, i))
    : kind === 'runners' ? [-y, y].map((b, i) => ({ on: 0, name: 'foot' + i, shape: rect(c[0], c[1] + b, l * .96, s * .7) })) : [{ on: 0, name: 'foot0', shape: rect(...c, l * apart * .62, w * apart * .62) }] }
const turn = d => d * Math.PI / 180;
// set: [key, name, lowest, highest, step, start, unit] or [key, name, { value: text }, start]. held and cases name faces, without their numbers.
const EXAMPLES = [
  { name: 'Chair', file: 'chair', set: [['h', 'Seat height', 300, 750, 10, 440, 'mm'], ['w', 'Width', 320, 700, 10, 440, 'mm'], ['d', 'Depth', 320, 600, 10, 440, 'mm'], ['b', 'Backrest height', 150, 800, 10, 400, 'mm'], ['a', 'Backrest angle', 0, 35, 1, 12, '°'], ['g', 'On the ground', { four: 'Four points', three: 'Three points', runners: 'Two runners', one: 'One base' }, 'four'], ['s', 'Feet apart', 40, 100, 5, 100, '%']],
    make: ({ h, w, d, b, a, g, s }) => { const t = 34, c = Math.cos(turn(a)), n = Math.sin(turn(a)); return prism([[0, 0, 'under'], [d, 0], [d, h - t], [d + n * (b + t), h - t + c * (b + t)], [d + n * (b + t) - t * c, h - t + c * (b + t) + t * n, 'back'], [d - t / c + n / c * t, h, 'seat'], [0, h]], w, [], feet4(g, d, w, s / 100)) },
    held: ['foot'], cases: [[['seat', 'force', 900, 0]], [['seat', 'force', 600, 0], ['back', 'force', 300, 6]]], share: 16, mat: 9, view: [-1.25, -1.2, .5] },
  { name: 'Bridge', file: 'bridge', set: [['l', 'Span', 4, 40, .5, 15, 'm'], ['w', 'Width', 1, 6, .1, 2.6, 'm'], ['h', 'Depth', .6, 8, .1, 4, 'm'], ['g', 'Stands on', { two: 'Both ends', pier: 'Ends and one pier', piers: 'Two piers, inwards' }, 'two']],
    make: ({ l, w, h, g }) => { l *= 1e3; w *= 1e3; h *= 1e3; const s = l * .05; return box(l, w, h, ['under', 'deck'], (g === 'two' ? [.03, .97] : g === 'pier' ? [.03, .5, .97] : [.22, .78]).map((x, i) => ({ on: 0, name: 'foot' + i, shape: rect(x * l, w / 2, s, w * .96) }))) },
    held: ['foot'], cases: [[['deck', 'pressure', 5]]], share: 17, mat: 9, view: [-.75, -1.5, .5] },
  { name: 'Column', file: 'column', set: [['l', 'Canopy length', 1, 8, .1, 4, 'm'], ['w', 'Canopy width', 1, 8, .1, 4, 'm'], ['h', 'Height', 1, 8, .1, 3, 'm'], ['f', 'Foot', 10, 50, 1, 20, '%'], ['x', 'Foot off centre', -40, 40, 5, 0, '%']],
    make: ({ l, w, h, f, x }) => { l *= 1e3; w *= 1e3; const s = Math.min(l, w) * f / 100, far = (l - s) / 2 * .98; return box(l, w, h * 1e3, ['under', 'roof'], [{ on: 0, name: 'foot', shape: rect(l / 2 + Math.max(-far, Math.min(far, x / 100 * l)), w / 2, s, s) }]) },
    held: ['foot'], cases: [[['roof', 'pressure', 2]]], share: 13, mat: 9, view: [-.9, -1.4, .2] },
  { name: 'Tower', file: 'tower', set: [['h', 'Height', 5, 20, .5, 12, 'm'], ['a', 'Width at the foot', 2, 7, .1, 4.4, 'm'], ['b', 'Width at the top', 1.5, 7, .1, 3, 'm'], ['t', 'Wall', 18, 35, 1, 20, '%']],
    make: ({ h, a, b, t }) => mast(a * 1e3, b * 1e3, Math.min(a, b) * 10 * t, h * 1e3),
    held: ['foot'], cases: [[['top', 'force', 3e4, 3]], [['top', 'force', 3e4, 5]]], share: 24, radius: 2.5, voxels: .8, mat: 9, view: [-.95, -1.4, .4] },
  { name: 'Roof', file: 'roof', set: [['l', 'Reach', 3, 20, .5, 9, 'm'], ['h', 'Height', 3, 12, .5, 6, 'm'], ['w', 'Width', 1, 8, .5, 3.5, 'm'], ['t', 'Depth at the tip', 5, 40, 1, 14, '%'], ['f', 'Foot', 10, 40, 1, 18, '%']],
    make: ({ l, h, w, t, f }) => { l *= 1e3; h *= 1e3; const s = l * f / 100; return prism([[0, 0, 'foot'], [s, 0], [s, h * .3], [l, h * (1 - t / 100)], [l, h, 'roof'], [0, h]], w * 1e3) },
    held: ['foot'], cases: [[['roof', 'pressure', 2]]], share: 24, radius: 2.2, mat: 9, view: [1.1, -1.5, .3] },
  { name: 'Bracket', file: 'bracket', set: [['s', 'Between the bolts', 40, 200, 2, 96, 'mm'], ['l', 'Reach', 40, 260, 2, 100, 'mm'], ['z', 'Load up or down', -60, 60, 5, 0, '%'], ['t', 'Thickness', 12, 80, 2, 32, 'mm'], ['b', 'Bolt holes', 6, 20, 1, 14, 'mm']],
    make: ({ s, l, z, t, b }) => { const r = b / 2, m = r + 11, p = z / 100 * s, R = r + 2, M = R + 11; return prism([[0, -s / 2 - m], [m * 2, -s / 2 - m], [m + l + M, Math.min(p - M, 0 + p - M)], [m + l + M, p + M], [m * 2, s / 2 + m], [0, s / 2 + m]], t, [[m, s / 2, r, 'bolt0'], [m, -s / 2, r, 'bolt1'], [m + l, p, R, 'pin']]) },
    held: ['bolt'], cases: [[['pin', 'force', 400, 0]]], share: 32, mat: 5, view: [.55, -1.5, .5] },
];
const family = name => String(name).replace(/\d+$/, '');

/* ---------- scene ---------- */
const stage = $('stage'); let R;
try { R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false }) } catch (e) { $('wait').textContent = 'this tool needs WebGL, which isn\u2019t available here'; throw e }
const el = R.domElement; stage.prepend(el); el.tabIndex = 0; el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'The part in 3D. Arrow keys turn it, plus and minus zoom.');
R.toneMapping = THREE.NeutralToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.VSMShadowMap; R.shadowMap.autoUpdate = false;
const S = new THREE.Scene(); S.background = new THREE.Color('#efefee');
{ const p = new THREE.PMREMGenerator(R); S.environment = p.fromScene(new RoomEnvironment(), .05).texture; S.environmentIntensity = .62; S.environmentRotation.x = Math.PI / 2; p.dispose() }
// A key light from the upper left that throws the shadow, and a weak light that travels with the eye.
const sun = new THREE.DirectionalLight('#fffaf2', 1.75), eye = new THREE.DirectionalLight('#ffffff', .35); S.add(sun, sun.target, eye, eye.target);
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 9; sun.shadow.blurSamples = 16;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: .2 })); ground.receiveShadow = true; S.add(ground);
const cam = new THREE.PerspectiveCamera(26, 1, 1, 1e5); cam.up.set(0, 0, 1);
const O = new OrbitControls(cam, el); O.zoomSpeed = 1.3; O.rotateSpeed = .8;
const world = new THREE.Group(); S.add(world);
let queued = false; const draw = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint() }) } };
O.addEventListener('change', draw);
function paint() { eye.position.copy(cam.position); eye.target.position.copy(O.target); ground.visible = cam.position.z > 0; R.render(S, cam); tags() }
function fit() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.setSize(w, h, false); cam.aspect = w / h; cam.setViewOffset(w, h, 0, h * .025, w, h); cam.updateProjectionMatrix(); draw() }
new ResizeObserver(fit).observe(stage);
const solid = o => new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .62, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...o });
const BLOCK = solid({ roughness: .8 }), SHAPE = solid({}), MAP = solid({ roughness: .9 }), ARROW = new THREE.MeshStandardMaterial({ color: PUSH, roughness: .5, emissive: PUSH, emissiveIntensity: .35, depthTest: false, transparent: true });
const INK = new THREE.MeshBasicMaterial({ color: '#0a0a0a', depthTest: false, transparent: true }); // a twist, drawn on the loaded face
// Patches: a load on part of a face shows as a round spot of colour.
const SPOTS = { value: Array.from({ length: 12 }, () => new THREE.Vector4()) };
BLOCK.onBeforeCompile = s => { s.uniforms.spots = SPOTS; s.vertexShader = 'attribute float spot; varying float vSpot; varying vec3 vAt;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = spot; vAt = position;');
  s.fragmentShader = 'uniform vec4 spots[12]; varying float vSpot; varying vec3 vAt;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (vSpot > .5) { vec4 s = spots[int(vSpot - .5)]; if (distance(vAt, s.xyz) < s.w) diffuseColor.rgb = vec3(' + new THREE.Color(PUSH).toArray().map(v => v.toFixed(4)).join(', ') + '); }') };
const line = (c, o) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o }), LINE = line('#0a0a0a', .7), GHOST = line('#0a0a0a', .16), CREASE = line('#0a0a0a', .3), MIDDLE = new THREE.LineDashedMaterial({ color: '#0a0a0a', transparent: true, opacity: .5 });
const rgb = c => new THREE.Color(c).toArray(), BARE = rgb('#dddcd8');
// The finished shape looks like what it is made of.
function finishOf() { const i = +$('material').value, metal = i >= 5 && i <= 8; SHAPE.metalness = metal ? .42 : 0; SHAPE.roughness = metal ? .36 : .6; return rgb(metal ? ['#d9dcdf', '#a9acb0', '#c4c6c8', '#b5b0aa'][i - 5] : i === 9 ? '#e2cfae' : '#e4e1da') }
const drop = o => { if (!o) return; o.traverse(c => c.geometry && c.geometry.dispose()); o.removeFromParent() };
// Camera moves: dir is where the eye stands, seen from the part.
let move = 0;
function look(dir, now) {
  const d = V(...dir).normalize(), L = P.size.length(), a = stage.clientWidth / stage.clientHeight || 1, to = V(0, 0, P.size.z / 2), r = L * 2.62 * Math.max(1, .9 / a), from = cam.position.clone(), t0 = O.target.clone(), s0 = new THREE.Spherical().setFromVector3(swap(from.clone().sub(t0))), s1 = new THREE.Spherical().setFromVector3(swap(d.multiplyScalar(r)));
  s1.theta = s0.theta + Math.atan2(Math.sin(s1.theta - s0.theta), Math.cos(s1.theta - s0.theta)); cancelAnimationFrame(move);
  const at = f => { const s = new THREE.Spherical(s0.radius + (s1.radius - s0.radius) * f, s0.phi + (s1.phi - s0.phi) * f, s0.theta + (s1.theta - s0.theta) * f); s.makeSafe(); O.target.lerpVectors(t0, to, f); cam.position.copy(O.target).add(back(V().setFromSpherical(s))); O.update(); draw() };
  if (now || still) return at(1); const start = performance.now(), go = t => { const f = Math.min(1, (t - start) / 420); at(1 - (1 - f) ** 3); if (f < 1) move = requestAnimationFrame(go) }; move = requestAnimationFrame(go) }
const swap = v => v.set(v.x, v.z, -v.y), back = v => v.set(v.x, -v.z, v.y);
el.addEventListener('pointerdown', () => cancelAnimationFrame(move)); el.addEventListener('wheel', () => cancelAnimationFrame(move), { passive: true });
$('cams').onclick = e => { const k = e.target.dataset.cam; if (k && P) look({ '3d': P.view, front: [0, -1, 0], side: [1, 0, 0], top: [0, -.001, 1] }[k]) };

/* ---------- the part and its faces ---------- */
let opened = '', P = null, marks = null, cur = 0, view = 'part', side = 'after', rate = 1e-3, result = null, busy = false, dirty = false, organic = 1, past = [], chosen = -1, over = -1, ex = 0, detail = 1;
const AXES = ['left and right', 'front and back', 'top and bottom'];
let want = [0, 0, 0], can = [0, 0, 0]; // mirrored directions asked for, and those where the part itself is symmetric
const mirror = () => want.map((w, d) => w && can[d] ? 1 : 0);
const shown = { planes: null, part: null, edges: null, arrows: null, live: null, before: null, after: null };

function faces(tri, given) {
  const n = tri.length / 9, N = new Float32Array(n * 3), A = new Float32Array(n), size = new THREE.Box3().setFromArray(tri).getSize(V()).length(), q = 1e5 / size, ids = new Map(), vid = new Int32Array(n * 3);
  for (let i = 0; i < n * 3; i++) { const k = Math.round(tri[i * 3] * q) + ',' + Math.round(tri[i * 3 + 1] * q) + ',' + Math.round(tri[i * 3 + 2] * q); let v = ids.get(k); if (v === undefined) ids.set(k, v = ids.size); vid[i] = v }
  const edge = new Map(), pair = [], count = ids.size; let open = 0;
  for (let t = 0; t < n; t++) { const a = V().fromArray(tri, t * 9), b = V().fromArray(tri, t * 9 + 3).sub(a), c = V().fromArray(tri, t * 9 + 6).sub(a), m = b.cross(c), l = m.length(); A[t] = l / 2; if (l) m.divideScalar(l); m.toArray(N, t * 3);
    for (let e = 0; e < 3; e++) { const a = vid[t * 3 + e], b = vid[t * 3 + (e + 1) % 3]; if (a === b) continue; const k = a < b ? a * count + b : b * count + a, o = edge.get(k); if (o === undefined) edge.set(k, t); else { edge.set(k, -1); if (o >= 0) pair.push(o, t) } } }
  for (const v of edge.values()) if (v >= 0) open++;
  const up = Int32Array.from({ length: n }, (_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i }, join = (a, b) => { up[root(a)] = root(b) }, dot = (a, b) => N[a * 3] * N[b * 3] + N[a * 3 + 1] * N[b * 3 + 1] + N[a * 3 + 2] * N[b * 3 + 2];
  if (given) { const first = new Map(); given.forEach((g, t) => { if (first.has(g)) join(t, first.get(g)); else first.set(g, t) }) }
  else {
    const loose = [];
    for (let i = 0; i < pair.length; i += 2) { const d = dot(pair[i], pair[i + 1]); if (d > .9998 || !A[pair[i]] || !A[pair[i + 1]]) join(pair[i], pair[i + 1]); else if (d > .82) loose.push(pair[i], pair[i + 1]) }
    // strips of a curved surface are alike in size; a flat face that runs into a curve is much larger
    const flat = new Float64Array(n), strip = Int32Array.from({ length: n }, (_, i) => root(i)); for (let t = 0; t < n; t++) flat[strip[t]] += A[t];
    for (let i = 0; i < loose.length; i += 2) { const a = flat[strip[loose[i]]], b = flat[strip[loose[i + 1]]]; if (Math.max(a, b) < 5 * Math.min(a, b)) join(loose[i], loose[i + 1]) }
  }
  const list = [], name = new Map(), face = new Int32Array(n);
  for (let t = 0; t < n; t++) { const r = root(t); let f = name.get(r); if (f === undefined) { name.set(r, f = list.length); list.push({ id: f, area: 0, centre: V(), normal: V(), flat: true, tris: [] }) }
    face[t] = f; const F = list[f]; F.area += A[t]; F.tris.push(t); for (let c = 0; c < 3; c++) F.centre.addScaledVector(V().fromArray(tri, t * 9 + c * 3), A[t] / 3); F.normal.addScaledVector(V().fromArray(N, t * 3), A[t]) }
  for (const F of list) { F.centre.divideScalar(F.area || 1); F.flat = F.normal.length() > .999 * F.area; F.normal.normalize();
    F.spot = F.centre; if (!F.flat) { let best = 1e30, at = null; for (const t of F.tris) { const c = V(); for (let k = 0; k < 3; k++) c.addScaledVector(V().fromArray(tri, t * 9 + k * 3), 1 / 3); const d = c.z * -1e-3 + c.distanceTo(F.centre); if (d < best) { best = d; at = c } } F.at = at } }
  return { face, list, open };
}
// old: the part and marks before a slider moved; faces with the same name keep theirs.
// The part is symmetric across a middle plane when everything uneven about its surface cancels out.
function symmetric(tri, mid) {
  const Q = [[.108103018168070, .445948490915965, .223381589678011], [.816847572980459, .091576213509771, .109951743655322]], odd = [0, 1, 2].map(() => new Float64Array(7)), L = Math.max(...mid.map((_, d) => { let m = 0; for (let i = d; i < tri.length; i += 3) m = Math.max(m, Math.abs(tri[i] - mid[d])); return m })) || 1; let all = 0;
  for (let t = 0; t < tri.length; t += 9) { const p = [0, 3, 6].map(k => [0, 1, 2].map(d => (tri[t + k + d] - mid[d]) / L)), u = p[1].map((v, d) => v - p[0][d]), v = p[2].map((w, d) => w - p[0][d]), A = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; all += A;
    for (const [a, b, w] of Q) for (let r = 0; r < 3; r++) { const x = [0, 1, 2].map(d => p[r][d] * a + (p[(r + 1) % 3][d] + p[(r + 2) % 3][d]) * b); for (let d = 0; d < 3; d++) { const s = x[d] * A * w, y = x[(d + 1) % 3], z = x[(d + 2) % 3]; [1, x[d] * x[d], y, z, y * y, z * z, y * z].forEach((k, n) => odd[d][n] += s * k) } } }
  return odd.map(o => o.every(v => Math.abs(v) < all * 4e-4) ? 1 : 0) }
// Thin frames in the middle of the part show where it is mirrored.
function planes() { drop(shown.planes); shown.planes = new THREE.Group(); world.add(shown.planes); const s = P.size.toArray().map(v => v * .53), on = mirror(), mid = V(0, 0, P.size.z / 2);
  on.forEach((v, d) => { if (!v) return; const a = (d + 1) % 3, b = (d + 2) % 3, pts = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([p, q]) => { const c = [0, 0, 0]; c[a] = p * s[a]; c[b] = q * s[b]; return V(...c).add(mid) }), l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), MIDDLE); MIDDLE.dashSize = P.size.length() * .02; MIDDLE.gapSize = P.size.length() * .012; l.computeLineDistances(); shown.planes.add(l) });
  $('mirror').querySelectorAll('button').forEach((b, d) => { b.disabled = !can[d]; b.setAttribute('aria-pressed', !!on[d]) });
  $('mirrorsay').textContent = on.some(Boolean) ? 'The shape is mirrored, even where the loads are not.' : can.some(Boolean) ? 'Mirrors the shape in the directions you choose.' : 'This part is not symmetric in any direction.' }
function setPart(tri, name, given, e, old) {
  tri = Float32Array.from(tri); const box = new THREE.Box3().setFromArray(tri), c = box.getCenter(V()), size = box.getSize(V());
  if (!(size.length() > 0) || !isFinite(size.length())) throw Error('There is no shape in this file.');
  for (let i = 0; i < tri.length; i += 3) { tri[i] -= c.x; tri[i + 1] -= c.y; tri[i + 2] -= box.min.z }
  const f = faces(tri, given); let vol = 0;
  for (let t = 0; t < tri.length; t += 9) vol += tri[t] * (tri[t + 4] * tri[t + 8] - tri[t + 5] * tri[t + 7]) - tri[t + 1] * (tri[t + 3] * tri[t + 8] - tri[t + 5] * tri[t + 6]) + tri[t + 2] * (tri[t + 3] * tri[t + 7] - tri[t + 4] * tri[t + 6]);
  P = { tri, name, size, volume: Math.abs(vol / 6), view: e?.view || [-.8, -1.5, .6], ...f }; can = symmetric(tri, [0, 0, size.z / 2]); marks = { support: new Set(), keep: new Set(), cases: [[]] }; cur = 0; past = []; close(); over = -1; if (given) P.face.forEach((f, t) => P.list[f].name = given[t]);
  clearResult();
  if (e && !old) { const all = n => P.list.filter(F => family(F.name) === n).map(F => F.id); e.held.forEach(n => all(n).forEach(i => marks.support.add(i)));
    marks.cases = e.cases.map(c => c.flatMap(([n, kind, force, dir = 0]) => all(n).map(face => load(face, { kind, force, dir })))); $('share').value = e.share; $('material').value = e.mat || 0; $('custom').hidden = true; $('weight').checked = false; props() }
  if (old) { const was = old.P.list, now = new Map(P.list.map(F => [F.name, F.id])), had = new Map(was.map(F => [F.name, F.id]));
    for (const k of ['support', 'keep']) for (const F of P.list) { const id = had.get(F.name), kin = was.filter(G => family(G.name) === family(F.name)); if (id !== undefined ? old.marks[k].has(id) : kin.length && kin.every(G => old.marks[k].has(G.id))) marks[k].add(F.id) }
    const q = P.size.clone().divide(old.P.size); marks.cases = old.marks.cases.map(c => c.flatMap(l => { const face = now.get(was[l.face].name); return face === undefined ? [] : [{ ...l, face, at: l.at && V(...l.at).sub(was[l.face].centre).multiply(q).add(P.list[face].centre).toArray(), r: l.r * Math.cbrt(q.x * q.y * q.z) }] })); cur = old.cur }
  drop(shown.part); drop(shown.edges);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(tri, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tri.length), 3)); g.setAttribute('spot', new THREE.BufferAttribute(new Float32Array(tri.length / 3), 1)); g.computeVertexNormals();
  shown.part = new THREE.Mesh(g, BLOCK); shown.part.castShadow = shown.part.receiveShadow = true; shown.edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 24), LINE); world.add(shown.part, shown.edges);
  const L = size.length(), k = sun.shadow.camera; sun.target.position.set(0, 0, size.z / 2); sun.position.copy(sun.target.position).add(V(-.75, -.95, 1.75).normalize().multiplyScalar(L * 2)); k.left = k.bottom = -L * .75; k.right = k.top = L * .75; k.near = L * .8; k.far = L * 4; k.updateProjectionMatrix(); sun.shadow.bias = -.0004; sun.shadow.normalBias = L * .002;
  ground.scale.set(L * 8, L * 8, 1); ground.position.z = -L * .002;
  cam.near = L / 50; cam.far = L * 30; O.minDistance = L * .3; O.maxDistance = L * 10; fit(); if (!old) look(P.view, true); else { const d = cam.position.clone().sub(O.target).multiplyScalar(L / old.P.size.length()); O.target.set(0, 0, size.z / 2); cam.position.copy(O.target).add(d); O.update() }
  $('size').textContent = Math.max(size.x, size.y, size.z) >= 2000 ? `${num(size.x / 1e3)} × ${num(size.y / 1e3)} × ${num(size.z / 1e3)} m` : `${num(size.x)} × ${num(size.y)} × ${num(size.z)} mm`;
  $('open').hidden = !f.open; if (f.open) $('open').textContent = `The surface of this part has ${f.open.toLocaleString('en-US')} open edges, so its inside may be read wrongly. Close it first if the result looks odd.`;
  if (!e && name !== opened) { $('share').value = 30; opened = name }
  if (!old) detail = 1; if (detail || !old) recommend(); setView('part'); sync();
}
function paintFaces() {
  const a = shown.part.geometry.attributes.color, col = P.list.map(() => BARE), h = rgb(HOLD), p = rgb(PUSH), k = rgb(FULL);
  marks.keep.forEach(i => col[i] = k); marks.support.forEach(i => col[i] = h); const spot = new Map(); (marks.cases[cur] || []).forEach(l => { if (!l.at) return col[l.face] = p; if (spot.size < 12) { SPOTS.value[spot.size].set(...l.at, l.r); spot.set(l.face, spot.size + 1) } });
  for (const [i, f] of [[over, .82], [chosen, .62]]) if (i >= 0 && col[i]) col[i] = col[i].map(v => v * f);
  P.face.forEach((f, t) => { for (let c = 0; c < 3; c++) a.setXYZ(t * 3 + c, ...col[f]) }); a.needsUpdate = true; const s = shown.part.geometry.attributes.spot; P.face.forEach((f, t) => { const v = spot.get(f) || 0; for (let c = 0; c < 3; c++) s.setX(t * 3 + c, v) }); s.needsUpdate = true; draw();
}
// Points spread over a face, for the many small arrows of a pressure.
function scatter(F, want) { const p = P.tri, pts = []; for (const t of F.tris) { const k = Math.max(1, Math.min(60, Math.round(F.tris.length > 60 ? 1 : 240 * triArea(t) / F.area))); for (let i = 0; i < k; i++) { let u = (i * .7548777) % 1, v = (i * .5698403) % 1; if (k === 1) u = v = 1 / 3; if (u + v > 1) { u = 1 - u; v = 1 - v } const c = V().fromArray(p, t * 9).multiplyScalar(1 - u - v).addScaledVector(V().fromArray(p, t * 9 + 3), u).addScaledVector(V().fromArray(p, t * 9 + 6), v); c.t = t; pts.push(c) } }
  const out = [pts.reduce((a, b) => b.distanceTo(F.centre) < a.distanceTo(F.centre) ? b : a)], far = pts.map(q => q.distanceTo(out[0])); while (out.length < want && out.length < pts.length) { let i = 0; far.forEach((d, k) => { if (d > far[i]) i = k }); out.push(pts[i]); pts.forEach((q, k) => far[k] = Math.min(far[k], q.distanceTo(pts[i]))) } return out }
const corner = t => [0, 3, 6].map(k => V().fromArray(P.tri, t * 9 + k)), normalOf = t => { const [a, b, c] = corner(t); return b.sub(a).cross(c.sub(a)).normalize() }, triArea = t => { const [a, b, c] = corner(t); return b.sub(a).cross(c.sub(a)).length() / 2 };
// What a twist turns around: the normal of a flat face, the axis of a round one.
function axisOf(F) { if (F.flat) return F.normal.clone(); const a = normalOf(F.tris[0]); let best = V(0, 0, 1), m = 0; for (const t of F.tris) { const c = a.clone().cross(normalOf(t)), l = c.length(); if (l > m) { m = l; best = c.divideScalar(l) } } return best }
function paintArrows() {
  drop(shown.arrows); shown.arrows = new THREE.Group(); world.add(shown.arrows); const L = P.size.length() * .13; $('tags').innerHTML = '';
  const arrow = (at, v, pull, s = 1) => { const a = new THREE.Group(), l = L * s, rod = new THREE.Mesh(new THREE.CylinderGeometry(l * .035, l * .035, l * .72, 20), ARROW), tip = new THREE.Mesh(new THREE.ConeGeometry(l * .11, l * .28, 32), ARROW); rod.position.y = l * .36; tip.position.y = l * .86; rod.renderOrder = 5; tip.renderOrder = 6; a.add(rod, tip);
    a.quaternion.setFromUnitVectors(V(0, 1, 0), v); a.position.copy(at).addScaledVector(v, pull ? l * .03 : -l * 1.02); shown.arrows.add(a); return a.position.clone().addScaledVector(v, pull ? l * 1.12 : -l * .12) };
  for (const l of marks.cases[cur] || []) { if (!sizeOf(l)) continue; const F = P.list[l.face], at = l.at ? V(...l.at) : (F.at || F.centre).clone(); let tag;
    if (l.kind === 'pressure') { const s = Math.sign(+l.force), few = l.at ? [Object.assign(at, { t: F.tris[0] })] : scatter(F, F.flat ? 9 : 7); tag = few.map(p => { const n = F.flat ? F.normal : normalOf(p.t); return arrow(p, n.clone().multiplyScalar(-s), s < 0, l.at ? .8 : .5) })[0] }
    else if (l.kind === 'twist') { const n = axisOf(F), c = l.at ? at : F.centre.clone(), r = L * .42, g = new THREE.Group(), ring = new THREE.Mesh(new THREE.TorusGeometry(r, L * .03, 12, 60, Math.PI * 1.55), INK), tip = new THREE.Mesh(new THREE.ConeGeometry(L * .1, L * .24, 32), INK), e = Math.PI * 1.55; tip.position.set(r * Math.cos(e), r * Math.sin(e), 0); tip.rotation.z = e; ring.renderOrder = 5; tip.renderOrder = 6; g.add(ring, tip);
      g.quaternion.setFromUnitVectors(V(0, 0, 1), n.clone().multiplyScalar(Math.sign(+l.force))); g.position.copy(c).addScaledVector(n, F.flat ? L * .12 : 0); shown.arrows.add(g); tag = c.clone().addScaledVector(n, F.flat ? L * .12 : 0).add(V(0, 0, L * .68)) }
    else { const v = V(...force(l)).normalize(); tag = arrow(at, v, F.flat && v.dot(F.normal) > .3) }
    const b = document.createElement('button'); b.type = 'button'; b.textContent = amount(l); b.at = tag; b.onclick = () => { if (view !== 'part' && !busy) setView('part'); if (!busy) choose(l.face) }; $('tags').append(b) }
  show();
}
// Labels stay beside their arrows.
function tags() { const w = stage.clientWidth, h = stage.clientHeight, on = shown.arrows?.visible; for (const b of $('tags').children) { const p = b.at.clone().project(cam); b.hidden = !on || p.z > 1; b.style.transform = `translate(${Math.min(w - 70, Math.max(4, (p.x + 1) / 2 * w))}px, ${Math.min(h - 60, Math.max(4, (1 - p.y) / 2 * h))}px) translate(-50%, -50%)` } }
// A load: kind is force (N), pressure (kPa, square to the face) or twist (N·m). at and r make it a round patch.
const load = (face, o) => ({ face, kind: 'force', dir: 0, force: 100, v: [0, 0, -100], tilt: 30, turn: 0, at: null, r: 0, ...o });
function force(l) { const n = P.list[l.face].normal, d = DIRS[l.dir], f = +l.force || 0, t = turn(+l.tilt || 0), a = turn(+l.turn || 0);
  return l.dir === 8 ? l.v.map(x => +x || 0) : l.dir === 9 ? [f * Math.sin(t) * Math.cos(a), f * Math.sin(t) * Math.sin(a), -f * Math.cos(t)] : l.dir === 6 ? n.toArray().map(x => -x * f) : l.dir === 7 ? n.toArray().map(x => x * f) : d.slice(1).map(x => x * f) }
const sizeOf = l => l.kind === 'force' ? Math.hypot(...force(l)) : Math.abs(+l.force || 0);
const amount = l => { const n = sizeOf(l); return l.kind === 'pressure' ? num(n) + ' kPa' : l.kind === 'twist' ? num(n) + ' N·m' : n >= 1e4 ? num(n / 1e3) + ' kN' : num(n) + ' N' };
const manner = l => (l.kind === 'pressure' ? (+l.force < 0 ? 'suction' : 'pressure') : l.kind === 'twist' ? 'twist' : l.dir > 7 ? 'at an angle' : DIRS[l.dir][0]) + (l.at ? ', on a patch' : '');

/* ---------- marking a face: click it, and a card opens beside it ---------- */
const ray = new THREE.Raycaster(); let down = null, fingers = 0;
const hit = e => { const r = el.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); const h = ray.intersectObject(shown.part)[0]; touched = h ? h.point.toArray() : null; return h ? P.face[h.faceIndex] : -1 }; let touched = null;
el.addEventListener('pointerdown', e => { fingers++; down = fingers === 1 && e.button === 0 ? [e.clientX, e.clientY, e.timeStamp] : null });
addEventListener('pointerup', () => { fingers = Math.max(0, fingers - 1) }); addEventListener('pointercancel', () => { fingers = Math.max(0, fingers - 1); down = null });
el.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 7 || e.timeStamp - down[2] > 700 || view !== 'part' || busy || !P) return; const f = hit(e); if (f < 0) return close(); const l = f === chosen && marks.cases[cur].find(l => l.face === f); if (l?.at) { remember(); l.at = touched; changed(); sync(); return } choose(f) });
el.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons || view !== 'part' || busy || !P || P.tri.length > 2e6) return; const f = hit(e); if (f !== over) { over = f; el.classList.toggle('hit', f >= 0); paintFaces() } });
el.addEventListener('pointerleave', () => { if (over >= 0) { over = -1; paintFaces() } });
const kindOf = f => marks.cases[cur].some(l => l.face === f) ? 'load' : marks.support.has(f) ? 'support' : marks.keep.has(f) ? 'keep' : '';
function choose(f) { chosen = f; spotAt = touched; const p = $('pop'); card(); p.hidden = false; $('tip').hidden = true;
  paintFaces(); show() }
function close() { chosen = -1; $('pop').hidden = true; if (P && shown.part) { paintFaces(); show() } }
function card() {
  const k = kindOf(chosen), l = marks.cases[cur].find(l => l.face === chosen), F = P.list[chosen], b = (id, sign, text, more) => `<button type="button" data-kind="${id}" aria-pressed="${k === id}"><i class="sign ${sign}"></i><span>${text}<span class="long quiet"> ${more}</span></span></button>`;
  $('pop').innerHTML = `<header><span>${F.flat ? 'Flat' : 'Curved'} face, ${F.area > 1e6 ? num(F.area / 1e6) + ' m²' : num(F.area / 100) + ' cm²'}</span><button class="x" type="button" data-close aria-label="Close">×</button></header><div class="kinds">${b('support', 'hold', 'Hold', 'it can’t move')}${b('load', 'push', 'Load', 'push, pull or twist it')}${b('keep', 'full', 'Keep', 'stays solid')}</div>`;
  if (!l) return; const unit = { force: 'N', pressure: 'kPa', twist: 'N·m' }[l.kind], dial = (k, name, lo, hi, step, v, u) => `<div class="dial"><label for="p-${k}">${name}</label><output>${v}${u}</output><input type="range" id="p-${k}" data-k="${k}" data-unit="${u}" min="${lo}" max="${hi}" step="${step}" value="${v}"></div>`, most = P.size.length() / 4;
  $('pop').innerHTML += `<div id="force"><div class="seg" role="group" aria-label="Kind of load">${[['force', 'Force'], ['pressure', 'Pressure'], ['twist', 'Twist']].map(([k, t]) => `<button type="button" data-load="${k}" aria-pressed="${k === l.kind}">${t}</button>`).join('')}</div>`
    + (l.kind === 'force' ? `<select data-k="dir" aria-label="Direction">${DIRS.map((d, i) => `<option value="${i}"${i === l.dir ? ' selected' : ''}>${d[0]}</option>`).join('')}</select>` : `<p class="quiet">${l.kind === 'pressure' ? 'Square to the face. Below zero pulls.' : 'Around the middle of the face. Below zero turns back.'}</p>`)
    + (l.kind === 'force' && l.dir === 8 ? '<span></span><div class="xyz">' + ['x', 'y', 'z'].map((a, i) => `<span class="box"><input type="number" data-k="v${i}" value="${esc(l.v[i])}" aria-label="Force along ${a}, newtons"><em>${a}</em></span>`).join('') + '</div>' : `<span class="box"><input type="number" inputmode="decimal" data-k="force" value="${esc(l.force)}" aria-label="Size of the load in ${unit}" style="padding-right:52px"><em>${unit}</em></span>`)
    + (l.kind === 'force' && l.dir === 9 ? dial('tilt', 'Away from straight down', 0, 180, 1, l.tilt, '°') + dial('turn', 'Around', 0, 360, 5, l.turn, '°') : '')
    + `<div class="seg" role="group" aria-label="Loaded area"><button type="button" data-area="all" aria-pressed="${!l.at}">Whole face</button><button type="button" data-area="patch" aria-pressed="${!!l.at}">A patch</button></div>` + (l.at ? dial('r', 'Patch size', 2, 100, 1, Math.round(l.r / most * 100), ' %') + '<p class="quiet">Click the face to move the patch.</p>' : '') + '</div>' }
let spotAt = null;
$('pop').addEventListener('click', e => { const d = e.target.dataset, l = marks.cases[cur].find(l => l.face === chosen); if (!l || (!d.load && !d.area)) return; remember();
  if (d.load && d.load !== l.kind) { l.force = { force: 100, pressure: 5, twist: 10 }[d.load]; l.kind = d.load } if (d.area === 'all') l.at = null; else if (d.area && !l.at) { const F = P.list[chosen]; l.at = [...(spotAt || (F.at || F.centre).toArray())]; l.r = Math.min(P.size.length() / 4, Math.sqrt(F.area) * .22) }
  changed(); sync(); card(); $('pop').querySelector(d.load ? `[data-load=${d.load}]` : `[data-area=${d.area}]`).focus({ preventScroll: true }) });
$('pop').addEventListener('click', e => { if (e.target.closest('[data-close]')) return close(); const k = e.target.closest('[data-kind]')?.dataset.kind; if (!k) return; const same = kindOf(chosen) === k, f = chosen; remember();
  marks.support.delete(f); marks.keep.delete(f); if (k === 'support') marks.cases.forEach(c => { const i = c.findIndex(l => l.face === f); if (i >= 0) c.splice(i, 1) }); const c = marks.cases[cur], i = c.findIndex(l => l.face === f); if (i >= 0) c.splice(i, 1);
  if (!same) { if (k === 'load') { const last = c[c.length - 1]; c.push(load(f, last?.kind === 'force' ? { dir: last.dir, force: last.force, v: [...last.v], tilt: last.tilt, turn: last.turn } : {})) } else marks[k].add(f) }
  changed(); sync(); card(); $('pop').querySelector(`[data-kind=${k}]`).focus({ preventScroll: true }) });
$('pop').addEventListener('change', () => remember.armed = true);
$('pop').addEventListener('input', e => { const l = marks.cases[cur].find(l => l.face === chosen), k = e.target.dataset.k; if (!l) return; if (remember.armed !== false) { remember(); remember.armed = false }
  if (k === 'dir') { if (+e.target.value === 8 || l.dir === 8) { const v = force(l); l.force = +Math.hypot(...v).toFixed(3); l.v = v.map(x => +x.toFixed(3)) } l.dir = +e.target.value; card(); $('pop').querySelector('select').focus() } else if (k === 'force') l.force = e.target.value; else if (k === 'tilt' || k === 'turn' || k === 'r') { l[k] = k === 'r' ? +e.target.value / 100 * P.size.length() / 4 : +e.target.value; e.target.previousElementSibling.textContent = e.target.value + e.target.dataset.unit } else l.v[+k[1]] = e.target.value; changed(); sync() });
const copy = () => ({ support: [...marks.support], keep: [...marks.keep], cases: marks.cases.map(c => c.map(l => ({ ...l, v: [...l.v], at: l.at && [...l.at] }))), cur });
function remember() { past.push(copy()); if (past.length > 60) past.shift() }
function undo() { const p = past.pop(); if (!p || busy) return; marks = { support: new Set(p.support), keep: new Set(p.keep), cases: p.cases }; cur = p.cur; remember.armed = true; close(); changed(); sync() }
$('undo').onclick = undo;
addEventListener('keydown', e => { if (e.key === 'Escape') close(); if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !/INPUT/.test(document.activeElement?.tagName)) { e.preventDefault(); undo() } });
el.addEventListener('keydown', e => { const k = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.1], ArrowDown: [0, .1], '+': [0, 0, .88], '=': [0, 0, .88], '-': [0, 0, 1.14] }[e.key]; if (!k) return; e.preventDefault();
  const s = new THREE.Spherical().setFromVector3(swap(cam.position.clone().sub(O.target))); s.theta += k[0]; s.phi = Math.min(3, Math.max(.1, s.phi + k[1])); s.radius *= k[2] || 1; cam.position.copy(O.target).add(back(V().setFromSpherical(s))); O.update(); draw() });

/* ---------- panel ---------- */
const press = (box, f) => box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', f(b)));
function tab(t) { for (const k of ['setup', 'result']) { $(k).hidden = k !== t; $('t-' + k).setAttribute('aria-selected', k === t) } $('scroll').scrollTop = 0; feet() }
$('t-setup').onclick = () => { tab('setup'); if (!busy) setView('part') }; $('t-result').onclick = () => { tab('result'); if (view === 'part') setView(result?.only ? 'stress' : 'shape') };
// The foot of the panel always holds the next thing to do.
function feet() { const done = result && !busy && !$('result').hidden && !dirty; $('busy').hidden = !busy; $('ask').hidden = busy || done; $('out').hidden = !done }
function sync() {
  const c = marks.cases[cur], many = marks.cases.length > 1, n = (k, t) => `${k} ${k === 1 ? 'face' : 'faces'} ${t}`, row = (sign, text, key, label) => `<div><i class="sign ${sign}"></i>${label ? `<button class="name" type="button" data-face="${label}">${text}</button>` : `<span class="name" style="line-height:42px">${text}</span>`}<button class="x" type="button" data-clear="${key}" aria-label="Clear">×</button></div>`;
  $('list').innerHTML = (marks.support.size ? row('hold', n(marks.support.size, 'held'), 'support') : '<p class="quiet">Nothing is held yet. Click a face and choose Hold.</p>')
    + (c.length ? c.map((l, i) => { return row('push', `${amount(l)} ${manner(l)}`, i, String(l.face)) }).join('') : `<p class="quiet">${many ? `Case ${cur + 1} has no load yet.` : 'No load yet.'} Click a face and choose Load.</p>`)
    + (marks.keep.size ? row('full', n(marks.keep.size, 'kept solid'), 'keep') : '');
  $('cases').innerHTML = (many ? `<div class="seg">${marks.cases.map((_, i) => `<button type="button" data-case="${i}" aria-pressed="${i === cur}">Case ${i + 1}</button>`).join('')}</div>` : '') + (marks.cases.length < 6 ? '<button class="link" type="button" data-case="new">Add a load case</button>' : '') + (many ? '<button class="link" type="button" data-case="del">Remove</button>' : '');
  $('undo').disabled = !past.length; $('sharesay').textContent = $('share').value + ' %'; press($('detail'), b => +b.dataset.d === detail); planes(); paintFaces(); paintArrows(); plan();
}
$('list').onclick = e => { const b = e.target.closest('button'); if (!b || busy) return; if (b.dataset.face) { tab('setup'); setView('part'); return choose(+b.dataset.face) } remember(); const k = b.dataset.clear; if (k === 'support' || k === 'keep') marks[k].clear(); else marks.cases[cur].splice(+k, 1); close(); changed(); sync() };
$('cases').onclick = e => { const k = e.target.dataset.case; if (k === undefined || busy) return; close(); if (k === 'new') { remember(); marks.cases.push([]); cur = marks.cases.length - 1; changed(); setView('part') } else if (k === 'del') { remember(); marks.cases.splice(cur, 1); cur = Math.max(0, cur - 1); changed() } else cur = +k; sync() };
$('material').innerHTML = MATS.map((m, i) => `<option value="${i}">${m[0]}</option>`).join('') + '<option value="own">Your own material</option>';
const material = () => { const i = $('material').value; return i === 'own' ? ['Your material', +$('mE').value, +$('mnu').value, +$('my').value, +$('md').value] : MATS[i] };
$('material').onchange = () => { const own = $('material').value === 'own'; if (own && !$('mE').value) [['mE', 3500], ['mnu', .36], ['my', 50], ['md', 1.24]].forEach(([k, v]) => $(k).value = v); $('custom').hidden = !own; changed(); props(); show() };
function props() { const m = material(); $('props').hidden = $('material').value === 'own'; $('props').textContent = `${num(m[1], 4)} MPa stiff, yields at ${m[3]} MPa. Typical values.`; plan() }
for (const i of ['mE', 'mnu', 'my', 'md', 'h', 'r', 'depth']) $(i).addEventListener('input', () => { if ('hrdepth'.includes(i)) { detail = 0; press($('detail'), () => false) } changed(); plan() });
$('mirror').onclick = e => { const d = [...$('mirror').children].indexOf(e.target); if (d < 0 || busy) return; want[d] = want[d] ? 0 : 1; changed(); planes(); draw() };
$('weight').onchange = () => changed();
$('share').addEventListener('input', () => { ownShare = true; $('sharesay').textContent = $('share').value + ' %'; changed(); plan() });
$('detail').onclick = e => { const d = +e.target.dataset.d; if (!d || busy) return; detail = d; recommend(); changed(); sync() };
// A voxel near the wanted number that also divides the part's own sizes well.
function recommend() { const e = EXAMPLES[ex], want = (matchMedia('(pointer: coarse)').matches ? 26000 : 40000) * (e?.voxels || 1) * (detail || 1), h0 = Math.cbrt(P.volume / want); let h = h0, best = 1e9;
  for (let k = .9; k < 1.12; k += .005) { const t = +(h0 * k).toPrecision(3), miss = P.size.toArray().reduce((s, d) => s + Math.abs(d / t - Math.round(d / t)) * t / d, 0) + Math.abs(k - 1) * .05; if (miss < best) { best = miss; h = t } }
  $('h').value = h; $('r').value = +(h * (e?.radius || 2)).toPrecision(3); $('depth').value = +(h * (detail && detail < 1 ? 1.2 : 2)).toPrecision(3) }
const time = s => s < 50 ? `${Math.max(5, Math.round(s / 5) * 5)} seconds` : s < 90 ? 'a minute' : `${Math.round(s / 60)} minutes`;
function problem() {
  const m = material(), h = +$('h').value, r = +$('r').value;
  if (!marks.support.size) return 'Mark at least one face as held.';
  if (marks.cases.some(c => !c.length)) return 'Every load case needs a loaded face.';
  if (marks.cases.some(c => !c.some(l => sizeOf(l) > 0))) return 'Every load case needs a load above zero.';
  if (!(m[1] > 0 && m[2] >= 0 && m[2] <= .45 && m[3] > 0 && m[4] > 0)) return 'Check the values of your material. Poisson’s ratio goes from 0 to 0.45.';
  if (!(h > 0) || !(r > 0) || !(+$('depth').value >= 0)) return 'Voxel size and filter radius must be more than zero.';
  if (P.volume / h ** 3 > 1.2e6) return 'That is more than a million voxels. Use a larger voxel.';
  return '' }
function plan() { if (!P) return; const bad = problem(), n = P.volume / (+$('h').value) ** 3, c = marks.cases.length; $('go').disabled = $('only').disabled = !!bad || busy || !W;
  $('plan').textContent = bad || `About ${time(rate * n * (200 + 900 * c) / 1000)}, ${Math.max(1, Math.round(n / 1000))},000 voxels` }
function changed() { if (result && !dirty) { dirty = true; $('old').hidden = false } feet() }

/* ---------- opening files ---------- */
$('examples').innerHTML = EXAMPLES.map((e, i) => `<button type="button" data-e="${i}"><img src="${e.file}.webp${VER}" alt="" width="200" height="200">${e.name}</button>`).join('');
let own = null;
function example(i) { if (busy) cancel(); ex = i; want = [1, 1, 0]; waiting = null; $('wanted').hidden = true; $('bad').hidden = true; press($('examples'), b => +b.dataset.e === i); $('unitrow').hidden = true; $('filename').textContent = 'Open your own: STL, OBJ, 3MF, STEP'; const e = EXAMPLES[i]; e.now ??= Object.fromEntries(e.set.map(s => [s[0], s.length > 4 ? s[5] : s[3]])); dials(); shape(); ownShare = false; e.keep = e.share }
// The sliders of an example. The part follows them, and so do its holds and loads.
function dials() { const e = EXAMPLES[ex]; $('shape').hidden = !e; if (!e) return; $('shape').innerHTML = `<h2>${e.name} <button class="link" type="button" data-reset>Reset</button></h2>` + e.set.map(([k, name, lo, hi, step, , unit]) => typeof lo === 'object' ? `<div class="row wide"><label for="d-${k}">${name}</label><select id="d-${k}" data-p="${k}">${Object.entries(lo).map(([v, t]) => `<option value="${v}"${v === e.now[k] ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`
  : `<div class="dial"><label for="d-${k}">${name}</label><output for="d-${k}">${e.now[k]} ${unit}</output><input type="range" id="d-${k}" data-p="${k}" data-unit="${unit}" min="${lo}" max="${hi}" step="${step}" value="${e.now[k]}"></div>`).join('') }
// The solid zones take a part of the material, in per cent. When they grow with a slider, the share kept grows along, until the share is set by hand.
let ownShare = false;
function solidShare() { const all = new Set([...marks.support, ...marks.keep, ...marks.cases.flat().filter(l => !l.at).map(l => l.face)]); let a = 0; for (const f of all) a += P.list[f].area; return a * +$('depth').value / P.volume * 100 }
function shape(old) { const e = EXAMPLES[ex], { tri, face } = e.make(e.now); setPart(tri, e.file, face, e, old) }
$('shape').addEventListener('input', e => { const k = e.target.dataset.p; if (!k) return; if (busy) cancel(); const E = EXAMPLES[ex]; E.now[k] = e.target.type === 'range' ? +e.target.value : e.target.value; if (e.target.type === 'range') e.target.previousElementSibling.textContent = `${E.now[k]} ${e.target.dataset.unit}`; const at = $('scroll').scrollTop, before = solidShare(); shape({ P, marks, cur }); if (!ownShare) { $('share').value = EXAMPLES[ex].keep += solidShare() - before; $('share').dispatchEvent(new Event('input')); ownShare = false } $('scroll').scrollTop = at });
$('shape').addEventListener('click', e => { if (!('reset' in e.target.dataset)) return; EXAMPLES[ex].now = null; example(ex) });
$('examples').onclick = e => { const b = e.target.closest('button'); if (b) example(+b.dataset.e) };
const openOwn = () => { const s = +$('unit').value; setPart(own.tri.map(v => v * s), own.name, own.face) };
$('unit').onchange = () => { if (busy) cancel(); openOwn() };
const soup = o => { const out = []; o.updateMatrixWorld(true); o.traverse(m => { if (!m.isMesh) return; const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld); out.push(g.attributes.position.array) }); const r = new Float32Array(out.reduce((s, a) => s + a.length, 0)); let n = 0; out.forEach(a => { r.set(a, n); n += a.length }); return r };
async function step(buf) {
  if (!window.occtimportjs) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = CDN + 'occt-import-js@0.0.23/dist/occt-import-js.js'; s.onload = ok; s.onerror = () => no(Error('The STEP reader could not be loaded. Check your connection, or save the part as STL.')); document.head.append(s) });
  const reader = await window.occtimportjs({ locateFile: f => CDN + 'occt-import-js@0.0.23/dist/' + f }), r = reader.ReadStepFile(new Uint8Array(buf), { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: .001, angularDeflection: .3 });
  if (!r.success || !r.meshes.length) throw Error('This STEP file could not be read.');
  const tri = [], face = []; let base = 0;
  for (const m of r.meshes) { const p = m.attributes.position.array, x = m.index.array; for (const i of x) tri.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); const f = new Int32Array(x.length / 3).fill(base); m.brep_faces.forEach((b, k) => f.fill(base + k, b.first, b.last + 1)); base += m.brep_faces.length || 1; for (const v of f) face.push(v) }
  return { tri: new Float32Array(tri), face };
}
async function open(file) {
  if (busy) cancel(); $('bad').hidden = true; $('wait').textContent = 'opening…'; $('wait').hidden = false;
  try {
    const ext = file.name.split('.').pop().toLowerCase(), buf = await file.arrayBuffer(); let r;
    if (ext === 'stl') { const { STLLoader } = await import('jsm/loaders/STLLoader.js'), g = new STLLoader().parse(buf); r = { tri: g.attributes.position.array } }
    else if (ext === 'obj') { const { OBJLoader } = await import('jsm/loaders/OBJLoader.js'); r = { tri: soup(new OBJLoader().parse(new TextDecoder().decode(buf))) } }
    else if (ext === '3mf') { const { ThreeMFLoader } = await import('jsm/loaders/3MFLoader.js'); r = { tri: soup(new ThreeMFLoader().parse(buf)) } }
    else if (ext === 'step' || ext === 'stp') r = await step(buf);
    else throw Error('Open an STL, OBJ, 3MF or STEP file.');
    if (!r.tri.length) throw Error('There is no solid shape in this file.');
    if (r.tri.length > 1.35e7) throw Error('This part has more than 1.5 million triangles. Save it with fewer.');
    own = { ...r, name: file.name.replace(/\.[^.]+$/, ''), file: file.name }; want = [0, 0, 0];
    $('unit').value = '1'; ex = -1; dials(); press($('examples'), () => false); $('filename').textContent = file.name; $('unitrow').hidden = false; tab('setup'); if (waiting) $('unit').value = waiting.u; openOwn(); if (waiting) fitWaiting();
  } catch (e) { fail(e.constructor === Error && /\.$/.test(e.message) ? e.message : 'This file could not be read. Check that it is a whole STL, OBJ, 3MF or STEP file.') }
  $('wait').hidden = true;
}
$('file').onchange = e => { const f = e.target.files[0]; if (f) open(f); e.target.value = '' };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('over') }); addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over') });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) open(f) });
const fail = t => { $('bad').textContent = t; $('bad').hidden = false };

/* ---------- running ---------- */
let W = null, ready = null;
function hire() { // a new worker; it says hello once the solver is in
  const w = new Worker('worker.js' + VER); ready = new Promise((ok, no) => { w.onmessage = e => { if (e.data.type === 'ready') { rate = e.data.rate; W = w; w.onmessage = hear; ok(); plan() } else no(Error(e.data.text)) }; w.onerror = () => no(Error('The solver could not start in this browser.')) });
  ready.catch(e => fail(e.message)); w.postMessage({ type: 'init', url: new URL('solver.wasm' + VER, document.baseURI).href }); w.quit = () => w.terminate() }
function start(optimise) {
  if (problem() || busy || !W) return; close(); clearResult(); busy = true; $('bad').hidden = true; const m = material();
  const cases = marks.cases.map(c => c.filter(l => sizeOf(l) > 0).map(l => ({ face: l.face, kind: l.kind, force: force(l), size: +l.force, axis: l.kind === 'twist' ? axisOf(P.list[l.face]).toArray() : null, at: l.at, r: l.r })));
  result = { optimise, mirror: optimise ? mirror() : [0, 0, 0], weight: $('weight').checked, material: m, share: +$('share').value / 100, name: P.name, meshes: {} }; dirty = false; $('old').hidden = true;
  W.postMessage({ type: 'run', tri: P.tri, face: P.face, h: +$('h').value, nu: m[2], E: m[1], supports: [...marks.support], keep: [...marks.keep], depth: +$('depth').value, weight: $('weight').checked ? m[4] * 9.81e-6 : 0, share: result.share, radius: +$('r').value, cases, optimise, mirror: result.mirror });
  $('stop').hidden = !optimise; $('bar').firstChild.style.width = '3%'; $('now').textContent = 'Analysing the full part'; plan(); feet(); show();
}
function rest() { busy = false; plan(); feet() }
function cancel() { W?.quit(); W = null; busy = false; clearResult(); rest(); hire(); setView('part') }
$('go').onclick = () => start(true); $('only').onclick = () => start(false); $('stop').onclick = () => { W.postMessage({ type: 'stop' }); $('now').textContent = 'Finishing this shape' }; $('quit').onclick = cancel;
function clearResult() { result = null; dirty = false; for (const k of ['live', 'before', 'after']) { drop(shown[k]); shown[k] = null } $('t-result').disabled = true; tab('setup'); view = 'part'; views() }
function hear({ data: m }) {
  if (m.type === 'fail') { clearResult(); rest(); setView('part'); fail(m.text); return }
  if (m.type === 'step') { drop(shown.live); shown.live = solidMesh(m.mesh); world.add(shown.live); if (m.it === 1) setView('shape'); show(); $('bar').firstChild.style.width = (m.rim ? 88 + m.rim : 88 * (1 - Math.exp(-m.it / 22))) + '%'; $('now').textContent = m.rim ? `Step ${m.it}: cleaning the edges` : `Step ${m.it}: moving material to where it carries load`; return }
  if (m.type === 'done') { Object.assign(result, m); if (!m.only) ask('after'); ask('before'); return }
  if (m.type === 'mesh') { if (!result) return; result.meshes[m.which] = m; drop(shown[m.which]); shown[m.which] = solidMesh(m); world.add(shown[m.which]); if (m.which === 'after') { drop(shown.live); shown.live = null } $('save').querySelectorAll('button').forEach(b => b.disabled = false);
    if (busy && m.which === 'before') { rest(); side = result.only ? 'before' : 'after'; $('t-result').disabled = false; report(); tab('result'); setView(result.only ? 'stress' : 'shape') } else { report(); show() } } }
const ask = which => W.postMessage({ type: 'finish', which, organic: !!organic });
function solidMesh(m) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setIndex(new THREE.BufferAttribute(m.index, 1)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(m.pos.length).fill(1), 3)); g.computeVertexNormals(); if (m.which) split(g);
  const o = new THREE.Mesh(g, SHAPE); o.castShadow = o.receiveShadow = true; o.ao = m.ao; if (g.creases) o.add(new THREE.LineSegments(g.creases, CREASE)); plainColour(o); return o }
// Every corner gets its own normal from the triangles that turn less than 40 degrees, so edges stay crisp and round members stay smooth.
function split(g) { const p = g.attributes.position.array, x = g.index.array, n = x.length / 3, F = new Float32Array(x.length), at = new Uint32Array(p.length / 3 + 1), of = new Uint32Array(x.length), P2 = new Float32Array(x.length * 3), N = new Float32Array(x.length * 3);
  for (let t = 0; t < n; t++) { const a = x[t * 3] * 3, b = x[t * 3 + 1] * 3, c = x[t * 3 + 2] * 3, u = p[b] - p[a], v = p[b + 1] - p[a + 1], w = p[b + 2] - p[a + 2], r = p[c] - p[a], s = p[c + 1] - p[a + 1], q = p[c + 2] - p[a + 2]; F[t * 3] = v * q - w * s; F[t * 3 + 1] = w * r - u * q; F[t * 3 + 2] = u * s - v * r }
  const L = new Float32Array(n); for (let t = 0; t < n; t++) L[t] = Math.hypot(F[t * 3], F[t * 3 + 1], F[t * 3 + 2]) || 1;
  for (const v of x) at[v + 1]++; for (let i = 1; i < at.length; i++) at[i] += at[i - 1]; const fill = at.slice(); for (let c = 0; c < x.length; c++) of[fill[x[c]]++] = c / 3 | 0;
  // slivers along an edge point anywhere: they take the direction of the larger neighbour that is closest to theirs
  let mean = 0; for (const l of L) mean += l / n; const G = F.slice();
  for (let t = 0; t < n; t++) { if (L[t] > .45 * mean) continue; let best = -2, to = -1; for (let e = 0; e < 3; e++) for (let k = at[x[t * 3 + e]]; k < at[x[t * 3 + e] + 1]; k++) { const s = of[k]; if (L[s] <= .45 * mean) continue; const d = (G[t * 3] * G[s * 3] + G[t * 3 + 1] * G[s * 3 + 1] + G[t * 3 + 2] * G[s * 3 + 2]) / L[t] / L[s]; if (d > best) { best = d; to = s } }
    if (to >= 0) for (let d = 0; d < 3; d++) F[t * 3 + d] = G[to * 3 + d] / L[to] * L[t] }
  const turn = []; for (let t = 0; t < n; t++) for (let e = 0; e < 3; e++) { const a = x[t * 3 + e], b = x[t * 3 + (e + 1) % 3]; if (a > b) continue;
    for (let k = at[a]; k < at[a + 1]; k++) { const s = of[k]; if (s === t || (x[s * 3] !== b && x[s * 3 + 1] !== b && x[s * 3 + 2] !== b)) continue; if (F[t * 3] * F[s * 3] + F[t * 3 + 1] * F[s * 3 + 1] + F[t * 3 + 2] * F[s * 3 + 2] < .7 * L[t] * L[s]) turn.push(p[a * 3], p[a * 3 + 1], p[a * 3 + 2], p[b * 3], p[b * 3 + 1], p[b * 3 + 2]); break } }
  g.creases = new THREE.BufferGeometry(); g.creases.setAttribute('position', new THREE.BufferAttribute(new Float32Array(turn), 3));
  for (let c = 0; c < x.length; c++) { const t = c / 3 | 0, v = x[c]; let a = 0, b = 0, d = 0; for (let k = at[v]; k < at[v + 1]; k++) { const s = of[k]; if (F[t * 3] * F[s * 3] + F[t * 3 + 1] * F[s * 3 + 1] + F[t * 3 + 2] * F[s * 3 + 2] > .766 * L[t] * L[s]) { a += F[s * 3]; b += F[s * 3 + 1]; d += F[s * 3 + 2] } }
    const l = Math.hypot(a, b, d) || 1; N[c * 3] = a / l; N[c * 3 + 1] = b / l; N[c * 3 + 2] = d / l; for (let k = 0; k < 3; k++) P2[c * 3 + k] = p[v * 3 + k] }
  g.from = x; g.setIndex(null); g.setAttribute('position', new THREE.BufferAttribute(P2, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(P2.length).fill(1), 3)) }
function plainColour(o) { const c = finishOf(), a = o.geometry.attributes.color, n = a.count; for (let i = 0; i < n; i++) { const s = o.ao ? o.ao[o.geometry.from ? o.geometry.from[i] : i] : 1; a.setXYZ(i, c[0] * s, c[1] * s, c[2] * s) } a.needsUpdate = true; o.material = SHAPE }
$('finish').onclick = e => { const b = e.target.closest('button'); if (!b || busy || !result || result.only) return; organic = +b.dataset.f; $('save').querySelectorAll('button').forEach(b => b.disabled = true); press($('finish'), b => +b.dataset.f === organic); ask('after') };

/* ---------- views ---------- */
const VIEWS = [['part', 'Full part'], ['shape', 'Shape'], ['stress', 'Stress'], ['movement', 'Movement']];
function views() { const ready = result && !busy && result.meshes.before; $('views').hidden = !ready; if (ready) $('views').innerHTML = VIEWS.filter(([v]) => v !== 'shape' || !result.only).map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${v === view}">${t}</button>`).join('');
  const field = ready && (view === 'stress' || view === 'movement'), c = result?.before?.length || 1; $('sub').hidden = !field || (result.only && c < 2);
  if (field) $('sub').innerHTML = (result.only ? '' : '<div class="seg">' + ['before', 'after'].map(s => `<button type="button" data-s="${s}" aria-pressed="${s === side}">${s === 'before' ? 'Before' : 'After'}</button>`).join('') + '</div>') + (c > 1 ? '<div class="seg">' + result.before.map((_, i) => `<button type="button" data-c="${i}" aria-pressed="${i === shownCase()}">Case ${i + 1}</button>`).join('') + '</div>' : '') }
let seenCase = 0; const shownCase = () => Math.min(seenCase, (result?.before?.length || 1) - 1);
$('views').onclick = e => { const v = e.target.dataset.v; if (v) setView(v) };
$('sub').onclick = e => { const d = e.target.dataset; if (d.s) side = d.s; if (d.c) seenCase = +d.c; show() };
function setView(v) { if (v !== 'part' && chosen >= 0) close(); view = v; show() }
const RAMP = [[1, 1, 1], rgb(HOLD), rgb(PUSH)];
function colour(mesh, vals, top) { const a = mesh.geometry.attributes.color.array, from = mesh.geometry.from; for (let i = 0; i < a.length / 3; i++) { const t = Math.min(1, vals[from ? from[i] : i] / top), k = t < .45 ? 0 : 1, f = k ? (t - .45) / .55 : t / .45; for (let c = 0; c < 3; c++) a[i * 3 + c] = RAMP[k][c] * (1 - f) + RAMP[k + 1][c] * f } mesh.geometry.attributes.color.needsUpdate = true; mesh.material = MAP }
function show() {
  views(); if (!P || !shown.part) return; const field = result && !busy && (view === 'stress' || view === 'movement'), which = field ? (result.only ? 'before' : side) : 'after';
  shown.part.visible = view === 'part'; shown.edges.material = view === 'part' ? LINE : GHOST; if (shown.arrows) shown.arrows.visible = view === 'part' || view === 'shape'; if (shown.planes) shown.planes.visible = view === 'part' || view === 'shape';
  for (const k of ['before', 'after', 'live']) if (shown[k]) shown[k].visible = k === 'live' ? view === 'shape' && !shown.after : view !== 'part' && k === which;
  if (view === 'shape') { const o = shown.after || shown.live; if (o) plainColour(o) }
  $('scale').hidden = !field; $('tip').hidden = view !== 'part' || busy || chosen >= 0 || !!result;
  if (field) { const at = shownCase() * 2 + (view === 'stress' ? 0 : 1), both = ['before', 'after'].map(k => result.meshes[k]?.values[at]).filter(Boolean);
    // one scale for both shapes; the highest 1 % of the stress sits at corners and would wash out the rest
    const top = Math.max(...both.map(v => { const s = Float32Array.from(v).sort(); return s[Math.floor((s.length - 1) * (view === 'stress' ? .99 : 1))] })) || 1; colour(shown[which], result.meshes[which].values[at], top);
    $('what').textContent = view === 'stress' ? 'Von Mises stress' : 'Movement'; $('top').textContent = num(top) + (view === 'stress' ? ' MPa or more' : ' mm') }
  R.shadowMap.needsUpdate = true; draw();
}

/* ---------- result ---------- */
function report() {
  const r = result, m = r.material, B = r.before, A = r.after, mass = v => { const g = v / 1000 * m[4]; return g >= 1e6 ? num(g / 1e6) + ' t' : g >= 1000 ? num(g / 1000) + ' kg' : num(g) + ' g' };
  $('finishbox').hidden = !!r.only; press($('finish'), b => +b.dataset.f === organic);
  if (!r.only && r.meshes.after) { const s = B.map((b, i) => b.work / A[i].work), pc = v => Math.round(v * 100), lo = pc(Math.min(...s)), hi = pc(Math.max(...s));
    $('sum').innerHTML = `<div><b>${Math.round(100 - r.meshes.after.volume / P.volume * 100)} %</b><span>lighter: ${mass(r.meshes.after.volume)}, from ${mass(P.volume)}</span></div><div><b>${lo === hi ? lo : lo + '–' + hi} %</b><span>of the stiffness of the full part</span></div>`; if (r.weight) $('sum').lastChild.innerHTML = `<b>${num(Math.max(...A.map(a => a.move)), 2)}</b><span>mm of movement, its own weight included</span>` }
  else $('sum').innerHTML = `<div><b>${mass(P.volume)}</b><span>full part</span></div>`;
  const rows = B.map((b, i) => { const a = A?.[i], line = (t, f) => `<tr><td>${t}</td><td>${f(b)}</td>${a ? `<td>${f(a)}</td>` : ''}</tr>`;
    return (B.length > 1 ? `<tr><th colspan="3">Load case ${i + 1}</th></tr>` : '') + line('Most movement', x => num(x.move) + ' mm') + line('Highest stress', x => num(x.stress) + ' MPa') + line('Safety factor', x => { const s = m[3] / x.stress; return s > 100 ? 'over 100' : num(s, 2) }) }).join('');
  $('table').innerHTML = `<tr><th>${esc(m[0])}</th><th>before</th>${A ? '<th>after</th>' : ''}</tr>${rows}`;
  $('notes').textContent = r.only ? `${r.elements.toLocaleString('en-US')} voxels` : `${r.iterations} steps, ${r.elements.toLocaleString('en-US')} voxels, ${Math.round(r.seconds)} seconds${r.mirror.some(Boolean) ? `, mirrored ${AXES.filter((_, d) => r.mirror[d]).join(', ')}` : ''}`;
  $('weak').hidden = !(r.after && B.reduce((s, b, i) => s + b.work / A[i].work, 0) / B.length < .6 * r.curve.at(-1));
  $('idle').hidden = !r.idle; $('idle').textContent = r.idle > 1 ? `${r.idle} held faces carry nothing for these loads, so the material around them was left out.` : 'One held face carries nothing for these loads, so the material around it was left out.';
  $('apart').hidden = !(r.pieces > 1); $('apart').textContent = `This shape is in ${r.pieces} separate pieces. Keep more material, or hold or load faces that are closer together.`;
  $('saved').textContent = r.pieces > 1 ? 'In millimetres, in separate pieces' : r.only || $('weak').hidden ? 'In millimetres, one closed solid' : 'In millimetres, with broken members';
}

/* ---------- files out ---------- */
function stl({ pos: p, index: x }) { const n = x.length / 3, d = new DataView(new ArrayBuffer(84 + n * 50)); d.setUint32(80, n, true);
  for (let t = 0, o = 84; t < n; t++, o += 50) { const c = [0, 1, 2].map(k => V().fromArray(p, x[t * 3 + k] * 3)), m = c[1].clone().sub(c[0]).cross(c[2].clone().sub(c[0])).normalize(); [m, ...c].forEach((v, i) => { d.setFloat32(o + i * 12, v.x, true); d.setFloat32(o + i * 12 + 4, v.y, true); d.setFloat32(o + i * 12 + 8, v.z, true) }) }
  return d.buffer }
const list = (p, f) => { const o = []; for (let i = 0; i < p.length; i += 3) o.push(f(p[i], p[i + 1], p[i + 2])); return o.join('') }, r4 = v => +v.toFixed(4);
const obj = ({ pos, index }) => list(pos, (x, y, z) => `v ${r4(x)} ${r4(y)} ${r4(z)}\n`) + list(index, (a, b, c) => `f ${a + 1} ${b + 1} ${c + 1}\n`);
async function mf({ pos, index }) { const { zipSync, strToU8 } = await import('jsm/libs/fflate.module.js'), X = '<?xml version="1.0" encoding="UTF-8"?>\n';
  return zipSync({ '[Content_Types].xml': strToU8(X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
    '_rels/.rels': strToU8(X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model': strToU8(X + `<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices>${list(pos, (x, y, z) => `<vertex x="${r4(x)}" y="${r4(y)}" z="${r4(z)}"/>`)}</vertices><triangles>${list(index, (a, b, c) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`)}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`) }, { level: 6 }) }
$('save').onclick = async e => { const k = e.target.dataset.k, m = result?.meshes[result.only ? 'before' : 'after']; if (!k || !m) return; const data = k === 'stl' ? stl(m) : k === 'obj' ? obj(m) : await mf(m), name = `${result.name}-topo.${k}`, blob = new Blob([data], { type: { stl: 'model/stl', obj: 'model/obj', '3mf': 'model/3mf' }[k] });
  if (window.saveFile) { $('saved').textContent = await window.saveFile(name, blob); return }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); $('saved').textContent = `${name}, in millimetres, ${(blob.size / 1e6).toFixed(1)} MB` };

/* ---------- a link that opens the same set up ---------- */
// Everything sits after the # of the address, which browsers never send to a server. Only letters, digits and hyphens are used.
const HOME = location.origin + location.pathname, r5 = v => +(+v).toPrecision(5);
const pack = o => 's-' + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/=+$/, '').replace(/[+/]/g, c => c === '+' ? '-0' : '-1');
const unpack = t => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.slice(2).replace(/-([01])/g, (_, c) => c === '0' ? '+' : '/')), c => c.charCodeAt(0))));
function setup() { const e = EXAMPLES[ex], key = f => e ? P.list[f].name : f, m = $('material').value, n = i => +$(i).value;
  return { v: 1, ...(e ? { e: e.file, p: e.now } : { f: own.file, u: $('unit').value, z: P.size.toArray().map(r5), n: P.list.length }), s: [...marks.support].map(key), k: [...marks.keep].map(key),
    c: marks.cases.map(c => c.map(l => [key(l.face), l.kind, +l.force || 0, l.dir, l.v.map(x => +x || 0), l.tilt, l.turn, l.at && l.at.map(r5), r5(l.r)])), i: cur, q: n('share'), m: m === 'own' ? ['mE', 'mnu', 'my', 'md'].map(n) : MATS[m][0], h: n('h'), r: n('r'), d: n('depth'), t: detail, o: organic, w: $('weight').checked ? 1 : 0, y: want } }
const fin = (v, d = 0) => typeof v === 'number' && isFinite(v) ? v : d, arr = v => Array.isArray(v) ? v : [];
// A link can come from anyone: every value is checked, and what doesn't fit is left out.
function apply(s) { const e = EXAMPLES[ex], find = k => e ? P.list.find(F => F.name === k)?.id : Number.isInteger(k) && P.list[k] ? k : undefined, all = l => arr(l).map(find).filter(f => f !== undefined);
  marks.support = new Set(all(s.s)); marks.keep = new Set(all(s.k));
  marks.cases = arr(s.c).slice(0, 6).map(c => arr(c).flatMap(l => { l = arr(l); const face = find(l[0]); return face === undefined || !['force', 'pressure', 'twist'].includes(l[1]) ? [] : [load(face, { kind: l[1], force: fin(l[2]), dir: DIRS[l[3]] ? l[3] : 0, v: [0, 1, 2].map(d => fin(arr(l[4])[d])), tilt: fin(l[5], 30), turn: fin(l[6]), at: arr(l[7]).length === 3 ? l[7].map(v => fin(v)) : null, r: fin(l[8]) })] }));
  if (!marks.cases.length) marks.cases = [[]]; cur = Math.min(marks.cases.length - 1, Math.max(0, Math.floor(fin(s.i))));
  const i = MATS.findIndex(m => m[0] === s.m); if (Array.isArray(s.m)) ['mE', 'mnu', 'my', 'md'].forEach((k, n) => $(k).value = fin(s.m[n])); $('material').value = Array.isArray(s.m) ? 'own' : Math.max(0, i); $('custom').hidden = !Array.isArray(s.m);
  $('share').value = fin(s.q, 30); ownShare = true; detail = [.4, 1, 2.6].includes(s.t) ? s.t : 0; if (fin(s.h) > 0) $('h').value = s.h; if (fin(s.r) > 0) $('r').value = s.r; if (fin(s.d, -1) >= 0) $('depth').value = s.d;
  organic = s.o ? 1 : 0; $('weight').checked = !!s.w; want = [0, 1, 2].map(d => arr(s.y)[d] ? 1 : 0); props(); sync() }
let waiting = null;
function openLink() { if (!/^#s-/.test(location.hash)) return false; let s; try { s = unpack(location.hash.slice(1)); if (s?.v !== 1) throw 0 } catch (e) { example(0); fail('This link is incomplete or damaged, so the first example is shown.'); return true }
  const i = EXAMPLES.findIndex(e => e.file === s.e); if (i >= 0) { const e = EXAMPLES[i], p = s.p || {}; e.now = Object.fromEntries(e.set.map(([k, , lo, hi, step, at]) => [k, typeof lo === 'object' ? (Object.hasOwn(lo, p[k]) ? p[k] : hi) : Math.min(hi, Math.max(lo, fin(p[k], at)))])); example(i); apply(s); return true }
  example(0); waiting = { ...s, u: ['1', '10', '1000', '25.4'].includes(s.u) ? s.u : '1' }; $('wanted').hidden = false; $('wanted').textContent = `This link was made with the file ${String(s.f).slice(0, 80)}, which it doesn’t contain. Open that file here and its set up comes back.`; return true }
function fitWaiting() { const s = waiting, same = s.n === P.list.length && P.size.toArray().every((v, d) => Math.abs(v - fin(arr(s.z)[d])) < 1e-3 * v + 1e-6); if (!same) { $('wanted').textContent = `This isn’t the same part as ${String(s.f).slice(0, 80)}, so the set up from the link was not used.`; $('wanted').hidden = false; waiting = null; return } waiting = null; $('wanted').hidden = true; apply(s) }
addEventListener('hashchange', () => { if (busy && /^#s-/.test(location.hash)) cancel(); openLink() });
let told = 0; const tell = t => { $('shared').textContent = t; $('shared').hidden = false; clearTimeout(told); told = setTimeout(() => $('shared').hidden = true, 9000) };
$('link').onclick = async () => { const url = HOME + '#' + pack(setup()), what = ex < 0 ? 'It carries your marks and settings, not the file. Whoever opens it needs that file too.' : 'It opens this set up. Press Optimise there for the same result.';
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: 'topo', url }); return tell(what) } catch (e) { if (e.name === 'AbortError') return } }
  try { await navigator.clipboard.writeText(url); tell('Link copied. ' + what) } catch (e) { tell(what); const i = document.createElement('input'); i.readOnly = true; i.value = url; i.setAttribute('aria-label', 'Link to this set up'); $('shared').append(i); clearTimeout(told); i.focus(); i.select() } };

$('wait').hidden = true; hire(); if (!openLink()) example(0);
