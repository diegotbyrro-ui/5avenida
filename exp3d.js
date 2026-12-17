/* =====================================================================
   Experiência 3D do 5ª Avenida Empresarial
   Modelo e entorno construídos do zero com three.js, a partir das medidas
   do edifício (torre 27,6 m x 52 m, ponta arredondada, 11 andares sobre
   embasamento de 9,6 m). Carregado só quando o visitante pede.
   ===================================================================== */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';

const R = 13.8, Z0 = -26.2, ZC = 12.0;     // torre: lado reto em Z0, ponta arredondada (raio R) centrada em ZC
const NF = 11, Y1 = 9.6, FH = 3.4;         // 11 andares de 3,4 m sobre o embasamento
const TOP = Y1 + NF * FH;                  // 47 m
const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- contorno da torre com normais (para deslocar faixas para fora) ---------- */
function perim(step = 1) {
  const P = [];
  const push = (x, z, nx, nz, side, t, s) => P.push({ x, z, nx, nz, side, t, s });
  let s = 0;
  const seg = (ax, az, bx, bz, nx, nz, side) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step));
    for (let i = 0; i < n; i++) { const t = i / n; push(ax + (bx - ax) * t, az + (bz - az) * t, nx, nz, side, t, s + L * t); }
    s += L;
  };
  seg(-R, Z0, R, Z0, 0, -1, 'flat');
  seg(R, Z0, R, ZC, 1, 0, 'R');
  const na = Math.max(10, Math.round(Math.PI * R / step));
  for (let i = 0; i < na; i++) { const a = i / na * Math.PI; push(R * Math.cos(a), ZC + R * Math.sin(a), Math.cos(a), Math.sin(a), 'arc', i / na, s + Math.PI * R * i / na); }
  s += Math.PI * R;
  seg(-R, ZC, -R, Z0, -1, 0, 'L');
  // cantos do lado reto: normal em esquadro (miter)
  P[0].nx = -1; P[0].nz = -1;
  const iR = P.findIndex(p => p.side === 'R'); P[iR].nx = 1; P[iR].nz = -1;
  P.total = s;
  return P;
}
const off = (p, d) => [p.x + p.nx * d, p.z + p.nz * d];

