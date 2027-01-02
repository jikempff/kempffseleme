// The toys speak the language of the page
var ES = document.documentElement.lang === 'es';
function say(en, es) { return ES ? es : en; }

// three.js is fetched only when the play page opens, so other pages stay light
var THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.min.js';
var THREE = null, threeLoading = null;

var canvas, renderer, currentToy = 0, animId, mouse = { x: 0, y: 0 };

// Reduced motion: toys still respond to input, but ambient animation parks
// itself shortly after the last interaction instead of running forever.
var reduceMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
var lastInput = 0, parkedFrame = null, IDLE_MS = 1500;
function frame(fn) {
  if (reduceMotionQuery && reduceMotionQuery.matches && performance.now() - lastInput > IDLE_MS) {
    parkedFrame = fn;
    return 0;
  }
  return requestAnimationFrame(fn);
}
function wake() {
  lastInput = performance.now();
  if (parkedFrame) {
    var fn = parkedFrame;
    parkedFrame = null;
    animId = requestAnimationFrame(fn);
  }
}
function stopLoop() {
  if (animId) cancelAnimationFrame(animId);
  animId = null;
  parkedFrame = null;
}

var isCoarse = function() { return window.matchMedia && window.matchMedia('(pointer: coarse)').matches; };
// Instructions are written for a mouse; say "tap" and "drag" on touch screens
function forPointer(text) {
  if (!isCoarse()) return text;
  if (ES) return text
    .replace(/doble clic/g, 'doble toque')
    .replace(/arrastra el control/g, 'arrastra arriba o abajo')
    .replace(/mueve el cursor/g, 'arrastra')
    .replace(/eje x:/g, 'arrastra a los lados:')
    .replace(/eje y:/g, 'arriba y abajo:')
    .replace(/haz clic o pulsa espacio/g, 'toca')
    .replace(/haz clic/g, 'toca');
  return text
    .replace(/double-click/g, 'double-tap')
    .replace(/drag slider to/g, 'drag up or down to')
    .replace(/move cursor to/g, 'drag to')
    .replace(/move to/g, 'drag to')
    .replace(/x-axis:/g, 'drag sideways:')
    .replace(/y-axis:/g, 'up and down:')
    .replace(/click or (press )?space/g, 'tap')
    .replace(/\bclick/g, 'tap');
}

function setPlayState(state, text) {
  var container = canvas ? canvas.parentElement : document.querySelector('.play-container');
  if (container) container.setAttribute('data-state', state);
  if (text != null) {
    var t = document.getElementById('play-title'), i = document.getElementById('play-instructions');
    if (t) t.textContent = text;
    if (i) i.textContent = '';
  }
}

function loadThree() {
  if (THREE) return Promise.resolve(THREE);
  if (!threeLoading) {
    threeLoading = import(THREE_URL).then(function(mod) { THREE = mod; return mod; });
    threeLoading.catch(function() { threeLoading = null; });
  }
  return threeLoading;
}

function openPlay() {
  if (renderer) { startToy(currentToy); return; }
  canvas = document.getElementById('play-canvas');
  if (!canvas) return;
  setPlayState('loading', say('loading\u2026', 'cargando\u2026'));
  loadThree().then(function() {
    if (!document.getElementById('play').classList.contains('active')) return;
    try {
      initPlay();
      setPlayState('ready');
    } catch (err) {
      renderer = null;
      setPlayState('error', say('this toy box needs WebGL, which isn\u2019t available here', 'estos juegos necesitan WebGL, que no está disponible aquí'));
    }
  }, function() {
    setPlayState('error', say('couldn\u2019t load the toys. check your connection and reopen play', 'no se han podido cargar los juegos. comprueba la conexión y vuelve a abrir juegos'));
  });
}
var toys = [];
var sliderEl = null;

function initPlay() {
  canvas = document.getElementById('play-canvas');
  if (!canvas) return;
  renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  resize();

  // Pointer events cover mouse, pen and touch: dragging a finger moves the
  // "cursor" just like a mouse does. touch-action:none (CSS) stops the page
  // from scrolling or zooming while drawing.
  function setFromEvent(e) {
    pointerNdc(e, mouse);
    wake();
  }
  var sidebar = document.querySelector('.sidebar');
  canvas.addEventListener('pointermove', function(e) { entered = true; setFromEvent(e); });
  canvas.addEventListener('pointerdown', function(e) {
    setFromEvent(e);
    held = true;
    if (e.pointerType !== 'mouse' && canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    }
  });
  ['pointerup', 'pointercancel'].forEach(function(type) {
    window.addEventListener(type, function() { held = false; });
  });
  canvas.addEventListener('pointerleave', function(e) {
    // A finger lifting should leave the effect where it was; a mouse leaving resets
    if (e.pointerType === 'mouse' && !sidebar.contains(e.relatedTarget)) { mouse.x = 0; mouse.y = 0; wake(); }
  });
  // The menu lies over the drawing, so a mouse that crosses it from the drawing keeps playing
  sidebar.addEventListener('pointermove', function(e) {
    if (e.pointerType === 'mouse' && entered) setFromEvent(e);
  });
  sidebar.addEventListener('pointerleave', function(e) {
    if (e.pointerType === 'mouse' && e.relatedTarget !== canvas && entered) { mouse.x = 0; mouse.y = 0; wake(); }
  });
  // Keyboard: arrows move the cursor, Enter acts like a click at that spot. Both
  // go through real pointer events so every toy hears them the same way.
  function pointerInit() {
    var r = canvas.getBoundingClientRect();
    return { bubbles: true, clientX: r.left + (mouse.x + 1) / 2 * r.width, clientY: r.top + (1 - mouse.y) / 2 * r.height, pointerType: 'mouse', isPrimary: true, button: 0 };
  }
  canvas.addEventListener('keydown', function(e) {
    var step = e.shiftKey ? 0.2 : 0.06;
    var keys = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (keys[e.key]) {
      e.preventDefault();
      mouse.x = Math.max(-1, Math.min(1, mouse.x + keys[e.key][0]));
      mouse.y = Math.max(-1, Math.min(1, mouse.y + keys[e.key][1]));
      canvas.dispatchEvent(new PointerEvent('pointermove', pointerInit()));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      var opts = pointerInit();
      canvas.dispatchEvent(new PointerEvent('pointerdown', opts));
      canvas.dispatchEvent(new PointerEvent('pointerup', opts));
      canvas.dispatchEvent(new MouseEvent('click', opts));
    }
  });
  canvas.addEventListener('keyup', wake);
  window.addEventListener('keydown', wake);
  var wasPortrait = isPortrait();
  window.addEventListener('resize', function() {
    resize(); wake();
    // The city is laid out for the shape of the screen, so turning the phone redraws it
    if (isPortrait() !== wasPortrait) {
      wasPortrait = !wasPortrait;
      if (animId != null && toys[currentToy] === createSunCity) startToy(currentToy);
    }
  });
  if (reduceMotionQuery && reduceMotionQuery.addEventListener) reduceMotionQuery.addEventListener('change', wake);

  toys = [createGridshell, createBrickWall, createSunCity, createWaveGrid, createRelaxMesh, createLSystem, createSwarm, createStack, createIsovist, createVoronoi, createLife, createSection];
  // On these a finger would hide what it points at, so the point sits just above it
  createSwarm.lift = createIsovist.lift = createGridshell.lift = 56;
  startToy(0);
}

// Setting the size clears and reallocates the drawing buffer, so only do it on a real change
var sizeW = 0, sizeH = 0;
function resize() {
  if (!canvas || !renderer) return;
  var w = canvas.clientWidth, h = canvas.clientHeight;
  if (w === sizeW && h === sizeH) return;
  sizeW = w; sizeH = h;
  freeRectCache = null;
  renderer.setSize(w, h, false);
  placeControls();
}

// Pointer position in normalized device coords
var held = false;
// Whether the mouse has been on the drawing since this toy opened
var entered = false;
function pointerNdc(e, out) {
  var r = canvas.getBoundingClientRect();
  var lift = e.pointerType !== 'mouse' && toys[currentToy] ? toys[currentToy].lift || 0 : 0;
  out.x = (e.clientX - r.left) / r.width * 2 - 1;
  out.y = Math.min(1, -((e.clientY - lift - r.top) / r.height) * 2 + 1);
}

function isPortrait() { return canvas.clientWidth < canvas.clientHeight; }
// Phones either way up, and upright tablets
function isCompact() { return isPortrait() || canvas.clientHeight <= 540; }

// The part of the canvas, in pixels, left free by the logo or sidebar and the bottom controls
var freeRectCache = null;
function freeRect() {
  if (freeRectCache) return freeRectCache;
  var c = canvas.getBoundingClientRect(), narrow = window.innerWidth <= 540;
  var left = c.left + (narrow ? 14 : 24), right = c.right - (narrow ? 14 : 48), top = c.top + 48;
  if (narrow) {
    top = document.querySelector('.mobile-logo').getBoundingClientRect().bottom + 14;
  } else {
    // The sidebar box is wider than its text, so measure the visible links instead
    var links = document.querySelectorAll('.sidebar nav a, .sidebar .social-icons a, .sidebar .logo-btn');
    for (var i = 0; i < links.length; i++) left = Math.max(left, links[i].getBoundingClientRect().right + 48);
  }
  // Two lines of instructions fit under the drawing, so it does not jump when the text wraps
  var bottom = document.querySelector('.play-info').getBoundingClientRect().bottom - 76;
  if (sliderEl) bottom = Math.min(bottom, sliderEl.getBoundingClientRect().top - 8);
  freeRectCache = { x0: left - c.left, x1: right - c.left, y0: top - c.top, y1: bottom - c.top };
  return freeRectCache;
}

// On desktop the title, the slider and the previous button line up with the free area too
function placeControls() {
  var style = canvas.parentElement.style, f = freeRect();
  if (isCompact()) {
    style.removeProperty('--play-left');
    style.removeProperty('--play-mid');
  } else {
    style.setProperty('--play-left', f.x0 + 'px');
    style.setProperty('--play-mid', (f.x0 + f.x1) / 2 + 'px');
  }
}

// Fit a drawing into the free area: half its width, and how far it reaches above and below
// the centre. With a base frustum it is never drawn larger than that frustum would show it.
function fitCam(cam, halfW, up, down, baseFrustum) {
  var f = freeRect(), w = canvas.clientWidth, h = canvas.clientHeight;
  var u = Math.max(2 * halfW / (f.x1 - f.x0), (up + down) / (f.y1 - f.y0));
  if (baseFrustum) u = Math.max(u, 2 * baseFrustum / h);
  cam.left = -(f.x0 + f.x1) / 2 * u;
  cam.right = cam.left + w * u;
  cam.top = (up - down) / 2 + (f.y0 + f.y1) / 2 * u;
  cam.bottom = cam.top - h * u;
}

// Camera for the toys that share a square footprint. On an upright screen it looks from
// higher up, so the square fills more of the height, and the whole footprint stays in view.
var PORTRAIT_TILT = 50 * Math.PI / 180;
function footprintCam(cam, baseFrustum, half, height) {
  var portrait = isPortrait();
  cam.position.set(500, portrait ? 500 * Math.SQRT2 * Math.tan(PORTRAIT_TILT) : 500, 500);
  cam.lookAt(0, 0, 0);
  if (portrait) {
    var d = half * Math.SQRT2 * Math.sin(PORTRAIT_TILT);
    fitCam(cam, half * Math.SQRT2, d + height * Math.cos(PORTRAIT_TILT), d);
  } else if (isCompact()) setCamFrustum(cam, baseFrustum, canvas.clientWidth / canvas.clientHeight);
  else fitCam(cam, half * Math.SQRT2, half * Math.sqrt(2 / 3) + height * Math.sqrt(2 / 3), half * Math.sqrt(2 / 3), baseFrustum);
  cam.updateProjectionMatrix();
}

// Where the pointer meets a plane of the scene; the origin while nobody is pointing
var pickRay = null, pickHit = null, pickNdc = null;
function pointOn(cam, plane) {
  if (!pickRay) { pickRay = new THREE.Raycaster(); pickHit = new THREE.Vector3(); pickNdc = new THREE.Vector2(); }
  if (mouse.x || mouse.y) {
    pickRay.setFromCamera(pickNdc.set(mouse.x, mouse.y), cam);
    if (pickRay.ray.intersectPlane(plane, pickHit)) return pickHit;
  }
  return pickHit.set(0, 0, 0);
}

// Many equal boxes with ink edges in two draw calls. The edges are line segments drawn
// with the same instance matrices as the faces.
function instancedBoxes(scene, geo, count, fillMat, lineMat) {
  var fills = new THREE.InstancedMesh(geo, fillMat, count);
  var edgeGeo = new THREE.EdgesGeometry(geo);
  var edges = new THREE.InstancedMesh(edgeGeo, lineMat, count);
  edges.isMesh = false; edges.isLine = true; edges.isLineSegments = true;
  edges.instanceMatrix = fills.instanceMatrix;
  fills.frustumCulled = edges.frustumCulled = false;
  scene.add(fills, edges);
  return {
    set: function(i, matrix) { fills.setMatrixAt(i, matrix); },
    update: function() { fills.instanceMatrix.needsUpdate = true; },
    dispose: function() { fills.dispose(); edges.dispose(); geo.dispose(); edgeGeo.dispose(); fillMat.dispose(); lineMat.dispose(); }
  };
}

// Portrait-aware frustum: 'fill' zooms out for dense/tiling content,
// 'fit' zooms in slightly for centered/compact content
function adaptFrustum(baseFrustum, aspect, mode) {
  if (aspect >= 1) return baseFrustum;
  if (mode === 'fill') return baseFrustum / aspect;
  // 'fit': zoom in to reduce vertical white space on portrait
  return baseFrustum * Math.max(aspect, 0.65);
}
function setCamFrustum(cam, baseFrustum, aspect, mode) {
  var f = adaptFrustum(baseFrustum, aspect, mode || 'fit');
  cam.left = -f * aspect;
  cam.right = f * aspect;
  cam.top = f;
  cam.bottom = -f;
}

