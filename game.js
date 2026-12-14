/* =========================================================================
   APEX ARENA — a fast-paced first-person shooter in the browser
   Movement: sprint, slide, slide-jump, jump pads, air control
   Combat: ADS, recoil, headshots, shields, hitscan weapons
   Built with three.js r137 (local vendor copy)
   ========================================================================= */
(function () {
'use strict';

/* ------------------------------------------------------------------ utils */
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const now = () => performance.now() / 1000;

/* ------------------------------------------------------------------ audio */
let actx = null, noiseBuf = null, masterGain = null;

function initAudio() {
  if (actx) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    actx = new AC();
    masterGain = actx.createGain();
    masterGain.gain.value = 0.5;
    masterGain.connect(actx.destination);
    const len = Math.floor(actx.sampleRate * 0.5);
    noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
  } catch (e) { actx = null; }
}

function sfxShot(vol, pitch) {
  if (!actx || !noiseBuf) return;
  vol = vol === undefined ? 0.4 : vol;
  pitch = pitch === undefined ? 1 : pitch;
  const t = actx.currentTime;
  const src = actx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = pitch * rnd(0.94, 1.06);
  const bp = actx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2200 * pitch;
  bp.Q.value = 0.8;
  const g = actx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
  src.connect(bp); bp.connect(g); g.connect(masterGain);
  src.start(t); src.stop(t + 0.13);

  const o = actx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(165 * pitch, t);
  o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
  const og = actx.createGain();
  og.gain.setValueAtTime(vol * 0.9, t);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(og); og.connect(masterGain);
  o.start(t); o.stop(t + 0.13);
}

function sfxTone(freq, vol, dur, type) {
  if (!actx) return;
  const t = actx.currentTime;
  const o = actx.createOscillator();
  o.type = type || 'square';
  o.frequency.setValueAtTime(freq, t);
  const g = actx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(masterGain);
  o.start(t); o.stop(t + dur + 0.02);
}

function sfxHit(head) {
  sfxTone(head ? 1550 : 880, 0.09, 0.055, 'square');
  if (head) sfxTone(2300, 0.05, 0.09, 'sine');
}
function sfxKill() {
  sfxTone(720, 0.09, 0.08, 'triangle');
  setTimeout(() => sfxTone(1150, 0.09, 0.12, 'triangle'), 65);
}
function sfxHurt() { sfxTone(115, 0.16, 0.22, 'sawtooth'); }
function sfxClick() { sfxTone(320, 0.06, 0.04, 'square'); }
function sfxReload() {
  sfxTone(240, 0.05, 0.05, 'square');
  setTimeout(() => sfxTone(180, 0.05, 0.07, 'square'), 140);
}

/* ------------------------------------------------------------------ render */
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);

const SKY = 0xa8c9dd;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 60, 195);

const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 500);
camera.rotation.order = 'YXZ';
scene.add(camera);

const hemi = new THREE.HemisphereLight(0xdfeeff, 0x6b5b46, 0.62);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 0.9);
sun.position.set(60, 90, 35);
scene.add(sun);
const fillLight = new THREE.DirectionalLight(0x8fc2ff, 0.18);
fillLight.position.set(-50, 35, -60);
scene.add(fillLight);

/* --------------------------------------------------------------- materials */
const matCache = {};
function matFor(color) {
  if (!matCache[color]) matCache[color] = new THREE.MeshLambertMaterial({ color: color });
  return matCache[color];
}

function makeGroundTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#6d7177';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const v = Math.floor(rnd(88, 138));
    g.fillStyle = 'rgba(' + v + ',' + v + ',' + (v + 6) + ',0.12)';
    g.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  g.strokeStyle = 'rgba(0,0,0,0.17)';
  g.lineWidth = 2;
  for (let i = 0; i <= size; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, size); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(size, i); g.stroke();
  }
  g.strokeStyle = 'rgba(255,255,255,0.045)';
  g.lineWidth = 1;
  for (let i = 33; i <= size; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, size); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(size, i); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(30, 30);
  t.anisotropy = 4;
  return t;
}

function makeGlowTexture() {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,225,170,0.85)');
  grd.addColorStop(1, 'rgba(255,130,40,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  return t;
}
const GLOW_TEX = makeGlowTexture();

/* -------------------------------------------------------------------- level */
const colliders = [];      // static AABB colliders {min,max}
const ramps = [];          // walkable slopes
const jumpPads = [];       // launch pads
const SPAWNS = [
  V3(-40, 0, -40), V3(0, 0, -41), V3(40, 0, -40),
  V3(-41, 0, 0), V3(41, 0, 0),
  V3(-40, 0, 40), V3(0, 0, 41), V3(40, 0, 40),
  V3(-20, 0, -38), V3(20, 0, -38), V3(-38, 0, 20), V3(38, 0, -20)
];

function addBox(cx, bottom, cz, w, h, d, color, noCollide) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matFor(color));
  mesh.position.set(cx, bottom + h / 2, cz);
  scene.add(mesh);
  if (!noCollide) {
    colliders.push({
      min: V3(cx - w / 2, bottom, cz - d / 2),
      max: V3(cx + w / 2, bottom + h, cz + d / 2)
    });
  }
  return mesh;
}

function addRamp(cx, cz, width, len, h0, h1, axis) {
  const halfLen = len / 2, halfW = width / 2;
  const x0 = cx - (axis === 'x' ? halfLen : halfW);
  const x1 = cx + (axis === 'x' ? halfLen : halfW);
  const z0 = cz - (axis === 'z' ? halfLen : halfW);
  const z1 = cz + (axis === 'z' ? halfLen : halfW);
  ramps.push({ x0: x0, x1: x1, z0: z0, z1: z1, h0: h0, h1: h1, axis: axis });

  const rise = h1 - h0;
  const slope = Math.hypot(len, rise);
  const geo = new THREE.BoxGeometry(axis === 'x' ? slope : width, 0.32, axis === 'x' ? width : slope);
  const grp = new THREE.Group();
  grp.position.set(cx, (h0 + h1) / 2 - 0.14, cz);
  if (axis === 'x') grp.rotation.z = Math.atan2(rise, len);
  else grp.rotation.x = -Math.atan2(rise, len);

  const mesh = new THREE.Mesh(geo, matFor(0x7c838c));
  grp.add(mesh);

  // orange edge strips make the slopes readable
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.5 });
  if (axis === 'z') {
    for (let s = -1; s <= 1; s += 2) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, slope), edgeMat);
      e.position.set(s * (width / 2 - 0.08), 0.17, 0);
      grp.add(e);
    }
  } else {
    for (let s = -1; s <= 1; s += 2) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(slope, 0.05, 0.1), edgeMat);
      e.position.set(0, 0.17, s * (width / 2 - 0.08));
      grp.add(e);
    }
  }

  scene.add(grp);
  return grp;
}

function rampHeightAt(x, z) {
  let h = -Infinity;
  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i];
    if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue;
    let t = r.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0);
    t = clamp(t, 0, 1);
    const hh = r.h0 + (r.h1 - r.h0) * t;
    if (hh > h) h = hh;
  }
  return h;
}

/* highest walkable surface at x,z that is <= maxY (0 = ground) */
function groundHeightAt(x, z, maxY) {
  let best = 0;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.max.y > maxY) continue;
    if (x > c.min.x - 0.06 && x < c.max.x + 0.06 && z > c.min.z - 0.06 && z < c.max.z + 0.06) {
      if (c.max.y > best) best = c.max.y;
    }
  }
  const rh = rampHeightAt(x, z);
  if (rh <= maxY && rh > best) best = rh;
  return best;
}

function addJumpPad(x, z) {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 0.22, 28), new THREE.MeshLambertMaterial({ color: 0xc9530f, emissive: 0x3a1200 }));
  base.position.set(x, 0.11, z);
  scene.add(base);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 1.1, 28), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, 0.24, z);
  scene.add(ring);
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 0.42, 16), new THREE.MeshBasicMaterial({ color: 0xffa04a, transparent: true, opacity: 0.4 }));
  glow.position.set(x, 0.35, z);
  scene.add(glow);
  jumpPads.push({ x: x, z: z, r: 1.55, glow: glow, t: Math.random() * 6 });
}

function wallWithDoorX(cx, cz, w, h, t, gap, color) {
  const seg = (w - gap) / 2;
  addBox(cx - gap / 2 - seg / 2, 0, cz, seg, h, t, color);
  addBox(cx + gap / 2 + seg / 2, 0, cz, seg, h, t, color);
  addBox(cx, h - 0.7, cz, gap, 0.7, t, color);
}
function wallWithDoorZ(cx, cz, d, h, t, gap, color) {
  const seg = (d - gap) / 2;
  addBox(cx, 0, cz - gap / 2 - seg / 2, t, h, seg, color);
  addBox(cx, 0, cz + gap / 2 + seg / 2, t, h, seg, color);
  addBox(cx, h - 0.7, cz, t, 0.7, gap, color);
}

