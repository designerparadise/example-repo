import * as THREE from 'three';
import { COMMON, SHADOW_FRAG } from './glsl.js';
export const WL = 50, TW = 60, TD = 25, TH = 55;
export const U = {
  uTime: { value: 0 }, uFlow: { value: 1 }, uCamPos: { value: new THREE.Vector3(0, 30, 160) }, uMirror: { value: new THREE.Matrix4() },
  uLampCol: { value: new THREE.Vector3(1, 1, 1) }, uAmbCol: { value: new THREE.Vector3(.05, .1, .1) },
  uRoomCol: { value: new THREE.Vector3(.3, .3, .3) }, uCausI: { value: 1 }, uGlow: { value: 1 }, uLampOn: { value: 1 },
  tCaus: { value: null }, tShadow: { value: null }, tSim: { value: null },
};
export const reg = [];      // shadow casters + side flip list
export const allMats = [];
export function mkMat(vert, frag, extra = {}, o = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, extra),
    vertexShader: '#define VERT\n' + COMMON + vert, fragmentShader: '#define FRAG\n' + COMMON + frag,
    side: o.side ?? THREE.FrontSide, transparent: !!o.transparent, depthWrite: o.depthWrite ?? true, depthTest: o.depthTest ?? true,
    blending: o.blending ?? THREE.NormalBlending,
  });
  m.userData.baseSide = m.side;
  allMats.push(m);
  return m;
}
// object: mesh; layer: 1 underwater opaque (+2 when shadow caster)
export function addUnder(scene, mesh, mat, { shadow = true, shadowVert = null } = {}) {
  mesh.frustumCulled = false; mesh.layers.set(1);
  if (shadow) {
    mesh.layers.enable(2);
    const sm = new THREE.ShaderMaterial({ uniforms: mat.uniforms, vertexShader: mat.vertexShader, fragmentShader: '#define FRAG\n' + COMMON + SHADOW_FRAG, side: THREE.DoubleSide });
    reg.push({ mesh, mat, sm });
  }
  scene.add(mesh); return mesh;
}
export function addRoom(scene, mesh) { mesh.frustumCulled = false; mesh.layers.set(0); scene.add(mesh); return mesh; }
export function rand(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// ---- terrain model (shared by geometry, fish and plants) ----
export const pathX = z => 5 * Math.sin(z * 0.085 + 0.6) - 2;
export const pathW = z => 3.2 + 4.2 * smooth(-25, 25, z);       // wider at the front
export function pathMask(x, z) { const d = Math.abs(x - pathX(z)); return 1 - smooth(pathW(z) * .65, pathW(z) * 1.25, d); }
export function terrainH(x, z) {
  const back = smooth(25, -25, z);
  let h = 4.2 + 5.5 * back;
  const g = (cx, cz, a, sx, sz) => a * Math.exp(-(((x - cx) / sx) ** 2 + ((z - cz) / sz) ** 2));
  const hills = g(-33, -4, 11, 17, 15) + g(36, 2, 9, 15, 14) + g(-12, -20, 5, 14, 7) + g(12, -19, 4, 12, 6);
  const pm = pathMask(x, z);
  h += hills * (1 - pm * .85);
  h -= pm * 1.4;
  h += .35 * Math.sin(x * .31 + z * .17) * Math.cos(z * .23 - x * .05) * (1 - pm * .6);
  const e = Math.min(TW - Math.abs(x), TD - Math.abs(z));  // keep sane at walls
  return Math.max(1.5, h);
}
export const obstacles = { spheres: [], capsules: [] }; // for fish steering