var toyNames = ES ? ['gridshell', 'ladrillos', 'sombras', 'ola', 'malla', 'sistema-l', 'enjambre', 'pila', 'isovista', 'voronoi', 'vida', 'sección'] : ['gridshell', 'bricks', 'shadows', 'wave', 'mesh', 'l-system', 'swarm', 'stack', 'isovist', 'voronoi', 'life', 'section'];
var toyInstructions = ES ? [
  'mueve el cursor para dar forma a la gridshell, doble clic para cambiar los apoyos',
  'mueve el cursor para girar los ladrillos',
  'eje x: acimut del sol; eje y: altura solar',
  'mueve el cursor para crear olas',
  'arrastra el control para ajustar la carga',
  'haz clic para que crezca el árbol',
  'mueve el cursor para atraer al enjambre',
  'haz clic o pulsa espacio para colocar la losa',
  'mueve el cursor para mirar alrededor, haz clic para otra planta',
  'haz clic para añadir una célula, y las células buscan el equilibrio',
  'arrastra para dibujar, doble clic para reiniciar',
  'mueve el cursor para situar el sol y el corte, haz clic para separar las plantas'
] : [
  'move to shape the shell, double-click for new supports',
  'move cursor to rotate bricks',
  'x-axis: sun azimuth; y-axis: solar altitude',
  'move cursor to create waves',
  'drag slider to adjust load',
  'click to grow tree',
  'move cursor to attract swarm',
  'click or press space to place the slab',
  'move to look around, click for a new plan',
  'click to add a cell, and the cells relax toward balance',
  'drag to draw, double-click to reset',
  'move to set the sun and the cut, click to explode'
];

// Remove the running toy's listeners and geometry. Also called when leaving the
// play page, so a toy's key handlers never reach the rest of the site.
function cleanupToy() {
  if (entered) { entered = false; mouse.x = 0; mouse.y = 0; }
  var toy = toys[currentToy];
  if (toy && toy.cleanup) { toy.cleanup(); toy.cleanup = null; }
}

function startToy(index) {
  stopLoop();
  lastInput = performance.now();
  cleanupToy();
  currentToy = index;
  // A lifted finger leaves the pointer where it was; the next toy starts fresh
  if (isCoarse()) { mouse.x = 0; mouse.y = 0; }
  freeRectCache = null;
  var nextLabel = document.querySelector('.play-switch-label-next');
  var prevLabel = document.querySelector('.play-switch-label-prev');
  var titleEl = document.getElementById('play-title');
  var instrEl = document.getElementById('play-instructions');
  var next = (index + 1) % toys.length;
  var prev = (index - 1 + toys.length) % toys.length;
  if (nextLabel) nextLabel.textContent = toyNames[next];
  if (prevLabel) prevLabel.textContent = toyNames[prev];
  if (titleEl) titleEl.textContent = toyNames[index];
  if (instrEl) instrEl.textContent = forPointer(toyInstructions[index]);
  canvas.setAttribute('aria-label', say('Interactive drawing: ', 'Dibujo interactivo: ') + toyNames[index] + '. ' + toyInstructions[index] + say('. Arrow keys move the cursor, Enter clicks.', '. Las flechas mueven el cursor e Intro hace clic.'));
  if (sliderEl) { sliderEl.remove(); sliderEl = null; }
  toys[index]();
  placeControls();
}

// After a mouse click on prev/next, hand focus to the drawing so keys go to the
// toy. Keyboard users stay on the button and can keep switching.
function focusAfterClick(e) {
  if (e && e.detail > 0) canvas.focus({ preventScroll: true });
}
window.nextToy = function(e) {
  startToy((currentToy + 1) % toys.length);
  focusAfterClick(e);
};

window.prevToy = function(e) {
  startToy((currentToy - 1 + toys.length) % toys.length);
  focusAfterClick(e);
};

var GRID_EXTENT = 250;

// === TOY 1: BRICK WALL (isometric, white fill + black outline, Y-axis rotation) ===
function createBrickWall() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');
  var w = canvas.clientWidth, h = canvas.clientHeight;
  var frustum = 80;
  var aspect = w / h;
  var cam = new THREE.OrthographicCamera(
    -frustum * aspect, frustum * aspect, frustum, -frustum, 1, 3000
  );
  cam.position.set(600, 600, 600);
  cam.lookAt(0, 0, 0);

  var bricks = [];
  var bw = 18, bh = 9, bd = 9, gap = 2;
  var cols = 60, rows = 60;
  var lineMat = new THREE.LineBasicMaterial({ color: '#000000' });
  var fillMat = drawKit.ink({});
  var sun = drawKit.light(scene, 0, true);
  drawKit.placeSun(sun, 1.15, 0.75, 500);

  var boxes = instancedBoxes(scene, new THREE.BoxGeometry(bw, bh, bd), rows * cols, fillMat, lineMat);
  var mtx = new THREE.Matrix4(), wall = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  for (var row = 0; row < rows; row++) {
    var offset = (row % 2) * (bw + gap) / 2;
    for (var col = 0; col < cols; col++) {
      var brick = {
        x: col * (bw + gap) + offset - (cols * (bw + gap)) / 2,
        y: row * (bh + gap) - (rows * (bh + gap)) / 2,
        rot: 0
      };
      boxes.set(bricks.length, mtx.makeTranslation(brick.x, brick.y, 0));
      bricks.push(brick);
    }
  }

  function animate() {
    animId = frame(animate);
    var w2 = canvas.clientWidth, h2 = canvas.clientHeight;
    var a2 = w2 / h2;

    var p = pointOn(cam, wall), radius = 60, moved = false;
    for (var i = 0; i < bricks.length; i++) {
      var b = bricks[i];
      var dx = b.x - p.x, dy = b.y - p.y;
      var influence = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / radius);
      var turn = (influence * Math.PI * 0.5 - b.rot) * 0.08;
      if (Math.abs(turn) < 0.00005) continue;
      b.rot += turn;
      boxes.set(i, mtx.makeRotationY(b.rot).setPosition(b.x, b.y, 0));
      moved = true;
    }
    if (moved) boxes.update();

    if (isCompact()) setCamFrustum(cam, frustum, a2, 'fill');
    else fitCam(cam, 0, 0, 0, frustum);
    cam.updateProjectionMatrix();
    resize();
    renderer.render(scene, cam);
  }
  animate();

  createBrickWall.cleanup = function() { drawKit.reset(); boxes.dispose(); scene.clear(); bricks.length = 0; };
}

function convexHull(points) {
  points = points.slice().sort(function(a, b) { return a[0] - b[0] || a[1] - b[1]; });
  var lower = [];
  for (var i = 0; i < points.length; i++) {
    while (lower.length >= 2 && cross(lower[lower.length-2], lower[lower.length-1], points[i]) <= 0) lower.pop();
    lower.push(points[i]);
  }
  var upper = [];
  for (var i = points.length - 1; i >= 0; i--) {
    while (upper.length >= 2 && cross(upper[upper.length-2], upper[upper.length-1], points[i]) <= 0) upper.pop();
    upper.push(points[i]);
  }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}
function cross(o, a, b) { return (a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]); }

// === TOY 2: SUN & CITY (top-down, single-polygon buildings, proper shadows) ===
function createSunCity() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');

  var w = canvas.clientWidth, h = canvas.clientHeight;
  var frustum = 250;
  var aspect = w / h;
  var cam = new THREE.OrthographicCamera(
    -frustum * aspect, frustum * aspect, frustum, -frustum, 1, 2000
  );
  cam.position.set(0, 500, 0);
  cam.lookAt(0, 0, 0);

  // Generate a building footprint as a single polygon (L, T, U, or rect)
  function genFootprint(cx, cz, maxW, maxD) {
    var type = Math.floor(Math.random() * 5);
    var pts = [];
    if (type <= 1) {
      // Rectangle
      var bw = 8 + Math.random() * (maxW - 8);
      var bd = 6 + Math.random() * (maxD - 6);
      pts = [[-bw/2,-bd/2],[bw/2,-bd/2],[bw/2,bd/2],[-bw/2,bd/2]];
    } else if (type === 2) {
      // L-shape
      var bw = 14 + Math.random() * (maxW - 14);
      var bd = 14 + Math.random() * (maxD - 14);
      var cw = bw * (0.35 + Math.random() * 0.3);
      var cd = bd * (0.35 + Math.random() * 0.3);
      pts = [
        [-bw/2, -bd/2], [bw/2, -bd/2], [bw/2, bd/2 - cd],
        [-bw/2 + (bw - cw), bd/2 - cd], [-bw/2 + (bw - cw), bd/2], [-bw/2, bd/2]
      ];
    } else if (type === 3) {
      // T-shape
      var bw = 16 + Math.random() * (maxW - 16);
      var bd = 16 + Math.random() * (maxD - 16);
      var stemW = bw * (0.3 + Math.random() * 0.25);
      var barD = bd * (0.25 + Math.random() * 0.2);
      pts = [
        [-bw/2, bd/2 - barD], [-bw/2, bd/2], [bw/2, bd/2], [bw/2, bd/2 - barD],
        [stemW/2, bd/2 - barD], [stemW/2, -bd/2],
        [-stemW/2, -bd/2], [-stemW/2, bd/2 - barD]
      ];
    } else {
      // U-shape
      var bw = 14 + Math.random() * (maxW - 14);
      var bd = 14 + Math.random() * (maxD - 14);
      var iw = bw * (0.3 + Math.random() * 0.25);
      var id = bd * (0.3 + Math.random() * 0.25);
      pts = [
        [-bw/2, -bd/2], [bw/2, -bd/2], [bw/2, bd/2],
        [iw/2, bd/2], [iw/2, bd/2 - id], [-iw/2, bd/2 - id],
        [-iw/2, bd/2], [-bw/2, bd/2]
      ];
    }
    // Random 90° rotation
    var rot = Math.floor(Math.random() * 4);
    for (var r = 0; r < rot; r++) {
      pts = pts.map(function(p) { return [-p[1], p[0]]; });
    }
    return pts.map(function(p) { return [p[0] + cx, p[1] + cz]; });
  }

  var buildings = [];
  var streetW = 20;
  var gridX = 8, gridZ = 8;
  var blockW = 36, blockD = 36;
  // On phones the city is as many whole blocks as fit the free area
  var fitted = isCompact();
  if (fitted) {
    var free = freeRect(), fw = free.x1 - free.x0, fh = free.y1 - free.y0;
    var px = Math.max(44, Math.min(fw, fh) / 5.3);
    gridX = Math.max(3, Math.round(fw / px));
    gridZ = Math.max(3, Math.floor(fh / (fw / gridX)));
  }
  var halfX = gridX * (blockW + streetW) / 2, halfZ = gridZ * (blockD + streetW) / 2;
  var offX = -halfX, offZ = -halfZ;
  offX += streetW / 2; offZ += streetW / 2;

  for (var bi = 0; bi < gridX; bi++) {
    for (var bj = 0; bj < gridZ; bj++) {
      var bkCX = offX + bi * (blockW + streetW) + blockW / 2;
      var bkCZ = offZ + bj * (blockD + streetW) + blockD / 2;
      if (Math.random() < 0.08) continue; // occasional empty block
      var pts = genFootprint(bkCX, bkCZ, blockW - 4, blockD - 4);
      var bHeight = 8 + Math.random() * 40;
      buildings.push({ pts: pts, h: bHeight });
    }
  }

  var lineMat = new THREE.LineBasicMaterial({ color: '#000000', depthTest: false, depthWrite: false });
  var fillMat = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  var shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', depthTest: false, depthWrite: false, side: THREE.DoubleSide });

  var n = buildings.length;

  // Layer 1: single shadow mesh — renderOrder 1
  var shadowGeo = new THREE.BufferGeometry();
  var shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.frustumCulled = false;
  shadowMesh.renderOrder = 1;
  scene.add(shadowMesh);

  // Layer 2: individual fills — renderOrder 2
  // Layer 3: individual outlines — renderOrder 3
  for (var i = 0; i < n; i++) {
    var pts = buildings[i].pts;

    // Use ShapeGeometry directly (it handles concave polygons via earcut)
    var fillShape = new THREE.Shape();
    fillShape.moveTo(pts[0][0], pts[0][1]);
    for (var p = 1; p < pts.length; p++) fillShape.lineTo(pts[p][0], pts[p][1]);
    fillShape.closePath();
    var fill = new THREE.Mesh(new THREE.ShapeGeometry(fillShape), fillMat);
    fill.rotation.x = -Math.PI / 2;
    fill.renderOrder = 2;
    fill.frustumCulled = false;
    scene.add(fill);

    // Outline from polygon edges
    var lv = [];
    for (var p = 0; p < pts.length; p++) {
      var p2 = (p + 1) % pts.length;
      lv.push(pts[p][0], pts[p][1], 0, pts[p2][0], pts[p2][1], 0);
    }
    var lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lv, 3));
    var outline = new THREE.LineSegments(lg, lineMat);
    outline.rotation.x = -Math.PI / 2;
    outline.renderOrder = 3;
    outline.frustumCulled = false;
    scene.add(outline);
  }

  // Shadow: Minkowski sum built from ShapeGeometry triangles + edge quads
  function updateShadows(azimuth, altitude) {
    var dirX = Math.cos(azimuth);
    var dirZ = Math.sin(azimuth);
    var tanAlt = Math.tan(altitude);
    if (tanAlt < 0.3) tanAlt = 0.3;

    var verts = [];

    for (var i = 0; i < n; i++) {
      var bld = buildings[i];
      var pts = bld.pts;
      var groundLen = bld.h / tanAlt;
      if (groundLen > 25) groundLen = 25;
      var sx = dirX * groundLen;
      var sz = dirZ * groundLen;

      // Helper: extract indexed triangle verts from ShapeGeometry as flat [x,y,x,y,...]
      function extractTris(polyPts) {
        var sh = new THREE.Shape();
        sh.moveTo(polyPts[0][0], polyPts[0][1]);
        for (var k = 1; k < polyPts.length; k++) sh.lineTo(polyPts[k][0], polyPts[k][1]);
        sh.closePath();
        var g = new THREE.ShapeGeometry(sh);
        var pa = g.attributes.position;
        var ix = g.index;
        var out = [];
        if (ix) {
          for (var k = 0; k < ix.count; k++) {
            var vi = ix.getX(k);
            out.push(pa.getX(vi), pa.getY(vi));
          }
        } else {
          for (var k = 0; k < pa.count; k++) {
            out.push(pa.getX(k), pa.getY(k));
          }
        }
        g.dispose();
        return out;
      }

      // Original footprint
      var ft = extractTris(pts);
      for (var t = 0; t < ft.length; t += 2) {
        verts.push(ft[t], ft[t+1], 0);
      }

      // Shifted footprint
      var shifted = [];
      for (var k = 0; k < pts.length; k++) shifted.push([pts[k][0] + sx, pts[k][1] + sz]);
      var st = extractTris(shifted);
      for (var t = 0; t < st.length; t += 2) {
        verts.push(st[t], st[t+1], 0);
      }

      // Edge quads (2 tris each)
      for (var k = 0; k < pts.length; k++) {
        var k2 = (k + 1) % pts.length;
        verts.push(pts[k][0], pts[k][1], 0);
        verts.push(pts[k2][0], pts[k2][1], 0);
        verts.push(pts[k2][0] + sx, pts[k2][1] + sz, 0);

        verts.push(pts[k][0], pts[k][1], 0);
        verts.push(pts[k2][0] + sx, pts[k2][1] + sz, 0);
        verts.push(pts[k][0] + sx, pts[k][1] + sz, 0);
      }
    }

    shadowGeo.dispose();
    shadowGeo = new THREE.BufferGeometry();
    shadowGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    shadowMesh.geometry = shadowGeo;
  }

  // Shadow mesh also needs rotation to go from XY shape-space to XZ world-space
  shadowMesh.rotation.x = -Math.PI / 2;

  updateShadows(Math.PI * 0.75, Math.PI / 3);

  var lastAz = -999, lastAl = -999;

  function animate() {
    animId = frame(animate);

    var azimuth = (mouse.x + 1) / 2 * Math.PI;
    var altitude = ((mouse.y + 1) / 2) * (45 * Math.PI / 180) + (45 * Math.PI / 180);
    if (Math.abs(azimuth - lastAz) > 0.01 || Math.abs(altitude - lastAl) > 0.01) {
      updateShadows(azimuth, altitude);
      lastAz = azimuth;
      lastAl = altitude;
    }

    var w2 = canvas.clientWidth, h2 = canvas.clientHeight;
    var a2 = w2 / h2;
    if (fitted) fitCam(cam, halfX, halfZ, halfZ);
    else fitCam(cam, halfX, halfZ, halfZ, frustum);
    cam.updateProjectionMatrix();
    resize();
    renderer.sortObjects = false;
    renderer.render(scene, cam);
    renderer.sortObjects = true;
  }
  animate();

  createSunCity.cleanup = function() {
    shadowGeo.dispose();
    scene.clear();
    buildings.length = 0;
  };
}

