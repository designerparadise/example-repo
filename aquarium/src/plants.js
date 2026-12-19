import * as THREE from 'three';
import { U, WL, mkMat, addUnder, rand, smooth, pathMask, pathX, terrainH, obstacles } from './core.js';

const SWAY = /* glsl */`
uniform float uFlow;
vec3 swayP(vec3 p,vec4 s){ float w=s.x*s.x*(.4+.6*s.x); float t=uTime;
 float cur=uFlow*(.55+.45*sin(t*.35+p.x*.04+s.z));
 vec3 d=vec3(cur*1.1+.5*sin(t*1.3+s.z+p.y*.12),0.,.35*sin(t*1.7+s.z*1.3+p.x*.1)+.3*cos(t*.9+p.y*.1))*s.y*w;
 p+=d; p.y-=dot(d,d)*.5/max(s.w,2.);
 p.z=clamp(p.z,-24.4,24.2); p.x=clamp(p.x,-59.3,59.3); p.y=min(p.y,WL-.35); return p; }
`;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

class PB {
  constructor() { this.P = []; this.N = []; this.UV = []; this.C = []; this.S = []; this.K = []; this.I = []; }
  ribbon(pts, hw, o) {
    const n = pts.length, base = this.P.length / 3; let arc = o.l0 || 0;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), c = pts[i]; if (i) arc += c.distanceTo(pts[i - 1]);
      let T = pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]);
      if (T.lengthSq() < 1e-10) T = this._lastT ? this._lastT.clone() : V3(0, 1, 0); T.normalize(); this._lastT = T.clone();
      let ref = o.up || V3(0, 1, 0); if (Math.abs(T.dot(ref)) > .93) ref = V3(1, 0, 0);
      let B = new THREE.Vector3().crossVectors(T, ref).normalize(); let Nn = new THREE.Vector3().crossVectors(B, T).normalize();
      const tw = o.twist ? o.twist(t) : 0; if (tw) { const B2 = B.clone().multiplyScalar(Math.cos(tw)).addScaledVector(Nn, Math.sin(tw)); Nn = Nn.clone().multiplyScalar(Math.cos(tw)).addScaledVector(B, -Math.sin(tw)); B = B2; }
      const w = typeof hw === 'function' ? hw(t) : hw[i]; const fold = (o.fold ?? .15) * w; const wave = o.wave ? o.wave(t) : 0;
      const col = o.col(t); const sw = [(o.w0 ?? 0) + (o.wr ?? 1) * t, o.amp, o.phase, arc];
      const verts = [[-1, 0], [0, 1], [1, 0]];
      for (const [s, m] of verts) {
        const p = c.clone().addScaledVector(B, s * w).addScaledVector(Nn, m * fold + (s ? wave * w * s * .0 : 0) + wave * (s === 0 ? 0 : (s > 0 ? 1 : -1)) * w * .5);
        this.P.push(p.x, p.y, p.z); const nn = Nn.clone().addScaledVector(B, -s * .35).normalize(); this.N.push(nn.x, nn.y, nn.z);
        this.UV.push((s + 1) / 2, t * (o.vscale || 1)); this.C.push(col[0], col[1], col[2]); this.S.push(...sw); this.K.push(o.kind);
      }
      if (i < n - 1) { const a = base + i * 3; this.I.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
    }
  }
  geo() {
    for (const k of ['P', 'N', 'UV', 'C', 'S']) this[k] = this[k].map(v => (Number.isFinite(v) ? v : 0.001));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.UV, 2)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.C, 3)); g.setAttribute('aSw', new THREE.Float32BufferAttribute(this.S, 4)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.K, 1)); g.setIndex(this.I); return g;
  }
}
function arc(base, dirH, phi0, bend, L, n, wob) {
  const pts = [base.clone()]; let phi = phi0; const p = base.clone(); const ds = L / n;
  for (let i = 0; i < n; i++) { const ph = phi + (wob ? wob(i / n) : 0); p.x += Math.sin(ph) * dirH.x * ds; p.z += Math.sin(ph) * dirH.z * ds; p.y += Math.cos(ph) * ds; phi += bend * ds / L; pts.push(p.clone()); }
  return pts;
}
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const onT = (x, z, dy = -.3) => V3(x, terrainH(x, z) + dy, z);
const blocked = (x, z, m = 0) => obstacles.spheres.some(([sx, , sz, r]) => (x - sx) ** 2 + (z - sz) ** 2 < (r * .95 + m) ** 2);

