import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { U, WL, TW, TD, TH, mkMat, addUnder, addRoom, rand, smooth, pathMask, pathX, terrainH, obstacles } from './core.js';

const ROOM = /* glsl */`
vec3 roomLight(vec3 alb,vec3 N,vec3 p,float rough,float spec){
 vec3 V=normalize(uCamPos-p);
 vec3 q=vec3(clamp(p.x,-48.,48.),72.,0.);vec3 Ld=q-p;float d2=dot(Ld,Ld);vec3 L=Ld/sqrt(d2);
 float cone=.12+.88*pow(max(dot(-L,vec3(0,-1,0)),0.),2.);
 vec3 E=uLampCol*uLampOn*6500.*cone/(d2+2000.)*max(dot(N,L),0.);
 vec3 gq=vec3(clamp(p.x,-60.,60.),25.,0.);vec3 Gd=gq-p;float g2=dot(Gd,Gd);vec3 GL=Gd/sqrt(g2);
 float side=smoothstep(-.3,.6,dot(vec3(0,0,1),-GL)+.35*step(abs(p.x),61.)*0.);
 vec3 cs=textureLod(tCaus,vec2(p.x/260.+.5,.25+(p.z-30.)/160.),3.).rgb;
 vec3 Eg=vec3(.13,.5,.42)*uGlow*10000./(g2+2600.)*max(dot(N,GL),0.)*mix(vec3(1.),.65+.7*cs,smoothstep(.6,.95,N.y));
 vec3 col=alb*(E+Eg+uRoomCol*.12);
 vec3 R=reflect(-V,N);float F=.04+.96*pow(1.-max(dot(N,V),0.),5.);
 vec3 env=roomEnv(p,R);
 if(R.z<-.01){float t=(25.5-p.z)/R.z; if(t>0.){vec3 h=p+R*t; float w=.6+rough*20.; float m=smoothstep(66.,66.-w,abs(h.x))*smoothstep(-2.-w,w,h.y)*smoothstep(56.+w,56.-w,h.y); env+=vec3(.12,.5,.42)*uGlow*2.2*m*(.7+.6*cs.g);}}
 col+=env*F*spec;
 return col;}
`;