// === TOY 3: WAVE GRID (isometric, white fill + black outline) ===
function createWaveGrid() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');

  var w = canvas.clientWidth, h = canvas.clientHeight;
  var frustum = 350;
  var aspect = w / h;
  var cam = new THREE.OrthographicCamera(
    -frustum * aspect, frustum * aspect, frustum, -frustum, 1, 2000
  );
  cam.position.set(500, 500, 500);
  cam.lookAt(0, 0, 0);

  // Fewer, larger cubes on phones, where 50 a side would turn into a grey blur
  var gridN = isCompact() ? 30 : 50, scale = 50 / gridN;
  var spacing = GRID_EXTENT * 2 / gridN;
  var columns = [];
  var startOff = -GRID_EXTENT;
  var cubeSize = spacing * 0.75;

  var lineMat = new THREE.LineBasicMaterial({ color: '#000000' });
  var fillMat = drawKit.ink({});
  var sun = drawKit.light(scene, 0, true);
  drawKit.placeSun(sun, 1.15, 0.8, 600);

  var boxes = instancedBoxes(scene, new THREE.BoxGeometry(cubeSize, cubeSize, cubeSize), gridN * gridN, fillMat, lineMat);
  var mtx = new THREE.Matrix4(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  for (var gx = 0; gx < gridN; gx++) {
    for (var gz = 0; gz < gridN; gz++) {
      columns.push({ gx: gx * scale, gz: gz * scale, x: startOff + (gx + 0.5) * spacing, y: 0, z: startOff + (gz + 0.5) * spacing });
    }
  }

  var time = 0;

  function animate() {
    animId = frame(animate);
    time += 0.02;
    // The wave starts under the pointer; its numbers are in fiftieths of the footprint
    var p = pointOn(cam, ground);
    var mx = (p.x + GRID_EXTENT) / 10, mz = (p.z + GRID_EXTENT) / 10;

    for (var i = 0; i < columns.length; i++) {
      var c = columns[i];
      var dx = c.gx - mx;
      var dz = c.gz - mz;
      var dist = Math.sqrt(dx * dx + dz * dz);
      var wave = Math.sin(dist * 0.4 - time * 3) * Math.max(0, 1 - dist / 20) * 50;
      var ambient = Math.sin(c.gx * 0.3 + time) * Math.cos(c.gz * 0.3 + time * 0.7) * 6;
      c.y += (wave + ambient - c.y) * 0.1;
      boxes.set(i, mtx.makeScale(1, 1 + Math.abs(c.y) / 25, 1).setPosition(c.x, c.y, c.z));
    }
    boxes.update();

    footprintCam(cam, frustum, GRID_EXTENT, 0);
    resize();
    renderer.render(scene, cam);
  }
  animate();

  createWaveGrid.cleanup = function() { drawKit.reset(); boxes.dispose(); scene.clear(); columns.length = 0; };
}

// === TOY 4: DYNAMIC RELAXATION MESH (isometric, matched domain with wave) ===
function createRelaxMesh() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');

  var w = canvas.clientWidth, h = canvas.clientHeight;
  var frustum = 350;
  var aspect = w / h;
  var cam = new THREE.OrthographicCamera(
    -frustum * aspect, frustum * aspect, frustum, -frustum, 1, 2000
  );
  cam.position.set(500, 500, 500);
  cam.lookAt(0, 0, 0);

  var gridN = 28;
  var restLength = GRID_EXTENT * 2 / (gridN - 1);
  var nodes = [];
  var springs = [];
  var startOff = -GRID_EXTENT;
  var load = 0.5;

  for (var i = 0; i < gridN; i++) {
    for (var j = 0; j < gridN; j++) {
      var pinned = (i === 0 || i === gridN - 1 || j === 0 || j === gridN - 1);
      nodes.push({
        x: startOff + i * restLength,
        y: 0,
        z: startOff + j * restLength,
        vx: 0, vy: 0, vz: 0,
        pinned: pinned,
        gi: i, gj: j
      });
    }
  }

  for (var i = 0; i < gridN; i++) {
    for (var j = 0; j < gridN; j++) {
      var idx = i * gridN + j;
      if (j < gridN - 1) springs.push([idx, idx + 1, restLength]);
      if (i < gridN - 1) springs.push([idx, idx + gridN, restLength]);
    }
  }

  var linePositions = new Float32Array(springs.length * 6);
  var lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  var lineMat = new THREE.LineBasicMaterial({ color: '#000000' });
  var lineMesh = new THREE.LineSegments(lineGeo, lineMat);
  scene.add(lineMesh);

  sliderEl = document.createElement('input');
  sliderEl.type = 'range';
  sliderEl.min = '0';
  sliderEl.max = '100';
  sliderEl.value = '50';
  sliderEl.className = 'play-slider';
  sliderEl.setAttribute('aria-label', say('Load', 'Carga'));
  canvas.parentElement.appendChild(sliderEl);
  sliderEl.addEventListener('input', function() {
    load = sliderEl.value / 100;
    wake();
  });
  freeRectCache = null;
  // On a touch screen the drawing itself works as the slider: drag up for more load
  var dragY = null, dragLoad = 0;
  var onDown = function(e) { if (e.pointerType !== 'mouse') { dragY = e.clientY; dragLoad = load; } };
  var onMove = function(e) {
    if (dragY === null) return;
    load = Math.max(0, Math.min(1, dragLoad + (dragY - e.clientY) / (canvas.clientHeight * 0.4)));
    sliderEl.value = String(Math.round(load * 100));
  };
  var onUp = function() { dragY = null; };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  var stiffness = 0.5;
  var damping = 0.9;

  function simulate() {
    var gravity = load * 1.2;
    for (var i = 0; i < nodes.length; i++) {
      if (!nodes[i].pinned) nodes[i].vy += gravity;
    }

    for (var s = 0; s < springs.length; s++) {
      var sp = springs[s];
      var a = nodes[sp[0]], b = nodes[sp[1]];
      var dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      var dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
      if (dist < 0.001) continue;
      var force = (dist - sp[2]) * stiffness;
      var fx = dx/dist*force, fy = dy/dist*force, fz = dz/dist*force;
      if (!a.pinned) { a.vx += fx; a.vy += fy; a.vz += fz; }
      if (!b.pinned) { b.vx -= fx; b.vy -= fy; b.vz -= fz; }
    }

    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.pinned) continue;
      n.vx *= damping; n.vy *= damping; n.vz *= damping;
      n.x += n.vx; n.y += n.vy; n.z += n.vz;
    }
  }

  function updateLines() {
    var pos = lineGeo.attributes.position.array;
    for (var s = 0; s < springs.length; s++) {
      var a = nodes[springs[s][0]], b = nodes[springs[s][1]];
      pos[s*6] = a.x; pos[s*6+1] = a.y; pos[s*6+2] = a.z;
      pos[s*6+3] = b.x; pos[s*6+4] = b.y; pos[s*6+5] = b.z;
    }
    lineGeo.attributes.position.needsUpdate = true;
  }

  function animate() {
    animId = frame(animate);
    for (var step = 0; step < 4; step++) simulate();
    updateLines();

    footprintCam(cam, frustum, GRID_EXTENT, 120);
    resize();
    renderer.render(scene, cam);
  }
  animate();

  createRelaxMesh.cleanup = function() {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    lineGeo.dispose(); lineMat.dispose();
    scene.clear();
    nodes.length = 0;
    springs.length = 0;
  };
}

// === TOY 5: L-SYSTEM TREE (2D, click to grow) ===
function createLSystem() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');

  var w = canvas.clientWidth, h = canvas.clientHeight;
  var frustum = 300;
  var aspect = w / h;
  var cam = new THREE.OrthographicCamera(
    -frustum * aspect, frustum * aspect, frustum, -frustum, 1, 1000
  );
  cam.position.set(0, 0, 500);
  cam.lookAt(0, 0, 0);

  var treeGroup = new THREE.Group();
  scene.add(treeGroup);

  var lineMat = new THREE.LineBasicMaterial({ color: '#000000' });
  // The last generation has a quarter of a million twigs: too fine and too heavy for a phone
  var iterations = 2;
  var maxIterations = isCompact() ? 5 : 6;
  var bounds = null;
  var baseAngle = 22 + Math.random() * 10;

  function generateString(n) {
    var axiom = 'F';
    var rules = 'FF+[+F-F-F]-[-F+F+F]';
    var current = axiom;
    for (var i = 0; i < n; i++) {
      var next = '';
      for (var c = 0; c < current.length; c++) {
        next += current[c] === 'F' ? rules : current[c];
      }
      current = next;
    }
    return current;
  }

  function drawTree(str, angle, initLen) {
    disposeGroup(treeGroup);
    treeGroup.clear();

    var stack = [];
    var x = 0, y = 0, dir = Math.PI / 2;
    var len = initLen;
    var positions = [];
    var depth = 0;

    for (var c = 0; c < str.length; c++) {
      var ch = str[c];
      if (ch === 'F') {
        var nx = x + Math.cos(dir) * len;
        var ny = y + Math.sin(dir) * len;
        positions.push(x, y, 0, nx, ny, 0);
        x = nx; y = ny;
      } else if (ch === '+') {
        dir += angle * (1 + (Math.random() - 0.5) * 0.3);
      } else if (ch === '-') {
        dir -= angle * (1 + (Math.random() - 0.5) * 0.3);
      } else if (ch === '[') {
        stack.push({ x: x, y: y, dir: dir, len: len, depth: depth });
        depth++;
        len *= 0.7;
      } else if (ch === ']') {
        var s = stack.pop();
        if (s) { x = s.x; y = s.y; dir = s.dir; len = s.len; depth = s.depth; }
      }
    }

    if (positions.length > 0) {
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      var lines = new THREE.LineSegments(geo, lineMat);
      treeGroup.add(lines);
      geo.computeBoundingBox();
      bounds = geo.boundingBox;
    }
  }

  function grow() {
    if (iterations >= maxIterations) {
      iterations = 0;
      baseAngle = 22 + Math.random() * 10;
    }
    iterations++;
    var str = generateString(iterations);
    var len = 100 / Math.pow(1.8, iterations - 1);
    var rad = baseAngle * Math.PI / 180;
    drawTree(str, rad, len);
  }

  grow();

  var clickHandler = function() { grow(); };
  canvas.addEventListener('click', clickHandler);

  function animate() {
    animId = frame(animate);
    var w2 = canvas.clientWidth, h2 = canvas.clientHeight;
    var a2 = w2 / h2;
    setCamFrustum(cam, frustum, a2);
    cam.updateProjectionMatrix();
    if (bounds) {
      // Every generation stands on the lower edge of the free area and fills it on small screens
      var f = freeRect(), u = (cam.right - cam.left) / w2;
      var k = Math.min((f.x1 - f.x0) * u / (bounds.max.x - bounds.min.x), (f.y1 - f.y0) * u / (bounds.max.y - bounds.min.y));
      if (!isCompact()) k = Math.min(1, k);
      // In line with the title where there is room, otherwise in the middle of the free area
      var half = (bounds.max.x - bounds.min.x) * k / 2 / u;
      var mid = isCompact() && w2 / 2 - half >= f.x0 && w2 / 2 + half <= f.x1 ? w2 / 2 : (f.x0 + f.x1) / 2;
      treeGroup.scale.setScalar(k);
      treeGroup.position.x = cam.left + mid * u - (bounds.min.x + bounds.max.x) / 2 * k;
      treeGroup.position.y = cam.top - f.y1 * u - bounds.min.y * k;
    }
    resize();
    renderer.render(scene, cam);
  }
  animate();

  createLSystem.cleanup = function() {
    disposeGroup(treeGroup); lineMat.dispose();
    canvas.removeEventListener('click', clickHandler);
    scene.clear();
  };
}