export function buildPlants(scene) {
  const rng = rand(1234), R = (a, b) => a + (b - a) * rng();
  const pb = new PB();
  // ---- Vallisneria ----
  const vallis = (x, z, nb) => {
    for (let b = 0; b < nb; b++) {
      const bx = x + R(-1.5, 1.5), bz = z + R(-1.5, 1.5); const base = onT(bx, bz, -.4);
      const H = WL - 2.2 - R(0, 3) - base.y; const ang = R(0, 6.28), dirH = V3(Math.cos(ang), 0, Math.sin(ang));
      // rise with slight sway, then lie along surface
      const pts = [base.clone()]; const p = base.clone(); let phi = R(.02, .16); const ds = 1.4; let lying = false; const total = H + R(18, 38);
      for (let i = 0; i < total / ds; i++) {
        const climbed = p.y - base.y;
        if (!lying && climbed > H * .8) lying = true;
        if (lying) phi += (Math.PI / 2 - phi) * .16 + R(-.02, .02); else phi += R(-.03, .03);
        phi = Math.min(phi, Math.PI / 2 - .02);
        p.x += Math.sin(phi) * dirH.x * ds; p.z += Math.sin(phi) * dirH.z * ds; p.y += Math.cos(phi) * ds; p.y = Math.min(p.y, WL - 1.4 - R(0, .15));
        p.x = Math.max(-58.5, Math.min(58.5, p.x)); p.z = Math.max(-23.8, Math.min(23.8, p.z));
        pts.push(p.clone());
      }
      const hw0 = R(.32, .55), ph = R(0, 6.28); const g0 = [.09, .30, .05], g1 = [.22, .55, .08];
      pb.ribbon(pts, t => hw0 * (1 - Math.pow(t, 6)) * (.8 + .2 * Math.sin(t * 40 + ph)) + .02, { kind: 0, amp: 5.5, phase: ph, col: t => lerp3(g0, g1, Math.min(1, t * 2.2)), twist: t => Math.sin(t * 9 + ph) * .6 + .3, fold: .05, vscale: 8, w0: .04, wr: .96 });
    }
  };
  for (let i = 0; i < 9; i++) vallis(-56 + R(0, 9), -22 + R(0, 12), 5);
  for (let i = 0; i < 9; i++) vallis(46 + R(0, 11), -22 + R(0, 14), 5);
  for (let i = 0; i < 4; i++) vallis(R(-4, 14), -23 + R(0, 3), 4);
  // ---- stem plants ----
  const stem = (cx, cz, n, H, type) => {
    for (let s = 0; s < n; s++) {
      const bx = cx + R(-3.5, 3.5), bz = cz + R(-3, 3); if (blocked(bx, bz, 1)) continue; const base = onT(bx, bz, -.5);
      const h = Math.min(H * R(.7, 1.15), WL - 3 - base.y); const ang = R(0, 6.28); const dh = V3(Math.cos(ang), 0, Math.sin(ang)); const lean = R(.02, .28);
      const pts = arc(base, dh, lean, R(-.2, .5), h, 22);
      const ph = R(0, 6.28); const amp = type === 'fine' ? 3 : 2.1;
      const scol = type === 'red' ? [.35, .10, .06] : [.18, .32, .08];
      pb.ribbon(pts, .09, { kind: 2, amp, phase: ph, col: () => scol, fold: .2, w0: 0, wr: 1, up: V3(0, 0, 1) });
      const nodes = type === 'fine' ? 26 : 17;
      for (let k = 3; k < nodes; k++) {
        const t = k / nodes, i = Math.floor(t * 22), c = pts[Math.min(21, i)], c2 = pts[Math.min(22, i + 1)]; const tan = c2.clone().sub(c).normalize();
        const rot = k * 2.1 + ph; const sz = (type === 'red' ? 2.4 : type === 'fine' ? 2.4 : 3.6) * (1.15 - t * .6) * R(.8, 1.15);
        const leaves = type === 'fine' ? 5 : 2;
        for (let l = 0; l < leaves; l++) {
          const a = rot + l * (Math.PI * 2 / leaves) + (leaves === 2 ? 0 : 0); const out = V3(Math.cos(a), 0, Math.sin(a));
          const dirH = out.clone().multiplyScalar(1); const phi0 = type === 'fine' ? 1.1 + R(-.2, .2) : .95 + R(-.2, .3);
          const lp = arc(c, dirH, phi0, type === 'fine' ? -.5 : 1.4 + 0, sz, type === 'fine' ? 3 : 5);
          const top = [.50, .12, .07], bot = [.14, .30, .06], gtop = [.32, .62, .1];
          const cf = type === 'red' ? (u => lerp3([.18, .22, .07], top, Math.min(1, t * 1.8 + .25 + u * .2))) : type === 'fine' ? (u => lerp3([.1, .32, .08], [.22, .5, .12], t)) : (u => lerp3(bot, gtop, t));
          pb.ribbon(lp, type === 'fine' ? (u => .09 * (1 - u * .7)) : (u => (type === 'red' ? .36 : .65) * Math.sin(Math.PI * Math.pow(u, .75)) + .03), { kind: type === 'fine' ? 2 : 1, amp, phase: ph + k * .1, col: cf, fold: .25, w0: t, wr: .35, l0: h * t, vscale: 1, up: V3(0, 1, 0) });
        }
      }
    }
  };
  [[14, -15, 'red'], [23, -19, 'red'], [-1, -21, 'red'], [34, -4, 'red']].forEach(([x, z, t]) => stem(x, z, 9, 34, t));
  [[-18, -20, 'green'], [-27, -17, 'green'], [38, -20, 'green'], [-48, 0, 'green']].forEach(([x, z, t]) => stem(x, z, 8, 38, t));
  [[-10, -22, 'fine'], [46, -4, 'fine'], [20, -8, 'fine'], [-50, 14, 'fine']].forEach(([x, z, t]) => stem(x, z, 6, 36, t));
  // ---- rosettes ----
  const rosette = (x, z, type, n, size) => {
    const base = onT(x, z, -.6);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + R(-.2, .2), dh = V3(Math.cos(a), 0, Math.sin(a)); const ph = R(0, 6.28);
      const pet = size * R(.45, .8), bl = size * R(.55, .85); const phi0 = type === 'echo' ? R(.15, .7) + i / n * .35 : R(.35, 1.0);
      const pts = arc(base, dh, phi0, type === 'echo' ? R(.5, 1.4) : R(.4, 1.1), pet + bl, 14);
      const amp = 1.4; const np = Math.round(14 * pet / (pet + bl));
      const gcol = type === 'echo' ? t => lerp3([.12, .3, .05], [.2, .5, .07], t) : t => lerp3([.3, .17, .07], [.34, .30, .08], t);
      const hw = type === 'echo' ? (t => { const u = (t * 14 - np) / (14 - np); return u < 0 ? .12 : (size * .13) * Math.sin(Math.PI * Math.pow(u, .7)) + .1; }) : (t => { const u = (t * 14 - np) / (14 - np); return u < 0 ? .08 : (size * .075) * Math.sin(Math.PI * Math.pow(u, .6)) * (1 + .22 * Math.sin(u * 30 + ph)) + .06; });
      pb.ribbon(pts, hw, { kind: 1, amp, phase: ph, col: gcol, fold: .22, wave: type === 'cryp' ? (t => .35 * Math.sin(t * 40 + ph)) : null, w0: .02, wr: 1, vscale: 1, twist: t => R(0, 0) + (type === 'cryp' ? .2 * Math.sin(t * 5 + ph) : 0) });
    }
  };
  [[-30, -15, 'echo', 16, 24], [36, -14, 'echo', 18, 26], [-52, -12, 'echo', 12, 20], [8, 15, 'echo', 8, 10]].forEach(a => rosette(a[0], a[1], a[2], a[3], a[4]));
  [[-46, 16, 'cryp', 12, 11], [-38, 21, 'cryp', 10, 9], [30, 15, 'cryp', 12, 11], [40, 19, 'cryp', 12, 10], [-14, 20, 'cryp', 9, 8], [50, 12, 'cryp', 9, 10], [-24, 8, 'cryp', 8, 8]].forEach(a => { if (!blocked(a[0], a[1], 1)) rosette(a[0], a[1], a[2], a[3], a[4]); });
  return pb;
}