export function buildRoom(scene) {
  // wall
  const wallM = mkMat(`varying vec3 vN; void main(){ vN=normal; FINISH((modelMatrix*vec4(position,1.)).xyz) }`, ROOM + `varying vec3 vN;
  void main(){ vec3 p=vW; float n=fbm(p*vec3(.9,.9,.9)); float fine=vnoise(p*8.);
   vec3 alb=vec3(.20,.22,.24)*(.8+.4*n)*(.9+.1*fine);
   vec3 N=perturbN(vec3(0,0,1),p,fine*.1+n*.04,.6);
   vec3 c=roomLight(alb,N,p,.6,.05);
   // skirting board
   gl_FragColor=vec4(c,1.); }`);
  const wall = addRoom(scene, new THREE.Mesh(new THREE.PlaneGeometry(900, 500), wallM)); wall.position.set(0, 120, -42);
  // floor
  const floorM = mkMat(`void main(){ FINISH((modelMatrix*vec4(position,1.)).xyz) }`, ROOM + `
  void main(){ vec3 p=vW; float id=floor(p.z/16.); float off=hash11(id*7.3)*140.; float ix=floor((p.x+off)/150.);
   float u=p.x+off, key=id*13.+ix*5.1;
   float seamZ=min(fract(p.z/16.),1.-fract(p.z/16.))*16.; float seamX=min(fract(u/150.),1.-fract(u/150.))*150.;
   float seam=1.-smoothstep(.0,.18,min(seamZ,seamX));
   float gr=fbm(vec3(u*.035,p.z*.9,key));float gr2=fbm(vec3(u*.12,p.z*3.,key*1.7));
   vec3 alb=mix(vec3(.16,.09,.045),vec3(.30,.18,.09),gr)*(.75+.5*gr2)*(.8+.4*hash11(key));
   alb*=1.-seam*.9;
   vec3 N=perturbN(vec3(0,1,0),p,gr2*.05-seam*.2,.5);
   vec3 c=roomLight(alb,N,p,.35,mix(.9,.1,seam));
   gl_FragColor=vec4(c,1.); }`);
  const floor = addRoom(scene, new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), floorM)); floor.position.y = -76.5;
  // cabinet
  const cabM = mkMat(`varying vec3 vN; void main(){ vN=normalize(mat3(modelMatrix)*normal); FINISH((modelMatrix*vec4(position,1.)).xyz) }`, ROOM + `varying vec3 vN;
  void main(){ vec3 p=vW; vec3 N=normalize(vN);
   float gr=fbm(vec3(p.x*.9,p.y*.04,p.z*.9)+3.);float gr2=vnoise(vec3(p.x*6.,p.y*.25,p.z*6.));
   vec3 alb=mix(vec3(.05,.045,.045),vec3(.11,.085,.07),gr)*(.8+.4*gr2);
   float gap=0.;
   if(N.z>.5){ float dx=abs(p.x); gap=max(gap,1.-smoothstep(.0,.22,abs(p.x))); gap=max(gap,1.-smoothstep(.0,.22,abs(dx-64.)));
     gap=max(gap,1.-smoothstep(.0,.22,abs(p.y+8.))); gap=max(gap,1.-smoothstep(.0,.22,abs(p.y+74.5)));
     float hdl=step(abs(p.y+22.),9.)*step(abs(dx-4.),.7); alb=mix(alb,vec3(.5),hdl*.0);
     // handles
     float hx=step(abs(dx-5.),.5)*step(abs(p.y+14.),7.); alb=mix(alb,vec3(.35,.35,.37),hx); gap*= (1.-hx);}
   alb*=1.-gap*.95;
   vec3 c=roomLight(alb,N,p,.4,.5*(1.-gap)+.1);
   gl_FragColor=vec4(c,1.); }`);
  const cab = addRoom(scene, new THREE.Mesh(new THREE.BoxGeometry(130, 74.3, 56), cabM)); cab.position.set(0, -76.5 + 74.3 / 2, 0);
  // black plate under the tank
  const plateM = mkMat(`varying vec3 vN; void main(){ vN=normalize(mat3(modelMatrix)*normal); FINISH((modelMatrix*vec4(position,1.)).xyz) }`, ROOM + `varying vec3 vN;
  void main(){ gl_FragColor=vec4(roomLight(vec3(.012),normalize(vN),vW,.3,1.),1.); }`);
  const plate = addRoom(scene, new THREE.Mesh(new THREE.BoxGeometry(126, 1.1, 54.6), plateM)); plate.position.set(0, -2.2 + .55, 0);
  // lamp
  const lampM = mkMat(`varying vec3 vN; void main(){ vN=normalize(mat3(modelMatrix)*normal); FINISH((modelMatrix*vec4(position,1.)).xyz) }`, ROOM + `varying vec3 vN;
  void main(){ vec3 N=normalize(vN); vec3 p=vW;
   vec3 alb=vec3(.55,.55,.58); vec3 V=normalize(uCamPos-p);
   vec3 c=alb*(.05+uRoomCol*.4)+roomEnv(p,reflect(-V,N))*.6;
   if(N.y<-.7){ float strip=smoothstep(.0,.15,abs(fract(p.z*.5+.5)-.5)*2.-.4); c=uLampCol*uLampOn*14.*(.55+.45*vnoise(vec3(p.x*8.,0.,0.)))+vec3(.0)*strip; if(abs(p.z)>1.5) c=alb*.1; }
   gl_FragColor=vec4(c,1.); }`);
  const lamp = addRoom(scene, new THREE.Mesh(new THREE.BoxGeometry(100, 2.4, 4.2), lampM)); lamp.position.set(0, 72.5, 0);
  const cableM = mkMat(`void main(){ FINISH((modelMatrix*vec4(position,1.)).xyz) }`, `void main(){ gl_FragColor=vec4(vec3(.02),1.); }`);
  for (const x of [-34, 34]) { const c = addRoom(scene, new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, 160, 6), cableM)); c.position.set(x, 72.5 + 80, 0); }
}