function addBuilding(cx, cz, w, d, h, color) {
  const t = 0.5;
  // walls with doorways
  wallWithDoorX(cx, cz - d / 2, w, h, t, 3.2, color);
  addBox(cx, 0, cz + d / 2, w, h, t, color);
  addBox(cx - w / 2, 0, cz, t, h, d, color);
  wallWithDoorZ(cx + w / 2, cz, d, h, t, 3.2, color);
  // roof (accessible)
  addBox(cx, h, cz, w + 1.4, 0.34, d + 1.4, 0x565c64);
  // orange trim under the roof line
  addBox(cx, h - 0.5, cz - d / 2 - 0.3, w + 0.2, 0.2, 0.16, 0xff7a1a, true);
  addBox(cx, h - 0.5, cz + d / 2 + 0.3, w + 0.2, 0.2, 0.16, 0xff7a1a, true);
  addBox(cx - w / 2 - 0.3, h - 0.5, cz, 0.16, 0.2, d + 0.2, 0xff7a1a, true);
  addBox(cx + w / 2 + 0.3, h - 0.5, cz, 0.16, 0.2, d + 0.2, 0xff7a1a, true);
  // window panels
  for (let k = -1; k <= 1; k += 2) {
    addBox(cx + k * w * 0.26, 1.25, cz - d / 2 - 0.27, 1.5, 1.0, 0.08, 0x232b33, true);
    addBox(cx + k * w * 0.26, 1.25, cz + d / 2 + 0.27, 1.5, 1.0, 0.08, 0x232b33, true);
    addBox(cx - w / 2 - 0.27, 1.25, cz + k * d * 0.26, 0.08, 1.0, 1.5, 0x232b33, true);
    addBox(cx + w / 2 + 0.27, 1.25, cz + k * d * 0.26, 0.08, 1.0, 1.5, 0x232b33, true);
  }
  // roof ramp on the -z side
  addRamp(cx, cz - d / 2 - 4.2, 3.4, 7, 0, h + 0.34, 'z');
  // interior crate
  addBox(cx + 1.8, 0, cz - 1.6, 1.6, 1.6, 1.6, 0x8a6a45);
  // roof accent
  addBox(cx, h + 0.34, cz - d / 2 + 0.5, 3.2, 0.9, 0.6, 0xff7a1a, true);
}

function buildLevel() {
  // ---- ground
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshLambertMaterial({ map: makeGroundTexture() }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  scene.add(ground);

  // ---- arena walls
  const A = 46;
  addBox(0, 0, -A, A * 2 + 4, 15, 2, 0x4d545c);
  addBox(0, 0, A, A * 2 + 4, 15, 2, 0x4d545c);
  addBox(-A, 0, 0, 2, 15, A * 2, 0x4d545c);
  addBox(A, 0, 0, 2, 15, A * 2, 0x4d545c);
  // wall trims
  for (let i = 0; i < 4; i++) {
    const s = i < 2 ? 1 : -1;
    const ax = i < 2 ? 0 : s * (A - 1);
    const az = i < 2 ? s * (A - 1) : 0;
    addBox(ax, 11, az, i < 2 ? A * 2 : 0.4, 0.5, i < 2 ? 0.4 : A * 2, 0xff7a1a, true);
  }

  // ---- central tower platform
  addBox(0, 4.7, 0, 17, 0.5, 17, 0x6f767f);
  const px = [-7, 7], pz = [-7, 7];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    addBox(px[i], 0, pz[j], 1.1, 4.7, 1.1, 0x555c65);
    addBox(px[i], 0.0, pz[j], 1.7, 0.4, 1.7, 0x40464e);
  }
  // tower accents
  addBox(0, 5.2, 0, 17, 0.08, 0.25, 0xff7a1a, true);
  addBox(0, 5.2, 0, 0.25, 0.08, 17, 0xff7a1a, true);
  // ramps up the tower (north & south)
  addRamp(0, -11.5, 4.6, 7, 0, 5.2, 'z');
  addRamp(0, 11.5, 4.6, 7, 5.2, 0, 'z');
  // ramps up the tower (east & west)
  addRamp(-11.5, 0, 4.6, 7, 0, 5.2, 'x');
  addRamp(11.5, 0, 4.6, 7, 5.2, 0, 'x');

  // floor markings
  const ring = new THREE.Mesh(new THREE.RingGeometry(10.4, 11.2, 64),
    new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.22, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.016;
  scene.add(ring);
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(19.5, 20.0, 64),
    new THREE.MeshBasicMaterial({ color: 0x46e2d0, transparent: true, opacity: 0.16, side: THREE.DoubleSide }));
  ring2.rotation.x = -Math.PI / 2;
  ring2.position.y = 0.016;
  scene.add(ring2);
  // cover under the tower
  addBox(-3.5, 0, 3.2, 1.8, 1.1, 1.8, 0x8a6a45);
  addBox(3.6, 0, -3.4, 2.2, 1.4, 1.4, 0x6d7783);
  addBox(4.2, 0, 4.4, 1.2, 2.2, 1.2, 0x8a6a45);

  // ---- buildings
  addBuilding(-30, -30, 14, 14, 4.6, 0x878d95);
  addBuilding(30, -27, 12, 11, 4.0, 0x7c838c);
  addBuilding(-29, 29, 13, 12, 4.2, 0x828890);
  addBuilding(29, 28, 14, 12, 4.6, 0x757c85);

  // ---- container yard
  const cont = 0x2f6b74;
  addBox(20, 0, 18, 6.2, 2.7, 2.6, cont);
  addBox(20, 2.7, 18, 6.2, 2.7, 2.6, 0x8a4a2a);
  addBox(20, 0, 21.2, 6.2, 2.7, 2.6, 0x3a4a58);
  addBox(26.6, 0, 18, 2.6, 2.7, 4.2, 0x8a4a2a);
  addBox(13.4, 0, 18, 2.6, 2.7, 4.2, 0x3a4a58);

  // ---- scattered cover
  const covers = [
    [-16, 18, 0x8a6a45, 2.2, 1.6], [16, -18, 0x6d7783, 2.4, 1.3],
    [-18, -14, 0x8a6a45, 1.8, 1.8], [14, 16, 0x6d7783, 2.8, 1.1],
    [-8, 26, 0x8a6a45, 1.6, 1.6], [8, -27, 0x6d7783, 2.0, 1.4],
    [34, 8, 0x8a6a45, 2.2, 1.5], [-34, -6, 0x6d7783, 2.2, 1.5],
    [0, -32, 0x6d7783, 3.4, 1.2], [0, 33, 0x8a6a45, 3.4, 1.2],
    [-37, 12, 0x8a6a45, 1.8, 1.8], [37, -12, 0x6d7783, 1.8, 1.8]
  ];
  covers.forEach(function (c) {
    addBox(c[0], 0, c[1], c[3], c[4], c[3], c[2]);
  });

  // low barriers
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + 0.2;
    const r = 24;
    addBox(Math.cos(a) * r, 0, Math.sin(a) * r, 3.6, 1.05, 0.5, 0x5d646d);
  }

  // extra crates near the spawn / mid field
  addBox(8, 0, 30, 1.8, 1.8, 1.8, 0x8a6a45);
  addBox(20, 0, 27, 2.6, 1.2, 1.6, 0x5d646d);
  addBox(-14, 0, 24, 2.2, 1.6, 2.2, 0x8a6a45);
  addBox(24, 0, 12, 1.6, 1.6, 1.6, 0x6d7783);
  addBox(-24, 0, 12, 1.8, 1.2, 1.8, 0x5d646d);

  // ---- jump pads
  addJumpPad(0, 22);
  addJumpPad(0, -22);
  addJumpPad(22, 0);
  addJumpPad(-22, 0);

  // ---- sky ring / distant towers for depth (non-colliding)
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + 0.15;
    const r = 82 + (i % 3) * 9;
    const h = 18 + ((i * 37) % 30);
    addBox(Math.cos(a) * r, 0, Math.sin(a) * r, 9 + (i % 4) * 4, h, 9 + (i % 3) * 5, 0x5f707c, true);
  }
}

/* ------------------------------------------------------------------ physics */
const PLAYER_R = 0.4;

function approach(cur, target, maxDelta) {
  const d = target - cur;
  if (Math.abs(d) <= maxDelta) return target;
  return cur + Math.sign(d) * maxDelta;
}

function overlapsBody(pos, h, c, r) {
  return pos.x + r > c.min.x && pos.x - r < c.max.x &&
         pos.z + r > c.min.z && pos.z - r < c.max.z &&
         pos.y + h > c.min.y + 0.03 && pos.y < c.max.y - 0.03;
}