export function buildWoodPlants(pb, woodPaths) {
  const rng = rand(99), R = (a, b) => a + (b - a) * rng();
  // anubias + java fern on driftwood
  const spots = [[0, 9], [0, 14], [1, 8], [2, 6], [3, 10], [0, 4], [5, 12], [3, 3], [1, 17]];
  spots.forEach(([bi, k], si) => {
    const path = woodPaths[bi]; const c = path[Math.min(path.length - 1, k)]; const isA = si % 2 === 0;
    const n = isA ? 7 : 5;
    for (let i = 0; i < n; i++) {
      const a = R(0, 6.28), dh = V3(Math.cos(a), 0, Math.sin(a)), ph = R(0, 6.28);
      const base = c.clone().add(V3(R(-.6, .6), 1.2, R(-.6, .6)));
      if (isA) {
        const pet = R(1.5, 3), bl = R(5, 8.5); const np = 5; const pts = arc(base, dh, R(.5, 1.2), R(.4, 1), pet + bl, 12); const nP = Math.round(12 * pet / (pet + bl));
        pb.ribbon(pts, t => { const u = (t * 12 - nP) / (12 - nP); return u < 0 ? .1 : 2.2 * Math.sin(Math.PI * Math.pow(u, .65)) * (1 - .1 * u) + .08; }, { kind: 1, amp: .9, phase: ph, col: t => lerp3([.06, .2, .05], [.08, .26, .06], t), fold: .2, w0: .05, wr: .9, vscale: 1 });
      } else {
        const L = R(14, 22); const pts = arc(base, dh, R(.3, .8), R(.8, 1.8), L, 16);
        pb.ribbon(pts, t => 1.1 * Math.sin(Math.PI * Math.pow(Math.min(1, t * 1.15 + .0), .55)) * (1 - t * .5) + .06, { kind: 0, amp: 1.8, phase: ph, col: t => lerp3([.1, .22, .05], [.2, .4, .08], t), fold: .2, w0: .05, wr: .95, vscale: 6 });
      }
    }
  });
}

