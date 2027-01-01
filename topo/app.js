import * as THREE from 'three';
import { OrbitControls } from 'jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'jsm/environments/RoomEnvironment.js';

const $ = i => document.getElementById(i), V = (x, y, z) => new THREE.Vector3(x, y, z);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const HOLD = '#30d6ff', PUSH = '#ff00b1', FULL = '#3de059', VER = '?v=2';
const CDN = 'https://cdn.jsdelivr.net/npm/', still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const num = (n, d = 3) => !isFinite(n) ? '–' : n === 0 ? '0' : Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('en-US') : Math.abs(n) < 1e-3 ? n.toExponential(1) : String(+n.toPrecision(d));

/* ---------- materials: typical values, in MPa and g/cm³ ---------- */
const MATS = [['PLA', 3500, .36, 50, 1.24], ['PETG', 2100, .38, 45, 1.27], ['ABS', 2200, .37, 40, 1.05], ['Nylon PA12', 1700, .39, 45, 1.01], ['Resin', 2800, .38, 55, 1.18],
  ['Aluminium 6061-T6', 68900, .33, 276, 2.7], ['Steel S355', 210000, .3, 355, 7.85], ['Stainless steel 316L', 193000, .3, 205, 8], ['Titanium Ti-6Al-4V', 113800, .34, 880, 4.43]];
const DIRS = [['down', 0, 0, -1], ['up', 0, 0, 1], ['left (−x)', -1, 0, 0], ['right (+x)', 1, 0, 0], ['front (−y)', 0, -1, 0], ['back (+y)', 0, 1, 0], ['into the face'], ['out of the face'], ['any direction']];