// === TOY 6: SWARM (2D, cursor = black attractor, particles chase it) ===
function createSwarm() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');

  var w = canvas.clientWidth, h = canvas.clientHeight;
  var frustum = isPortrait() ? 150 : 200;
  var aspect = w / h;
  var cam = new THREE.OrthographicCamera(
    -frustum * aspect, frustum * aspect, frustum, -frustum, 1, 1000
  );
  cam.position.set(0, 0, 500);
  cam.lookAt(0, 0, 0);

  var numParticles = 80;
  var touch = isCoarse(), time = 0, ax = 0, ay = 0;
  var particles = [];
  var particleMeshes = [];
  var trails = [];

  var attractorGeo = new THREE.CircleGeometry(4, 16);
  var attractorMat = new THREE.MeshBasicMaterial({ color: '#000000' });
  var attractor = new THREE.Mesh(attractorGeo, attractorMat);
  scene.add(attractor);

  var particleMat = new THREE.MeshBasicMaterial({ color: '#000000' });

  for (var i = 0; i < numParticles; i++) {
    var size = 1 + Math.random() * 2;
    var geo = new THREE.CircleGeometry(size, 8);
    var mesh = new THREE.Mesh(geo, particleMat);
    var initF = adaptFrustum(frustum, aspect, 'fill');
    var px = (Math.random() - 0.5) * initF * aspect * 1.5;
    var py = (Math.random() - 0.5) * initF * 1.5;
    mesh.position.set(px, py, 0);
    scene.add(mesh);
    particleMeshes.push(mesh);
    particles.push({
      x: px, y: py,
      vx: (Math.random() - 0.5) * 2,
      vy: (Math.random() - 0.5) * 2,
      size: size
    });

    var trailGeo = new THREE.BufferGeometry();
    var trailPositions = new Float32Array(10 * 3);
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    var trailMat = new THREE.LineBasicMaterial({ color: '#000000', transparent: true, opacity: 0.15 });
    var trailLine = new THREE.Line(trailGeo, trailMat);
    scene.add(trailLine);
    trails.push({ line: trailLine, history: [] });
  }

  function animate() {
    animId = frame(animate);
    var w2 = canvas.clientWidth, h2 = canvas.clientHeight;
    var a2 = w2 / h2;

    var af = adaptFrustum(frustum, a2, 'fill');
    // With no finger on the glass the attractor wanders, so the swarm keeps moving
    if (touch && !held && performance.now() - lastInput > 1200) {
      time += 0.012;
      ax += (Math.sin(time * 1.3) * af * a2 * 0.7 - ax) * 0.03;
      ay += (Math.sin(time) * af * 0.45 - ay) * 0.03;
    } else if (isCompact()) {
      ax = mouse.x * af * a2;
      ay = mouse.y * af;
    } else {
      // At rest the swarm gathers in the middle of the free area
      var over = mouse.x || mouse.y;
      ax = over ? (cam.left + cam.right) / 2 + mouse.x * af * a2 : 0;
      ay = over ? (cam.top + cam.bottom) / 2 + mouse.y * af : 0;
    }
    attractor.position.set(ax, ay, 1);

    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var dx = ax - p.x;
      var dy = ay - p.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 1) {
        var force = Math.min(0.8, 30 / (dist + 10));
        p.vx += (dx / dist) * force;
        p.vy += (dy / dist) * force;
      }

      for (var j = 0; j < particles.length; j++) {
        if (i === j) continue;
        var ox = p.x - particles[j].x;
        var oy = p.y - particles[j].y;
        var od = Math.sqrt(ox * ox + oy * oy);
        if (od < 15 && od > 0.1) {
          var repel = 0.3 / od;
          p.vx += (ox / od) * repel;
          p.vy += (oy / od) * repel;
        }
      }

      p.vx *= 0.96;
      p.vy *= 0.96;
      p.x += p.vx;
      p.y += p.vy;

      particleMeshes[i].position.set(p.x, p.y, 0);

      var trail = trails[i];
      trail.history.push({ x: p.x, y: p.y });
      if (trail.history.length > 10) trail.history.shift();
      var tpos = trail.line.geometry.attributes.position.array;
      for (var t = 0; t < 10; t++) {
        var hi = Math.min(t, trail.history.length - 1);
        var h = trail.history[hi];
        tpos[t * 3] = h.x;
        tpos[t * 3 + 1] = h.y;
        tpos[t * 3 + 2] = -1;
      }
      trail.line.geometry.attributes.position.needsUpdate = true;
    }

    if (isCompact()) setCamFrustum(cam, frustum, a2, 'fill');
    else fitCam(cam, 0, 0, 0, frustum);
    cam.updateProjectionMatrix();
    resize();
    renderer.render(scene, cam);
  }
  animate();

  createSwarm.cleanup = function() {
    scene.clear();
    particles.length = 0;
    particleMeshes.length = 0;
    trails.length = 0;
  };
}

// Shared helpers for the toys below
// Portrait framing for tall isometric objects: zoom out less than 'fill'
function setCamFrustumTall(cam, baseFrustum, aspect) {
  var f = aspect >= 1 ? baseFrustum : baseFrustum / aspect * 0.72;
  cam.left = -f * aspect; cam.right = f * aspect; cam.top = f; cam.bottom = -f;
}
function setInstructions(text) {
  var el = document.getElementById('play-instructions');
  if (el) el.textContent = forPointer(text);
}
// Two quick taps in the same place; two quick strokes do not count
function doubleTap() {
  var last = 0, x = 0, y = 0;
  return function(e) {
    var now = performance.now();
    if (now - last < 320 && Math.hypot(e.clientX - x, e.clientY - y) < 30) { last = 0; return true; }
    last = now; x = e.clientX; y = e.clientY;
    return false;
  };
}
function boxWithEdges(w, h, d, fillMat, lineMat) {
  var geo = new THREE.BoxGeometry(w, h, d);
  var g = new THREE.Group();
  g.add(new THREE.Mesh(geo, fillMat));
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), lineMat));
  return g;
}
function disposeGroup(g) {
  g.traverse(function(o) { if (o.geometry) o.geometry.dispose(); });
}
function readBest(key) {
  try { return parseInt(localStorage.getItem(key) || '0', 10) || 0; } catch (e) { return 0; }
}
function writeBest(key, v) {
  try { localStorage.setItem(key, String(v)); } catch (e) {}
}

// Pointer position in normalized device coords, shared by toys that need touch dragging
function trackPointer(onMove, onDown) {
  var state = { x: 0, y: 0, down: false, moved: false };
  function update(e) {
    pointerNdc(e, state);
    state.moved = true;
  }
  var move = function(e) { update(e); if (onMove) onMove(state, e); };
  var down = function(e) { state.down = true; update(e); if (onDown) onDown(state, e); };
  var up = function() { state.down = false; };
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerdown', down);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  var prevTouch = canvas.style.touchAction;
  canvas.style.touchAction = 'none';
  state.dispose = function() {
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerdown', down);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    canvas.style.touchAction = prevTouch;
  };
  return state;
}

// === TOY 7: STACK (isometric game — slabs fall until they land on anything below) ===
function createStack() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');
  var w = canvas.clientWidth, h = canvas.clientHeight;
  var frustum = 220;
  var cam = new THREE.OrthographicCamera(-frustum * w / h, frustum * w / h, frustum, -frustum, 1, 6000);

  var lineMat = new THREE.LineBasicMaterial({ color: '#000000' });
  var fillMat = drawKit.ink({});
  var sun = drawKit.light(scene, 240);

  var H = 12, SIZE = 110, RANGE = 160, GRAVITY = 520;
  // A shorter swing on upright screens lets the tower be drawn larger
  if (isPortrait()) RANGE = 120;
  var blocks, moving, falling, current, t, over, camY, perfect, best, score;
  var world = new THREE.Group();
  scene.add(world);

  function makeMesh(b) {
    var g = boxWithEdges(b.w, b.h, b.d, fillMat, lineMat);
    drawKit.shade(g);
    g.position.set(b.x, b.y, b.z);
    world.add(g);
    b.mesh = g;
    return b;
  }
  function top(b) { return b.y + b.h / 2; }
  function overlap1(a0, a1, b0, b1) { return Math.min(a1, b1) - Math.max(a0, b0); }
  function overlaps(a, b) {
    return overlap1(a.x - a.w / 2, a.x + a.w / 2, b.x - b.w / 2, b.x + b.w / 2) > 0.5 &&
           overlap1(a.z - a.d / 2, a.z + a.d / 2, b.z - b.d / 2, b.z + b.d / 2) > 0.5;
  }
  // Highest settled block under a footprint, or null if it would fall into the void
  function support(r, below) {
    var bestB = null;
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (top(b) > below + 0.01) continue;
      if (!overlaps(r, b)) continue;
      if (!bestB || top(b) > top(bestB)) bestB = b;
    }
    return bestB;
  }
  function maxTop() {
    var m = top(blocks[0]);
    for (var i = 1; i < blocks.length; i++) m = Math.max(m, top(blocks[i]));
    return m;
  }

  // Drop a rectangle from its current height: it lands on the highest support or falls away
  function drop(r) {
    var s = support(r, r.y - r.h / 2);
    r.vy = 0;
    if (s) { r.restY = top(s) + r.h / 2; r.toVoid = false; }
    else { r.restY = -Infinity; r.toVoid = true; r.spin = (Math.random() - 0.5) * 0.05; }
    falling.push(r);
    return s;
  }

  function reset() {
    disposeGroup(world);
    world.clear();
    blocks = []; falling = []; over = false; camY = 0; perfect = 0; score = 0;
    best = readBest('play-stack-best');
    blocks.push(makeMesh({ x: 0, z: 0, w: SIZE, d: SIZE, h: H * 8, y: -H * 4 }));
    spawn(blocks[0], 0);
    updateText();
  }

  function spawn(ref, axisIndex) {
    var y = maxTop() + H * 1.5;
    current = makeMesh({ x: ref.x, z: ref.z, w: ref.w, d: ref.d, h: H, y: y });
    current.axis = axisIndex % 2 ? 'z' : 'x';
    current.axisIndex = axisIndex;
    current.ox = ref.x; current.oz = ref.z;
    t = 1;
  }

  function updateText() {
    var bestTxt = best ? say(', best ', ', récord ') + best : '';
    if (over) setInstructions(say('height ', 'altura ') + score + bestTxt + say('. click to build again', '. haz clic para volver a construir'));
    else setInstructions(say('height ', 'altura ') + score + bestTxt + say('. click or space to drop the slab', '. haz clic o pulsa espacio para soltar la losa'));
  }

  function place() {
    if (over) { reset(); return; }
    if (!current) return;
    var c = current;
    current = null;
    var s = support(c, c.y - c.h / 2);

    if (!s) {
      // Missed everything: it falls away and the game ends
      drop(c);
      over = true;
      if (score > best) { best = score; writeBest('play-stack-best', best); }
      updateText();
      return;
    }

    // Snap near-perfect drops onto the support
    if (Math.abs(c.x - s.x) < 2.5 && Math.abs(c.z - s.z) < 2.5 && Math.abs(c.w - s.w) < 0.5 && Math.abs(c.d - s.d) < 0.5) {
      c.x = s.x; c.z = s.z; c.mesh.position.x = c.x; c.mesh.position.z = c.z;
      perfect++;
    } else {
      perfect = 0;
    }

    // Split into the part resting on the support and the strips hanging past it
    var kx0 = Math.max(c.x - c.w / 2, s.x - s.w / 2), kx1 = Math.min(c.x + c.w / 2, s.x + s.w / 2);
    var kz0 = Math.max(c.z - c.d / 2, s.z - s.d / 2), kz1 = Math.min(c.z + c.d / 2, s.z + s.d / 2);
    var cx0 = c.x - c.w / 2, cx1 = c.x + c.w / 2, cz0 = c.z - c.d / 2, cz1 = c.z + c.d / 2;
    world.remove(c.mesh); disposeGroup(c.mesh);

    var kept = makeMesh({ x: (kx0 + kx1) / 2, z: (kz0 + kz1) / 2, w: kx1 - kx0, d: kz1 - kz0, h: H, y: c.y });
    var pieces = [];
    function piece(x0, x1, z0, z1) {
      if (x1 - x0 > 0.5 && z1 - z0 > 0.5) pieces.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h: H, y: c.y });
    }
    piece(cx0, kx0, cz0, cz1);
    piece(kx1, cx1, cz0, cz1);
    piece(kx0, kx1, cz0, kz0);
    piece(kx0, kx1, kz1, cz1);

    drop(kept);
    for (var i = 0; i < pieces.length; i++) drop(makeMesh(pieces[i]));

    // Reward: every 4 perfect drops the slab grows back a little
    if (perfect > 0 && perfect % 4 === 0) {
      kept.w = Math.min(SIZE, kept.w + 10); kept.d = Math.min(SIZE, kept.d + 10);
      world.remove(kept.mesh); disposeGroup(kept.mesh);
      makeMesh(kept);
    }

    kept.next = c.axisIndex + 1;
    updateText();
  }

  var onPointer = function(e) { e.preventDefault(); place(); };
  var onKey = function(e) {
    // Space on a focused button or field keeps its normal meaning
    if (e.target.closest && e.target.closest('button, input, textarea, select')) return;
    if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); place(); }
  };
  canvas.addEventListener('pointerdown', onPointer);
  window.addEventListener('keydown', onKey);

  reset();
  var last = performance.now();

  function animate() {
    animId = frame(animate);
    var now = performance.now();
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (current) {
      t += dt * (0.55 + Math.min(score, 40) * 0.025);
      var f = (t / 2) % 1;
      var tri = 4 * Math.abs(f - 0.5) - 1;
      if (current.axis === 'x') current.x = current.ox + tri * RANGE;
      else current.z = current.oz + tri * RANGE;
      current.mesh.position.x = current.x;
      current.mesh.position.z = current.z;
    }

    for (var i = falling.length - 1; i >= 0; i--) {
      var b = falling[i];
      b.vy -= GRAVITY * dt;
      b.y += b.vy * dt;
      if (!b.toVoid) {
        // Something else may have settled underneath meanwhile
        var sup = support(b, b.y - b.h / 2 - b.vy * dt + 0.01);
        if (sup) b.restY = top(sup) + b.h / 2;
        else { b.toVoid = true; b.spin = (Math.random() - 0.5) * 0.05; }
      }
      if (!b.toVoid && b.y <= b.restY) {
        b.y = b.restY;
        b.mesh.position.y = b.y;
        blocks.push(b);
        falling.splice(i, 1);
        score = Math.max(score, Math.round((maxTop() - top(blocks[0])) / H));
        if (b.next !== undefined && !over) spawn(b, b.next);
        updateText();
        continue;
      }
      b.mesh.position.y = b.y;
      if (b.toVoid) {
        b.mesh.rotation.z += b.spin;
        if (b.y < camY - 900) { world.remove(b.mesh); disposeGroup(b.mesh); falling.splice(i, 1); }
      }
    }

    // Keep the scene light: forget slabs far below the view
    if (blocks.length > 120) {
      var cutoff = maxTop() - 700;
      for (var k = blocks.length - 1; k > 0; k--) {
        if (top(blocks[k]) < cutoff) { world.remove(blocks[k].mesh); disposeGroup(blocks[k].mesh); blocks.splice(k, 1); }
      }
    }

    var targetY = Math.max(0, maxTop());
    camY += (targetY - camY) * 0.06;
    cam.position.set(500, 500 + camY, 500);
    cam.lookAt(0, camY, 0);
    drawKit.placeSun(sun, 1.15, 0.85, 600, camY - 60);

    var w2 = canvas.clientWidth, h2 = canvas.clientHeight;
    if (isPortrait()) fitCam(cam, (RANGE + SIZE) * Math.SQRT1_2, 60, 180);
    else if (isCompact()) setCamFrustum(cam, frustum, w2 / h2, 'fill');
    else fitCam(cam, (RANGE + SIZE) * Math.SQRT1_2, 180, 180, frustum);
    cam.updateProjectionMatrix();
    resize();
    renderer.render(scene, cam);
  }
  animate();

  createStack.cleanup = function() {
    canvas.removeEventListener('pointerdown', onPointer);
    window.removeEventListener('keydown', onKey);
    disposeGroup(world);
    drawKit.reset();
    scene.clear();
  };
}

