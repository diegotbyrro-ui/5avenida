// Gera o prédio do 5ª Avenida (modelo próprio, feito do zero) como .glb para o mapa 3D do Google.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const R = 13.8, Z0 = -26.2, ZC = 12.0, NF = 11, Y1 = 9.6, FH = 3.4, TOP = Y1 + NF * FH;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
function perim(step = 1) {
  const P = []; const push = (x, z, nx, nz, side, t, s) => P.push({ x, z, nx, nz, side, t, s }); let s = 0;
  const seg = (ax, az, bx, bz, nx, nz, side) => { const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step));
    for (let i = 0; i < n; i++) { const t = i / n; push(ax + (bx - ax) * t, az + (bz - az) * t, nx, nz, side, t, s + L * t); } s += L; };
  seg(-R, Z0, R, Z0, 0, -1, 'flat'); seg(R, Z0, R, ZC, 1, 0, 'R');
  const na = Math.max(10, Math.round(Math.PI * R / step));
  for (let i = 0; i < na; i++) { const a = i / na * Math.PI; push(R * Math.cos(a), ZC + R * Math.sin(a), Math.cos(a), Math.sin(a), 'arc', i / na, s + Math.PI * R * i / na); }
  s += Math.PI * R; seg(-R, ZC, -R, Z0, -1, 0, 'L');
  P[0].nx = -1; P[0].nz = -1; const iR = P.findIndex(p => p.side === 'R'); P[iR].nx = 1; P[iR].nz = -1; P.total = s; return P;
}
const off = (p, d) => [p.x + p.nx * d, p.z + p.nz * d];
function ring(P, dIn, dOut, y0, h) {
  const f = (v, p, i) => typeof v === 'function' ? v(p, i) : v; const pos = [], N = P.length;
  const V = (i, d, y) => { const [x, z] = off(P[i], d); return [x, y, z]; };
  const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < N; i++) { const j = (i + 1) % N, pi = P[i], pj = P[j];
    const yi = f(y0, pi, i), yj = f(y0, pj, j), ii = f(dIn, pi, i), ij = f(dIn, pj, j), oi = f(dOut, pi, i), oj = f(dOut, pj, j);
    const a0 = V(i, ii, yi), b0 = V(j, ij, yj), c0 = V(j, oj, yj), e0 = V(i, oi, yi), a1 = V(i, ii, yi + h), b1 = V(j, ij, yj + h), c1 = V(j, oj, yj + h), e1 = V(i, oi, yi + h);
    quad(a1, e1, c1, b1); quad(a0, b0, c0, e0); quad(e0, c0, c1, e1); quad(b0, a0, a1, b1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
function slab(P, d, y0, h) {
  const sh = new THREE.Shape(P.map(p => { const [x, z] = off(p, d); return new THREE.Vector2(x, -z); }));
  const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 1 }); g.rotateX(-Math.PI / 2); g.translate(0, y0, 0); return g;
}
const clean = (g, uv) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && !(uv && k === 'uv')) g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals(); return g; };

