import * as THREE from 'three';
import { U, WL, mkMat, addUnder } from './core.js';
import { SURF } from './sim.js';

// shared uniforms for transparent pass
export const T = {
  tScene: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) },
  tReflTop: { value: null }, tReflL: { value: null }, tReflR: { value: null },
};
const DT = /* glsl */`uniform sampler2D tScene; uniform sampler2D tDepth; uniform vec2 uRes;
bool occluded(){ vec2 s=gl_FragCoord.xy/uRes; return gl_FragCoord.z>texture2D(tDepth,s).r+1e-6; }`;

export function buildSurface(trans) {
  // nonuniform grid: denser near walls for meniscus
  const ax = a => { const s = []; const n = Math.round(a * 2 / .47); for (let i = 0; i <= n; i++) s.push(-a + 2 * a * i / n); for (const o of [.12, .3, .55, .85]) { s.push(-a + o, a - o); } return [...new Set(s)].sort((p, q) => p - q); };
  const xs = ax(60), zs = ax(25); const pos = [], idx = []; const nx = xs.length;
  for (const z of zs) for (const x of xs) pos.push(x, 0, z);
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = mkMat(SURF + `void main(){ float h; surfN(position.xz,h,true); FINISH(vec3(position.x,WL+h,position.z)) }`,
    DT + SURF + `uniform sampler2D tReflTop;
  void main(){ if(occluded()) discard;
   vec2 s=gl_FragCoord.xy/uRes; float h; vec3 N=surfN(vW.xz,h,true);
   vec3 dir=normalize(vW-uCamPos); float tF=(25.-uCamPos.z)/min(dir.z,-1e-3); float yE=uCamPos.y+dir.y*tF;
   bool below=yE<WL && uCamPos.y<WL+30. && dir.y>0.;
   vec3 col;
   if(!below){
     float ndv=max(dot(N,-dir),0.); float F=.02+.98*pow(1.-ndv,5.);
     vec3 rr=refract(dir,N,1./1.333); vec2 off=(viewMatrix*vec4(rr-dir,0.)).xy*.35;
     vec3 refr=texture2D(tScene,s+off).rgb;
     vec3 R=reflect(dir,N); vec3 env=roomEnv(vW,R);
     col=mix(refr,env,F);
   } else {
     vec3 Nd=-N; vec3 rr=refract(dir,Nd,1.333);
     vec2 off=(viewMatrix*vec4(N.x,0.,N.z,0.)).xy*.06;
     vec3 refl=texture2D(tReflTop,s+off).rgb;
     float F; if(dot(rr,rr)<.001) F=1.; else { float ct=abs(dot(rr,Nd)); F=.02+.98*pow(1.-ct,5.); }
     vec3 tr=roomEnv(vW,rr.y>0.?rr:dir)*.8;
     col=mix(tr,refl,F);
     col=mix(col,refl,smoothstep(.0,1.,F));
   }
   gl_FragColor=vec4(col,1.); }`, T, { transparent: false, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  Object.assign(m.uniforms, T);
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 0; trans.add(mesh); return mesh;
}

export function buildGlass(trans, scene) {
  const mk = (type, w, h, d, x, y, z) => {
    const m = mkMat(`varying vec3 vN; void main(){ vN=normalize(mat3(modelMatrix)*normal); FINISH((modelMatrix*vec4(position,1.)).xyz) }`, DT + `uniform int uType; varying vec3 vN; uniform sampler2D tRefl;
    void main(){ if(occluded()) discard;
     vec3 N=normalize(vN); vec3 V=normalize(uCamPos-vW); vec2 s=gl_FragCoord.xy/uRes;
     bool edge = uType==0? abs(N.z)<.5 : uType==3 ? abs(N.y)<.5 : abs(N.x)<.5;
     vec3 col; float a;
     float line=exp(-pow((vW.y-WL-.1)/.3,2.));
     if(edge){ float lit=.5+.5*uLampOn; col=vec3(.10,.34,.27)*(.35+uLampCol*lit*.9)*(.6+.4*vnoise(vW*.7)); col+=roomEnv(vW,reflect(-V,N))*.12; a=.55; }
     else if(uType==1||uType==4){
      float ci=abs(V.x); float tir=1.-smoothstep(.62,.7,ci); float F=.04+.9*pow(1.-ci,5.);
      float R=tir+(1.-tir)*F; if(vW.y>WL) R=.04+.9*pow(1.-ci,5.);
      vec3 refl=vW.y>WL?roomEnv(vW,reflect(-V,N)):texture2D(tRefl,s).rgb;
      col=refl; a=R;
     } else if(uType==2){ col=vec3(0.); a=0.; }
     else { float F=.04+.96*pow(1.-max(dot(N,V),0.),5.); col=roomEnv(vW,reflect(-V,N)); a=F; }
     col+=vec3(.7,.95,.9)*line*(.35+.7*uLampOn); a=max(a,line*.5);
     gl_FragColor=vec4(col,a); }`,
      Object.assign({ uType: { value: type }, tRefl: { value: null } }, T), { transparent: true, depthWrite: false, depthTest: false });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); mesh.position.set(x, y, z); mesh.frustumCulled = false; mesh.renderOrder = 5; trans.add(mesh);
    mesh.userData.m = m; return mesh;
  };
  const glass = {};
  glass.front = mk(0, 122.4, 56.2, 1.2, 0, -1.2 + 28.1, 25.6);
  glass.right = mk(1, 1.2, 56.2, 50, 60.6, -1.2 + 28.1, 0); glass.left = mk(4, 1.2, 56.2, 50, -60.6, -1.2 + 28.1, 0);
  glass.back = mk(2, 122.4, 56.2, 1.2, 0, -1.2 + 28.1, -25.6);
  glass.bottom = mk(3, 120, 1.2, 50, 0, -.6, 0);
  // dark background film (inside) — opaque underwater
  const bm = mkMat(`void main(){ FINISH((modelMatrix*vec4(position,1.)).xyz) }`, `void main(){ vec3 p=vW; float g=smoothstep(0.,55.,p.y);
   Mt m=Mt(vec3(.012,.02,.025)*(.6+.8*g)*(.9+.2*vnoise(p*3.)),.5,.2,0.,vec3(0.),1.); vec3 c=shadeWater(m,vec3(0,0,1),p); c=waterFog(c,p); gl_FragColor=vec4(c,1.); }`);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(120, 55), bm); back.position.set(0, 27.5, -24.95); addUnder(scene, back, bm, { shadow: false });
  return glass;
}