/* axis separated collision resolution against static AABBs */
function moveXZ(pos, dx, dz, h, r) {
  if (dx !== 0) {
    pos.x += dx;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (!overlapsBody(pos, h, c, r)) continue;
      if (dx > 0) pos.x = c.min.x - r - 0.002;
      else pos.x = c.max.x + r + 0.002;
    }
  }
  if (dz !== 0) {
    pos.z += dz;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (!overlapsBody(pos, h, c, r)) continue;
      if (dz > 0) pos.z = c.min.z - r - 0.002;
      else pos.z = c.max.z + r + 0.002;
    }
  }
}

/* checks whether a body standing at x,z would intersect world geometry */
function blockedAt(x, z, y, r) {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (y + 1.6 > c.min.y && y + 0.35 < c.max.y &&
        x + r > c.min.x && x - r < c.max.x && z + r > c.min.z && z - r < c.max.z) return true;
  }
  return false;
}

/* segment ray vs AABB, returns nearest positive t or -1 */
function rayAABB(ox, oy, oz, dx, dy, dz, min, max) {
  let tmin = -Infinity, tmax = Infinity;
  if (Math.abs(dx) < 1e-9) {
    if (ox < min.x || ox > max.x) return -1;
  } else {
    let t1 = (min.x - ox) / dx, t2 = (max.x - ox) / dx;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
  }
  if (Math.abs(dy) < 1e-9) {
    if (oy < min.y || oy > max.y) return -1;
  } else {
    let t1 = (min.y - oy) / dy, t2 = (max.y - oy) / dy;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
  }
  if (Math.abs(dz) < 1e-9) {
    if (oz < min.z || oz > max.z) return -1;
  } else {
    let t1 = (min.z - oz) / dz, t2 = (max.z - oz) / dz;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
  }
  if (tmax < Math.max(tmin, 0)) return -1;
  return tmin > 0 ? tmin : (tmax > 0 ? 0 : -1);
}

function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const lx = ox - cx, ly = oy - cy, lz = oz - cz;
  const b = lx * dx + ly * dy + lz * dz;
  const c = lx * lx + ly * ly + lz * lz - r * r;
  const h = b * b - c;
  if (h < 0) return -1;
  const sq = Math.sqrt(h);
  const t1 = -b - sq;
  if (t1 > 0) return t1;
  const t2 = -b + sq;
  return t2 > 0 ? 0 : -1;
}

function losBlocked(a, b, pad) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 0.001) return false;
  const nx = dx / dist, ny = dy / dist, nz = dz / dist;
  pad = pad || 0;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    const t = rayAABB(a.x, a.y, a.z, nx, ny, nz, c.min, c.max);
    if (t > 0.05 && t < dist - pad) return true;
  }
  // slopes block sight as well
  for (let j = 1; j <= 6; j++) {
    const t = j / 7;
    const px = a.x + dx * t, py = a.y + dy * t, pz = a.z + dz * t;
    const rh = rampHeightAt(px, pz);
    if (rh > -Infinity && py < rh - 0.03) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ player */
const keys = {};
const mouse = { left: false, right: false, pressed: false };

const player = {
  pos: V3(14, 0, 30),
  vel: V3(0, 0, 0),
  yaw: 0.44,
  pitch: 0,
  radius: PLAYER_R,
  height: 1.85,
  curEye: 1.65,
  grounded: true,
  coyote: 0,
  jumpHeld: false,
  mantling: false,
  mantleT: 0,
  mantleFrom: V3(0, 0, 0),
  mantleTo: V3(0, 0, 0),
  sliding: false,
  slideT: 0,
  sprinting: false,
  crouching: false,
  ads: false,
  alive: true,
  health: 100, maxHealth: 100,
  shield: 100, maxShield: 100,
  lastDamage: -99,
  bob: 0,
  vmRecoil: 0,
  fireCd: 0,
  reloading: false,
  reloadT: 0,
  reloadDur: 0,
  weapon: 0,
  padCd: 0,
  lean: 0
};

let recoilPitch = 0, recoilYaw = 0, adsT = 0;

function respawnPlayer() {
  const p = player;
  p.pos.set(14, 0, 30);
  p.vel.set(0, 0, 0);
  p.yaw = 0.44;
  p.pitch = 0;
  p.health = p.maxHealth;
  p.shield = p.maxShield;
  p.alive = true;
  p.grounded = true;
  p.sliding = false;
  p.sprint = false;
  p.ads = false;
  p.reloading = false;
  p.reloadT = 0;
  p.lastDamage = -99;
  p.weapon = 0;
  recoilPitch = recoilYaw = 0;
  adsT = 0;
  WEAPONS.forEach(function (w, i) { wstate[i].mag = w.magSize; wstate[i].reserve = w.reserveMax; });
  buildGunMesh(WEAPONS[p.weapon]);
}

function updatePlayer(dt) {
  const p = player;
  if (!p.alive) return;

  p.padCd = Math.max(0, p.padCd - dt);

  const fwd = (keys['KeyW'] ? 1 : 0) - (keys['KeyS'] ? 1 : 0);
  const strafe = (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0);
  let wish = V3(strafe, 0, -fwd);
  if (wish.lengthSq() > 0) wish.normalize();
  wish.applyAxisAngle(V3(0, 1, 0), p.yaw);

  const crouchKey = !!(keys['ControlLeft'] || keys['ControlRight'] || keys['KeyC']);
  const speed = Math.hypot(p.vel.x, p.vel.z);

  /* ---- ledge mantle */
  if (p.mantling) {
    p.mantleT += dt;
    const t = clamp(p.mantleT / 0.28, 0, 1);
    const e = t * t * (3 - 2 * t);
    p.pos.x = lerp(p.mantleFrom.x, p.mantleTo.x, e);
    p.pos.y = lerp(p.mantleFrom.y, p.mantleTo.y, e);
    p.pos.z = lerp(p.mantleFrom.z, p.mantleTo.z, e);
    p.vel.set(0, 0, 0);
    if (t >= 1) {
      p.mantling = false;
      p.grounded = true;
      p.pos.y = groundHeightAt(p.pos.x, p.pos.z, p.pos.y + 0.4);
    }
    return;
  }

  if (!p.grounded && fwd > 0 && !p.sliding && p.vel.y < 3.5) {
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const ax = p.pos.x + fx * (p.radius + 0.45);
    const az = p.pos.z + fz * (p.radius + 0.45);
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (ax > c.min.x && ax < c.max.x && az > c.min.z && az < c.max.z) {
        const top = c.max.y;
        if (top > p.pos.y + 0.25 && top < p.pos.y + 1.45) {
          p.mantling = true;
          p.mantleT = 0;
          p.mantleFrom.copy(p.pos);
          p.mantleTo.set(p.pos.x + fx * 0.85, top + 0.02, p.pos.z + fz * 0.85);
          p.vel.set(0, 0, 0);
          sfxTone(190, 0.05, 0.09, 'sine');
          return;
        }
      }
    }
  }

  p.sprinting = (keys['ShiftLeft'] || keys['ShiftRight']) && !p.ads && !crouchKey && (fwd > 0 || strafe !== 0);
  p.crouching = crouchKey && p.grounded && !p.sliding;

  /* ---- start slide */
  if (crouchKey && p.grounded && !p.sliding && (p.sprinting || speed > 5.0)) {
    p.sliding = true;
    p.slideT = 1.15;
    const dir = speed > 0.6 ? V3(p.vel.x, 0, p.vel.z).normalize() : wish.clone();
    if (dir.lengthSq() < 0.01) dir.set(0, 0, -1).applyAxisAngle(V3(0, 1, 0), p.yaw);
    const boost = Math.max(speed * 1.15, 9.4);
    p.vel.x = dir.x * boost;
    p.vel.z = dir.z * boost;
    sfxTone(260, 0.055, 0.14, 'sawtooth');
  }

  if (p.sliding) {
    p.slideT -= dt;
    if (p.slideT <= 0) p.sliding = false;
  }

  /* ---- target speed */
  let maxSpeed = 5.6;
  if (p.sprinting) maxSpeed = 7.7;
  if (p.ads) maxSpeed = 3.4;
  if (p.crouching) maxSpeed = 2.6;

  if (p.grounded && !p.sliding) {
    const accel = 70;
    p.vel.x = approach(p.vel.x, wish.x * maxSpeed, accel * dt);
    p.vel.z = approach(p.vel.z, wish.z * maxSpeed, accel * dt);
  } else if (p.grounded && p.sliding) {
    const damp = Math.exp(-0.7 * dt);
    p.vel.x *= damp;
    p.vel.z *= damp;
    p.vel.x += wish.x * 2.2 * dt;
    p.vel.z += wish.z * 2.2 * dt;
    p.vel.y = 0;
  } else {
    const airAccel = 27;
    p.vel.x += wish.x * airAccel * dt;
    p.vel.z += wish.z * airAccel * dt;
    const hs = Math.hypot(p.vel.x, p.vel.z);
    const cap = 11;
    if (hs > cap) { p.vel.x *= cap / hs; p.vel.z *= cap / hs; }
  }

  /* ---- jumping (with slide-hop) */
  if (p.grounded) p.coyote = 0.12; else p.coyote = Math.max(0, p.coyote - dt);
  if (keys['Space'] && p.coyote > 0 && !p.jumpHeld) {
    if (p.sliding) {
      p.sliding = false;
      p.vel.y = 8.4;
      sfxTone(300, 0.055, 0.1, 'sine');
    } else {
      p.vel.y = 7.9;
      sfxTone(250, 0.05, 0.08, 'sine');
    }
    p.grounded = false;
    p.coyote = 0;
    p.jumpHeld = true;
  }
  if (!keys['Space']) p.jumpHeld = false;

  /* ---- integrate */
  const prevY = p.pos.y;
  moveXZ(p.pos, p.vel.x * dt, p.vel.z * dt, p.height, p.radius);

  if (p.grounded) {
    const gH = groundHeightAt(p.pos.x, p.pos.z, p.pos.y + 0.62);
    if (gH >= p.pos.y - 0.72) {
      p.pos.y = gH;
      p.vel.y = 0;
    } else {
      p.grounded = false;
    }
  }

  if (!p.grounded) {
    p.vel.y -= 23 * dt;
    if (p.vel.y < -55) p.vel.y = -55;
    p.pos.y += p.vel.y * dt;

    // ceiling
    if (p.vel.y > 0) {
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (overlapsBody(p.pos, p.height, c, p.radius)) {
          p.pos.y = c.min.y - p.height - 0.002;
          p.vel.y = 0;
        }
      }
    }

    if (p.vel.y <= 0) {
      const gH = groundHeightAt(p.pos.x, p.pos.z, prevY + 0.05);
      if (p.pos.y <= gH + 0.001) {
        p.pos.y = gH;
        if (p.vel.y < -9) sfxTone(90, 0.07, 0.1, 'sine');
        p.vel.y = 0;
        p.grounded = true;
      }
    }
  }

  /* ---- jump pads */
  if (p.padCd <= 0 && p.vel.y <= 1.5) {
    for (let i = 0; i < jumpPads.length; i++) {
      const jp = jumpPads[i];
      const dx = p.pos.x - jp.x, dz = p.pos.z - jp.z;
      if (dx * dx + dz * dz < jp.r * jp.r && p.pos.y < 1.6) {
        p.vel.y = 16.5;
        const d = Math.hypot(dx, dz);
        if (d > 0.12) {
          p.vel.x += (dx / d) * 3.2;
          p.vel.z += (dz / d) * 3.2;
        } else {
          p.vel.x += -Math.sin(p.yaw) * 5.5;
          p.vel.z += -Math.cos(p.yaw) * 5.5;
        }
        p.grounded = false;
        p.padCd = 0.5;
        sfxTone(480, 0.1, 0.22, 'sine');
        setTimeout(function () { sfxTone(760, 0.08, 0.16, 'sine'); }, 55);
        break;
      }
    }
  }

  /* ---- shields / health regen out of combat */
  const t = gameTime;
  if (t - p.lastDamage > 5.5 && p.shield < p.maxShield) {
    p.shield = Math.min(p.maxShield, p.shield + 16 * dt);
  }
  if (t - p.lastDamage > 9.5 && p.health < p.maxHealth) {
    p.health = Math.min(p.maxHealth, p.health + 7 * dt);
  }

  /* ---- camera recoil recovery */
  const rc = 1 - Math.exp(-dt * 8.5);
  recoilPitch = lerp(recoilPitch, 0, rc);
  recoilYaw = lerp(recoilYaw, 0, rc);
}