// === TOY 8: ISOVIST (top-down modular plan, visibility from the cursor) ===
function createIsovist() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');
  var frustum = 200;
  var cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000);
  cam.position.set(0, 0, 500);
  cam.lookAt(0, 0, 0);

  var black = new THREE.MeshBasicMaterial({ color: '#000000', side: THREE.DoubleSide });
  // The whole building is hatched; what the eye can see is left as white paper
  var white = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  var hatch = drawKit.hatch();
  var plan = new THREE.Group();
  scene.add(plan);
  var vis = new THREE.Group();
  scene.add(vis);

  var segs = [], columns = [], box = { x0: 0, x1: 0, y0: 0, y1: 0 }, M = 30, WALL = 3;
  var pointer = trackPointer();
  // Click or tap for a new plan; a finger drag only moves the eye
  var onClick = function() { generate(); freeEye(); };
  canvas.addEventListener('click', onClick);

  function bar(x1, y1, x2, y2, thick, group) {
    var len = Math.hypot(x2 - x1, y2 - y1);
    var m = new THREE.Mesh(new THREE.PlaneGeometry(len + thick, thick), black);
    m.position.set((x1 + x2) / 2, (y1 + y2) / 2, 1);
    m.rotation.z = Math.atan2(y2 - y1, x2 - x1);
    group.add(m);
  }

  // Walls live on a modular grid: every coordinate is an integer number of modules
  function wall(gx1, gy1, gx2, gy2) {
    var x1 = box.x0 + gx1 * M, y1 = box.y0 + gy1 * M, x2 = box.x0 + gx2 * M, y2 = box.y0 + gy2 * M;
    segs.push([x1, y1, x2, y2]);
    bar(x1, y1, x2, y2, WALL, plan);
  }
  function wallWithDoor(gx1, gy1, gx2, gy2) {
    var len = Math.abs(gx2 - gx1) + Math.abs(gy2 - gy1);
    if (len < 3) { wall(gx1, gy1, gx2, gy2); return; }
    var at = 1 + Math.floor(Math.random() * (len - 2));
    var dx = Math.sign(gx2 - gx1), dy = Math.sign(gy2 - gy1);
    wall(gx1, gy1, gx1 + dx * at, gy1 + dy * at);
    wall(gx1 + dx * (at + 1), gy1 + dy * (at + 1), gx2, gy2);
  }

  var rooms = [];
  function split(x0, y0, x1, y1, depth) {
    var rw = x1 - x0, rh = y1 - y0;
    var canV = rw >= 6, canH = rh >= 6;
    if (depth <= 0 || (!canV && !canH)) { rooms.push([x0, y0, x1, y1]); return; }
    var vertical = canV && (!canH || rw > rh || (rw === rh && Math.random() < 0.5));
    if (vertical) {
      var sx = x0 + 3 + Math.floor(Math.random() * (rw - 5));
      wallWithDoor(sx, y0, sx, y1);
      split(x0, y0, sx, y1, depth - 1); split(sx, y0, x1, y1, depth - 1);
    } else {
      var sy = y0 + 3 + Math.floor(Math.random() * (rh - 5));
      wallWithDoor(x0, sy, x1, sy);
      split(x0, y0, x1, sy, depth - 1); split(x0, sy, x1, y1, depth - 1);
    }
  }

  // Free screen area (in world units) left by the sidebar and the bottom controls
  function freeArea() {
    var cw = canvas.clientWidth, ch = canvas.clientHeight, f = freeRect();
    var u = adaptFrustum(frustum, cw / ch, 'fill') * 2 / ch;
    return { x0: (f.x0 - cw / 2) * u, x1: (f.x1 - cw / 2) * u, y0: (ch / 2 - f.y1) * u, y1: (ch / 2 - f.y0) * u, u: u };
  }

  function generate() {
    disposeGroup(plan); plan.clear(); segs = []; rooms = []; columns = [];
    var f = freeArea();
    var fw = f.x1 - f.x0, fh = f.y1 - f.y0;
    M = Math.max(14, Math.min(fw, fh) / 9);
    var cols = Math.max(6, Math.floor(fw / M)), rowsN = Math.max(6, Math.floor(fh / M));
    var pw = cols * M, ph = rowsN * M;
    var cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
    box = { x0: cx - pw / 2, x1: cx + pw / 2, y0: cy - ph / 2, y1: cy + ph / 2, cols: cols, rows: rowsN };
    WALL = Math.max(2, M * 0.11);
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), hatch);
    floor.position.set(cx, cy, 0);
    plan.add(floor);
    wall(0, 0, cols, 0); wall(cols, 0, cols, rowsN); wall(cols, rowsN, 0, rowsN); wall(0, rowsN, 0, 0);
    split(0, 0, cols, rowsN, 4);
    // One column at the centre of each large room, on the grid and clear of walls
    var c = M * 0.32;
    for (var i = 0; i < rooms.length; i++) {
      var r = rooms[i];
      if (r[2] - r[0] < 4 || r[3] - r[1] < 4) continue;
      var gx = Math.round((r[0] + r[2]) / 2), gy = Math.round((r[1] + r[3]) / 2);
      var x = box.x0 + gx * M, y = box.y0 + gy * M;
      segs.push([x - c, y - c, x + c, y - c], [x + c, y - c, x + c, y + c], [x + c, y + c, x - c, y + c], [x - c, y + c, x - c, y - c]);
      columns.push([x, y, c]);
      var col = new THREE.Mesh(new THREE.PlaneGeometry(c * 2, c * 2), black);
      col.position.set(x, y, 1);
      plan.add(col);
    }
  }

  function cast(ox, oy, dx, dy) {
    var bestT = Infinity;
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      var ex = s[2] - s[0], ey = s[3] - s[1];
      var den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      var tt = ((s[0] - ox) * ey - (s[1] - oy) * ex) / den;
      var u = ((s[0] - ox) * dy - (s[1] - oy) * dx) / den;
      if (tt > 1e-6 && u >= -1e-6 && u <= 1 + 1e-6 && tt < bestT) bestT = tt;
    }
    return bestT;
  }

  function isovist(ox, oy) {
    var angles = [];
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      for (var k = 0; k < 2; k++) {
        var a = Math.atan2(s[k * 2 + 1] - oy, s[k * 2] - ox);
        angles.push(a - 0.00005, a + 0.00005);
      }
    }
    angles.sort(function(p, q) { return p - q; });
    var pts = [];
    for (var j = 0; j < angles.length; j++) {
      var dx = Math.cos(angles[j]), dy = Math.sin(angles[j]);
      var d = cast(ox, oy, dx, dy);
      if (d < Infinity) pts.push([ox + dx * d, oy + dy * d]);
    }
    return pts;
  }

  // Is the point on a wall or column, dot included? Then keep the eye where it was
  function blocked(x, y) {
    for (var k = 0; k < columns.length; k++) {
      var o = columns[k];
      if (Math.abs(x - o[0]) < o[2] + WALL && Math.abs(y - o[1]) < o[2] + WALL) return true;
    }
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i], ex = s[2] - s[0], ey = s[3] - s[1];
      var l2 = ex * ex + ey * ey || 1;
      var tt = Math.max(0, Math.min(1, ((x - s[0]) * ex + (y - s[1]) * ey) / l2));
      if (Math.hypot(x - (s[0] + ex * tt), y - (s[1] + ey * tt)) < Math.max(WALL * 2, M * 0.14 + WALL / 2)) return true;
    }
    return false;
  }

  // A new plan can put a wall or column on top of the eye: step to the nearest free spot
  function freeEye() {
    var m = WALL * 2, x0 = eye.x, y0 = eye.y;
    for (var r = 0; r < M * 6; r += M * 0.15) {
      for (var k = 0; k < 16; k++) {
        var x = Math.max(box.x0 + m, Math.min(box.x1 - m, x0 + Math.cos(k * Math.PI / 8) * r));
        var y = Math.max(box.y0 + m, Math.min(box.y1 - m, y0 + Math.sin(k * Math.PI / 8) * r));
        if (!blocked(x, y)) { eye.x = x; eye.y = y; return; }
      }
    }
  }

  generate();
  var eye = { x: (box.x0 + box.x1) / 2 + M * 0.5, y: (box.y0 + box.y1) / 2 + M * 0.5 };
  freeEye();
  var resizeTimer = null, lastW = canvas.clientWidth, lastH = canvas.clientHeight, lastText = 0;
  var eyeDot = new THREE.Mesh(new THREE.CircleGeometry(1, 24), black);
  eyeDot.position.z = 3;
  scene.add(eyeDot);

  function animate() {
    animId = frame(animate);
    var w2 = canvas.clientWidth, h2 = canvas.clientHeight, a2 = w2 / h2;
    if (w2 !== lastW || h2 !== lastH) {
      lastW = w2; lastH = h2;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function() { generate(); eye.x = (box.x0 + box.x1) / 2 + M * 0.5; eye.y = (box.y0 + box.y1) / 2 + M * 0.5; freeEye(); wake(); }, 200);
    }
    var af = adaptFrustum(frustum, a2, 'fill');
    var px = pointer.moved ? pointer.x : mouse.x, py = pointer.moved ? pointer.y : mouse.y;
    if (pointer.moved || mouse.x || mouse.y) {
      var tx = Math.max(box.x0 + WALL * 2, Math.min(box.x1 - WALL * 2, px * af * a2));
      var ty = Math.max(box.y0 + WALL * 2, Math.min(box.y1 - WALL * 2, py * af));
      if (!blocked(tx, ty)) { eye.x = tx; eye.y = ty; }
    }
    eyeDot.scale.setScalar(Math.max(3, M * 0.14));
    eyeDot.position.x = eye.x; eyeDot.position.y = eye.y;

    // The visible area: white paper over the hatching, with a fine edge
    disposeGroup(vis); vis.clear();
    var pts = isovist(eye.x, eye.y), n = pts.length, area = 0;
    var line = af / h2 * 0.75; // half of 1.5 screen pixels
    var tris = [], fan = [];
    for (var i = 0; i < n; i++) {
      var p = pts[i], q = pts[(i + 1) % n];
      area += (p[0] - eye.x) * (q[1] - eye.y) - (q[0] - eye.x) * (p[1] - eye.y);
      var ex = q[0] - p[0], ey = q[1] - p[1], el = Math.hypot(ex, ey);
      if (el > 0.5) {
        var nx = -ey / el * line, ny = ex / el * line, tx = ex / el * line, ty = ey / el * line;
        var ax = p[0] - tx, ay = p[1] - ty, bx = q[0] + tx, by = q[1] + ty;
        tris.push(ax + nx, ay + ny, 2, bx + nx, by + ny, 2, bx - nx, by - ny, 2, ax + nx, ay + ny, 2, bx - nx, by - ny, 2, ax - nx, ay - ny, 2);
      }
      fan.push(eye.x, eye.y, 0.5, p[0], p[1], 0.5, q[0], q[1], 0.5);
    }
    var tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
    var outlineMesh = new THREE.Mesh(tg, black);
    outlineMesh.frustumCulled = false;
    vis.add(outlineMesh);
    var fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(fan, 3));
    var seen = new THREE.Mesh(fg, white);
    seen.frustumCulled = false;
    vis.add(seen);

    var now = performance.now();
    if (now - lastText > 150) {
      lastText = now;
      // One module is 1.2 m
      var m2 = Math.abs(area) / 2 / (M * M) * 1.44;
      setInstructions(say('visible area ', 'área visible ') + Math.round(m2) + say(' m². move to look around, click for a new plan', ' m². mueve el cursor para mirar alrededor, haz clic para otra planta'));
    }

    setCamFrustum(cam, frustum, a2, 'fill');
    cam.updateProjectionMatrix();
    resize();
    renderer.render(scene, cam);
  }
  animate();

  createIsovist.cleanup = function() {
    pointer.dispose();
    canvas.removeEventListener('click', onClick);
    clearTimeout(resizeTimer);
    disposeGroup(plan); disposeGroup(vis);
    hatch.dispose(); white.dispose(); black.dispose();
    scene.clear();
  };
}