/* ---------- examples ---------- */
function extrude(pts, depth, holes = []) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p)));
  for (const [x, y, r] of holes) { const c = new THREE.Path(); c.absarc(x, y, r, 0, Math.PI * 2, true); s.holes.push(c) }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 20 }); g.rotateX(Math.PI / 2); return g.toNonIndexed().attributes.position.array;
}
// Boxes on top of each other, centred, each given as [width, depth, height].
function stack(list) {
  const p = [], quad = (a, b, c, d) => p.push(...a, ...b, ...c, ...a, ...c, ...d), ring = ([w, d], z) => [[-w / 2, -d / 2, z], [w / 2, -d / 2, z], [w / 2, d / 2, z], [-w / 2, d / 2, z]];
  let z = 0;
  list.forEach((b, i) => { const a = ring(b, z), c = ring(b, z + b[2]); if (!i) quad(a[3], a[2], a[1], a[0]);
    for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; quad(a[k], a[n], c[n], c[k]); const up = list[i + 1] && ring(list[i + 1], z + b[2]); if (up) quad(c[k], c[n], up[n], up[k]) }
    z += b[2]; if (!list[i + 1]) quad(...c) });
  return new Float32Array(p);
}
const flat = (f, x, y, z) => f.normal.dot(V(x, y, z)) > .99;
// side: the outline of a part seen from the front, in x and z, pulled out to a width.
const up = f => flat(f, 0, 0, 1), under = f => flat(f, 0, 0, -1);
const square = (w, x = 0) => [[x - w / 2, -w / 2], [x + w / 2, -w / 2], [x + w / 2, w / 2], [x - w / 2, w / 2]];
function tube(w, inner, z) { const s = new THREE.Shape(square(w).map(p => new THREE.Vector2(...p))); s.holes.push(new THREE.Path(square(inner).reverse().map(p => new THREE.Vector2(...p)))); return new THREE.ExtrudeGeometry(s, { depth: z, bevelEnabled: false }).toNonIndexed().attributes.position.array }
const EXAMPLES = [
  { name: 'Bridge', file: 'bridge', make: () => extrude([[0, 0], [16, 0], [16, 5], [284, 5], [284, 0], [300, 0], [300, 84], [0, 84]], 54), held: f => under(f) && f.centre.z < 1, cases: [[[up, 0, 1000]]], share: 18, view: [-.75, -1.5, .5] },
  { name: 'Column', file: 'column', make: () => stack([[34, 34, 6], [180, 180, 130]]), held: f => under(f) && f.centre.z < 1, cases: [[[f => up(f) && f.centre.z > 100, 0, 1000]]], share: 13, view: [-.9, -1.4, .2] },
  { name: 'Tower', file: 'tower', make: () => tube(92, 60, 260), held: under, cases: [[[up, 3, 300]], [[up, 5, 300]]], share: 24, radius: 2.5, voxels: .42, mat: 6, view: [-.95, -1.4, .55] },
  { name: 'Chair', file: 'chair', make: () => extrude([[0, 0], [14, 0], [14, 4], [76, 4], [76, 0], [90, 0], [90, 176], [78, 176], [78, 92], [0, 92]], 88), held: f => under(f) && f.centre.z < 1, cases: [[[f => up(f) && f.centre.z > 80 && f.centre.z < 100, 0, 700]], [[f => f.normal.x < -.9 && f.centre.z > 110, 3, 250]]], share: 17, voxels: .75, view: [-1.25, -1.2, .55] },
  { name: 'Roof', file: 'roof', make: () => extrude([[0, 0], [40, 0], [40, 40], [220, 112], [220, 130], [0, 130]], 80), held: under, cases: [[[up, 0, 800]]], share: 24, radius: 2.2, view: [1.1, -1.5, .3] },
  { name: 'Bracket', file: 'bracket', make: () => extrude([[0, 0], [130, 0], [130, 44], [44, 44], [44, 130], [0, 130]], 32, [[16, 112, 7], [16, 20, 7], [112, 22, 8]]), held: f => !f.flat && f.centre.x < 30, cases: [[[f => !f.flat && f.centre.x > 90, 0, 400]]], share: 32, mat: 5, view: [.55, -1.5, .5] },
];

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
const BLOCK = solid({ roughness: .8 }), SHAPE = solid({}), MAP = solid({ roughness: .9 }), ARROW = new THREE.MeshStandardMaterial({ color: PUSH, roughness: .5, emissive: PUSH, emissiveIntensity: .35 });
const line = (c, o) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o }), LINE = line('#0a0a0a', .7), GHOST = line('#0a0a0a', .16), CREASE = line('#0a0a0a', .3);
const rgb = c => new THREE.Color(c).toArray(), BARE = rgb('#dddcd8');
// The finished shape looks like what it is made of.
function finishOf() { const i = +$('material').value, metal = i >= 5 && i <= 8; SHAPE.metalness = metal ? .42 : 0; SHAPE.roughness = metal ? .36 : .6; return rgb(metal ? ['#d9dcdf', '#a9acb0', '#c4c6c8', '#b5b0aa'][i - 5] : '#e4e1da') }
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
const shown = { part: null, edges: null, arrows: null, live: null, before: null, after: null };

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
function setPart(tri, name, given, e) {
  tri = Float32Array.from(tri); const box = new THREE.Box3().setFromArray(tri), c = box.getCenter(V()), size = box.getSize(V());
  if (!(size.length() > 0) || !isFinite(size.length())) throw Error('There is no shape in this file.');
  for (let i = 0; i < tri.length; i += 3) { tri[i] -= c.x; tri[i + 1] -= c.y; tri[i + 2] -= box.min.z }
  const f = faces(tri, given); let vol = 0;
  for (let t = 0; t < tri.length; t += 9) vol += tri[t] * (tri[t + 4] * tri[t + 8] - tri[t + 5] * tri[t + 7]) - tri[t + 1] * (tri[t + 3] * tri[t + 8] - tri[t + 5] * tri[t + 6]) + tri[t + 2] * (tri[t + 3] * tri[t + 7] - tri[t + 4] * tri[t + 6]);
  P = { tri, name, size, volume: Math.abs(vol / 6), view: e?.view || [-.8, -1.5, .6], ...f }; marks = { support: new Set(), keep: new Set(), cases: [[]] }; cur = 0; past = []; close(); over = -1;
  clearResult();
  if (e) { // examples describe their faces before they are moved to the middle
    const put = p => f.list.filter(F => p({ ...F, centre: F.centre.clone().add(V(c.x, c.y, box.min.z)) })).map(F => F.id);
    put(e.held).forEach(i => marks.support.add(i)); marks.cases = e.cases.map(l => l.flatMap(([p, dir, force]) => put(p).map(face => ({ face, dir, force, v: [0, 0, -force] })))); $('share').value = e.share; $('material').value = e.mat || 0; $('custom').hidden = true; props() }
  drop(shown.part); drop(shown.edges);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(tri, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tri.length), 3)); g.computeVertexNormals();
  shown.part = new THREE.Mesh(g, BLOCK); shown.part.castShadow = shown.part.receiveShadow = true; shown.edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 24), LINE); world.add(shown.part, shown.edges);
  const L = size.length(), k = sun.shadow.camera; sun.target.position.set(0, 0, size.z / 2); sun.position.copy(sun.target.position).add(V(-.75, -.95, 1.75).normalize().multiplyScalar(L * 2)); k.left = k.bottom = -L * .75; k.right = k.top = L * .75; k.near = L * .8; k.far = L * 4; k.updateProjectionMatrix(); sun.shadow.bias = -.0004; sun.shadow.normalBias = L * .002;
  ground.scale.set(L * 8, L * 8, 1); ground.position.z = -L * .002;
  cam.near = L / 50; cam.far = L * 30; O.minDistance = L * .3; O.maxDistance = L * 10; fit(); look(P.view, true);
  $('size').textContent = `${num(size.x)} × ${num(size.y)} × ${num(size.z)} mm`;
  $('open').hidden = !f.open; if (f.open) $('open').textContent = `The surface of this part has ${f.open.toLocaleString('en-US')} open edges, so its inside may be read wrongly. Close it first if the result looks odd.`;
  if (!e && name !== opened) { $('share').value = 30; opened = name }
  detail = 1; recommend(); setView('part'); sync();
}
function paintFaces() {
  const a = shown.part.geometry.attributes.color, col = P.list.map(() => BARE), h = rgb(HOLD), p = rgb(PUSH), k = rgb(FULL);
  marks.keep.forEach(i => col[i] = k); marks.support.forEach(i => col[i] = h); (marks.cases[cur] || []).forEach(l => col[l.face] = p);
  for (const [i, f] of [[over, .82], [chosen, .62]]) if (i >= 0 && col[i]) col[i] = col[i].map(v => v * f);
  P.face.forEach((f, t) => { for (let c = 0; c < 3; c++) a.setXYZ(t * 3 + c, ...col[f]) }); a.needsUpdate = true; draw();
}
function paintArrows() {
  drop(shown.arrows); shown.arrows = new THREE.Group(); world.add(shown.arrows); const L = P.size.length() * .13; $('tags').innerHTML = '';
  for (const l of marks.cases[cur] || []) { const F = P.list[l.face], f = force(l), v = V(...f), n = v.length(); if (!n) continue; v.normalize(); const at = (F.at || F.centre).clone(), pull = F.flat && v.dot(F.normal) > .3, a = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(L * .035, L * .035, L * .72, 20), ARROW), tip = new THREE.Mesh(new THREE.ConeGeometry(L * .11, L * .28, 32), ARROW); rod.position.y = L * .36; tip.position.y = L * .86; a.add(rod, tip);
    a.quaternion.setFromUnitVectors(V(0, 1, 0), v); a.position.copy(at).addScaledVector(v, pull ? L * .03 : -L * 1.02); shown.arrows.add(a);
    const b = document.createElement('button'); b.type = 'button'; b.textContent = num(n) + ' N'; b.at = a.position.clone().addScaledVector(v, pull ? L * 1.12 : -L * .12); b.onclick = () => { if (view !== 'part' && !busy) setView('part'); if (!busy) choose(l.face) }; $('tags').append(b) }
  show();
}
// Labels stay beside their arrows.
function tags() { const w = stage.clientWidth, h = stage.clientHeight, on = shown.arrows?.visible; for (const b of $('tags').children) { const p = b.at.clone().project(cam); b.hidden = !on || p.z > 1; b.style.transform = `translate(${Math.min(w - 70, Math.max(4, (p.x + 1) / 2 * w))}px, ${Math.min(h - 60, Math.max(4, (1 - p.y) / 2 * h))}px) translate(-50%, -50%)` } }
function force(l) { const n = P.list[l.face].normal, d = DIRS[l.dir], f = +l.force || 0; return l.dir === 8 ? l.v.map(x => +x || 0) : l.dir === 6 ? n.toArray().map(x => -x * f) : l.dir === 7 ? n.toArray().map(x => x * f) : d.slice(1).map(x => x * f) }