/* anel (faixa) em volta do contorno: dIn/dOut/y podem variar por ponto */
function ring(P, dIn, dOut, y0, h) {
  const f = (v, p, i) => typeof v === 'function' ? v(p, i) : v;
  const pos = [], N = P.length;
  const V = (i, d, y) => { const [x, z] = off(P[i], d); return [x, y, z]; };
  const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, pi = P[i], pj = P[j];
    const yi = f(y0, pi, i), yj = f(y0, pj, j);
    const ii = f(dIn, pi, i), ij = f(dIn, pj, j), oi = f(dOut, pi, i), oj = f(dOut, pj, j);
    const a0 = V(i, ii, yi), b0 = V(j, ij, yj), c0 = V(j, oj, yj), e0 = V(i, oi, yi);
    const a1 = V(i, ii, yi + h), b1 = V(j, ij, yj + h), c1 = V(j, oj, yj + h), e1 = V(i, oi, yi + h);
    quad(a1, e1, c1, b1); quad(a0, b0, c0, e0); quad(e0, c0, c1, e1); quad(b0, a0, a1, b1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/* volume extrudado com o contorno deslocado em d, de y0 até y0+h */
function slab(P, d, y0, h) {
  const sh = new THREE.Shape(P.map(p => { const [x, z] = off(p, d); return new THREE.Vector2(x, -z); }));
  const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2); g.translate(0, y0, 0);
  return g;
}

/* texturas desenhadas em canvas */
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export async function start(root, opts = {}) {
  const $ = s => root.querySelector(s);
  const canvas = $('#x3c'), stage = $('.x3stage');
  const mobile = matchMedia('(max-width:1020px)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.6 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcfd8e0, 220, 900);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 6000);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, minDistance: 28, maxDistance: 250, maxPolarAngle: 1.45, rotateSpeed: 0.6, zoomSpeed: 0.8, autoRotate: true, autoRotateSpeed: 0.55 });
  controls.enablePan = !mobile;

  /* ---------- céu e sol ---------- */
  const sky = new Sky(); sky.scale.setScalar(4500); scene.add(sky);
  const su = sky.material.uniforms;
  su.turbidity.value = 7; su.rayleigh.value = 2.2; su.mieCoefficient.value = 0.005; su.mieDirectionalG.value = 0.82;
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  const sm = mobile ? 1024 : 2048;
  sun.shadow.mapSize.set(sm, sm);
  Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 10, far: 600 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xdfe9f3, 0x4d4638, 0.9); scene.add(hemi);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); const envSky = new Sky(); envSky.scale.setScalar(1000); envScene.add(envSky);
  let envRT = null;

  /* ---------- materiais ---------- */
  const tile = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#8d9396'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? 255 : 0},${Math.random() < .5 ? 255 : 0},255,0.035)`; g.fillRect(Math.random() * w, Math.random() * h, 22, 10); }
    g.strokeStyle = 'rgba(40,44,48,.45)'; g.lineWidth = 2;
    for (let y = 0; y <= h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  });
  const M = {
    bronze: new THREE.MeshStandardMaterial({ color: 0xc8955f, metalness: 0.8, roughness: 0.28, side: THREE.DoubleSide, emissive: 0xffa55a, emissiveIntensity: 0 }),
    bronzeD: new THREE.MeshStandardMaterial({ color: 0x6b4a36, metalness: 0.55, roughness: 0.45, side: THREE.DoubleSide }),
    mull: new THREE.MeshStandardMaterial({ color: 0x8a6a50, metalness: 0.7, roughness: 0.35 }),
    tile: new THREE.MeshStandardMaterial({ map: tile, color: 0xd9dde0, roughness: 0.8 }),
    tileL: new THREE.MeshStandardMaterial({ map: tile, color: 0xf2ece6, roughness: 0.85 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1b1f22, roughness: 0.7 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x4f5356, roughness: 0.9 }),
    lobby: new THREE.MeshPhysicalMaterial({ color: 0x5f7480, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.55, emissive: 0xffd9a8, emissiveIntensity: 0 }),
    col: new THREE.MeshStandardMaterial({ color: 0xc9c2b8, roughness: 0.6 }),
    pav: new THREE.MeshStandardMaterial({ color: 0xcfc7ba, roughness: 0.95 }),
    walk: new THREE.MeshStandardMaterial({ color: 0xb9b2a6, roughness: 0.95 }),
    road: new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.92 }),
    ground: new THREE.MeshStandardMaterial({ color: 0xa59f93, roughness: 1 }),
    lawn: new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 1 }),
    paint: new THREE.MeshBasicMaterial({ color: 0xe8e6df }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x8a7458, roughness: 0.9 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0x3f6b2c, roughness: 0.8, side: THREE.DoubleSide }),
    bush: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }),
    car: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.3 }),
    carGlass: new THREE.MeshStandardMaterial({ color: 0x15191c, metalness: 0.8, roughness: 0.15 })
  };
  const glassBase = { color: 0x6d8796, metalness: 0.7, roughness: 0.03, envMapIntensity: 2.1, emissive: 0x000000, emissiveIntensity: 1 };

  const add = (geo, mat, cast = true, recv = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; scene.add(m); return m; };

  /* ---------- a torre ---------- */
  const P = perim(0.8), Pm = perim(1.55);
  const floors = [];
  const night = [];
  const rand = rng(5);
  for (let k = 1; k <= NF; k++) {
    const y = Y1 + (k - 1) * FH;
    const mat = new THREE.MeshPhysicalMaterial(glassBase);
    const g = add(slab(P, -0.1, y + 0.22, FH - 0.44), mat, false, true);
    g.userData.f = k; floors.push(g); night.push(0.55 + rand() * 0.45);
  }
  // montantes da fachada (caixilhos) em todos os andares
  {
    const geo = new THREE.BoxGeometry(0.06, FH - 0.44, 0.16);
    const im = new THREE.InstancedMesh(geo, M.mull, NF * Pm.length);
    const o = new THREE.Object3D(); let n = 0;
    for (let k = 0; k < NF; k++) for (const p of Pm) {
      if (p.side === 'flat') continue;
      const [x, z] = off(p, 0); o.position.set(x, Y1 + k * FH + FH / 2, z); o.rotation.set(0, Math.atan2(p.nx, p.nz), 0); o.updateMatrix(); im.setMatrixAt(n++, o.matrix);
    }
    im.count = n; im.castShadow = true; scene.add(im);
  }
  // faixas de bronze entre os andares: avançam na ponta arredondada e formam "bandejas" na fachada longa
  const bulge = (k) => (p) => {
    if (p.side === 'flat') return 0.3;
    if (p.side === 'arc') return 1.55;
    const t = p.side === 'R' ? p.t : 1 - p.t;               // 0 no lado reto, 1 junto da ponta
    const ramp = smooth((t - 0.8) / 0.2) * 1.25;
    const c = 0.38 + 0.022 * k, b = Math.exp(-(((t - c) / 0.1) ** 2)) * 0.95;
    return 0.3 + Math.max(ramp, b);
  };
  for (let k = 0; k <= NF; k++) {
    const y = Y1 + k * FH - 0.24;
    add(ring(P, -0.15, bulge(k), y, 0.48), M.bronze);
    if (k > 0 && k < NF) add(ring(P, 0.25, (p) => bulge(k)(p) - 0.05, y - 0.02, 0.04), M.bronzeD, false, false); // sombra fina sob a faixa
  }
  // empena cinza no lado reto e bloco lateral
  add(new THREE.BoxGeometry(2 * R + 0.8, TOP + 2.2 - Y1 + 0.3, 1.8), M.tile).position.set(0, (TOP + 2.2 + Y1 - 0.3) / 2, Z0 - 0.5);
  add(new THREE.BoxGeometry(6.2, TOP - 4 - Y1, 10), M.tileL).position.set(-R - 2.6, (TOP - 4 + Y1) / 2, Z0 + 6);
  // cobertura: laje, platibanda marrom e casas de máquinas
  add(slab(P, -0.1, TOP + 0.2, 0.3), M.roof);
  add(ring(P, -0.1, 0.35, TOP + 0.25, 1.4), M.bronzeD);
  for (const [x, z, w, d, h] of [[-4, -12, 9, 7, 3.2], [5, -4, 6, 5, 2.4], [-2, 6, 5, 4, 2]]) add(new THREE.BoxGeometry(w, h, d), M.roof).position.set(x, TOP + 0.5 + h / 2, z);

  /* ---------- embasamento: térreo de vidro, garagens e fitas onduladas ---------- */
  const Pp = perim(1.2);
  add(slab(Pp, 1.0, 0, 4.2), M.lobby, false, true);
  add(slab(Pp, 1.3, 4.2, 5.4), M.dark);
  add(ring(Pp, 0, 3.1, 4.05, 0.35), M.col);
  add(slab(Pp, 3.2, Y1 - 0.4, 0.45), M.pav);                       // terraço sobre o embasamento
  add(ring(Pp, 3.0, 3.35, Y1, 1.0), M.col);                          // guarda-corpo
  const wave = (a, ph, base) => (p) => base + a * Math.sin(2 * Math.PI * p.s / 34 + ph);
  add(ring(Pp, 1.7, 3.25, wave(1.0, 0, 4.95), 0.85), M.bronze);
  add(ring(Pp, 1.7, 3.25, wave(0.75, 2.3, 7.35), 0.8), M.bronze);
  {
    const Pc = perim(7.5), geo = new THREE.CylinderGeometry(0.32, 0.32, 4.1, 12);
    const im = new THREE.InstancedMesh(geo, M.col, Pc.length); const o = new THREE.Object3D();
    Pc.forEach((p, i) => { const [x, z] = off(p, 2.6); o.position.set(x, 2.05, z); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.castShadow = true; scene.add(im);
  }
  // floreiras no terraço
  add(ring(Pp, 2.2, 3.0, Y1 + 0.05, 0.6), M.lawn, false, true);

  /* ---------- níveis do embasamento e subsolos (destaque ao passar/selecionar) ---------- */
  const LV = {
    G2: { y0: 6.9, y1: 9.55, d: 3.45, nome: 'Garagem 2', txt: '2º nível de estacionamento, logo abaixo das salas.' },
    G1: { y0: 4.25, y1: 6.9, d: 3.45, nome: 'Garagem 1', txt: '1º nível de estacionamento, com acesso ao hall dos elevadores.' },
    T: { y0: 0.05, y1: 4.15, d: 3.45, nome: 'Térreo', txt: 'Hall de acesso, 8 lojas, embarque e desembarque e paisagismo.' },
    S1: { y0: -3.3, y1: -0.25, d: 7, nome: 'Subsolo 1', txt: '1º subsolo de estacionamento.' },
    S2: { y0: -6.6, y1: -3.55, d: 7, nome: 'Subsolo 2', txt: '2º subsolo de estacionamento, com casa de máquinas e reservatório.' }
  };
  const levels = Object.entries(LV).map(([k, v]) => {
    const geo = slab(Pp, v.d, v.y0, v.y1 - v.y0);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffb066, transparent: true, opacity: 0, depthWrite: false }));
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: 0xffd9a8, transparent: true, opacity: 0, depthTest: false }));
    m.add(edge); m.userData.edge = edge;
    m.userData.f = k; m.renderOrder = 3; edge.renderOrder = 4; scene.add(m); return m;
  });

  /* ---------- entorno: piso, ruas, calçadas, gramados ---------- */
  const ground = add(new THREE.CircleGeometry(1600, 64).rotateX(-Math.PI / 2), M.ground, false, true); ground.position.y = -0.05;
  add(slab(perim(2), 14, -0.04, 0.06), M.pav, false, true);
  add(ring(perim(1.5), 4.5, 11.5, 0.0, 0.18), M.lawn, false, true);
  const roads = [
    { x: 46, z: 0, w: 15, l: 1400, rot: 0 }, { x: -48, z: 0, w: 11, l: 1400, rot: 0 },
    { x: 0, z: 58, w: 15, l: 1400, rot: 1 }, { x: 0, z: -66, w: 11, l: 1400, rot: 1 }
  ];
  for (const r of roads) {
    const geo = r.rot ? new THREE.PlaneGeometry(r.l, r.w) : new THREE.PlaneGeometry(r.w, r.l);
    add(geo.rotateX(-Math.PI / 2), M.road, false, true).position.set(r.x, 0.03, r.z);
    for (const sgn of [-1, 1]) {
      const sw = r.rot ? new THREE.BoxGeometry(r.l, 0.2, 2.4) : new THREE.BoxGeometry(2.4, 0.2, r.l);
      add(sw, M.walk, false, true).position.set(r.x + (r.rot ? 0 : sgn * (r.w / 2 + 1.2)), 0.08, r.z + (r.rot ? sgn * (r.w / 2 + 1.2) : 0));
    }
  }
  { // faixas tracejadas
    const geo = new THREE.PlaneGeometry(0.2, 3).rotateX(-Math.PI / 2);
    const im = new THREE.InstancedMesh(geo, M.paint, 2000); const o = new THREE.Object3D(); let n = 0;
    for (const r of roads) for (let t = -680; t < 680; t += 9) {
      if (r.rot) { o.position.set(t, 0.05, r.z); o.rotation.set(0, Math.PI / 2, 0); } else { o.position.set(r.x, 0.05, t); o.rotation.set(0, 0, 0); }
      o.updateMatrix(); im.setMatrixAt(n++, o.matrix);
    }
    im.count = n; scene.add(im);
  }
  // bússola no piso
  {
    const tex = canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(232,207,173,.9)'; g.beginPath(); g.moveTo(128, 18); g.lineTo(150, 120); g.lineTo(128, 104); g.lineTo(106, 120); g.closePath(); g.fill(); g.font = '600 70px sans-serif'; g.textAlign = 'center'; g.fillText('N', 128, 200); }, false);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.position.set(32, 0.12, -40); scene.add(m); var compass = m;
  }

  /* ---------- vegetação: palmeiras e arbustos floridos ---------- */
  const R2 = rng(11);
  const palms = [], bushes = [];
  for (const p of perim(9)) { const [x, z] = off(p, 12.5 + R2() * 2.5); palms.push([x, z, 8 + R2() * 4]); }
  for (let i = -6; i <= 6; i++) palms.push([35.5, i * 11 + 3, 9 + R2() * 3]);
  for (const p of perim(2.2)) { const [x, z] = off(p, 6.5 + R2() * 4.5); bushes.push([x, z, 0.6 + R2() * 0.8, R2() < 0.3]); }
  {
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.3, 1, 7).translate(0, 0.5, 0), M.trunk, palms.length);
    const lg = new THREE.ConeGeometry(0.55, 5, 4, 1).translate(0, 2.5, 0).scale(1, 1, 0.25);
    const leaves = new THREE.InstancedMesh(lg, M.leaf, palms.length * 9);
    const o = new THREE.Object3D(); let n = 0;
    palms.forEach(([x, z, h], i) => {
      o.position.set(x, 0, z); o.rotation.set((R2() - .5) * .12, 0, (R2() - .5) * .12); o.scale.set(1, h, 1); o.updateMatrix(); trunk.setMatrixAt(i, o.matrix);
      for (let j = 0; j < 9; j++) { o.position.set(x, h - 0.2, z); o.scale.set(1, 1, 1); o.rotation.set(0, j / 9 * Math.PI * 2 + R2(), 1.05 + R2() * .35, 'YXZ'); o.rotation.order = 'YXZ'; o.updateMatrix(); leaves.setMatrixAt(n++, o.matrix); }
    });
    trunk.castShadow = leaves.castShadow = true; scene.add(trunk, leaves);
    const bg = new THREE.IcosahedronGeometry(1, 1);
    const bim = new THREE.InstancedMesh(bg, M.bush, bushes.length);
    const cG = new THREE.Color(0x46703a), cP = new THREE.Color(0xc77fa8), cD = new THREE.Color(0x355a2c);
    bushes.forEach(([x, z, s, pink], i) => { o.position.set(x, s * .55, z); o.rotation.set(0, R2() * 6, 0); o.scale.set(s * 1.3, s, s * 1.3); o.updateMatrix(); bim.setMatrixAt(i, o.matrix); bim.setColorAt(i, pink ? cP : (R2() < .5 ? cG : cD)); });
    bim.castShadow = true; scene.add(bim);
  }

  /* ---------- carros ---------- */
  {
    const spots = [];
    for (let i = 0; i < 9; i++) spots.push([24 + (i % 3) * 0.2, -14 + i * 4.2, Math.PI / 2]);           // vagas externas
    const R3 = rng(3);
    for (let i = 0; i < 16; i++) spots.push([46 + (R3() < .5 ? -3.6 : 3.6), -300 + R3() * 600, 0]);
    for (let i = 0; i < 12; i++) spots.push([-300 + R3() * 600, 58 + (R3() < .5 ? -3.6 : 3.6), Math.PI / 2]);
    const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1.85, 0.75, 4.4).translate(0, 0.62, 0), M.car, spots.length);
    const cab = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.6, 2.2).translate(0, 1.28, -0.2), M.carGlass, spots.length);
    const cols = [0xf2f2f0, 0x1c1d20, 0x9aa1a6, 0x8a1f24, 0x3b4b5e, 0xe9e5dc];
    const o = new THREE.Object3D();
    spots.forEach(([x, z, r], i) => { o.position.set(x, 0, z); o.rotation.set(0, r, 0); o.updateMatrix(); body.setMatrixAt(i, o.matrix); cab.setMatrixAt(i, o.matrix); body.setColorAt(i, new THREE.Color(cols[Math.floor(R3() * cols.length)])); });
    body.castShadow = true; scene.add(body, cab);
  }

  /* ---------- bairro ilustrativo ---------- */
  const facade = (lit) => canvasTex(256, 256, (g, w, h) => {
    const r = rng(lit ? 99 : 7);
    g.fillStyle = lit ? '#000' : '#efeae2'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      if (lit) g.fillStyle = r() < 0.3 ? `rgba(255,${190 + r() * 40 | 0},${120 + r() * 50 | 0},1)` : '#000';
      else g.fillStyle = r() < .5 ? '#b9c2c6' : '#a9b3b8';
      g.fillRect(x * 64 + 8, y * 64 + 18, 48, 30);
    }
  });
  const fTex = facade(false), fLit = facade(true);
  const bMats = [0xf0ebe3, 0xdcd6cc, 0xc9d0d4, 0xe8dccb].map(c => new THREE.MeshStandardMaterial({ color: c, map: fTex, emissiveMap: fLit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85 }));
  const roofM = new THREE.MeshStandardMaterial({ color: 0x9c9890, roughness: 0.95 });
  {
    const r = rng(21), step = 34, lim = mobile ? 230 : 330;
    for (let gx = -lim; gx <= lim; gx += step) for (let gz = -lim; gz <= lim; gz += step) {
      const x = gx + (r() - .5) * 8, z = gz + (r() - .5) * 8;
      if (Math.hypot(x, z * 0.8) < 135) continue;
      if (roads.some(q => q.rot ? Math.abs(z - q.z) < q.w / 2 + 16 : Math.abs(x - q.x) < q.w / 2 + 16)) continue;
      if (r() < 0.18) continue;
      const tall = r() < 0.2, w = 12 + r() * 12, d = 12 + r() * 14, h = tall ? 28 + r() * 30 : 6 + r() * 16;
      const geo = new THREE.BoxGeometry(w, h, d);
      const uv = geo.attributes.uv, U = 12;
      for (let i = 0; i < uv.count; i++) { const face = Math.floor(i / 4); const sx = face < 2 ? d : w, sy = face === 2 || face === 3 ? d : h; uv.setXY(i, uv.getX(i) * sx / U, uv.getY(i) * sy / U); }
      const m = bMats[Math.floor(r() * bMats.length)];
      const mesh = add(geo, [m, m, roofM, roofM, m, m]); mesh.position.set(x, h / 2, z);
    }
  }

  /* ---------- sol real de Maceió (latitude −9,65°) ---------- */
  let season = 'verao', hour = 17.75;
  const giro = (opts.giro ?? 290) * D2R;                    // mesmo giro usado no mapa 3D
  const north = new THREE.Vector2(Math.sin(-giro), -Math.cos(-giro));
  const east = new THREE.Vector2(-north.y, north.x);
  compass.rotation.y = Math.atan2(-north.x, -north.y) * 1;
  const C = { night: new THREE.Color(0x0b1622), dusk: new THREE.Color(0xf0a36b), day: new THREE.Color(0xfff6ea) };
  let envTimer = 0;
  function updateSun() {
    const lat = -9.65 * D2R, dec = (season === 'verao' ? -23.44 : 23.44) * D2R, H = (hour - 12) * 15 * D2R;
    const sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H);
    const alt = Math.asin(sinAlt);
    let cosAz = (Math.sin(dec) - sinAlt * Math.sin(lat)) / (Math.cos(alt) * Math.cos(lat));
    let az = Math.acos(clamp(cosAz, -1, 1)); if (H > 0) az = 2 * Math.PI - az;
    const hx = north.x * Math.cos(az) + east.x * Math.sin(az), hz = north.y * Math.cos(az) + east.y * Math.sin(az);
    const dir = new THREE.Vector3(hx * Math.cos(alt), Math.sin(alt), hz * Math.cos(alt)).normalize();
    const day = smooth((alt / D2R + 4) / 14);              // 0 noite · 1 dia
    const low = 1 - smooth((alt / D2R - 2) / 22);          // luz dourada perto do horizonte
    su.sunPosition.value.copy(dir); envSky.material.uniforms.sunPosition.value.copy(dir);
    Object.assign(envSky.material.uniforms, {}); ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG'].forEach(k => envSky.material.uniforms[k].value = su[k].value);
    sun.position.copy(dir).multiplyScalar(300); sun.target.position.set(0, 10, 0);
    sun.intensity = (2.6 + 1.6 * low) * day;
    sun.color.copy(C.day).lerp(C.dusk, low * 0.85);
    hemi.intensity = 0.25 + 0.75 * day;
    hemi.color.set(0x2a3b55).lerp(new THREE.Color(0xdfe9f3), day);
    renderer.toneMappingExposure = lerp(0.95, 0.5, day);
    sky.visible = day > 0.02;
    scene.background = day > 0.02 ? null : C.night;
    scene.fog.color.set(0x0d1824).lerp(new THREE.Color(low > .5 ? 0xd9b9a0 : 0xcfd8e0), day);
    const n = 1 - day;                                      // luzes acesas
    M.bronze.emissiveIntensity = 0.32 * n;
    M.lobby.emissiveIntensity = 0.9 * n;
    bMats.forEach(m => m.emissiveIntensity = 0.85 * n);
    nightK = n; paintFloors();
    clearTimeout(envTimer);
    envTimer = setTimeout(() => { if (envRT) envRT.dispose(); envRT = pmrem.fromScene(envScene, 0.04); scene.environment = envRT.texture; scene.environmentIntensity = 0.25 + 0.75 * day; }, 120);
    // rótulo
    const hh = Math.floor(hour), mm = Math.round((hour - hh) * 60);
    $('#x3h').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    $('#x3hl').textContent = alt < -4 * D2R ? 'Noite · fachada iluminada' : alt < 8 * D2R ? (hour < 12 ? 'Nascer do sol' : 'Pôr do sol') : hour < 11 ? 'Sol da manhã' : hour < 14 ? 'Sol do meio-dia' : 'Sol da tarde';
    need = true;
  }

  /* ---------- andares: destaque, seleção e tooltip ---------- */
  let hov = 0, sel = 0, nightK = 0, need = true;
  const cHov = new THREE.Color(0xc49a72), cSel = new THREE.Color(0xe8b27f), cWarm = new THREE.Color(0xffc483);
  function paintFloors() {
    floors.forEach((m, i) => {
      const f = i + 1, mt = m.material;
      if (f === sel) { mt.emissive.copy(cSel); mt.emissiveIntensity = 0.95; }
      else if (f === hov) { mt.emissive.copy(cHov); mt.emissiveIntensity = 0.6; }
      else { mt.emissive.copy(cWarm); mt.emissiveIntensity = 0.55 * nightK * night[i]; }
    });
      levels.forEach(m => { const k = m.userData.f; m.material.opacity = k === sel ? 0.62 : k === hov ? 0.38 : 0; m.userData.edge.material.opacity = k === sel ? 1 : k === hov ? 0.7 : 0; });
    const under = typeof sel === 'string' && sel[0] === 'S';
    [M.ground, M.pav, M.lawn, M.road, M.walk].forEach(m => { if (m.transparent !== under) { m.transparent = under; m.needsUpdate = true; } m.opacity = under ? 0.22 : 1; m.depthWrite = !under; });
    root.querySelectorAll('#x3floors button').forEach(b => { const v = isNaN(+b.dataset.f) ? b.dataset.f : +b.dataset.f; b.classList.toggle('on', v === sel); b.classList.toggle('hl', v === hov); });
    need = true;
  }
  const rail = $('#x3floors');
  rail.innerHTML = Array.from({ length: NF }, (_, i) => NF - i).map(f => `<button type="button" data-f="${f}">${f}º</button>`).join('')
    + ['G2', 'G1', 'T', 'S1', 'S2'].map((k, i) => `<button type="button" data-f="${k}" class="lv${i === 0 ? ' sep' : ''}" title="${LV[k].nome}">${k}</button>`).join('');
  rail.querySelectorAll('button').forEach(b => { const f = isNaN(+b.dataset.f) ? b.dataset.f : +b.dataset.f; b.onmouseenter = () => { hov = f; paintFloors(); }; b.onmouseleave = () => { hov = 0; paintFloors(); }; b.onclick = () => select(f); });
  const card = $('#x3card');
  function select(f) {
    sel = f; paintFloors();
    card.classList.add('on');
    if (typeof f === 'string') {
      const v = LV[f];
      $('#x3ck').textContent = 'Pavimento selecionado'; $('#x3cf').textContent = v.nome; $('#x3cs').textContent = v.txt; $('#x3plan').textContent = 'Ver planta do pavimento';
      if (f[0] === 'S') flyTo(new THREE.Vector3(66, 22, 78), new THREE.Vector3(0, -3, 0), 1100);
      else flyTo(null, new THREE.Vector3(controls.target.x, 8, controls.target.z), 900);
    } else {
      $('#x3ck').textContent = 'Andar selecionado'; $('#x3cf').textContent = `${f}º andar`; $('#x3cs').textContent = '20 salas de 41 a 61 m² · junções até 144 m²'; $('#x3plan').textContent = 'Ver planta do andar';
      const yF = Y1 + (f - 0.5) * FH;
      flyTo(null, new THREE.Vector3(controls.target.x, clamp(yF, 12, 40), controls.target.z), 900);
    }
    opts.onFloor && opts.onFloor(f);
  }
  $('#x3plan').onclick = () => { if (!sel) return; if (typeof sel === 'string') opts.openPlan && opts.openPlan(sel); else opts.openFloor && opts.openFloor(sel); };
  $('#x3close').onclick = () => { sel = 0; card.classList.remove('on'); paintFloors(); };

  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), tip = $('#x3tip');
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const h = ray.intersectObjects([...floors, ...levels.filter(m => m.userData.f[0] !== 'S')], false)[0];
    return h ? h.object.userData.f : 0;
  }
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; stopSpin(); });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const f = pick(e); if (f !== hov) { hov = f; paintFloors(); }
    canvas.style.cursor = f ? 'pointer' : 'grab';
    const r = stage.getBoundingClientRect();
    if (f) { tip.style.left = (e.clientX - r.left) + 'px'; tip.style.top = (e.clientY - r.top) + 'px'; tip.innerHTML = typeof f === 'string' ? `<b>${LV[f].nome}</b> · clique para ver a planta` : `<b>${f}º andar</b> · 20 salas · clique para selecionar`; tip.classList.add('on'); }
    else tip.classList.remove('on');
  });
  canvas.addEventListener('pointerleave', () => { hov = 0; paintFloors(); tip.classList.remove('on'); });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const f = pick(e); if (f) select(f);
  });

  /* ---------- vistas prontas ---------- */
  const V = {
    esquina: [[74, 30, 88], [0, 22, 4]],
    fachada: [[104, 22, 10], [0, 24, 0]],
    aerea: [[150, 190, 150], [0, 8, 0]],
    rua: [[44, 1.7, 52], [0, 26, 0]]
  };
  let fly = null;
  function flyTo(pos, tgt, dur = 1400) {
    fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos ? pos.clone() : camera.position.clone(), t1: tgt.clone(), s: performance.now(), d: dur };
    need = true;
  }
  function view(k) {
    root.querySelectorAll('#x3views button[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === k));
    const [p, t] = V[k]; flyTo(new THREE.Vector3(...p), new THREE.Vector3(...t));
    stopSpin();
  }
  root.querySelectorAll('#x3views button[data-v]').forEach(b => b.onclick = () => view(b.dataset.v));
  const spinBtn = $('#x3spin');
  function stopSpin() { controls.autoRotate = false; spinBtn.classList.remove('on'); }
  spinBtn.onclick = () => { controls.autoRotate = !controls.autoRotate; spinBtn.classList.toggle('on', controls.autoRotate); need = true; };
  spinBtn.classList.add('on');

  /* ---------- horário e estação ---------- */
  const hr = $('#x3hr');
  hr.oninput = () => { hour = +hr.value; hr.style.setProperty('--p', ((hour - hr.min) / (hr.max - hr.min) * 100) + '%'); updateSun(); };
  root.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { season = b.dataset.s; root.querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', x === b)); updateSun(); });
  hr.value = hour; hr.style.setProperty('--p', ((hour - hr.min) / (hr.max - hr.min) * 100) + '%');

  /* ---------- tamanho, laço de desenho e pausa fora da tela ---------- */
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    camera.fov = w / h < 1 ? 50 : 38; camera.updateProjectionMatrix(); need = true;
  }
  new ResizeObserver(size).observe(canvas);
  let visible = true;
  new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: 0.01 }).observe(canvas);
  controls.addEventListener('change', () => { need = true; });
  const [p0, t0] = V.esquina;
  camera.position.set(p0[0] * 1.5, p0[1] * 2.2, p0[2] * 1.5); controls.target.set(...t0);
  size(); updateSun();
  flyTo(new THREE.Vector3(...p0), new THREE.Vector3(...t0), 2200);
  renderer.setAnimationLoop(() => {
    if (!visible || document.hidden) return;
    if (fly) {
      const t = clamp((performance.now() - fly.s) / fly.d, 0, 1), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      camera.position.lerpVectors(fly.p0, fly.p1, e); controls.target.lerpVectors(fly.t0, fly.t1, e);
      if (t >= 1) fly = null; need = true;
    }
    const moved = controls.update();
    if (need || moved || controls.autoRotate) { renderer.render(scene, camera); need = false; }
  });
  return { select, view };
}