// === TOY 9: VORONOI (2D, click to add seeds, Lloyd relaxation) ===
function createVoronoi() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');
  var w = canvas.clientWidth, h = canvas.clientHeight;
  var frustum = 200;
  var aspect = w / h;
  var cam = new THREE.OrthographicCamera(-frustum * aspect, frustum * aspect, frustum, -frustum, 1, 1000);
  cam.position.set(0, 0, 500);
  cam.lookAt(0, 0, 0);

  var MAX = 160;
  var seeds = [];
  function scatter(count) {
    seeds = [];
    var af = adaptFrustum(frustum, aspect, 'fill');
    for (var i = 0; i < count; i++) {
      seeds.push([(Math.random() - 0.5) * af * aspect * 2, (Math.random() - 0.5) * af * 2]);
    }
  }
  scatter(36);

  var linePos = new Float32Array(MAX * 40 * 6);
  var lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  var lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: '#000000' }));
  lines.frustumCulled = false;
  scene.add(lines);

  var dotPos = new Float32Array((MAX + 1) * 3);
  var dotGeo = new THREE.BufferGeometry();
  dotGeo.setAttribute('position', new THREE.BufferAttribute(dotPos, 3));
  var dots = new THREE.Points(dotGeo, new THREE.PointsMaterial({ color: '#000000', size: 4, sizeAttenuation: false }));
  dots.frustumCulled = false;
  scene.add(dots);

  // Clip polygon to half-plane closer to a than b
  function clip(poly, ax, ay, bx, by) {
    var mx = (ax + bx) / 2, my = (ay + by) / 2, nx = bx - ax, ny = by - ay;
    var out = [];
    for (var i = 0; i < poly.length; i++) {
      var p = poly[i], q = poly[(i + 1) % poly.length];
      var dp = (p[0] - mx) * nx + (p[1] - my) * ny;
      var dq = (q[0] - mx) * nx + (q[1] - my) * ny;
      if (dp <= 0) out.push(p);
      if ((dp <= 0) !== (dq <= 0)) {
        var tt = dp / (dp - dq);
        out.push([p[0] + (q[0] - p[0]) * tt, p[1] + (q[1] - p[1]) * tt]);
      }
    }
    return out;
  }

  function centroid(poly) {
    var a = 0, cx = 0, cy = 0;
    for (var i = 0; i < poly.length; i++) {
      var p = poly[i], q = poly[(i + 1) % poly.length];
      var c = p[0] * q[1] - q[0] * p[1];
      a += c; cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c;
    }
    if (Math.abs(a) < 1e-6) return null;
    return [cx / (3 * a), cy / (3 * a)];
  }

  var onClick = function() {
    if (seeds.length >= MAX) { scatter(12); return; }
    var a2 = canvas.clientWidth / canvas.clientHeight;
    var af = adaptFrustum(frustum, a2, 'fill');
    seeds.push([mouse.x * af * a2 + (Math.random() - 0.5), mouse.y * af + (Math.random() - 0.5)]);
  };
  canvas.addEventListener('click', onClick);

  function animate() {
    animId = frame(animate);
    var w2 = canvas.clientWidth, h2 = canvas.clientHeight;
    var a2 = w2 / h2;
    var af = adaptFrustum(frustum, a2, 'fill');
    var hx = af * a2 * 1.02, hy = af * 1.02;
    var all = seeds.concat([[mouse.x * af * a2, mouse.y * af]]);
    var n = all.length, k = 0;

    for (var i = 0; i < n; i++) {
      var si = all[i];
      var poly = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
      for (var j = 0; j < n && poly.length; j++) {
        if (i === j) continue;
        var sj = all[j];
        if (sj[0] === si[0] && sj[1] === si[1]) continue;
        poly = clip(poly, si[0], si[1], sj[0], sj[1]);
      }
      for (var p = 0; p < poly.length && k < linePos.length - 6; p++) {
        var a = poly[p], b = poly[(p + 1) % poly.length];
        linePos[k++] = a[0]; linePos[k++] = a[1]; linePos[k++] = 0;
        linePos[k++] = b[0]; linePos[k++] = b[1]; linePos[k++] = 0;
      }
      // Lloyd relaxation for the fixed seeds (not the cursor)
      if (i < seeds.length && poly.length > 2) {
        var c = centroid(poly);
        if (c) { si[0] += (c[0] - si[0]) * 0.02; si[1] += (c[1] - si[1]) * 0.02; }
      }
      dotPos[i * 3] = si[0]; dotPos[i * 3 + 1] = si[1]; dotPos[i * 3 + 2] = 1;
    }
    lineGeo.setDrawRange(0, k / 3);
    lineGeo.attributes.position.needsUpdate = true;
    dotGeo.setDrawRange(0, n);
    dotGeo.attributes.position.needsUpdate = true;

    setCamFrustum(cam, frustum, a2, 'fill');
    cam.updateProjectionMatrix();
    resize();
    renderer.render(scene, cam);
  }
  animate();

  createVoronoi.cleanup = function() {
    canvas.removeEventListener('click', onClick);
    lineGeo.dispose(); dotGeo.dispose();
    scene.clear();
  };
}


// === TOY 10: LIFE (isometric, Conway's rules — long-lived cells grow into towers) ===
function createLife() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');
  // Same camera and footprint as wave and mesh: a 500 × 500 square centred on the origin
  var frustum = 350;
  var cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
  cam.position.set(500, 500, 500);
  cam.lookAt(0, 0, 0);

  var N = 25, C = GRID_EXTENT * 2 / 25, STEP_MS = 260, MAX_FLOORS = 9, FLOOR = C * 0.5;
  var half = N * C / 2;
  var alive = new Uint8Array(N * N), age = new Uint16Array(N * N), hgt = new Float32Array(N * N);
  var generation = 0, stale = 0, prevKey = '', prevKey2 = '';

  var fillMat = drawKit.ink({});
  var sun = drawKit.light(scene, GRID_EXTENT * 1.6);
  drawKit.placeSun(sun, 1.15, 0.78, 900);
  var board = new THREE.Mesh(new THREE.PlaneGeometry(N * C, N * C), drawKit.ink({}));
  board.rotation.x = -Math.PI / 2; board.position.y = -0.05; board.receiveShadow = true;
  scene.add(board);
  var unit = new THREE.BoxGeometry(1, 1, 1);
  var fills = new THREE.InstancedMesh(unit, fillMat, N * N);
  fills.frustumCulled = false;
  fills.castShadow = true; fills.receiveShadow = true;
  scene.add(fills);
  var tmpl = new THREE.EdgesGeometry(unit).attributes.position.array;
  var edgePos = new Float32Array(N * N * tmpl.length);
  var edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgePos, 3));
  var edges = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: '#000000' }));
  edges.frustumCulled = false;
  scene.add(edges);

  // The site: a thin outline of the board, with a tick at every 5th cell
  var siteV = [-half, 0, -half, half, 0, -half, half, 0, -half, half, 0, half, half, 0, half, -half, 0, half, -half, 0, half, -half, 0, -half];
  for (var k = 5; k < N; k += 5) {
    var p = -half + k * C;
    siteV.push(p, 0, -half, p, 0, -half - C * 0.6, -half, 0, p, -half - C * 0.6, 0, p);
  }
  var siteGeo = new THREE.BufferGeometry();
  siteGeo.setAttribute('position', new THREE.Float32BufferAttribute(siteV, 3));
  scene.add(new THREE.LineSegments(siteGeo, new THREE.LineBasicMaterial({ color: '#000000' })));

  function seed() {
    alive.fill(0); age.fill(0); generation = 0; stale = 0;
    // A few classic patterns scattered on the board, plus some noise
    var shapes = [
      [[0,1],[1,2],[2,0],[2,1],[2,2]],
      [[0,1],[0,2],[1,0],[1,1],[2,1]],
      [[0,0],[0,1],[0,2],[1,0],[2,1]],
      [[0,1],[1,1],[2,1]]
    ];
    for (var s = 0; s < 9; s++) {
      var sh = shapes[Math.floor(Math.random() * shapes.length)];
      var ox = 2 + Math.floor(Math.random() * (N - 6)), oz = 2 + Math.floor(Math.random() * (N - 6));
      for (var i = 0; i < sh.length; i++) alive[(ox + sh[i][0]) * N + oz + sh[i][1]] = 1;
    }
    for (var j = 0; j < N * N; j++) {
      var gi = Math.floor(j / N), gj = j % N, di = gi - N / 2, dj = gj - N / 2;
      if (di * di + dj * dj < (N * 0.22) * (N * 0.22) && Math.random() < 0.35) alive[j] = 1;
    }
  }

  function step() {
    var next = new Uint8Array(N * N);
    for (var i = 0; i < N; i++) for (var j = 0; j < N; j++) {
      var c = 0;
      for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) {
        if (di || dj) c += alive[((i + di + N) % N) * N + ((j + dj + N) % N)];
      }
      var idx = i * N + j;
      next[idx] = (c === 3 || (alive[idx] && c === 2)) ? 1 : 0;
      age[idx] = next[idx] ? Math.min(age[idx] + 1, 999) : 0;
    }
    alive = next;
    generation++;
    var key = alive.join('');
    stale = (key === prevKey || key === prevKey2 || key.indexOf('1') < 0) ? stale + 1 : 0;
    prevKey2 = prevKey; prevKey = key;
    if (stale > 14) seed();
  }

  // Drag (mouse or finger) to draw living cells on the board
  var raycaster = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  function paint(st) {
    raycaster.setFromCamera(new THREE.Vector2(st.x, st.y), cam);
    if (!raycaster.ray.intersectPlane(ground, hit)) return;
    var ci = Math.floor((hit.x + half) / C), cj = Math.floor((hit.z + half) / C);
    for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) {
      var ii = ci + di, jj = cj + dj;
      if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
      if (Math.random() < 0.6) { alive[ii * N + jj] = 1; }
    }
    stale = 0;
  }
  var lastPaint = 0, tappedTwice = doubleTap();
  var pointer = trackPointer(function(st, e) {
    var now = performance.now();
    if ((st.down || e.pointerType === 'mouse') && now - lastPaint > 45) { lastPaint = now; paint(st); }
  }, function(st, e) {
    if (tappedTwice(e)) { seed(); return; }
    paint(st);
  });

  var mtx = new THREE.Matrix4();
  function draw() {
    var count = 0, k = 0, s = C * 0.82;
    for (var idx = 0; idx < N * N; idx++) {
      var target = alive[idx] ? FLOOR * (1 + Math.min(age[idx], MAX_FLOORS)) : 0;
      hgt[idx] += (target - hgt[idx]) * 0.18;
      var hh = hgt[idx];
      if (hh < 0.4) continue;
      var x = Math.floor(idx / N) * C - half + C / 2, z = (idx % N) * C - half + C / 2;
      mtx.makeScale(s, hh, s).setPosition(x, hh / 2, z);
      fills.setMatrixAt(count++, mtx);
      for (var e = 0; e < tmpl.length; e += 3) {
        edgePos[k++] = tmpl[e] * s + x;
        edgePos[k++] = tmpl[e + 1] * hh + hh / 2;
        edgePos[k++] = tmpl[e + 2] * s + z;
      }
    }
    fills.count = count;
    fills.instanceMatrix.needsUpdate = true;
    edgeGeo.setDrawRange(0, k / 3);
    edgeGeo.attributes.position.needsUpdate = true;
    return count;
  }

  seed();
  var lastStep = performance.now(), lastText = 0;

  function animate() {
    animId = frame(animate);
    var now = performance.now();
    if (now - lastStep > STEP_MS) { lastStep = now; step(); }
    var live = draw();
    if (now - lastText > 250) {
      lastText = now;
      setInstructions(say('generation ', 'generación ') + generation + ', ' + live + say(' cells. drag to draw, double-click to reset', ' células. arrastra para dibujar, doble clic para reiniciar'));
    }
    footprintCam(cam, frustum, GRID_EXTENT, 60);
    resize();
    renderer.render(scene, cam);
  }
  animate();

  createLife.cleanup = function() {
    pointer.dispose();
    unit.dispose(); edgeGeo.dispose(); siteGeo.dispose(); fills.dispose(); board.geometry.dispose();
    drawKit.reset();
    scene.clear();
  };
}