// ---- terrain ----
export function buildTerrain(scene) {
  const NX = 240, NZ = 100, X0 = -59.9, X1 = 59.9, Z0 = -24.9, Z1 = 24.9;
  const pos = [], nor = [], info = [], idx = [];
  const H = (x, z) => terrainH(x, z);
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const x = X0 + (X1 - X0) * i / NX, z = Z0 + (Z1 - Z0) * j / NZ; const h = H(x, z);
    pos.push(x, h, z); const e = .3;
    const n = new THREE.Vector3(H(x - e, z) - H(x + e, z), 2 * e, H(x, z - e) - H(x, z + e)).normalize(); nor.push(n.x, n.y, n.z);
    info.push(pathMask(x, z), h, 0);
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const skirt = (pts, n) => { // pts: [x,z]
    const base = pos.length / 3;
    for (const [x, z] of pts) { const h = H(x, z); pos.push(x, h, z, x, 0, z); nor.push(n[0], 0, n[1], n[0], 0, n[1]); const m = pathMask(x, z); info.push(m, h, 1, m, h, 1); }
    for (let k = 0; k < pts.length - 1; k++) { const a = base + k * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  };
  const line = (ax, az, bx, bz, n = 240) => Array.from({ length: n + 1 }, (_, k) => [ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  skirt(line(X0, Z1, X1, Z1), [0, 1]); skirt(line(X0, Z0, X1, Z0), [0, -1]); skirt(line(X0, Z0, X0, Z1, 100), [-1, 0]); skirt(line(X1, Z0, X1, Z1, 100), [1, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 3));
  g.setIndex(idx);
  const m = mkMat(`attribute vec3 aInfo; varying vec3 vI; varying vec3 vN; void main(){ vI=aInfo; vN=normal; FINISH(position) }`, `varying vec3 vI; varying vec3 vN;
  void main(){ vec3 p=vW; vec3 N=normalize(vN); float skirt=vI.z;
   float warp=fbm3(p*.35);
   float m=smoothstep(.3,.7,vI.x+(warp-.5)*.5);
   float dep=skirt>.5?vI.y-p.y:0.;
   vec2 q=skirt>.5?vec2(p.x,p.y):p.xz;
   vec2 w1=worley(q*3.3); vec2 w2=worley(q*7.+4.);
   float gran=w1.x; 
   // sand
   float sg=vnoise(vec3(q*14.,1.));
   vec3 sand=mix(vec3(.50,.42,.30),vec3(.78,.70,.55),sg*.7+.3*w2.x)*(.8+.4*hash12(floor(q*30.)));
   sand=mix(sand,vec3(.25,.2,.15),step(.93,hash12(floor(q*26.)))*.7);
   // soil
   float cg=hash12(floor(q*3.3)+floor(w1.y*9.));
   vec3 soil=mix(vec3(.035,.026,.02),vec3(.10,.07,.05),smoothstep(.2,.9,gran)*.6+.4*cg)*(.7+.6*w2.x);
   soil=mix(soil,vec3(.055,.085,.03),.3*smoothstep(.4,.8,fbm3(p*.4+9.))*(1.-m));
   vec3 alb=mix(soil,sand,m);float rough=mix(.75,.92,m);float hb=gran*.5+sg*.1;
   if(skirt>.5){
     float wob=dep+.35*sin(p.x*.55)+.5*(fbm3(vec3(p.x*.3,p.y*.4,1.))-.5);
     vec3 gravel=mix(vec3(.33,.30,.26),vec3(.6,.55,.48),hash12(floor(q*5.5)))*(.6+.5*w2.x);
     vec3 mid=soil*.8;
     vec3 top=mix(soil,sand,m);
     float tl=mix(1.2,2.2,m);
     alb=wob<tl?top:(wob<tl+2.2?mid:gravel);
     alb*=1.-.6*(1.-smoothstep(0.,.12,abs(wob-tl)))*step(.5,1.)*.0;
     alb*=.9;
   }
   N=perturbN(N,p,hb,.8);
   Mt mt=Mt(alb,rough,.35,0.,vec3(0.),1.);
   vec3 c=shadeWater(mt,N,p); c=waterFog(c,p);
   gl_FragColor=vec4(c,1.); }`, {}, { side: THREE.DoubleSide });
  addUnder(scene, new THREE.Mesh(g, m), m);
}

// ---- stones ----
function stoneGeo(r, rng, scale) {
  let g = new THREE.IcosahedronGeometry(1, 16); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4);
  const planes = []; const K = 11 + Math.floor(rng() * 5);
  for (let i = 0; i < K; i++) { const n = new THREE.Vector3(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1).normalize(); planes.push([n, .62 + rng() * .3]); }
  planes.push([new THREE.Vector3(0, -1, 0), .5]);
  const p = g.attributes.position, d = new THREE.Vector3(); const o = rng() * 100;
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize(); let rr = 1.25;
    for (const [n, h] of planes) rr = Math.min(rr, h / Math.max(d.dot(n), .06));
    rr *= 1 + .06 * Math.sin(d.x * 5 + o) * Math.sin(d.y * 4.3 + o * 2) * Math.cos(d.z * 6 + o);
    p.setXYZ(i, d.x * rr * scale[0] * r, d.y * rr * scale[1] * r, d.z * rr * scale[2] * r);
  }
  g.computeVertexNormals(); return g;
}
export function buildStones(scene) {
  const rng = rand(77); const geos = [];
  const defs = [[22, 6, 9, 1], [31, 11, 6, 1], [15, 13, 5, .9], [28, -3, 7.5, 1], [41, 5, 5, .9], [-18, 15, 6, 1], [-26, 19, 4, .9], [-6, -13, 8.5, 1], [3, -17, 5, .9], [50, -8, 5, .9], [-50, 6, 5.5, 1], [8, 20, 2.5, 1], [-36, 21, 3, 1]];
  defs.forEach(([x, z, r, s], k) => {
    const sc = [1.15 + rng() * .3, .75 + rng() * .25, .9 + rng() * .3]; const g = stoneGeo(r, rng, sc);
    const rot = rng() * Math.PI * 2; g.rotateY(rot); g.rotateZ((rng() - .5) * .5);
    const y = terrainH(x, z) + r * sc[1] * .15; g.translate(x, y, z);
    const seed = new Float32Array(g.attributes.position.count).fill(rng() * 50); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geos.push(g); obstacles.spheres.push([x, y + r * .2, z, r * .95]);
  });
  const total = geos.reduce((a, g) => a + g.attributes.position.count, 0);
  // merge manually
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3), S = new Float32Array(total); const I = []; let off = 0;
  for (const g of geos) { P.set(g.attributes.position.array, off * 3); N.set(g.attributes.normal.array, off * 3); S.set(g.attributes.aSeed.array, off); g.index.array.forEach(i => I.push(i + off)); off += g.attributes.position.count; }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N, 3)); G.setAttribute('aSeed', new THREE.BufferAttribute(S, 1)); G.setIndex(I);
  const m = mkMat(`attribute float aSeed; varying vec3 vN; varying float vS; void main(){ vN=normal; vS=aSeed; FINISH(position) }`, `varying vec3 vN; varying float vS;
  void main(){ vec3 p=vW; vec3 N=normalize(vN); vec3 sp=p+vS;
   float f=fbm(sp*.45); float f2=fbm(sp*2.3);float f3=vnoise(sp*9.);
   vec3 alb=mix(vec3(.11,.115,.13),vec3(.30,.30,.32),smoothstep(.3,.75,f))*(.7+.6*f2);
   alb=mix(alb,vec3(.28,.22,.16),.25*smoothstep(.55,.8,fbm(sp*.8+11.)));
   float n1=fbm3(sp*vec3(.32,.5,.32)+3.); float v1=1.-smoothstep(.0,.022,abs(n1-.5));
   float n2=fbm3(sp*vec3(.9,.7,.9)+8.); float v2=1.-smoothstep(.0,.012,abs(n2-.5));
   float cr=1.-smoothstep(.0,.008,abs(fbm3(sp*1.4+21.)-.5));
   alb=mix(alb,vec3(.78,.78,.74),clamp(v1*.9+v2*.6,0.,1.)); alb*=1.-cr*.8;
   float up=smoothstep(.1,.9,N.y); float algae=clamp(smoothstep(.45,.7,fbm(sp*.9+31.))*(.3+.7*up)+smoothstep(12.,3.,p.y)*.5*smoothstep(.3,.6,f2),0.,1.);
   alb=mix(alb,vec3(.07,.15,.04),algae*.65);
   float hb=f2*.5+f3*.12+v1*.0-cr*.3;
   N=perturbN(N,p,hb,1.1);
   Mt mt=Mt(alb,mix(.55,.9,algae),mix(.55,.1,algae),0.,vec3(0.),1.);
   vec3 c=shadeWater(mt,N,p); c=waterFog(c,p); gl_FragColor=vec4(c,1.); }`);
  addUnder(scene, new THREE.Mesh(G, m), m);
}