/* ------------------------------------------------------------- view / camera */
const vmRoot = new THREE.Group();
camera.add(vmRoot);
const vmGun = new THREE.Group();
vmRoot.add(vmGun);
vmRoot.position.set(0, 0, 0);
let vmMuzzle = null;
let muzzleLight = null;

function makeVM() {
  muzzleLight = new THREE.PointLight(0xffb266, 0, 9);
  muzzleLight.position.set(0, 0.03, -0.95);
  vmRoot.add(muzzleLight);
}
makeVM();

function buildGunMesh(w) {
  while (vmGun.children.length) vmGun.remove(vmGun.children[0]);

  const bodyMat = new THREE.MeshLambertMaterial({ color: w.color });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x1b1f24 });
  const accentMat = new THREE.MeshLambertMaterial({ color: w.accent, emissive: w.accent, emissiveIntensity: 0.35 });

  function part(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    vmGun.add(m);
    return m;
  }

  part(new THREE.BoxGeometry(0.13, 0.15, 0.62), bodyMat, 0, 0, -0.16);
  part(new THREE.BoxGeometry(0.1, 0.055, 0.36), darkMat, 0, 0.1, -0.2);
  part(new THREE.BoxGeometry(0.11, 0.12, 0.24), bodyMat, 0, -0.02, 0.17);

  const barrel = part(new THREE.CylinderGeometry(0.027, 0.027, 0.5, 10), darkMat, 0, 0.028, -0.63);
  barrel.rotation.x = Math.PI / 2;

  const mag = part(new THREE.BoxGeometry(0.085, 0.24, 0.13), darkMat, 0, -0.17, -0.1);
  mag.rotation.x = 0.22;

  const grip = part(new THREE.BoxGeometry(0.08, 0.2, 0.1), darkMat, 0, -0.15, 0.07);
  grip.rotation.x = -0.28;

  part(new THREE.BoxGeometry(0.05, 0.07, 0.07), accentMat, 0, 0.145, -0.28);
  part(new THREE.BoxGeometry(0.016, 0.016, 0.34), accentMat, 0.072, 0.03, -0.3);
  part(new THREE.BoxGeometry(0.016, 0.016, 0.34), accentMat, -0.072, 0.03, -0.3);
  part(new THREE.BoxGeometry(0.02, 0.05, 0.02), accentMat, 0, 0.185, -0.28);

  vmMuzzle = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0 }));
  vmMuzzle.position.set(0, 0.028, -0.9);
  vmGun.add(vmMuzzle);

  vmGun.userData.muzzlePos = V3(0, 0.028, -0.95);
  vmGun.scale.setScalar(0.62);
}

function updateViewmodel(dt) {
  adsT = lerp(adsT, player.ads && !player.sliding && !player.reloading ? 1 : 0, 1 - Math.exp(-dt * 13));
  const kick = player.vmRecoil;
  const bobAmt = clamp(Math.hypot(player.vel.x, player.vel.z) / 7, 0, 1) * (player.grounded ? 1 : 0) * (1 - adsT * 0.9);
  const swayX = Math.cos(player.bob * 2) * 0.012 * bobAmt;
  const swayY = Math.sin(player.bob * 4) * 0.008 * bobAmt;
  const rl = player.reloading ? Math.sin(Math.PI * clamp(1 - player.reloadT / player.reloadDur, 0, 1)) : 0;

  vmGun.position.set(
    lerp(0.28, 0.0, adsT) + swayX,
    lerp(-0.25, -0.14, adsT) + swayY - kick * 0.012 - rl * 0.2,
    lerp(-0.85, -0.75, adsT) + kick * 0.035
  );
  vmGun.rotation.set(-kick * 0.1 + rl * 0.55, lerp(-0.03, 0, adsT), lerp(0.025, 0, adsT) + rl * 0.3);
  vmRoot.rotation.z = lerp(0.06, 0.0, adsT);

  if (vmMuzzle) {
    const m = vmMuzzle.material;
    m.opacity = Math.max(0, m.opacity - dt * 14);
    vmMuzzle.scale.setScalar(1 + m.opacity * 1.4);
  }
  player.vmRecoil = Math.max(0, player.vmRecoil - dt * 9);
  if (muzzleLight) muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 40);
}