// === DRAWING KIT: light rendered as pen hatching, sun shadows, black poché at cuts ===
// Hatching is computed in screen space from the lit brightness of each pixel:
// lit faces stay white, mid tones get one diagonal hatch, dark tones get cross-hatching.
var drawKit = {
  pixelRatio: { value: 1 },
  // Distance between the hatch lines in CSS pixels: finer on phones, where the drawing is smaller
  spacing: function() {
    var phone = drawKit.lowPower() && Math.min(window.innerWidth, window.innerHeight) <= 540;
    return phone ? 3.5 : 6;
  },
  lowPower: function() {
    return window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  },
  ink: function(opts) {
    opts = opts || {};
    var m = new THREE.MeshLambertMaterial({
      color: '#ffffff',
      clippingPlanes: opts.clip || null,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
    });
    var floor = opts.floor || 0, spacing = opts.spacing || drawKit.spacing();
    m.onBeforeCompile = function(sh) {
      sh.uniforms.uFloor = { value: floor };
      sh.uniforms.uSpacing = { value: spacing };
      sh.uniforms.uPR = drawKit.pixelRatio;
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', 'uniform float uFloor; uniform float uSpacing; uniform float uPR;\nvoid main() {')
        .replace('#include <dithering_fragment>', [
          '#include <dithering_fragment>',
          '{',
          '  float lum = pow(clamp(dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114)), 0.0, 1.0), 2.2);',
          '  float dark = clamp(max(1.0 - lum, uFloor), 0.0, 1.0);',
          '  vec2 p = gl_FragCoord.xy / uPR;',
          '  float a = abs(fract((p.x + p.y) / uSpacing) - 0.5) * 2.0;',
          '  float b = abs(fract((p.x - p.y) / uSpacing) - 0.5) * 2.0;',
          '  float wa = clamp((dark - 0.25) * 0.45, 0.0, 0.2);',
          '  float wb = clamp((dark - 0.78) * 0.9, 0.0, 0.18);',
          '  float inkA = wa > 0.0 ? 1.0 - smoothstep(wa, wa + 0.2, a) : 0.0;',
          '  float inkB = wb > 0.0 ? 1.0 - smoothstep(wb, wb + 0.2, b) : 0.0;',
          '  gl_FragColor.rgb = vec3(1.0 - max(inkA, inkB));',
          '}'
        ].join('\n'));
    };
    m.customProgramCacheKey = function() { return 'ink-hatch'; };
    return m;
  },
  // Flat diagonal hatching for 2D drawings: same pen, angle and spacing as the
  // shaded faces in ink(), without needing any light in the scene
  hatch: function(opts) {
    opts = opts || {};
    drawKit.pixelRatio.value = renderer.getPixelRatio();
    return new THREE.ShaderMaterial({
      uniforms: { uSpacing: { value: opts.spacing || drawKit.spacing() }, uPR: drawKit.pixelRatio },
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform float uSpacing; uniform float uPR;',
        'void main() {',
        '  vec2 p = gl_FragCoord.xy / uPR;',
        '  float a = abs(fract((p.x + p.y) / uSpacing) - 0.5) * 2.0;',
        '  gl_FragColor = vec4(vec3(smoothstep(0.16, 0.36, a)), 1.0);',
        '}'
      ].join('\n')
    });
  },
  // Back faces drawn solid black: wherever a clipping plane opens a closed solid, the cut reads as poché
  poche: function(clip) {
    return new THREE.MeshBasicMaterial({
      color: '#000000', side: THREE.BackSide, clippingPlanes: clip || null,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2
    });
  },
  edges: function(clip) {
    return new THREE.LineBasicMaterial({ color: '#000000', clippingPlanes: clip || null });
  },
  // Soft sky light plus a shadow-casting sun; returns the sun so toys can move it
  light: function(scene, extent, noShadow) {
    drawKit.pixelRatio.value = renderer.getPixelRatio();
    scene.add(new THREE.HemisphereLight('#ffffff', '#8a8a8a', 0.95));
    var sun = new THREE.DirectionalLight('#ffffff', 2.8);
    var shadows = !noShadow;
    renderer.shadowMap.enabled = shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    if (shadows) {
      sun.castShadow = true;
      var size = drawKit.lowPower() ? 1024 : 2048;
      sun.shadow.mapSize.set(size, size);
      var c = sun.shadow.camera;
      c.left = -extent; c.right = extent; c.top = extent; c.bottom = -extent; c.near = 1; c.far = extent * 8;
      sun.shadow.bias = -0.0006;
      sun.shadow.normalBias = 0.4;
    }
    scene.add(sun, sun.target);
    return sun;
  },
  placeSun: function(sun, azimuth, altitude, dist, cy) {
    cy = cy || 0;
    sun.position.set(Math.cos(azimuth) * Math.cos(altitude) * dist, cy + Math.sin(altitude) * dist, Math.sin(azimuth) * Math.cos(altitude) * dist);
    sun.target.position.set(0, cy, 0);
  },
  // Turn a toy's flat white boxes into drawn ones: hatched shade and cast shadows
  shade: function(obj) {
    obj.traverse(function(o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  },
  reset: function() {
    renderer.shadowMap.enabled = false;
    renderer.localClippingEnabled = false;
  }
};

// Drawn boxes merged into one object: hatched faces, ink edges, poché inside.
// Each box is [width, height, depth, x, y, z].
function drawnBoxes(boxes, mats) {
  function merge(make) {
    var pos = [], nor = [], index = [], base = 0;
    boxes.forEach(function(b) {
      var geo = make(new THREE.BoxGeometry(b[0], b[1], b[2])).translate(b[3], b[4], b[5]);
      var p = geo.attributes.position, n = geo.attributes.normal;
      for (var i = 0; i < p.array.length; i++) { pos.push(p.array[i]); if (n) nor.push(n.array[i]); }
      if (geo.index) for (var k = 0; k < geo.index.count; k++) index.push(base + geo.index.getX(k));
      base += p.count;
      geo.dispose();
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (nor.length) out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    if (index.length) out.setIndex(index);
    return out;
  }
  var solid = merge(function(g) { return g; });
  var face = new THREE.Mesh(solid, mats.ink);
  face.castShadow = true; face.receiveShadow = true;
  var g = new THREE.Group();
  g.add(face, new THREE.Mesh(solid, mats.poche), new THREE.LineSegments(merge(function(b) {
    var e = new THREE.EdgesGeometry(b); b.dispose(); return e;
  }), mats.edges));
  return g;
}

// === TOY 11: SECTION (a small building drawn like an anatomy plate: sun, plan cut, exploded floors) ===
function createSection() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');
  // Same camera and footprint as wave and mesh: the building fills a 500 × 500 square centred on the origin
  var frustum = 350;
  var cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 5000);
  cam.position.set(500, 500, 500);
  cam.lookAt(0, 0, 0);

  renderer.localClippingEnabled = true;
  var cutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);
  var clip = [cutPlane];
  var mats = { ink: drawKit.ink({ clip: clip }), poche: drawKit.poche(clip), edges: drawKit.edges(clip) };
  var groundMats = { ink: drawKit.ink({}), edges: drawKit.edges(null) };

  var BAY = 16, FLOOR_H = 8, SLAB = 0.9, COLS = 5, ROWS = 5, FLOORS = 3;
  var W = COLS * BAY, D = ROWS * BAY, TOP = FLOORS * FLOOR_H + SLAB;
  var K = GRID_EXTENT * 2 / W;
  var root = new THREE.Group();
  root.scale.setScalar(K);
  scene.add(root);
  var sun = drawKit.light(scene, GRID_EXTENT * 1.7);

  // Ground: a hatched plinth that receives the building's shadow, with a site circle
  var ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), groundMats.ink);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.01; ground.receiveShadow = true;
  scene.add(ground);
  var m = GRID_EXTENT * 1.12, circle = [-m, 0.05, -m, m, 0.05, -m, m, 0.05, -m, m, 0.05, m, m, 0.05, m, -m, 0.05, m, -m, 0.05, m, -m, 0.05, -m];
  var circleGeo = new THREE.BufferGeometry();
  circleGeo.setAttribute('position', new THREE.Float32BufferAttribute(circle, 3));
  scene.add(new THREE.LineSegments(circleGeo, groundMats.edges));

  var floors = [];
  function addTo(boxes, w, h, d, x, y, z) { boxes.push([w, h, d, x, y, z]); }

  function build() {
    floors.forEach(function(f) { disposeGroup(f.group); root.remove(f.group); });
    floors = [];
    var x0 = -W / 2, z0 = -D / 2;
    // A courtyard: two interior bays left open through every floor
    var cx = 1 + Math.floor(Math.random() * (COLS - 3)), cz = 1 + Math.floor(Math.random() * (ROWS - 2));
    var coreX = cx === 1 ? COLS - 2 : 0, coreZ = 0;
    for (var f = 0; f <= FLOORS; f++) {
      var parts = [];
      var y = f * FLOOR_H;
      var roof = f === FLOORS;
      // Slab, built bay by bay so the courtyard stays open
      for (var i = 0; i < COLS; i++) for (var j = 0; j < ROWS; j++) {
        var court = i >= cx && i < cx + 2 && j === cz;
        if (court && f > 0) continue;
        addTo(parts, BAY, SLAB, BAY, x0 + (i + 0.5) * BAY, y + SLAB / 2, z0 + (j + 0.5) * BAY);
      }
      if (!roof) {
        // Columns on the grid
        for (var gi = 0; gi <= COLS; gi++) for (var gj = 0; gj <= ROWS; gj++) {
          addTo(parts, 1.6, FLOOR_H - SLAB, 1.6, x0 + gi * BAY, y + SLAB + (FLOOR_H - SLAB) / 2, z0 + gj * BAY);
        }
        // Facade: solid wall panels with a window band, alternating by floor
        var hW = FLOOR_H - SLAB, sill = hW * 0.32, head = hW * 0.82;
        for (var s = 0; s < COLS; s++) {
          [z0, z0 + D].forEach(function(zz, side) {
            var solid = (s + f + side) % 3 === 0;
            var cxw = x0 + (s + 0.5) * BAY;
            if (solid) addTo(parts, BAY - 1.6, hW, 1, cxw, y + SLAB + hW / 2, zz);
            else {
              addTo(parts, BAY - 1.6, sill, 1, cxw, y + SLAB + sill / 2, zz);
              addTo(parts, BAY - 1.6, hW - head, 1, cxw, y + SLAB + head + (hW - head) / 2, zz);
            }
          });
        }
        for (var r = 0; r < ROWS; r++) {
          [x0, x0 + W].forEach(function(xx, side) {
            var czw = z0 + (r + 0.5) * BAY;
            var solid = (r + f + side) % 2 === 0;
            addTo(parts, 1, solid ? hW : sill, BAY - 1.6, xx, y + SLAB + (solid ? hW : sill) / 2, czw);
          });
        }
        // Stair core: a closed box of walls
        var kx = x0 + (coreX + 0.5) * BAY, kz = z0 + (coreZ + 0.5) * BAY, ks = BAY * 0.7;
        addTo(parts, ks, hW, 1, kx, y + SLAB + hW / 2, kz - ks / 2);
        addTo(parts, ks, hW, 1, kx, y + SLAB + hW / 2, kz + ks / 2);
        addTo(parts, 1, hW, ks, kx - ks / 2, y + SLAB + hW / 2, kz);
      } else {
        // Parapet and a rooflight over the stair
        addTo(parts, W, 2.4, 1, 0, y + SLAB + 1.2, z0);
        addTo(parts, W, 2.4, 1, 0, y + SLAB + 1.2, z0 + D);
        addTo(parts, 1, 2.4, D, x0, y + SLAB + 1.2, 0);
        addTo(parts, 1, 2.4, D, x0 + W, y + SLAB + 1.2, 0);
        addTo(parts, BAY * 0.7, 5, BAY * 0.7, x0 + (coreX + 0.5) * BAY, y + SLAB + 2.5, z0 + (coreZ + 0.5) * BAY);
      }
      var group = drawnBoxes(parts, mats);
      root.add(group);
      floors.push({ group: group, base: 0, offset: 0 });
    }
  }
  build();

  var exploded = false;
  var onClick = function() { exploded = !exploded; };
  var onDbl = function() { build(); };
  canvas.addEventListener('click', onClick);
  canvas.addEventListener('dblclick', onDbl);
  // Touch: a drag moves the sun and the cut from where they are, so a tap changes
  // neither; double-tap for a new building
  var tappedTwice = doubleTap(), drag = null, sunX = 0, cutAt = 1, touched = false;
  var pointer = trackPointer(function(st, e) {
    if (!drag || e.pointerType === 'mouse') return;
    var mx = e.clientX - drag.x, my = e.clientY - drag.y;
    if (!drag.on && Math.hypot(mx, my) < 10) return;
    drag.on = true;
    sunX = Math.max(-1, Math.min(1, drag.sun + mx / canvas.clientWidth * 2.4));
    cutAt = Math.max(-1, Math.min(1, drag.cut - my / canvas.clientHeight * 4));
  }, function(st, e) {
    touched = e.pointerType !== 'mouse';
    if (!touched) return;
    drag = { x: e.clientX, y: e.clientY, sun: sunX, cut: cutAt, on: false };
    if (tappedTwice(e)) build();
  });

  var lastText = 0, cutY = (TOP + 40) * K;

  function animate() {
    animId = frame(animate);
    var px = pointer.moved ? pointer.x : mouse.x, py = pointer.moved ? pointer.y : mouse.y;
    if (touched) { px = sunX; py = cutAt; }
    // x: sun from morning to evening; y: plan cut from above the roof down to the ground
    var az = -Math.PI * 0.15 + (px + 1) / 2 * Math.PI * 1.3;
    drawKit.placeSun(sun, az, 0.62, 1000);
    var spread = 0;
    for (var f = 0; f < floors.length; f++) {
      floors[f].offset += ((exploded ? f * 8 : 0) - floors[f].offset) * 0.1;
      floors[f].group.position.y = floors[f].offset;
      spread = Math.max(spread, floors[f].offset);
    }
    // Upper fifth of the screen shows the whole building; below that the cut sweeps down to the ground
    var target = (py > 0.6 || !(pointer.moved || mouse.x || mouse.y) ? TOP + spread + 40 : ((py + 1) / 1.6) * (TOP + spread + 6)) * K;
    cutY += (target - cutY) * 0.15;
    cutPlane.constant = cutY;

    var now = performance.now();
    if (now - lastText > 200) {
      lastText = now;
      var hours = 7 + (px + 1) / 2 * 12;
      var cutTxt = cutY > (TOP + spread) * K ? say('no cut', 'sin corte') : say('cut at +', 'corte a +') + say((cutY / K / FLOOR_H * 3.4).toFixed(1), (cutY / K / FLOOR_H * 3.4).toFixed(1).replace('.', ',')) + ' m';
      setInstructions(say('sun ', 'sol ') + Math.floor(hours) + ':' + String(Math.floor((hours % 1) * 60)).padStart(2, '0') + ', ' + cutTxt + '. ' + (isCoarse() ? say('drag to change, ', 'arrastra para cambiar, ') : '') + say('click to explode, double-click for a new building', 'haz clic para separar las plantas, doble clic para otro edificio'));
    }

    // Extra room on desktop, so the shadow stays off the menu
    footprintCam(cam, frustum, GRID_EXTENT * (isCompact() ? 1.12 : 1.36), TOP * K + spread * K * (isCompact() ? 0.5 : 1));
    resize();
    renderer.render(scene, cam);
  }
  animate();

  createSection.cleanup = function() {
    canvas.removeEventListener('click', onClick);
    canvas.removeEventListener('dblclick', onDbl);
    pointer.dispose();
    floors.forEach(function(f) { disposeGroup(f.group); });
    circleGeo.dispose();
    drawKit.reset();
    scene.clear();
  };
}