/* ---------- marking a face: click it, and a card opens beside it ---------- */
const ray = new THREE.Raycaster(); let down = null, fingers = 0;
const hit = e => { const r = el.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); const h = ray.intersectObject(shown.part)[0]; return h ? P.face[h.faceIndex] : -1 };
el.addEventListener('pointerdown', e => { fingers++; down = fingers === 1 && e.button === 0 ? [e.clientX, e.clientY, e.timeStamp] : null });
addEventListener('pointerup', () => { fingers = Math.max(0, fingers - 1) }); addEventListener('pointercancel', () => { fingers = Math.max(0, fingers - 1); down = null });
el.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 7 || e.timeStamp - down[2] > 700 || view !== 'part' || busy || !P) return; const f = hit(e), r = stage.getBoundingClientRect(); f < 0 ? close() : choose(f, e.clientX - r.left, e.clientY - r.top) });
el.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons || view !== 'part' || busy || !P || P.tri.length > 2e6) return; const f = hit(e); if (f !== over) { over = f; el.classList.toggle('hit', f >= 0); paintFaces() } });
el.addEventListener('pointerleave', () => { if (over >= 0) { over = -1; paintFaces() } });
const kindOf = f => marks.cases[cur].some(l => l.face === f) ? 'load' : marks.support.has(f) ? 'support' : marks.keep.has(f) ? 'keep' : '';
function choose(f, x, y) { chosen = f; const p = $('pop'); card(); p.hidden = false; $('tip').hidden = true;
  if (x === undefined) { const F = P.list[f], q = (F.at || F.centre).clone().project(cam); x = (q.x + 1) / 2 * stage.clientWidth; y = (1 - q.y) / 2 * stage.clientHeight }
  const w = p.offsetWidth, h = 250, W = stage.clientWidth, H = stage.clientHeight; p.style.left = (x + 24 + w < W - 10 ? x + 24 : Math.max(10, x - w - 24)) + 'px'; p.style.top = Math.min(Math.max(10, y - 60), Math.max(10, H - h - 90)) + 'px'; paintFaces(); show() }