function updateCamera(dt) {
  const p = player;
  const targetEye = p.sliding ? 0.98 : (p.ads ? 1.56 : 1.65);
  p.curEye = lerp(p.curEye, targetEye, 1 - Math.exp(-dt * 12));

  const hs = Math.hypot(p.vel.x, p.vel.z);
  p.bob += dt * hs * 1.9;
  const bobAmt = clamp(hs / 7, 0, 1) * (p.grounded ? 1 : 0) * (1 - adsT * 0.88);
  const bobY = Math.sin(p.bob * 2) * 0.032 * bobAmt;
  const bobX = Math.cos(p.bob) * 0.022 * bobAmt;

  const strafe = (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0);
  const targetLean = (p.sliding ? -0.045 : 0) - strafe * 0.012 * (p.grounded ? 1 : 0);
  p.lean = lerp(p.lean, targetLean, 1 - Math.exp(-dt * 9));

  camera.position.set(p.pos.x + bobX * 0.6, p.pos.y + p.curEye + bobY, p.pos.z);
  camera.rotation.set(p.pitch + recoilPitch, p.yaw + recoilYaw, p.lean);

  const w = WEAPONS[p.weapon];
  const baseFov = 74;
  const targetFov = p.ads ? w.zoom : (p.sprinting ? baseFov + 5 : baseFov) - (p.sliding ? 3 : 0);
  camera.fov = lerp(camera.fov, targetFov, 1 - Math.exp(-dt * 14));
  camera.updateProjectionMatrix();

  // recoil kick on the view model
  updateViewmodel(dt);
}


/* ------------------------------------------------------------------ weapons */
const WEAPONS = [
  {
    id: 'r301', name: 'R-301', auto: true, dmg: 15, head: 1.85, rate: 0.098,
    magSize: 30, reserveMax: 300, hip: 0.02, adsSpread: 0.0035, pellets: 1,
    reload: 2.05, recoil: 0.0125, recoilY: 0.006, zoom: 52,
    color: 0x2d6f74, accent: 0x46e2d0, sound: 1.0
  },
  {
    id: 'r99', name: 'R-99', auto: true, dmg: 11, head: 1.6, rate: 0.058,
    magSize: 26, reserveMax: 320, hip: 0.028, adsSpread: 0.0065, pellets: 1,
    reload: 1.8, recoil: 0.009, recoilY: 0.0075, zoom: 55,
    color: 0x343940, accent: 0xff7a1a, sound: 1.22
  },
  {
    id: 'peacekeeper', name: 'PEACEKEEPER', auto: false, dmg: 10, head: 1.5, rate: 0.82,
    magSize: 5, reserveMax: 64, hip: 0.062, adsSpread: 0.043, pellets: 9,
    reload: 2.6, recoil: 0.052, recoilY: 0.022, zoom: 62,
    color: 0x4a3a2c, accent: 0xffb347, sound: 0.74
  }
];
const wstate = WEAPONS.map(function (w) { return { mag: w.magSize, reserve: w.reserveMax }; });

function startReload() {
  const p = player;
  const w = WEAPONS[p.weapon], st = wstate[p.weapon];
  if (p.reloading || st.mag >= w.magSize || st.reserve <= 0 || !p.alive) return;
  p.reloading = true;
  p.reloadDur = w.reload;
  p.reloadT = w.reload;
  sfxReload();
}

function finishReload() {
  const p = player;
  const w = WEAPONS[p.weapon], st = wstate[p.weapon];
  const need = w.magSize - st.mag;
  const take = Math.min(need, st.reserve);
  st.mag += take;
  st.reserve -= take;
  p.reloading = false;
  sfxClick();
}

function switchWeapon(i) {
  if (i === player.weapon || i < 0 || i >= WEAPONS.length) return;
  player.weapon = i;
  player.reloading = false;
  player.reloadT = 0;
  player.fireCd = Math.max(player.fireCd, 0.3);
  buildGunMesh(WEAPONS[i]);
  sfxClick();
  updateHUD();
}

function updateWeapons(dt) {
  const p = player;
  p.fireCd = Math.max(0, p.fireCd - dt);

  if (p.reloading) {
    p.reloadT -= dt;
    if (p.reloadT <= 0) finishReload();
  } else if (p.alive) {
    const w = WEAPONS[p.weapon];
    if (mouse.left && (w.auto || mouse.pressed)) tryFire();
    p.ads = !!(mouse.right && !p.sliding);
  }

  if (p.alive && wstate[p.weapon].mag <= 0 && !p.reloading) startReload();
  mouse.pressed = false;
}

/* ------------------------------------------------------------------ traces */
const tracers = [];
function spawnTracer(a, b, color) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  const mat = new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending });
  const line = new THREE.Line(geo, mat);
  line.frustumCulled = false;
  scene.add(line);
  tracers.push({ line: line, life: 0.075, max: 0.075 });
}

const particles = [];
function spawnParticle(pos, vel, color, size, life) {
  const m = new THREE.SpriteMaterial({
    map: GLOW_TEX, color: color, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const s = new THREE.Sprite(m);
  s.position.copy(pos);
  s.scale.setScalar(size);
  scene.add(s);
  particles.push({ sprite: s, vel: vel.clone(), life: life, max: life, size: size });
}

function spawnImpact(point, dir) {
  for (let i = 0; i < 5; i++) {
    const v = V3(rnd(-1, 1), rnd(0.2, 1.4), rnd(-1, 1)).multiplyScalar(rnd(1.4, 4));
    v.addScaledVector(dir, -2.2);
    spawnParticle(point, v, 0xffb060, rnd(0.1, 0.22), rnd(0.16, 0.32));
  }
}

function spawnDeathFx(pos) {
  for (let i = 0; i < 18; i++) {
    const v = V3(rnd(-1, 1), rnd(0.4, 2.2), rnd(-1, 1)).multiplyScalar(rnd(2, 6));
    spawnParticle(V3(pos.x, pos.y + rnd(0.4, 1.6), pos.z), v,
      Math.random() < 0.5 ? 0xff6a2a : 0xffcf6a, rnd(0.15, 0.4), rnd(0.35, 0.75));
  }
}

function disposeObject3D(obj) {
  obj.traverse(function (o) {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach(function (m) { m.dispose(); });
      else o.material.dispose();
    }
  });
}

function updateEffects(dt) {
  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i];
    t.life -= dt;
    if (t.life <= 0) {
      scene.remove(t.line);
      t.line.geometry.dispose();
      t.line.material.dispose();
      tracers.splice(i, 1);
    } else {
      t.line.material.opacity = 0.9 * (t.life / t.max);
    }
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      scene.remove(p.sprite);
      p.sprite.material.dispose();
      particles.splice(i, 1);
    } else {
      p.vel.y -= 7 * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      const k = p.life / p.max;
      p.sprite.material.opacity = k;
      p.sprite.scale.setScalar(p.size * (0.5 + k * 0.7));
    }
  }
  for (let i = 0; i < jumpPads.length; i++) {
    const jp = jumpPads[i];
    jp.t += dt * 3;
    jp.glow.material.opacity = 0.35 + Math.sin(jp.t) * 0.2;
    jp.glow.position.y = 0.42 + Math.sin(jp.t) * 0.06;
  }
}

/* ---------------------------------------------------------------- gun fire */
function tryFire() {
  const p = player, w = WEAPONS[p.weapon], st = wstate[p.weapon];
  if (!p.alive || p.reloading || p.fireCd > 0) return;
  if (st.mag <= 0) { startReload(); return; }

  st.mag--;
  p.fireCd = w.rate;
  p.vmRecoil = Math.min(2.2, p.vmRecoil + 0.95);

  const hs = Math.hypot(p.vel.x, p.vel.z);
  const moveSpread = hs * 0.0016;
  const airSpread = p.grounded ? 0 : 0.016;
  const slideSpread = p.sliding ? 0.012 : 0;
  const baseSpread = (p.ads ? w.adsSpread : w.hip) + moveSpread + airSpread + slideSpread;

  const origin = camera.position.clone();
  const fwd = V3(0, 0, -1).applyEuler(camera.rotation);
  const right = V3(1, 0, 0).applyQuaternion(camera.quaternion);
  const up = V3(0, 1, 0).applyQuaternion(camera.quaternion);
  const traceOrigin = origin.clone().addScaledVector(right, 0.22).addScaledVector(up, -0.16);

  let anyHit = false, anyHead = false;
  for (let i = 0; i < w.pellets; i++) {
    const dir = fwd.clone();
    const ang = Math.random() * TAU;
    const rad = Math.sqrt(Math.random()) * baseSpread;
    dir.addScaledVector(right, Math.cos(ang) * rad).addScaledVector(up, Math.sin(ang) * rad).normalize();
    const res = traceShot(origin, dir);
    if (res.enemy) { anyHit = true; if (res.head) anyHead = true; }
    spawnTracer(traceOrigin, res.point, 0xffdba0);
  }

  if (anyHit) {
    sfxHit(anyHead);
    showHitmarker(anyHead);
  }

  recoilPitch += w.recoil * rnd(0.85, 1.2) * (p.ads ? 0.78 : 1.1);
  recoilYaw += rnd(-w.recoilY, w.recoilY) * (p.ads ? 0.7 : 1);
  camera.rotation.set(p.pitch + recoilPitch, p.yaw + recoilYaw, p.lean);

  if (vmMuzzle) vmMuzzle.material.opacity = 1;
  if (muzzleLight) muzzleLight.intensity = 3.2;
  sfxShot(0.32, w.sound);
}