// === TOY 12: GRIDSHELL (a hanging net turned upside down: two layers of laths, supports, cast shadow) ===
function createGridshell() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');
  // Same camera and footprint as wave and mesh: a 500 × 500 square centred on the origin
  var frustum = 350;
  var cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
  cam.position.set(500, 500, 500);
  cam.lookAt(0, 0, 0);

  // The net has M × M nodes; a lath runs along every second line of it
  var LATHS = 17, M = LATHS * 2 - 1, CELL = GRID_EXTENT * 2 / (M - 1);
  var WIDTH = 9, THICK = 4, RISE = 125, MAX_RISE = 190, EDGE = 3;
  var fixed = new Uint8Array(M * M), target = new Float32Array(M * M), y = new Float32Array(M * M);
  var loadScale = 1, plan = -1;

  var sun = drawKit.light(scene, 0, true);
  drawKit.placeSun(sun, 1.15, 0.78, 900);
  var sx = -sun.position.x / sun.position.y, sz = -sun.position.z / sun.position.y;
  var lineMat = new THREE.LineBasicMaterial({ color: '#000000' });
  var fillMat = drawKit.ink({});
  var shadowMat = drawKit.hatch();
  shadowMat.side = THREE.DoubleSide;
  var blackMat = new THREE.MeshBasicMaterial({ color: '#000000' });

  // The site: a thin outline of the footprint
  var e = GRID_EXTENT;
  var siteGeo = new THREE.BufferGeometry();
  siteGeo.setAttribute('position', new THREE.Float32BufferAttribute([-e, 0, -e, e, 0, -e, e, 0, e, -e, 0, e], 3));
  scene.add(new THREE.LineLoop(siteGeo, lineMat));
  var footings = new THREE.Group();
  scene.add(footings);

  // Each lath is a strip of four faces with two end caps. Faces do not share
  // vertices, so every edge stays crisp under the hatching.
  var COUNT = LATHS * 2, RING = M * 8, PER = RING + 8;
  var pos = new Float32Array(COUNT * PER * 3), nor = new Float32Array(COUNT * PER * 3);
  var linePos = new Float32Array(COUNT * ((M - 1) * 4 + 8) * 6), shadowPos = new Float32Array(COUNT * M * 6);
  var index = [], shadowIndex = [];
  for (var l = 0; l < COUNT; l++) {
    var v0 = l * PER, s0 = l * M * 2;
    for (var s = 0; s < M - 1; s++) {
      for (var f = 0; f < 4; f++) {
        var a = v0 + s * 8 + f * 2;
        index.push(a, a + 8, a + 1, a + 1, a + 8, a + 9);
      }
      var q = s0 + s * 2;
      shadowIndex.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
    var c0 = v0 + RING, c1 = c0 + 4;
    index.push(c0, c0 + 1, c0 + 2, c0, c0 + 2, c0 + 3, c1, c1 + 2, c1 + 1, c1, c1 + 3, c1 + 2);
  }
  function buffer(data, size) { return new THREE.BufferAttribute(data, size).setUsage(THREE.DynamicDrawUsage); }
  var lathGeo = new THREE.BufferGeometry(), edgeGeo = new THREE.BufferGeometry(), shadowGeo = new THREE.BufferGeometry();
  lathGeo.setAttribute('position', buffer(pos, 3));
  lathGeo.setAttribute('normal', buffer(nor, 3));
  lathGeo.setIndex(index);
  edgeGeo.setAttribute('position', buffer(linePos, 3));
  shadowGeo.setAttribute('position', buffer(shadowPos, 3));
  shadowGeo.setIndex(shadowIndex);
  [new THREE.Mesh(shadowGeo, shadowMat), new THREE.Mesh(lathGeo, fillMat), new THREE.LineSegments(edgeGeo, lineMat)].forEach(function(o) {
    o.frustumCulled = false;
    scene.add(o);
  });

  // Vertical equilibrium of the net: every free node is balanced between its
  // neighbours and its load. Edge lines are stiffer, so open sides become arches.
  function solve(cx, cz, push) {
    var n = M - 1, i, j, k;
    var load = new Float32Array(M * M);
    for (i = 0; i < M; i++) for (j = 0; j < M; j++) {
      var dx = i * CELL - e - cx, dz = j * CELL - e - cz;
      load[i * M + j] = loadScale * (1 + push * Math.exp(-(dx * dx + dz * dz) / 9000));
    }
    for (var pass = 0; pass < 140; pass++) {
      for (i = 0; i < M; i++) for (j = 0; j < M; j++) {
        k = i * M + j;
        if (fixed[k]) { target[k] = 0; continue; }
        var qi = j === 0 || j === n ? EDGE : 1, qj = i === 0 || i === n ? EDGE : 1, sum = 0, w = 0;
        if (i > 0) { sum += qi * target[k - M]; w += qi; }
        if (i < n) { sum += qi * target[k + M]; w += qi; }
        if (j > 0) { sum += qj * target[k - 1]; w += qj; }
        if (j < n) { sum += qj * target[k + 1]; w += qj; }
        target[k] += 1.85 * ((sum + load[k]) / w - target[k]);
      }
    }
    var top = 0;
    for (k = 0; k < target.length; k++) top = Math.max(top, target[k]);
    return top;
  }

  function footing(i0, j0, i1, j1) {
    for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) fixed[i * M + j] = 1;
    var w = (i1 - i0) * CELL + WIDTH * 1.6, d = (j1 - j0) * CELL + WIDTH * 1.6;
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, 3, d), blackMat);
    m.position.set((i0 + i1) / 2 * CELL - e, -1.5, (j0 + j1) / 2 * CELL - e);
    footings.add(m);
  }

  // A new set of supports: each side is either held along its length or left
  // open between its corners, and some shells also touch down inside
  function build(first) {
    var n = M - 1, open, inner = false;
    disposeGroup(footings);
    footings.clear();
    fixed.fill(0);
    if (first) open = 15;
    else {
      do { open = 1 + Math.floor(Math.random() * 15); inner = Math.random() < 0.35; } while (open + (inner ? 16 : 0) === plan);
    }
    plan = open + (inner ? 16 : 0);
    for (var side = 0; side < 4; side++) {
      var at = side % 2 ? n : 0, alongX = side < 2;
      var reach = open & (1 << side) ? [2 + 2 * Math.floor(Math.random() * 3), 2 + 2 * Math.floor(Math.random() * 3)] : null;
      if (first) reach = [4, 4];
      (reach ? [[0, reach[0]], [n - reach[1], n]] : [[0, n]]).forEach(function(r) {
        if (alongX) footing(r[0], at, r[1], at); else footing(at, r[0], at, r[1]);
      });
    }
    if (inner) {
      var ci = 10 + 2 * Math.floor(Math.random() * 6), cj = 10 + 2 * Math.floor(Math.random() * 6);
      footing(ci, cj, ci + 2, cj + 2);
    }
    // Every set of supports gets the load that lifts it to the same height
    loadScale = 1;
    target.fill(0);
    loadScale = RISE / solve(0, 0, 0);
    lastX = null;
  }

  var raycaster = new THREE.Raycaster(), level = new THREE.Plane(new THREE.Vector3(0, 1, 0), -60);
  var ndc = new THREE.Vector2(), hit = new THREE.Vector3(), lastX = null, lastY = null;
  function shape() {
    if (mouse.x === lastX && mouse.y === lastY) return;
    lastX = mouse.x; lastY = mouse.y;
    var cx = 0, cz = 0, lim = e * 0.85;
    // At rest the load is centred; otherwise the crown follows the cursor
    if (mouse.x || mouse.y) {
      raycaster.setFromCamera(ndc.set(mouse.x, mouse.y), cam);
      if (raycaster.ray.intersectPlane(level, hit)) {
        cx = Math.max(-lim, Math.min(lim, hit.x));
        cz = Math.max(-lim, Math.min(lim, hit.z));
      }
    }
    var top = solve(cx, cz, 5);
    if (top > MAX_RISE) for (var k = 0; k < target.length; k++) target[k] *= MAX_RISE / top;
  }

  // Double-click or double-tap for new supports; two quick drags do not count
  var tappedTwice = doubleTap();
  var onDown = function(ev) {
    if (ev.button) return;
    if (tappedTwice(ev)) build();
  };
  canvas.addEventListener('pointerdown', onDown);

  function at(i, j) { return y[Math.max(0, Math.min(M - 1, i)) * M + Math.max(0, Math.min(M - 1, j))]; }
  var corner = new Float32Array(12), before = new Float32Array(12);
  var FACES = [[0, 1], [1, 2], [2, 3], [3, 0]];
  function draw() {
    var lp = 0, sp = 0;
    function line(p, i, r, j) {
      for (var c = 0; c < 3; c++) linePos[lp++] = p[i * 3 + c];
      for (c = 0; c < 3; c++) linePos[lp++] = r[j * 3 + c];
    }
    for (var l = 0; l < COUNT; l++) {
      var alongX = l < LATHS, fix = (l % LATHS) * 2, base = l * PER * 3;
      // The two directions lie on top of each other, like laths bolted at the crossings
      var lift = (alongX ? 0.5 : -0.5) * THICK;
      for (var s = 0; s < M; s++) {
        var i = alongX ? s : fix, j = alongX ? fix : s;
        var gx = (at(i + 1, j) - at(i - 1, j)) / (CELL * (i === 0 || i === M - 1 ? 1 : 2));
        var gz = (at(i, j + 1) - at(i, j - 1)) / (CELL * (j === 0 || j === M - 1 ? 1 : 2));
        // n: surface normal, t: along the lath, b: across it
        var nl = Math.sqrt(gx * gx + gz * gz + 1), nx = -gx / nl, ny = 1 / nl, nz = -gz / nl;
        var g = alongX ? gx : gz, tl = Math.sqrt(1 + g * g);
        var tx = alongX ? 1 / tl : 0, ty = g / tl, tz = alongX ? 0 : 1 / tl;
        var bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
        var px = i * CELL - e + nx * lift, py = at(i, j) + THICK + ny * lift, pz = j * CELL - e + nz * lift;
        for (var c = 0; c < 4; c++) {
          var u = (c === 0 || c === 3 ? -0.5 : 0.5) * WIDTH, v = (c < 2 ? 0.5 : -0.5) * THICK;
          corner[c * 3] = px + bx * u + nx * v;
          corner[c * 3 + 1] = py + by * u + ny * v;
          corner[c * 3 + 2] = pz + bz * u + nz * v;
        }
        for (var f = 0; f < 4; f++) {
          var o = f % 2 ? (f === 1 ? 1 : -1) : 0, m = f % 2 ? 0 : (f === 0 ? 1 : -1);
          for (var k = 0; k < 2; k++) {
            var w = base + (s * 8 + f * 2 + k) * 3, cc = FACES[f][k] * 3;
            pos[w] = corner[cc]; pos[w + 1] = corner[cc + 1]; pos[w + 2] = corner[cc + 2];
            nor[w] = nx * m + bx * o; nor[w + 1] = ny * m + by * o; nor[w + 2] = nz * m + bz * o;
          }
        }
        for (var h = 0; h < 2; h++) {
          var hh = Math.max(0, corner[h * 3 + 1]);
          shadowPos[sp++] = corner[h * 3] + sx * hh;
          shadowPos[sp++] = 0.1;
          shadowPos[sp++] = corner[h * 3 + 2] + sz * hh;
        }
        if (s > 0) for (var r = 0; r < 4; r++) line(before, r, corner, r);
        if (s === 0 || s === M - 1) {
          var dir = s === 0 ? -1 : 1, cap = base + (RING + (s === 0 ? 0 : 4)) * 3;
          for (var d = 0; d < 4; d++) {
            for (var ax = 0; ax < 3; ax++) pos[cap + d * 3 + ax] = corner[d * 3 + ax];
            nor[cap + d * 3] = tx * dir; nor[cap + d * 3 + 1] = ty * dir; nor[cap + d * 3 + 2] = tz * dir;
            line(corner, d, corner, (d + 1) % 4);
          }
        }
        before.set(corner);
      }
    }
    lathGeo.attributes.position.needsUpdate = true;
    lathGeo.attributes.normal.needsUpdate = true;
    edgeGeo.attributes.position.needsUpdate = true;
    shadowGeo.attributes.position.needsUpdate = true;
  }

  build(true);
  draw();

  function animate() {
    animId = frame(animate);
    footprintCam(cam, frustum, GRID_EXTENT + 8, 40);
    shape();
    var moving = 0;
    for (var k = 0; k < y.length; k++) {
      var step = (target[k] - y[k]) * 0.1;
      y[k] += step;
      moving = Math.max(moving, Math.abs(step));
    }
    if (moving > 0.005) draw();
    resize();
    renderer.render(scene, cam);
  }
  animate();

  createGridshell.cleanup = function() {
    canvas.removeEventListener('pointerdown', onDown);
    disposeGroup(footings);
    siteGeo.dispose(); lathGeo.dispose(); edgeGeo.dispose(); shadowGeo.dispose();
    lineMat.dispose(); fillMat.dispose(); shadowMat.dispose(); blackMat.dispose();
    drawKit.reset();
    scene.clear();
  };
}

// Start when play page is shown
function hookShowPage() {
  var origShowPage = window.showPage;
  if (!origShowPage) return;
  window.showPage = function(id) {
    origShowPage.apply(this, arguments);
    if (id === 'play') {
      setTimeout(openPlay, 0);
    } else {
      stopLoop();
      cleanupToy();
    }
  };
  // If play page is already active (e.g. page refreshed on /play URL), init now
  var playPage = document.getElementById('play');
  if (playPage && playPage.classList.contains('active') && !renderer) {
    setTimeout(openPlay, 0);
  }
}
if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', hookShowPage);
} else {
  hookShowPage();
}