// ---- driftwood ----
export const woodPaths = [];
export function buildWood(scene) {
  const rng = rand(5); const P = [], N = [], UV = [], I = [];
  const wy = (x, dy, z) => new THREE.Vector3(x, terrainH(x, z) + dy - 1.2, z);
  const defs = [
    { pts: [[-46, 0, 8], [-38, 5, 5], [-29, 10, 3], [-21, 13, 0], [-13, 19, -3], [-7, 27, -5]], r: 3.0 },
    { pts: [[-29, 10, 3], [-25, 17, 7], [-20, 22, 10], [-15, 23, 11]], r: 1.5 },
    { pts: [[-38, 5, 5], [-40, 11, 9], [-44, 16, 11]], r: 1.3 },
    { pts: [[-21, 13, 0], [-17, 9, -6], [-11, 7, -10], [-6, 4, -13]], r: 1.5 },
    { pts: [[-13, 19, -3], [-10, 23, 2], [-4, 26, 5]], r: 1.0 },
    { pts: [[-42, 1, -8], [-33, 3, -11], [-24, 4, -14]], r: 2.3 },
    { pts: [[-7, 27, -5], [-5, 32, -3], [-9, 35, -2]], r: .6 },
  ];
  for (const d of defs) {
    const pts = d.pts.map(([x, dy, z]) => wy(x, dy, z)); const cv = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', .5);
    const n = 40, seg = 12, fr = cv.computeFrenetFrames(n, false); const base = P.length / 3; let arc = 0, prev = cv.getPoint(0);
    woodPaths.push(Array.from({ length: 24 }, (_, i) => cv.getPoint(i / 23)));
    const ph = rng() * 10;
    for (let i = 0; i <= n; i++) {
      const t = i / n, c = cv.getPoint(t); arc += c.distanceTo(prev); prev = c;
      let r = d.r * (1 - .82 * Math.pow(t, .9)) * (1 + .22 * Math.sin(t * 17 + ph) * Math.sin(t * 5 + ph * 2)); r = Math.max(r, .08);
      if (i === n) r = .05;
      for (let j = 0; j <= seg; j++) {
        const a = j / seg * Math.PI * 2; const nn = fr.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(fr.binormals[i], Math.sin(a));
        const rr = r * (1 + .12 * Math.sin(a * 3 + ph + t * 9));
        P.push(c.x + nn.x * rr, c.y + nn.y * rr, c.z + nn.z * rr); N.push(nn.x, nn.y, nn.z); UV.push(j / seg * Math.max(1, r * 2.2), arc / 5);
      }
      if (i < n) for (let j = 0; j < seg; j++) { const a = base + i * (seg + 1) + j, b = a + 1, c2 = a + seg + 1, d2 = c2 + 1; I.push(a, b, c2, b, d2, c2); }
    }
    for (let i = 0; i < 20; i++) { const a = cv.getPoint(i / 19), b = cv.getPoint(Math.min(1, (i + 1) / 19)); obstacles.capsules.push([a.x, a.y, a.z, b.x, b.y, b.z, d.r * (1 - .8 * i / 19) + .4]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
  const m = mkMat(`varying vec3 vN; varying vec2 vU; void main(){ vN=normal; vU=uv; FINISH(position) }`, `varying vec3 vN; varying vec2 vU;
  void main(){ vec3 p=vW; vec3 N=normalize(vN);
   float gr=fbm(vec3(vU.x*2.,vU.y*1.2,3.)); float ridge=fbm(vec3(vU.x*7.,vU.y*.7,9.)); float fine=vnoise(vec3(vU.x*25.,vU.y*3.,1.));
   vec3 alb=mix(vec3(.09,.055,.03),vec3(.30,.20,.11),smoothstep(.3,.8,gr))*(.6+.7*ridge);
   alb=mix(alb,vec3(.5,.42,.32),smoothstep(.7,.9,fbm(p*.6+2.))*.35);
   alb=mix(alb,vec3(.06,.1,.04),smoothstep(.55,.8,fbm(p*.7+5.))*.4);
   N=perturbN(N,p,ridge*.9+fine*.15,1.2);
   Mt mt=Mt(alb,.8,.25,0.,vec3(0.),1.); vec3 c=shadeWater(mt,N,p); c=waterFog(c,p); gl_FragColor=vec4(c,1.); }`, {}, { side: THREE.DoubleSide });
  addUnder(scene, new THREE.Mesh(g, m), m);
}

export function buildPebbles(scene) {
  const rng = rand(21); const items = [];
  for (let k = 0; k < 5000 && items.length < 380; k++) {
    const z = -22 + rng() * 46, x = pathX(z) + (rng() - .5) * 26; const m = pathMask(x, z);
    if (m > .12 && m < .62 && Math.abs(x) < 58) items.push([x + (rng() - .5), z, .35 + rng() * .8]);
  }
  const g = new THREE.IcosahedronGeometry(1, 2); const pa = g.attributes.position;
  for (let i = 0; i < pa.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(pa, i); const f = 1 + .18 * Math.sin(v.x * 4 + v.y * 3) * Math.cos(v.z * 5); pa.setXYZ(i, v.x * f, v.y * f * .65, v.z * f); }
  g.computeVertexNormals();
  const im = new THREE.InstancedMesh(g, null, items.length); const col = new Float32Array(items.length * 3); const dm = new THREE.Object3D();
  items.forEach(([x, z, s], i) => { dm.position.set(x, terrainH(x, z) + s * .1, z); dm.rotation.set(rng() * 6, rng() * 6, rng() * 6); dm.scale.set(s * (1 + rng() * .5), s, s * (1 + rng() * .4)); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix);
    const t = rng(); const c = t < .5 ? [.45 + rng() * .15, .4 + rng() * .1, .33] : t < .8 ? [.3, .3, .32] : [.55, .42, .3]; col.set(c, i * 3); });
  g.setAttribute('iCol', new THREE.InstancedBufferAttribute(col, 3));
  const m = mkMat(`attribute vec3 iCol; varying vec3 vN; varying vec3 vC; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vN=normalize(mat3(modelMatrix*instanceMatrix)*normal); vC=iCol; FINISH(w.xyz) }`,
    `varying vec3 vN; varying vec3 vC; void main(){ vec3 p=vW; vec3 N=normalize(vN); float f=vnoise(p*6.); vec3 alb=vC*(.7+.6*f); N=perturbN(N,p,f*.2,.6);
     Mt mt=Mt(alb,.4,.7,0.,vec3(0.),1.); vec3 c=shadeWater(mt,N,p); c=waterFog(c,p); gl_FragColor=vec4(c,1.); }`);
  im.material = m; addUnder(scene, im, m);
}