function traceShot(o, d) {
  let bestT = Infinity, bestEnemy = null, bestHead = false;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e.alive) continue;
    const dx = e.pos.x - o.x, dz = e.pos.z - o.z;
    if (dx * dx + dz * dz > 8100) continue;

    const th = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, e.pos.x, e.pos.y + 1.66, e.pos.z, 0.21);
    if (th > 0 && th < bestT) { bestT = th; bestEnemy = e; bestHead = true; }

    const tb = rayAABB(o.x, o.y, o.z, d.x, d.y, d.z,
      { x: e.pos.x - 0.34, y: e.pos.y + 0.6, z: e.pos.z - 0.27 },
      { x: e.pos.x + 0.34, y: e.pos.y + 1.52, z: e.pos.z + 0.27 });
    if (tb > 0 && tb < bestT) { bestT = tb; bestEnemy = e; bestHead = false; }
  }

  let wallT = Infinity;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    const t = rayAABB(o.x, o.y, o.z, d.x, d.y, d.z, c.min, c.max);
    if (t > 0 && t < wallT) wallT = t;
  }
  if (d.y < -0.0001) {
    const tg = -o.y / d.y;
    if (tg > 0 && tg < wallT) wallT = tg;
  }

  if (bestEnemy && bestT < wallT) {
    const point = o.clone().addScaledVector(d, bestT);
    damageEnemy(bestEnemy, bestHead, point, d);
    return { enemy: bestEnemy, head: bestHead, point: point };
  }
  if (wallT < 300) {
    const point = o.clone().addScaledVector(d, wallT);
    spawnImpact(point, d);
    return { enemy: null, head: false, point: point };
  }
  return { enemy: null, head: false, point: o.clone().addScaledVector(d, 120) };
}

function damageEnemy(e, head, point, dir) {
  const w = WEAPONS[player.weapon];
  let dmg = w.dmg * (head ? w.head : 1);
  if (w.pellets > 1) {
    const dist = camera.position.distanceTo(e.pos);
    dmg *= clamp(1 - Math.max(0, dist - 9) / 26, 0.32, 1);
  }

  let d = dmg;
  const hadShield = e.shield > 0;
  if (e.shield > 0) {
    const a = Math.min(e.shield, d);
    e.shield -= a;
    d -= a;
  }
  e.hp -= d;
  e.hitFlash = 0.12;
  e.group.userData.torso.material.emissive.setHex(0x7a1d00);
  if (hadShield && e.shield <= 0) {
    sfxTone(1450, 0.07, 0.14, 'sine');
    for (let i = 0; i < 8; i++) {
      spawnParticle(point, V3(rnd(-2, 2), rnd(0.5, 2.5), rnd(-2, 2)), 0x6fe9ff, rnd(0.12, 0.26), rnd(0.2, 0.4));
    }
  }
  e.updateBar();
  showDamage(Math.round(dmg), point, head);
  spawnImpact(point, dir);

  if (e.hp <= 0) killEnemy(e, head);
}

function killEnemy(e, head) {
  if (!e.alive) return;
  e.alive = false;
  kills++;
  score += 100 + (head ? 50 : 0);
  addFeed('<b>أنت</b> قضيت على <b>BOT-' + e.id + '</b>' + (head ? ' <span class="hs">HEADSHOT</span>' : ''));
  sfxKill();
  spawnDeathFx(e.pos);
  scene.remove(e.group);
  if (e.bar) scene.remove(e.bar);
  disposeObject3D(e.group);
  if (e.bar) disposeObject3D(e.bar);
  player.shield = Math.min(player.maxShield, player.shield + 18);
  updateHUD();
}

/* ------------------------------------------------------------------ enemies */
let enemyId = 0;

function buildEnemyMesh() {
  const g = new THREE.Group();
  const armor = new THREE.MeshLambertMaterial({ color: 0xb5402a });
  const armor2 = new THREE.MeshLambertMaterial({ color: 0x8e2e1e });
  const dark = new THREE.MeshLambertMaterial({ color: 0x252930 });
  const skin = new THREE.MeshLambertMaterial({ color: 0xd2a074 });
  const visorMat = new THREE.MeshBasicMaterial({ color: 0xff5a2a });

  const hip = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.22, 0.3), dark);
  hip.position.y = 0.82;
  g.add(hip);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.7, 0.32), armor);
  torso.position.y = 1.16;
  g.add(torso);

  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.34, 0.12), armor2);
  plate.position.set(0, 1.24, 0.18);
  g.add(plate);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.46, 0.22), dark);
  pack.position.set(0, 1.2, -0.24);
  g.add(pack);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 10), skin);
  head.position.y = 1.66;
  g.add(head);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8, 0, TAU, 0, Math.PI * 0.62), dark);
  helmet.position.y = 1.68;
  g.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.06, 0.06), visorMat);
  visor.position.set(0, 1.665, 0.15);
  g.add(visor);

  const legL = new THREE.Group();
  legL.position.set(-0.14, 0.78, 0);
  const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.78, 0.21), dark);
  l1.position.y = -0.39;
  legL.add(l1);
  g.add(legL);

  const legR = new THREE.Group();
  legR.position.set(0.14, 0.78, 0);
  const l2 = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.78, 0.21), dark);
  l2.position.y = -0.39;
  legR.add(l2);
  g.add(legR);

  const armL = new THREE.Group();
  armL.position.set(-0.36, 1.42, 0);
  const a1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.17), armor);
  a1.position.y = -0.28;
  armL.add(a1);
  g.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.36, 1.42, 0);
  const a2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.17), armor);
  a2.position.y = -0.28;
  armR.add(a2);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.5), dark);
  gun.position.set(0, -0.52, 0.2);
  armR.add(gun);
  g.add(armR);

  // ground shadow blob
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 18),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.26, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  g.add(shadow);

  g.userData = { legL: legL, legR: legR, armL: armL, armR: armR, head: head, visor: visor, torso: torso };
  return g;
}

class Enemy {
  constructor(x, z, hp, sh) {
    this.id = ++enemyId;
    this.pos = V3(x, 0, z);
    this.vel = V3(0, 0, 0);
    this.hp = hp; this.maxHp = hp;
    this.shield = sh; this.maxShield = sh;
    this.alive = true;
    this.grounded = true;
    this.yaw = 0;
    this.group = buildEnemyMesh();
    this.group.position.copy(this.pos);
    scene.add(this.group);

    this.cool = rnd(1.0, 2.2);
    this.burst = 0;
    this.burstCd = 0;
    this.strafe = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = rnd(0.8, 2.0);
    this.phase = Math.random() * 10;
    this.losT = Math.random() * 0.2;
    this.hasLos = false;
    this.hitFlash = 0;
    this.bar = this.makeBar();
    this.updateBar();
  }