function close() { chosen = -1; $('pop').hidden = true; if (P && shown.part) { paintFaces(); show() } }
function card() {
  const k = kindOf(chosen), l = marks.cases[cur].find(l => l.face === chosen), F = P.list[chosen], b = (id, sign, text, more) => `<button type="button" data-kind="${id}" aria-pressed="${k === id}"><i class="sign ${sign}"></i><span>${text}<span class="long quiet"> ${more}</span></span></button>`;
  $('pop').innerHTML = `<header><span>${F.flat ? 'Flat' : 'Curved'} face, ${num(F.area / 100)} cm²</span><button class="x" type="button" data-close aria-label="Close">×</button></header><div class="kinds">${b('support', 'hold', 'Hold', 'it can’t move')}${b('load', 'push', 'Load', 'push or pull it')}${b('keep', 'full', 'Keep', 'stays solid')}</div>` + (l ? `<div id="force"><select data-k="dir" aria-label="Direction">${DIRS.map((d, i) => `<option value="${i}"${i === l.dir ? ' selected' : ''}>${d[0]}</option>`).join('')}</select>${l.dir === 8 ? '<span></span><div class="xyz">' + ['x', 'y', 'z'].map((a, i) => `<span class="box"><input type="number" data-k="v${i}" value="${esc(l.v[i])}" aria-label="Force along ${a}, newtons"><em>${a}</em></span>`).join('') + '</div>' : `<span class="box"><input type="number" inputmode="decimal" data-k="force" value="${esc(l.force)}" aria-label="Force in newtons"><em>N</em></span>`}</div>` : '') }