export function plantMesh(scene, pb) {
  const g = pb.geo();
  const m = mkMat(`attribute vec3 aCol; attribute vec4 aSw; attribute float aKind; varying vec3 vC; varying vec2 vU; varying float vK; varying vec3 vN; varying float vH;
  ` + SWAY + `
  void main(){ vec3 p=swayP(position,aSw); vC=aCol; vU=uv; vK=aKind; vN=normal; vH=aSw.x; FINISH(p) }`,
    `varying vec3 vC; varying vec2 vU; varying float vK; varying vec3 vN; varying float vH;
  void main(){ vec3 p=vW; vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
   float u=vU.x,v=vU.y; float vein=0.;
   if(vK<.5){ vein=(1.-smoothstep(.0,.12,abs(fract(u*5.)-.5)-.38))*.5+(1.-smoothstep(0.,.05,abs(u-.5)))*.6; }
   else if(vK<1.5){ float mid=1.-smoothstep(0.,.045,abs(u-.5)); float ph=v*10.+abs(u-.5)*4.; float lat=1.-smoothstep(0.,.08,abs(fract(ph)-.5)-.4); vein=max(mid,lat*.55*step(.06,abs(u-.5))); }
   else vein=.0;
   float n=vnoise(vec3(vU*vec2(6.,14.),vC.r*9.));
   vec3 alb=vC*(.8+.4*n); alb=mix(alb,alb*1.55+vec3(.03,.05,.0),vein*.65);
   float edge=smoothstep(.0,.2,u)*smoothstep(1.,.8,u); alb*=.88+.12*edge;
   Mt m=Mt(alb,.5,.35,vK<1.5?.75:.55,vec3(0.),.8+.2*vH);
   vec3 c=shadeWater(m,N,p); c=waterFog(c,p); gl_FragColor=vec4(c,1.); }`, {}, { side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, m); addUnder(scene, mesh, m);
}

export function buildCarpet(scene, woodCaps, dens = 1) {
  const rng = rand(4321), R = (a, b) => a + (b - a) * rng();
  const items = [];
  // carpet
  let guard = 0;
  while (items.length < 20000 && guard++ < 200000) {
    const x = R(-58.5, 58.5), z = R(-24, 24);
    const m = pathMask(x, z); if (m > .3) continue;
    const front = smooth(-6, 10, z); if (rng() > front * .95 + .02) continue;
    if (blocked(x, z, .2)) continue;
    items.push([x, terrainH(x, z) - .2, z, R(2.2, 4.4) * (.55 + .45 * front), R(0, 6.28), R(.09, .17), R(-.3, .8), 0]);
  }
  const nCarpet = items.length;
  // moss on wood
  for (let i = 0; i < 3200; i++) {
    const c = woodCaps[Math.floor(rng() * woodCaps.length)]; const t = rng();
    const x = c[0] + (c[3] - c[0]) * t + R(-1, 1) * c[6] * .8, y = c[1] + (c[4] - c[1]) * t + R(-.3, 1) * c[6] * .85, z = c[2] + (c[5] - c[2]) * t + R(-1, 1) * c[6] * .8;
    items.push([x, y, z, R(.8, 1.9), R(0, 6.28), R(.12, .2), R(-.4, .6), 1]);
  }
  const N = items.length; const iP = new Float32Array(N * 3), iD = new Float32Array(N * 4), iC = new Float32Array(N * 3), iM = new Float32Array(N);
  items.forEach((it, i) => { iP.set([it[0], it[1], it[2]], i * 3); iD.set([it[3], it[4], it[5], it[6]], i * 4); iM[i] = it[7];
    const v = rng(); const col = it[7] ? [.06 + v * .06, .22 + v * .2, .04] : [.12 + v * .1, .38 + v * .3, .08 + v * .05]; iC.set(col, i * 3); });
  // blade geometry: 5 rows
  const rows = 5, P = [], I = [];
  for (let r = 0; r <= rows; r++) { const t = r / rows; P.push(-.5, t, 0, .5, t, 0); if (r < rows) { const a = r * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  g.setAttribute('iP', new THREE.InstancedBufferAttribute(iP, 3)); g.setAttribute('iD', new THREE.InstancedBufferAttribute(iD, 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(iC, 3)); g.setAttribute('iM', new THREE.InstancedBufferAttribute(iM, 1));
  g.instanceCount = N; g.userData.nCarpet = nCarpet;
  const m = mkMat(`attribute vec3 iP; attribute vec4 iD; attribute vec3 iC; attribute float iM; varying vec3 vC; varying vec3 vN; varying float vT; varying float vM;` + SWAY + `
   void main(){ float t=position.y; float h=iD.x; float hw=iD.z*(1.-pow(t,2.))*(iM>.5?2.:1.)*.5+.005; 
    float b=iD.w; vec3 loc=vec3(position.x*hw*2., t*h*(1.-.25*b*t*t), b*t*t*h*.55);
    float ca=cos(iD.y),sa=sin(iD.y); vec3 w=vec3(loc.x*ca+loc.z*sa,loc.y,-loc.x*sa+loc.z*ca)+iP;
    vec3 n=normalize(vec3(-sa*(.6+b*t),1.3,ca*(.6+b*t)));
    vec3 p=swayP(w,vec4(t,iM>.5?.7:1.1,hash11(iP.x*7.+iP.z*3.)*6.28+iP.x*.1,h)); vC=iC*(.55+.7*t); vN=n; vT=t; vM=iM; FINISH(p) }`,
    `varying vec3 vC; varying vec3 vN; varying float vT; varying float vM; void main(){ vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
     Mt m=Mt(vC,.55,.3,.6,vec3(0.),.55+.45*vT); vec3 c=shadeWater(m,N,vW); c=waterFog(c,vW); gl_FragColor=vec4(c,1.); }`, {}, { side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; addUnder(scene, mesh, m); return { mesh, g, nCarpet, total: N };
}