  makeBar() {
    const g = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.15),
      new THREE.MeshBasicMaterial({ color: 0x080d10, transparent: true, opacity: 0.8, depthWrite: false }));
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.08),
      new THREE.MeshBasicMaterial({ color: 0x53e0e0, transparent: true, depthWrite: false }));
    fill.position.z = 0.003;
    g.add(bg);
    g.add(fill);
    g.renderOrder = 20;
    scene.add(g);
    g.userData.fill = fill;
    return g;
  }

  updateBar() {
    const ratio = clamp((this.hp + this.shield) / (this.maxHp + this.maxShield), 0, 1);
    const f = this.bar.userData.fill;
    f.scale.x = ratio;
    f.position.x = -(1 - ratio) / 2;
    f.material.color.setHex(this.shield > 0 ? 0x53e0e0 : 0xff7a3a);
  }

  shoot() {
    if (!this.hasLos || !player.alive) return;
    const from = V3(this.pos.x, this.pos.y + 1.42, this.pos.z);
    const side = V3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    from.addScaledVector(side, 0.26);
    const to = V3(player.pos.x, player.pos.y + 1.15, player.pos.z);

    const dist = from.distanceTo(to);
    const moving = clamp(Math.hypot(player.vel.x, player.vel.z) / 9, 0, 1);
    const chance = clamp(0.44 - dist * 0.008 - moving * 0.18 - (player.sliding ? 0.25 : 0), 0.05, 0.45);
    const hit = Math.random() < chance;

    const dir = to.clone().sub(from).normalize();
    let endPoint;
    if (hit) {
      endPoint = to;
    } else {
      dir.x += rnd(-0.09, 0.09);
      dir.y += rnd(-0.05, 0.07);
      dir.z += rnd(-0.09, 0.09);
      dir.normalize();
      endPoint = from.clone().addScaledVector(dir, 55);
    }

    spawnTracer(from, endPoint, 0xff5a2a);
    spawnParticle(from, V3(0, 0, 0), 0xffa04a, 0.4, 0.07);
    sfxShot(0.1, 0.72);

    if (hit) damagePlayer(4.5 + Math.min(waves, 12) * 0.45, this.pos);
  }

  update(dt) {
    if (!this.alive) return;

    const dx = player.pos.x - this.pos.x;
    const dz = player.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const dirX = dx / dist, dirZ = dz / dist;

    this.losT -= dt;
    if (this.losT <= 0) {
      this.losT = 0.14;
      const eye = V3(this.pos.x, this.pos.y + 1.55, this.pos.z);
      const tgt = V3(player.pos.x, player.pos.y + 1.3, player.pos.z);
      this.hasLos = player.alive && !losBlocked(eye, tgt, 0.35);
    }

    this.strafeT -= dt;
    if (this.strafeT <= 0) { this.strafeT = rnd(0.9, 2.2); this.strafe *= -1; }

    let mx = 0, mz = 0, speed = 2.7;
    if (!this.hasLos || dist > 24) {
      mx = dirX; mz = dirZ;
      speed = 3.7;
    } else if (dist < 7) {
      mx = -dirX * 0.85; mz = -dirZ * 0.85;
      speed = 2.4;
    } else {
      mx = -dirZ * this.strafe; mz = dirX * this.strafe;
      speed = 2.9;
    }

    // obstacle avoidance — steer around walls
    if (dist > 3.5 && blockedAt(this.pos.x + dirX * 1.9, this.pos.z + dirZ * 1.9, this.pos.y, 0.5)) {
      let sx = -dirZ * this.strafe, sz = dirX * this.strafe;
      if (blockedAt(this.pos.x + sx * 2.2, this.pos.z + sz * 2.2, this.pos.y, 0.5)) {
        this.strafe *= -1;
        sx = -sx; sz = -sz;
      }
      mx = sx; mz = sz;
      speed = 3.0;
    }

    const k = 1 - Math.exp(-dt * 7);
    this.vel.x = lerp(this.vel.x, mx * speed, k);
    this.vel.z = lerp(this.vel.z, mz * speed, k);

    const prevY = this.pos.y;
    moveXZ(this.pos, this.vel.x * dt, this.vel.z * dt, 1.8, 0.44);

    if (this.grounded) {
      const gH = groundHeightAt(this.pos.x, this.pos.z, this.pos.y + 0.6);
      if (gH >= this.pos.y - 0.7) { this.pos.y = gH; this.vel.y = 0; }
      else this.grounded = false;
    }
    if (!this.grounded) {
      this.vel.y -= 23 * dt;
      this.pos.y += this.vel.y * dt;
      if (this.vel.y <= 0) {
        const gH = groundHeightAt(this.pos.x, this.pos.z, prevY + 0.05);
        if (this.pos.y <= gH + 0.001) {
          this.pos.y = gH;
          this.vel.y = 0;
          this.grounded = true;
        }
      }
    }

    // walk animation + facing
    const moving = Math.hypot(this.vel.x, this.vel.z);
    this.phase += dt * (2 + moving * 2.4);
    const sw = Math.sin(this.phase) * (moving > 0.4 ? 0.5 : 0.07);
    this.group.userData.legL.rotation.x = sw;
    this.group.userData.legR.rotation.x = -sw;
    this.group.userData.armL.rotation.x = -1.15 + Math.sin(this.phase) * 0.05;

    this.yaw = Math.atan2(dx, dz);
    this.group.rotation.y = this.yaw;
    this.group.position.copy(this.pos);

    // bar follows + billboards
    this.bar.position.set(this.pos.x, this.pos.y + 2.14, this.pos.z);
    this.bar.quaternion.copy(camera.quaternion);

    if (this.hitFlash > 0) {
      this.hitFlash -= dt;
      if (this.hitFlash <= 0) this.group.userData.torso.material.emissive.setHex(0x000000);
    }

    // shooting
    if (!player.alive) return;
    this.cool -= dt;
    if (this.burst > 0) {
      this.burstCd -= dt;
      if (this.burstCd <= 0) {
        this.burstCd = 0.115;
        this.burst--;
        this.shoot();
      }
    } else if (this.cool <= 0 && this.hasLos && dist < 42) {
      this.burst = 3 + Math.floor(Math.random() * 3);
      this.burstCd = 0;
      this.cool = rnd(1.3, 2.5);
    }
  }
}

/* --------------------------------------------------------------- game state */
let state = 'menu';
let gameTime = 0;
let waves = 0, score = 0, kills = 0;
let enemies = [];
let spawnQueue = 0, spawnTimer = 0, waveDelay = 0;
let sensValue = 5;

/* --------------------------------------------------------------------- HUD */
let lastHudKey = '';

function updateHUD() {
  const p = player;
  const w = WEAPONS[p.weapon], st = wstate[p.weapon];

  $('shieldNum').textContent = Math.ceil(p.shield);
  $('healthNum').textContent = Math.ceil(p.health);
  $('shieldFill').style.width = clamp(p.shield / p.maxShield * 100, 0, 100) + '%';
  $('healthFill').style.width = clamp(p.health / p.maxHealth * 100, 0, 100) + '%';
  $('waveLabel').textContent = 'الموجة ' + waves;
  $('scoreLabel').innerHTML = score + ' <small>SCORE</small>';
  $('weaponName').textContent = w.name;
  $('ammoMag').textContent = st.mag;
  $('ammoReserve').textContent = '/ ' + st.reserve;
  $('lowHealth').classList.toggle('on', p.health < 42 && p.alive);

  const rb = $('reloadBar');
  if (p.reloading) {
    rb.classList.add('on');
    rb.firstElementChild.style.width = clamp((1 - p.reloadT / p.reloadDur) * 100, 0, 100) + '%';
  } else {
    rb.classList.remove('on');
  }
}

function updateCrosshair() {
  const w = WEAPONS[player.weapon];
  const hs = Math.hypot(player.vel.x, player.vel.z);
  const spread = (player.ads ? w.adsSpread : w.hip) * 700 + hs * 0.35 +
                 (player.grounded ? 0 : 7) + (player.sliding ? 5 : 0);
  const gap = 4 + spread;
  const ch = $('crosshair');
  ch.style.setProperty('--gap', gap.toFixed(1) + 'px');
  ch.style.opacity = player.ads ? 0.5 : 1;
}

function showHitmarker(head) {
  const el = $('hitmarker');
  el.classList.remove('on', 'head');
  void el.offsetWidth;
  el.classList.add('on');
  if (head) el.classList.add('head');
}

function showDamage(amount, point, head) {
  const v = point.clone().project(camera);
  if (v.z > 1) return;
  const x = (v.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
  const el = document.createElement('div');
  el.className = 'dmg' + (head ? ' head' : '');
  el.textContent = amount;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  $('dmgLayer').appendChild(el);
  setTimeout(function () { el.remove(); }, 720);
}

function addFeed(html) {
  const d = document.createElement('div');
  d.className = 'feedItem';
  d.innerHTML = html;
  $('killfeed').prepend(d);
  setTimeout(function () {
    d.style.opacity = '0';
    setTimeout(function () { d.remove(); }, 420);
  }, 3200);
  while ($('killfeed').children.length > 5) $('killfeed').lastChild.remove();
}

function banner(text) {
  const el = $('banner');
  el.textContent = text;
  el.classList.remove('on');
  void el.offsetWidth;
  el.classList.add('on');
}

let vigTimer = null;
function flashDamage() {
  const el = $('damageVignette');
  el.style.opacity = '0.65';
  clearTimeout(vigTimer);
  vigTimer = setTimeout(function () { el.style.opacity = '0'; }, 110);
}

/* ------------------------------------------------------------------- damage */
function damagePlayer(amount, fromPos) {
  const p = player;
  if (!p.alive) return;
  p.lastDamage = gameTime;

  let d = amount;
  const hadShield = p.shield > 0;
  if (p.shield > 0) {
    const a = Math.min(p.shield, d);
    p.shield -= a;
    d -= a;
  }
  if (d > 0) p.health -= d;
  if (hadShield && p.shield <= 0 && p.alive) sfxTone(1250, 0.08, 0.22, 'sawtooth');

  flashDamage();
  sfxHurt();
  if (p.health <= 0) {
    p.health = 0;
    playerDie();
  }
}

function playerDie() {
  const p = player;
  p.alive = false;
  state = 'dead';
  mouse.left = false;
  mouse.right = false;
  try { document.exitPointerLock(); } catch (e) {}
  let best = 0;
  try {
    best = Math.max(score, parseInt(localStorage.getItem('apexArenaBest') || '0', 10) || 0);
    localStorage.setItem('apexArenaBest', String(best));
  } catch (e) {}
  $('hud').classList.remove('on');
  $('deathWave').textContent = waves;
  $('deathKills').textContent = kills;
  $('deathScore').textContent = score;
  $('deathBest').textContent = best;
  $('startPanel').classList.add('hidden');
  $('pausePanel').classList.add('hidden');
  $('deathPanel').classList.remove('hidden');
  $('menu').classList.remove('hidden');
  banner('');
}

/* ---------------------------------------------------------------- game flow */
function lockPointer() {
  try {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(function () {});
  } catch (e) {}
}

function clearWorldActors() {
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    scene.remove(e.group);
    if (e.bar) scene.remove(e.bar);
    disposeObject3D(e.group);
    if (e.bar) disposeObject3D(e.bar);
  }
  enemies = [];
  for (let i = 0; i < particles.length; i++) scene.remove(particles[i].sprite);
  particles.length = 0;
  for (let i = 0; i < tracers.length; i++) scene.remove(tracers[i].line);
  tracers.length = 0;
}