$('pop').addEventListener('click', e => { if (e.target.closest('[data-close]')) return close(); const k = e.target.closest('[data-kind]')?.dataset.kind; if (!k) return; const same = kindOf(chosen) === k, f = chosen; remember();
  marks.support.delete(f); marks.keep.delete(f); if (k === 'support') marks.cases.forEach(c => { const i = c.findIndex(l => l.face === f); if (i >= 0) c.splice(i, 1) }); const c = marks.cases[cur], i = c.findIndex(l => l.face === f); if (i >= 0) c.splice(i, 1);
  if (!same) { if (k === 'load') { const last = c[c.length - 1]; c.push({ face: f, dir: last?.dir ?? 0, force: last?.force ?? 100, v: [...(last?.v || [0, 0, -100])] }) } else marks[k].add(f) }
  changed(); sync(); card(); $('pop').querySelector(`[data-kind=${k}]`).focus({ preventScroll: true }) });
$('pop').addEventListener('change', () => remember.armed = true);
$('pop').addEventListener('input', e => { const l = marks.cases[cur].find(l => l.face === chosen), k = e.target.dataset.k; if (!l) return; if (remember.armed !== false) { remember(); remember.armed = false }
  if (k === 'dir') { if (+e.target.value === 8) l.v = force(l).map(x => +x.toFixed(3)); l.dir = +e.target.value; card(); $('pop').querySelector('select').focus() } else if (k === 'force') l.force = e.target.value; else l.v[+k[1]] = e.target.value; changed(); sync() });