function wallUV(P, d, y0, h, U) {
  const pos = [], uv = [], N = P.length; let s = 0;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, [xi, zi] = off(P[i], d), [xj, zj] = off(P[j], d), L = Math.hypot(xj - xi, zj - zi);
    if (P[i].side === 'flat') { s += L; continue; }                      // lado reto fica atrás da empena
    const u0 = s / U, u1 = (s + L) / U; s += L;
    pos.push(xi, y0, zi, xj, y0 + h, zj, xj, y0, zj, xi, y0, zi, xi, y0 + h, zi, xj, y0 + h, zj);
    uv.push(u0, 0, u1, 1, u1, 0, u0, 0, u0, 1, u1, 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
// textura do vidro: 8 painéis de 1,55 m (12,4 m) por um andar — reflexo do céu, caixilhos e luz interna
const PAINEL = 1.55, NP = 8;
function vidroTex(seed) {
  const W = 1024, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  let r = seed >>> 0; const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pw = W / NP;
  for (let i = 0; i < NP; i++) {
    const x = i * pw, t = rnd() * 0.16 - 0.08;
    const gr = g.createLinearGradient(0, 0, 0, H);
    const tone = (a, b, c2) => `rgb(${Math.round(a * (1 + t))},${Math.round(b * (1 + t))},${Math.round(c2 * (1 + t * .6))})`;
    gr.addColorStop(0, tone(176, 200, 214)); gr.addColorStop(0.45, tone(118, 145, 162)); gr.addColorStop(1, tone(70, 92, 108));
    g.fillStyle = gr; g.fillRect(x, 0, pw, H);
    if (rnd() < 0.55) { g.fillStyle = `rgba(255,222,170,${0.10 + rnd() * 0.14})`; g.fillRect(x + pw * 0.08, H * 0.38, pw * 0.84, H * 0.5); }   // luz e forro interno
    g.fillStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); const o = rnd() * pw; g.moveTo(x + o, 0); g.lineTo(x + o + pw * 0.35, 0); g.lineTo(x + o - pw * 0.25, H); g.lineTo(x + o - pw * 0.55, H); g.closePath(); g.fill(); // brilho diagonal
  }
  g.fillStyle = '#6e5442'; for (let i = 0; i <= NP; i++) g.fillRect(i * pw - 4, 0, 8, H);   // montantes
  g.fillRect(0, H * 0.16 - 3, W, 6);                                                      // travessa
  g.fillStyle = 'rgba(20,24,28,.55)'; g.fillRect(0, H - 10, W, 10); g.fillRect(0, 0, W, 6); // sombra junto às faixas
  const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; tx.userData.mimeType = 'image/jpeg';
  return tx;
}

export function buildPredio(look = {}) {
  const mats = {
    vidro: new THREE.MeshStandardMaterial({ name: 'vidro', map: vidroTex(7), color: 0xffffff, metalness: 0, roughness: 0.2 }),
    bronze: new THREE.MeshStandardMaterial({ name: 'bronze', color: look.bronze ?? 0xd8ab7f, metalness: look.bm ?? 0, roughness: look.br ?? 0.45, side: THREE.DoubleSide }),
    bronzeD: new THREE.MeshStandardMaterial({ name: 'bronze_escuro', color: 0x9a6c4c, metalness: 0, roughness: 0.6, side: THREE.DoubleSide }),
    caixilho: new THREE.MeshStandardMaterial({ name: 'caixilho', color: 0xa98466, metalness: 0, roughness: 0.5 }),
    empena: new THREE.MeshStandardMaterial({ name: 'empena', color: 0xc4c8ca, roughness: 0.85 }),
    empenaL: new THREE.MeshStandardMaterial({ name: 'empena_clara', color: 0xe6e0d9, roughness: 0.85 }),
    escuro: new THREE.MeshStandardMaterial({ name: 'garagem', color: 0x4a5257, roughness: 0.75 }),
    cobertura: new THREE.MeshStandardMaterial({ name: 'cobertura', color: 0xa3a7a9, roughness: 0.9 }),
    lobby: new THREE.MeshStandardMaterial({ name: 'terreo_vidro', color: look.lobby ?? 0x7f98a5, metalness: 0, roughness: 0.25 }),
    pilar: new THREE.MeshStandardMaterial({ name: 'pilar', color: 0xd2ccc3, roughness: 0.6 }),
    piso: new THREE.MeshStandardMaterial({ name: 'terraco', color: 0xcfc7ba, roughness: 0.95 }),
    verde: new THREE.MeshStandardMaterial({ name: 'jardim', color: 0x4f7a3a, roughness: 1 }),
    calcada: new THREE.MeshStandardMaterial({ name: 'calcada', color: 0xc9c2b6, roughness: 0.95 })
  };
  const parts = Object.fromEntries(Object.keys(mats).map(k => [k, []]));
  const add = (k, g, x = 0, y = 0, z = 0) => { g = clean(g, k === 'vidro'); if (x || y || z) g.translate(x, y, z); parts[k].push(g); };

  // torre
  const P = perim(1.1), Pm = perim(1.55);
  for (let k = 1; k <= NF; k++) { add('vidro', wallUV(P, -0.1, Y1 + (k - 1) * FH + 0.2, FH - 0.4, PAINEL * NP));
    add('escuro', slab(P, -0.3, Y1 + (k - 1) * FH + 0.2, FH - 0.4)); }                      // miolo escuro atrás do vidro
  const bulge = k => p => { if (p.side === 'flat') return 0.3; if (p.side === 'arc') return 1.55;
    const t = p.side === 'R' ? p.t : 1 - p.t, ramp = smooth((t - 0.8) / 0.2) * 1.25, c = 0.38 + 0.022 * k, b = Math.exp(-(((t - c) / 0.1) ** 2)) * 0.95; return 0.3 + Math.max(ramp, b); };
  for (let k = 0; k <= NF; k++) { const y = Y1 + k * FH - 0.24; add('bronze', ring(P, -0.15, bulge(k), y, 0.48));
    if (k > 0 && k < NF) add('bronzeD', ring(P, 0.25, p => bulge(k)(p) - 0.05, y - 0.02, 0.04)); }
  add('empena', new THREE.BoxGeometry(2 * R + 0.8, TOP + 2.2 - Y1 + 0.3, 1.8), 0, (TOP + 2.2 + Y1 - 0.3) / 2, Z0 - 0.5);
  add('empenaL', new THREE.BoxGeometry(6.2, TOP - 4 - Y1, 10), -R - 2.6, (TOP - 4 + Y1) / 2, Z0 + 6);
  add('cobertura', slab(P, -0.1, TOP + 0.2, 0.3)); add('bronzeD', ring(P, -0.1, 0.35, TOP + 0.25, 1.4));
  for (const [x, z, w, d, h] of [[-4, -12, 9, 7, 3.2], [5, -4, 6, 5, 2.4], [-2, 6, 5, 4, 2]]) add('cobertura', new THREE.BoxGeometry(w, h, d), x, TOP + 0.5 + h / 2, z);
  // embasamento
  const Pp = perim(1.2);
  add('lobby', slab(Pp, 1.0, 0, 4.2)); add('escuro', slab(Pp, 1.3, 4.2, 5.4)); add('pilar', ring(Pp, 0, 3.1, 4.05, 0.35));
  add('piso', slab(Pp, 3.2, Y1 - 0.4, 0.45)); add('pilar', ring(Pp, 3.0, 3.35, Y1, 1.0));
  const wave = (a, ph, base) => p => base + a * Math.sin(2 * Math.PI * p.s / 34 + ph);
  add('bronze', ring(Pp, 1.7, 3.25, wave(1.0, 0, 4.95), 0.85)); add('bronze', ring(Pp, 1.7, 3.25, wave(0.75, 2.3, 7.35), 0.8));
  for (const p of perim(7.5)) { const [x, z] = off(p, 2.6); add('pilar', new THREE.CylinderGeometry(0.32, 0.32, 4.1, 10), x, 2.05, z); }
  add('verde', ring(Pp, 2.2, 3.0, Y1 + 0.05, 0.6));
  add('calcada', slab(perim(1.5), 7.5, 0, 0.12));

  const grp = new THREE.Group(); grp.name = '5a_avenida';
  for (const [k, list] of Object.entries(parts)) if (list.length) { const m = new THREE.Mesh(mergeVertices(mergeGeometries(list), 1e-3), mats[k]); m.name = k; grp.add(m); }
  return grp;
}

export async function exportGLB(look) {
  const g = buildPredio(look);
  const buf = await new GLTFExporter().parseAsync(g, { binary: true });
  let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}

// vista de cima dos dois modelos (antigo em vermelho, novo em azul) para conferir o encaixe
export async function compare(oldUrl) {
  const W = 900, H = 900, r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); document.body.append(r.domElement);
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0xffffff);
  const cam = new THREE.OrthographicCamera(-45, 45, 45, -45, 0.1, 500); cam.position.set(0, 200, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
  const old = (await new GLTFLoader().loadAsync(oldUrl)).scene;
  old.traverse(o => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.45, depthWrite: false }); });
  const nu = buildPredio(); nu.traverse(o => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ color: 0x2050ff, transparent: true, opacity: 0.35, depthWrite: false }); });
  sc.add(old, nu);
  const grid = new THREE.GridHelper(90, 9, 0x000000, 0x999999); grid.position.y = -1; sc.add(grid);
  r.render(sc, cam);
  const top = r.domElement.toDataURL('image/png');
  // lateral (olhando de +x)
  const cam2 = new THREE.OrthographicCamera(-45, 45, 60, -30, 0.1, 500); cam2.position.set(200, 15, 0); cam2.lookAt(0, 15, 0);
  r.render(sc, cam2);
  return [top, r.domElement.toDataURL('image/png')];
}