function startGame() {
  initAudio();
  if (actx && actx.state === 'suspended') { actx.resume(); }

  mouse.left = false;
  mouse.right = false;
  for (const k in keys) keys[k] = false;

  clearWorldActors();
  waves = 0; score = 0; kills = 0;
  spawnQueue = 0; spawnTimer = 0; waveDelay = 0;
  gameTime = 0;

  respawnPlayer();
  camera.fov = 74;
  camera.updateProjectionMatrix();

  $('startPanel').classList.add('hidden');
  $('pausePanel').classList.add('hidden');
  $('deathPanel').classList.add('hidden');
  $('menu').classList.add('hidden');
  $('hud').classList.add('on');
  $('killfeed').innerHTML = '';
  $('dmgLayer').innerHTML = '';

  state = 'playing';
  updateHUD();
  updateCrosshair();
  startWave(1);
  lockPointer();
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  mouse.left = false;
  mouse.right = false;
  $('hud').classList.remove('on');
  $('startPanel').classList.add('hidden');
  $('pausePanel').classList.remove('hidden');
  $('deathPanel').classList.add('hidden');
  $('menu').classList.remove('hidden');
}

function resumeGame() {
  if (state !== 'paused') return;
  state = 'playing';
  $('menu').classList.add('hidden');
  $('pausePanel').classList.add('hidden');
  $('hud').classList.add('on');
  lockPointer();
}

function startWave(n) {
  waves = n;
  spawnQueue = Math.min(4 + n * 2, 22);
  spawnTimer = 0.4;
  waveDelay = 0;
  banner('الموجة ' + n);
  updateHUD();
}

function maxAlive() {
  return Math.min(10, 4 + Math.floor(waves * 0.6));
}

function spawnEnemy() {
  let best = null, bestD = -1;
  for (let i = 0; i < 10; i++) {
    const s = SPAWNS[Math.floor(Math.random() * SPAWNS.length)];
    const d = Math.hypot(s.x - player.pos.x, s.z - player.pos.z);
    if (d > 19 && d > bestD) { best = s; bestD = d; }
  }
  if (!best) best = SPAWNS[Math.floor(Math.random() * SPAWNS.length)];

  const hp = 100 + (waves - 1) * 15;
  const sh = 40 + (waves - 1) * 11;
  const e = new Enemy(best.x + rnd(-2.5, 2.5), best.z + rnd(-2.5, 2.5), hp, sh);
  enemies.push(e);
}

function updateEnemies(dt) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.alive) e.update(dt);
    else enemies.splice(i, 1);
  }
}

function updateWaveLogic(dt) {
  if (!player.alive) return;
  if (spawnQueue > 0) {
    spawnTimer -= dt;
    if (spawnTimer <= 0 && enemies.length < maxAlive()) {
      spawnEnemy();
      spawnQueue--;
      spawnTimer = Math.max(0.35, 0.95 - waves * 0.04);
    }
  } else if (enemies.length === 0) {
    if (waveDelay <= 0) waveDelay = 2.8;
    waveDelay -= dt;
    if (waveDelay <= 0) startWave(waves + 1);
  }
}

/* -------------------------------------------------------------------- input */
function bindInput() {
  window.addEventListener('keydown', function (e) {
    keys[e.code] = true;
    if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    if (state !== 'playing') return;
    if (e.code === 'Digit1') switchWeapon(0);
    if (e.code === 'Digit2') switchWeapon(1);
    if (e.code === 'Digit3') switchWeapon(2);
    if (e.code === 'KeyQ') switchWeapon((player.weapon + 1) % WEAPONS.length);
    if (e.code === 'KeyR') startReload();
  });

  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  window.addEventListener('blur', function () {
    for (const k in keys) keys[k] = false;
    mouse.left = mouse.right = false;
    if (state === 'playing') pauseGame();
  });

  document.addEventListener('mousemove', function (e) {
    if (state !== 'playing' || document.pointerLockElement !== canvas) return;
    const sens = 0.00165 + sensValue * 0.00023;
    const k = player.ads ? 0.6 : 1;
    player.yaw -= e.movementX * sens * k;
    player.pitch -= e.movementY * sens * k;
    player.pitch = clamp(player.pitch, -1.45, 1.45);
    if (player.yaw > Math.PI * 2) player.yaw -= Math.PI * 2;
    if (player.yaw < -Math.PI * 2) player.yaw += Math.PI * 2;
  });

  document.addEventListener('mousedown', function (e) {
    if (state !== 'playing') return;
    if (e.target === $('hud') || (e.target && e.target.closest && e.target.closest('#menu'))) return;
    if (document.pointerLockElement !== canvas) { lockPointer(); return; }
    if (e.button === 0) { mouse.left = true; mouse.pressed = true; }
    if (e.button === 2) mouse.right = true;
  });

  document.addEventListener('mouseup', function (e) {
    if (e.button === 0) mouse.left = false;
    if (e.button === 2) mouse.right = false;
  });

  window.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  document.addEventListener('pointerlockchange', function () {
    if (state === 'playing' && document.pointerLockElement !== canvas) pauseGame();
  });

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  $('startBtn').addEventListener('click', startGame);
  $('restartBtn').addEventListener('click', startGame);
  $('restartBtn2').addEventListener('click', startGame);
  $('resumeBtn').addEventListener('click', resumeGame);

  const sens = $('sens');
  sens.addEventListener('input', function () {
    sensValue = parseFloat(sens.value);
    $('sensVal').textContent = sensValue.toFixed(1);
  });
}

/* --------------------------------------------------------------------- loop */
let lastT = performance.now();

function menuCamera() {
  const t = gameTime * 0.09;
  camera.position.set(Math.cos(t) * 40, 17 + Math.sin(t * 0.8) * 5, Math.sin(t) * 40);
  camera.lookAt(0, 3.5, 0);
  if (camera.fov !== 74) {
    camera.fov = 74;
    camera.updateProjectionMatrix();
  }
}

function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0, (t - lastT) / 1000));
  lastT = t;
  gameTime += dt;

  if (state === 'playing') {
    updatePlayer(dt);
    updateCamera(dt);
    updateWeapons(dt);
    updateEnemies(dt);
    updateWaveLogic(dt);
    updateEffects(dt);
    updateHUD();
    updateCrosshair();
  } else if (state === 'menu') {
    menuCamera();
  } else {
    updateEffects(dt);
  }

  renderer.render(scene, camera);
}

/* --------------------------------------------------------------------- boot */
buildLevel();
buildGunMesh(WEAPONS[0]);
bindInput();
updateHUD();
requestAnimationFrame(loop);

/* dev hook, only active with ?debug in the URL */
if (location.search.indexOf('debug') !== -1) {
  window.__apex = {
    player: player,
    mouse: mouse,
    camera: camera,
    scene: scene,
    tryFire: tryFire,
    spawnEnemy: spawnEnemy,
    startWave: startWave,
    switchWeapon: switchWeapon,
    damagePlayer: damagePlayer,
    losBlocked: losBlocked,
    get enemies() { return enemies; },
    get state() { return state; },
    teleport: function (x, y, z, yaw) {
      player.pos.set(x, y, z);
      player.vel.set(0, 0, 0);
      if (yaw !== undefined) player.yaw = yaw;
    },
    aimAt: function (x, y, z) {
      const dx = x - camera.position.x, dy = y - camera.position.y, dz = z - camera.position.z;
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    },
    /* manual simulation ticks, useful when the tab is not visible and rAF is throttled */
    step: function (seconds) {
      let left = Math.min(seconds || 1, 20);
      while (left > 0) {
        const dt = Math.min(1 / 60, left);
        left -= dt;
        gameTime += dt;
        if (state === 'playing') {
          updatePlayer(dt);
          updateCamera(dt);
          updateWeapons(dt);
          updateEnemies(dt);
          updateWaveLogic(dt);
          updateEffects(dt);
          updateHUD();
          updateCrosshair();
        } else {
          updateEffects(dt);
        }
      }
    }
  };
}

})();