const copy = () => ({ support: [...marks.support], keep: [...marks.keep], cases: marks.cases.map(c => c.map(l => ({ ...l, v: [...l.v] }))), cur });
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
    + (c.length ? c.map((l, i) => { const f = force(l); return row('push', `${num(Math.hypot(...f))} N ${l.dir === 8 ? 'at an angle' : DIRS[l.dir][0]}`, i, String(l.face)) }).join('') : `<p class="quiet">${many ? `Case ${cur + 1} has no load yet.` : 'No load yet.'} Click a face and choose Load.</p>`)
    + (marks.keep.size ? row('full', n(marks.keep.size, 'kept solid'), 'keep') : '');
  $('cases').innerHTML = (many ? `<div class="seg">${marks.cases.map((_, i) => `<button type="button" data-case="${i}" aria-pressed="${i === cur}">Case ${i + 1}</button>`).join('')}</div>` : '') + (marks.cases.length < 6 ? '<button class="link" type="button" data-case="new">Add a load case</button>' : '') + (many ? '<button class="link" type="button" data-case="del">Remove</button>' : '');
  $('undo').disabled = !past.length; $('sharesay').textContent = $('share').value + ' %'; press($('detail'), b => +b.dataset.d === detail); paintFaces(); paintArrows(); plan();
}
$('list').onclick = e => { const b = e.target.closest('button'); if (!b || busy) return; if (b.dataset.face) { tab('setup'); setView('part'); return choose(+b.dataset.face) } remember(); const k = b.dataset.clear; if (k === 'support' || k === 'keep') marks[k].clear(); else marks.cases[cur].splice(+k, 1); close(); changed(); sync() };
$('cases').onclick = e => { const k = e.target.dataset.case; if (k === undefined || busy) return; close(); if (k === 'new') { remember(); marks.cases.push([]); cur = marks.cases.length - 1; changed(); setView('part') } else if (k === 'del') { remember(); marks.cases.splice(cur, 1); cur = Math.max(0, cur - 1); changed() } else cur = +k; sync() };
$('material').innerHTML = MATS.map((m, i) => `<option value="${i}">${m[0]}</option>`).join('') + '<option value="own">Your own material</option>';
const material = () => { const i = $('material').value; return i === 'own' ? ['Your material', +$('mE').value, +$('mnu').value, +$('my').value, +$('md').value] : MATS[i] };
$('material').onchange = () => { const own = $('material').value === 'own'; if (own && !$('mE').value) [['mE', 3500], ['mnu', .36], ['my', 50], ['md', 1.24]].forEach(([k, v]) => $(k).value = v); $('custom').hidden = !own; changed(); props(); show() };
function props() { const m = material(); $('props').hidden = $('material').value === 'own'; $('props').textContent = `${num(m[1], 4)} MPa stiff, yields at ${m[3]} MPa. Typical values.`; plan() }
for (const i of ['mE', 'mnu', 'my', 'md', 'h', 'r', 'depth']) $(i).addEventListener('input', () => { if ('hrdepth'.includes(i)) { detail = 0; press($('detail'), () => false) } changed(); plan() });
$('share').addEventListener('input', () => { $('sharesay').textContent = $('share').value + ' %'; changed(); plan() });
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
  if (marks.cases.some(c => !c.some(l => Math.hypot(...force(l)) > 0))) return 'Every load case needs a force.';
  if (!(m[1] > 0 && m[2] >= 0 && m[2] <= .45 && m[3] > 0 && m[4] > 0)) return 'Check the values of your material. Poisson’s ratio goes from 0 to 0.45.';
  if (!(h > 0) || !(r > 0) || !(+$('depth').value >= 0)) return 'Voxel size and filter radius must be more than zero.';
  if (P.volume / h ** 3 > 1.2e6) return 'That is more than a million voxels. Use a larger voxel.';
  return '' }
function plan() { if (!P) return; const bad = problem(), n = P.volume / (+$('h').value) ** 3, c = marks.cases.length; $('go').disabled = $('only').disabled = !!bad || busy || !W;
  $('plan').textContent = bad || `About ${time(rate * n * (200 + 900 * c) / 1000)}, ${Math.max(1, Math.round(n / 1000))},000 voxels` }
function changed() { if (result && !dirty) { dirty = true; $('old').hidden = false } feet() }

/* ---------- opening files ---------- */
$('examples').innerHTML = EXAMPLES.map((e, i) => `<button type="button" data-e="${i}"><img src="${e.file}.webp" alt="" width="200" height="200">${e.name}</button>`).join('');
let own = null;
function example(i) { if (busy) cancel(); ex = i; $('bad').hidden = true; press($('examples'), b => +b.dataset.e === i); $('unitrow').hidden = true; $('filename').textContent = 'Open your own: STL, OBJ, 3MF, STEP'; setPart(EXAMPLES[i].make(), EXAMPLES[i].file, null, EXAMPLES[i]) }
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
    own = { ...r, name: file.name.replace(/\.[^.]+$/, '') };
    $('unit').value = '1'; ex = -1; press($('examples'), () => false); $('filename').textContent = file.name; $('unitrow').hidden = false; tab('setup'); openOwn();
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
  const cases = marks.cases.map(c => c.map(l => ({ face: l.face, force: force(l) })).filter(l => Math.hypot(...l.force) > 0));
  result = { optimise, material: m, share: +$('share').value / 100, name: P.name, meshes: {} }; dirty = false; $('old').hidden = true;
  W.postMessage({ type: 'run', tri: P.tri, face: P.face, h: +$('h').value, nu: m[2], E: m[1], supports: [...marks.support], keep: [...marks.keep], depth: +$('depth').value, share: result.share, radius: +$('r').value, cases, optimise });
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
function solidMesh(m) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setIndex(new THREE.BufferAttribute(m.index, 1)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(m.pos.length).fill(1), 3)); g.computeVertexNormals();
  const o = new THREE.Mesh(g, SHAPE); o.castShadow = o.receiveShadow = true; o.ao = m.ao; if (m.which) o.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 50), CREASE)); plainColour(o); return o }
function plainColour(o) { const c = finishOf(), a = o.geometry.attributes.color, n = a.count; for (let i = 0; i < n; i++) { const s = o.ao ? o.ao[i] : 1; a.setXYZ(i, c[0] * s, c[1] * s, c[2] * s) } a.needsUpdate = true; o.material = SHAPE }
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
function colour(mesh, vals, top) { const a = mesh.geometry.attributes.color.array; for (let i = 0; i < vals.length; i++) { const t = Math.min(1, vals[i] / top), k = t < .45 ? 0 : 1, f = k ? (t - .45) / .55 : t / .45; for (let c = 0; c < 3; c++) a[i * 3 + c] = RAMP[k][c] * (1 - f) + RAMP[k + 1][c] * f } mesh.geometry.attributes.color.needsUpdate = true; mesh.material = MAP }
function show() {
  views(); if (!P || !shown.part) return; const field = result && !busy && (view === 'stress' || view === 'movement'), which = field ? (result.only ? 'before' : side) : 'after';
  shown.part.visible = view === 'part'; shown.edges.material = view === 'part' ? LINE : GHOST; if (shown.arrows) shown.arrows.visible = view === 'part' || view === 'shape';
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
  const r = result, m = r.material, B = r.before, A = r.after, mass = v => { const g = v / 1000 * m[4]; return g >= 1000 ? num(g / 1000) + ' kg' : num(g) + ' g' };
  $('finishbox').hidden = !!r.only; press($('finish'), b => +b.dataset.f === organic);
  if (!r.only && r.meshes.after) { const s = B.map((b, i) => b.work / A[i].work), pc = v => Math.round(v * 100), lo = pc(Math.min(...s)), hi = pc(Math.max(...s));
    $('sum').innerHTML = `<div><b>${Math.round(100 - r.meshes.after.volume / P.volume * 100)} %</b><span>lighter: ${mass(r.meshes.after.volume)}, from ${mass(P.volume)}</span></div><div><b>${lo === hi ? lo : lo + '–' + hi} %</b><span>of the stiffness of the full part</span></div>` }
  else $('sum').innerHTML = `<div><b>${mass(P.volume)}</b><span>full part</span></div>`;
  const rows = B.map((b, i) => { const a = A?.[i], line = (t, f) => `<tr><td>${t}</td><td>${f(b)}</td>${a ? `<td>${f(a)}</td>` : ''}</tr>`;
    return (B.length > 1 ? `<tr><th colspan="3">Load case ${i + 1}</th></tr>` : '') + line('Most movement', x => num(x.move) + ' mm') + line('Highest stress', x => num(x.stress) + ' MPa') + line('Safety factor', x => { const s = m[3] / x.stress; return s > 100 ? 'over 100' : num(s, 2) }) }).join('');
  $('table').innerHTML = `<tr><th>${esc(m[0])}</th><th>before</th>${A ? '<th>after</th>' : ''}</tr>${rows}`;
  $('notes').textContent = r.only ? `${r.elements.toLocaleString('en-US')} voxels` : `${r.iterations} steps, ${r.elements.toLocaleString('en-US')} voxels, ${Math.round(r.seconds)} seconds`;
  $('weak').hidden = !(r.after && B.some((b, i) => b.work / A[i].work < .6 * r.curve.at(-1)));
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

$('wait').hidden = true; hire(); example(0);
