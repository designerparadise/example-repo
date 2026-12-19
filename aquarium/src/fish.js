import * as THREE from 'three';
import { U, WL, mkMat, addUnder, rand, smooth, terrainH, obstacles } from './core.js';
import { T } from './tank.js';

// ---------- procedural geometry ----------
const interp = table => t => {
  let i = 0; while (i < table.length - 2 && t > table[i + 1][0]) i++;
  const a = table[i], b = table[i + 1]; let u = (t - a[0]) / (b[0] - a[0]); u = Math.min(1, Math.max(0, u)); u = u * u * (3 - 2 * u);
  return a.slice(1).map((v, k) => v + (b[k + 1] - v) * u);
};
function bodyParts(L, table, eye) {
  const pr = interp(table), n = 34, ring = 16; const P = [], B = [], UV = [], I = [], Nn = [];
  const pos = (i, j) => { const t = i / n, x = L * (.5 - t); const [ht, hb, w, yc = 0] = pr(t); const a = j / ring * Math.PI * 2, s = Math.sin(a); return [x, L * (yc + (s > 0 ? ht : hb) * s), L * w * Math.cos(a), s, L * yc]; };
  for (let i = 0; i <= n; i++) for (let j = 0; j <= ring; j++) { const p = pos(i, j); P.push(p[0], p[1], p[2]); B.push(0, 0, p[3]); UV.push(i / n, j / ring); }
  for (let i = 0; i <= n; i++) for (let j = 0; j <= ring; j++) {
    const a = pos(Math.min(n, i + 1), j), b = pos(Math.max(0, i - 1), j), c = pos(i, (j + 1) % ring), d = pos(i, (j + ring - 1) % ring), p = pos(i, j);
    const t1 = new THREE.Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]), t2 = new THREE.Vector3(c[0] - d[0], c[1] - d[1], c[2] - d[2]);
    const nr = new THREE.Vector3().crossVectors(t2, t1).normalize(); const out = new THREE.Vector3(0, p[1] - p[4], p[2]); if (nr.dot(out) < 0) nr.negate(); if (!isFinite(nr.x)) nr.set(i < n / 2 ? 1 : -1, 0, 0); Nn.push(nr.x, nr.y, nr.z);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < ring; j++) { const a = i * (ring + 1) + j, b = a + 1, c = a + ring + 1, d = c + 1; I.push(a, c, b, b, c, d); }
  // eyes
  for (const sg of [-1, 1]) {
    const ig = new THREE.IcosahedronGeometry(1, 2); const base = P.length / 3; const [ex, ey, ez, er] = [L * (.5 - eye.t), L * eye.y, sg * L * eye.z, L * eye.r];
    for (let k = 0; k < ig.attributes.position.count; k++) { const x = ig.attributes.position.getX(k), y = ig.attributes.position.getY(k), z = ig.attributes.position.getZ(k); P.push(ex + x * er, ey + y * er, ez + z * er); Nn.push(x, y, z); B.push(2, sg, 0); UV.push(0, 0); }
    for (let k = 0; k < ig.attributes.position.count; k += 3) I.push(base + k, base + k + 1, base + k + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
  return { g, pr };
}
function finGeo(L, fins, pr) {
  const P = [], B = [], UV = [], I = [], Nn = [];
  for (const f of fins) {
    const sides = f.pair ? [-1, 1] : [1]; for (const sg of sides) {
      const n = f.root.length, rows = 4, base = P.length / 3;
      for (let j = 0; j < n; j++) for (let r = 0; r < rows; r++) {
        const u = r / (rows - 1), a = f.root[j], b = f.tip[j];
        P.push(L * (a[0] + (b[0] - a[0]) * u), L * (a[1] + (b[1] - a[1]) * u), L * (a[2] + (b[2] - a[2]) * u) * sg); Nn.push(0, 0, 1); B.push(f.id, u, j / (n - 1)); UV.push(j / (n - 1), u);
      }
      for (let j = 0; j < n - 1; j++) for (let r = 0; r < rows - 1; r++) { const a = base + j * rows + r, b = a + 1, c = a + rows, d = c + 1; I.push(a, b, c, b, d, c); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I); return g;
}
const X = t => .5 - t;
const line = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
const SPECIES = [
  { name: 'tetra', L: 3.7, speed: 9, table: [[0, 0, 0, 0], [.02, .03, .03, .025], [.08, .06, .055, .045], [.2, .1, .085, .06], [.36, .115, .095, .066], [.55, .1, .08, .058], [.75, .065, .05, .04], [.88, .04, .035, .025], [1, .035, .032, .012]], eye: { t: .07, y: .025, z: .048, r: .046 },
    fins: pr => { const top = t => pr(t)[0], bot = t => -pr(t)[1]; return [
      { id: 2, root: line(4, s => [X(.42 + .12 * s), top(.42 + .12 * s), 0]), tip: line(4, s => [X(.42 + .12 * s) - .1 + .04 * s, top(.46) + .12 - .05 * s, 0]) },
      { id: 3, root: line(5, s => [X(.46 + .22 * s), bot(.46 + .22 * s), 0]), tip: line(5, s => [X(.46 + .22 * s) - .06 - .05 * s, bot(.5) - .09 + .05 * s, 0]) },
      { id: 6, root: line(2, s => [X(.74 + .04 * s), top(.75), 0]), tip: line(2, s => [X(.78 + .04 * s) - .03, top(.75) + .035, 0]) },
      { id: 1, root: line(5, s => [X(1), -.032 + .064 * s, 0]), tip: line(5, s => [X(1) - .17 + .09 * Math.abs(s - .5) * 0 - (1 - Math.abs(2 * s - 1)) * .06 * 0 + (Math.abs(2 * s - 1) < .3 ? .1 : 0), -.15 + .3 * s, 0]) },
      { id: 4, pair: 1, root: line(2, s => [X(.2 + .015 * s), -.03, .05]), tip: line(2, s => [X(.2) - .11 - .02 * s, -.065 - .02 * s, .085]) },
      { id: 5, pair: 1, root: line(2, s => [X(.4 + .02 * s), -.085, .03]), tip: line(2, s => [X(.4) - .09, -.14, .05]) }]; } },
  { name: 'rummy', L: 4.0, speed: 10, table: [[0, 0, 0, 0], [.02, .03, .03, .022], [.08, .06, .05, .04], [.22, .095, .08, .055], [.4, .105, .085, .06], [.6, .09, .07, .05], [.76, .06, .05, .036], [.88, .04, .035, .022], [1, .035, .032, .012]], eye: { t: .075, y: .022, z: .043, r: .04 },
    fins: pr => { const top = t => pr(t)[0], bot = t => -pr(t)[1]; return [
      { id: 2, root: line(4, s => [X(.4 + .12 * s), top(.4 + .12 * s), 0]), tip: line(4, s => [X(.4 + .12 * s) - .1 + .03 * s, top(.46) + .11, 0]) },
      { id: 3, root: line(5, s => [X(.46 + .2 * s), bot(.46 + .2 * s), 0]), tip: line(5, s => [X(.46 + .2 * s) - .06, bot(.5) - .09 + .04 * s, 0]) },
      { id: 1, root: line(7, s => [X(1), -.03 + .06 * s, 0]), tip: line(7, s => [X(1) - .2 + (Math.abs(2 * s - 1) < .25 ? .09 : 0), -.17 + .34 * s, 0]) },
      { id: 4, pair: 1, root: line(2, s => [X(.2 + .015 * s), -.03, .045]), tip: line(2, s => [X(.2) - .11, -.065, .08]) },
      { id: 5, pair: 1, root: line(2, s => [X(.4 + .02 * s), -.08, .028]), tip: line(2, s => [X(.4) - .09, -.13, .045]) }]; } },
  { name: 'rasbora', L: 3.6, speed: 8, table: [[0, 0, 0, 0], [.03, .04, .04, .03], [.1, .1, .08, .05], [.3, .16, .125, .06], [.5, .16, .12, .058], [.72, .09, .06, .04], [.88, .045, .035, .025], [1, .04, .035, .012]], eye: { t: .08, y: .03, z: .05, r: .042 },
    fins: pr => { const top = t => pr(t)[0], bot = t => -pr(t)[1]; return [
      { id: 2, root: line(4, s => [X(.4 + .14 * s), top(.4 + .14 * s), 0]), tip: line(4, s => [X(.4 + .14 * s) - .08 + .03 * s, top(.46) + .13, 0]) },
      { id: 3, root: line(6, s => [X(.42 + .3 * s), bot(.42 + .3 * s), 0]), tip: line(6, s => [X(.42 + .3 * s) - .07 - .03 * s, bot(.5) - .11 + .06 * s, 0]) },
      { id: 1, root: line(7, s => [X(1), -.035 + .07 * s, 0]), tip: line(7, s => [X(1) - .2 + (Math.abs(2 * s - 1) < .25 ? .09 : 0), -.18 + .36 * s, 0]) },
      { id: 4, pair: 1, root: line(2, s => [X(.22 + .015 * s), -.04, .05]), tip: line(2, s => [X(.22) - .11, -.08, .085]) },
      { id: 5, pair: 1, root: line(2, s => [X(.42 + .02 * s), -.1, .03]), tip: line(2, s => [X(.42) - .09, -.15, .05]) }]; } },
  { name: 'angel', L: 5.8, speed: 5, table: [[0, 0, 0, 0], [.03, .07, .07, .025], [.1, .2, .19, .045], [.25, .31, .3, .058], [.45, .34, .31, .06], [.62, .27, .24, .055], [.78, .14, .11, .04], [.9, .05, .045, .025], [1, .045, .04, .012]], eye: { t: .07, y: .08, z: .04, r: .035 },
    fins: pr => { const top = t => pr(t)[0], bot = t => -pr(t)[1]; return [
      { id: 2, root: line(10, s => [X(.3 + .5 * s), top(.3 + .5 * s), 0]), tip: line(10, s => { const e = Math.min(1, s * .85 + .1); return [X(.3 + .5 * s) - .08 - .7 * Math.pow(s, 1.3), top(.3 + .5 * s) + 1.0 * Math.pow(Math.sin(Math.PI * e), .9), 0]; }) },
      { id: 3, root: line(10, s => [X(.3 + .5 * s), bot(.3 + .5 * s), 0]), tip: line(10, s => { const e = Math.min(1, s * .85 + .1); return [X(.3 + .5 * s) - .08 - .7 * Math.pow(s, 1.3), bot(.3 + .5 * s) - .95 * Math.pow(Math.sin(Math.PI * e), .9), 0]; }) },
      { id: 1, root: line(5, s => [X(1), -.05 + .1 * s, 0]), tip: line(5, s => [X(1) - .32 + .12 * (1 - Math.abs(2 * s - 1)), -.24 + .48 * s, 0]) },
      { id: 4, pair: 1, root: line(2, s => [X(.2 + .02 * s), -.12, .04]), tip: line(2, s => [X(.2) - .16, -.2, .08]) },
      { id: 5, pair: 1, root: line(2, s => [X(.28 + .015 * s), -.28, .012]), tip: line(2, s => [X(.28) - .12 - .06 * s, -.98, .015]) }]; } },
  { name: 'cory', L: 4.6, speed: 4, table: [[0, 0, 0, 0], [.03, .06, .05, .04], [.1, .13, .06, .1], [.25, .2, .08, .14], [.45, .19, .08, .13], [.65, .14, .07, .09], [.82, .08, .05, .05], [.93, .05, .04, .03], [1, .045, .04, .012]], eye: { t: .1, y: .1, z: .085, r: .034 },
    fins: pr => { const top = t => pr(t)[0], bot = t => -pr(t)[1]; return [
      { id: 2, root: line(4, s => [X(.28 + .13 * s), top(.28 + .13 * s), 0]), tip: line(4, s => [X(.28 + .13 * s) - .1 - .06 * s, top(.3) + .28 - .1 * s, 0]) },
      { id: 3, root: line(3, s => [X(.62 + .08 * s), -.07, 0]), tip: line(3, s => [X(.66) - .06, -.14, 0]) },
      { id: 6, root: line(2, s => [X(.74 + .03 * s), top(.75), 0]), tip: line(2, s => [X(.78), top(.75) + .045, 0]) },
      { id: 1, root: line(5, s => [X(1), -.04 + .08 * s, 0]), tip: line(5, s => [X(1) - .2 + .06 * (1 - Math.abs(2 * s - 1)), -.2 + .4 * s, 0]) },
      { id: 4, pair: 1, root: line(3, s => [X(.17 + .03 * s), -.06, .12]), tip: line(3, s => [X(.17) - .17 - .06 * s, -.1 - .02 * s, .24]) },
      { id: 5, pair: 1, root: line(2, s => [X(.4 + .03 * s), -.09, .06]), tip: line(2, s => [X(.4) - .1, -.15, .1]) }]; } },
];

// ---------- shaders ----------
const FVERT = /* glsl */`
attribute vec3 aB; attribute vec4 iA; attribute vec4 iB; // iA: phase, bend, speed, variant ; iB: spare
uniform float uL; varying vec3 vLoc; varying vec3 vLN; varying vec3 vB; varying vec2 vU; varying float vVar; varying vec3 vNw;
void main(){
 vec3 p=position; float L=uL; float back=clamp(.5-p.x/L,0.,1.); float spd=iA.z; float ph=iA.x;
 float fr=aB.x>=2.5&&aB.x<=5.5 ? aB.y : 0.;
 float freq=5.5+spd*.55; float amp=L*.05*(.18+back*back*1.3)*(.4+.6*min(spd/1.2,1.4));
 float wv=sin(uTime*freq-back*5.5+ph);
 p.z+=amp*wv; p.z+=iA.y*L*.9*back*back;
 p.x-=abs(p.z)*.0;
 if(aB.x>3.5&&aB.x<5.5){ float pect=aB.x<4.5?1.:.5; p.z+=sign(p.z)*fr*fr*L*.1*pect*(.5+.5*sin(uTime*(7.+spd)+ph*2.)); p.y+=fr*L*.03*sin(uTime*(7.+spd)+ph*2.+1.); }
 if(aB.x>1.5&&aB.x<3.5||aB.x>5.5){ p.z+=fr*fr*L*.06*sin(uTime*3.+p.x*6.+ph)*(.4+back); }
 if(aB.x<1.5&&aB.x>.5){ p.z+=fr*L*.02*sin(uTime*4.+ph+fr*3.); }
 vLoc=p; vLN=normal; vB=aB; vU=uv; vVar=iA.w;
 mat3 R=mat3(modelMatrix*instanceMatrix); vNw=normalize(R*normal);
 vec3 wp=(modelMatrix*instanceMatrix*vec4(p,1.)).xyz;
 FINISH(wp) }`;
const FBODY = /* glsl */`
uniform float uL; uniform int uSp; varying vec3 vLoc; varying vec3 vLN; varying vec3 vB; varying vec2 vU; varying float vVar; varying vec3 vNw;
float band(float x,float a,float b,float s){ return smoothstep(a-s,a+s,x)*(1.-smoothstep(b-s,b+s,x)); }
void main(){
 vec3 p=vW; vec3 N=normalize(vNw); float u=vU.x; float d=vB.z; vec3 V=normalize(uCamPos-p);
 bool eye=vB.x>1.5;
 vec3 alb=vec3(.5); float rough=.35; float spec=.9; vec3 emis=vec3(0.); float trans=.0;
 // scales
 float h=0.; float sid=0.; float spark=0.;
 if(!eye){
  float gx=u*uL*5.2, gy=vU.y*uL*(uSp==3?6.:4.5);
  float row=floor(gy); gx+=.5*mod(row,2.); vec2 c=vec2(fract(gx)-.5,fract(gy)-.5); vec2 id=vec2(floor(gx),row);
  float rr=length(vec2(c.x*.9+.1,c.y)); h=1.-smoothstep(.15,.6,rr); sid=hash12(id);
  N=perturbN(N,p,h*.35,.9);
  vec3 rn=normalize(N+(vec3(hash12(id+3.),hash12(id+7.),hash12(id+11.))-.5)*.7);
  vec3 Hh=normalize(waterLightDir(p)+V); spark=pow(max(dot(rn,Hh),0.),90.)*step(.45,sid);
 }
 float lum=0.;
 if(eye){
  float s=vB.y; vec3 ln=normalize(vLN); float ax=ln.z*s; 
  alb=vec3(.02); rough=.08; spec=1.;
  float ring=band(ax,.52,.8,.06); vec3 iris=uSp==3?vec3(.7,.1,.05):(uSp==4?vec3(.6,.5,.2):vec3(.75,.75,.7)); alb=mix(alb,iris,ring*.9); if(ax>.8) alb=vec3(.005);
  alb=mix(alb,vec3(.5),smoothstep(.3,.0,ax)*0.5);
 } else if(uSp==0){ // neon / cardinal
  float tet=vVar; vec3 back=vec3(.07,.075,.06); vec3 sil=vec3(.55,.58,.6);
  alb=mix(back,sil,smoothstep(.55,-.2,d));
  float st=band(d,.28,.0,.05); st=smoothstep(.02,.16,d)*(1.-smoothstep(.34,.5,d))*smoothstep(.04,.12,u)*(1.-smoothstep(.82,.95,u));
  float fres=pow(1.-max(dot(N,V),0.),1.5); vec3 ne=mix(vec3(.05,.45,1.),vec3(.1,1.,.75),fres*.8+.2*sin(uTime*.6+sid*6.));
  float redStart=mix(.12,.45,tet); float red=smoothstep(redStart-.03,redStart+.05,u)*(1.-smoothstep(-.08,.0,d+.0))*0.+smoothstep(redStart-.03,redStart+.05,u)*smoothstep(.0,-.25,d)*(1.-smoothstep(.0,-.7,d)*0.);
  alb=mix(alb,vec3(.85,.05,.03),clamp(red,0.,1.)*smoothstep(.97,.9,u)*.95+clamp(red,0.,1.)*.05*0.);
  alb=mix(alb,vec3(.04,.2,.45),st*.6); emis=ne*st*(1.6+.5*fres);
  alb=mix(alb,vec3(.9,.9,.85),smoothstep(.15,.0,u)*.2); alb*=.8+.4*sid*.3;
  trans=.35; rough=.3;
 } else if(uSp==1){ // rummy nose
  vec3 sil=vec3(.62,.64,.62); vec3 back=vec3(.2,.22,.18); alb=mix(back,sil,smoothstep(.6,-.1,d));
  alb=mix(alb,vec3(.8,.06,.04),(1.-smoothstep(.15,.22,u))*smoothstep(-1.,-.4,d)*.95);
  float ln=band(d,-.05,.12,.06)*smoothstep(.25,.6,u)*(1.-smoothstep(.9,.99,u)); alb=mix(alb,vec3(.04,.04,.05),ln*.8);
  float fres=pow(1.-max(dot(N,V),0.),2.); emis=vec3(.1,.18,.2)*fres*.3; trans=.25; rough=.3;
 } else if(uSp==2){ // harlequin
  vec3 cop=mix(vec3(.9,.33,.1),vec3(.95,.55,.4),smoothstep(-.2,-1.,d)); alb=cop;
  float wedge=smoothstep(.36,.42,u)*(1.-smoothstep(.9,.95,u))*smoothstep(-.55+(u-.4)/.52*.75-.08,-.55+(u-.4)/.52*.75+.08,d);
  alb=mix(alb,vec3(.01),wedge); alb=mix(alb,vec3(.8,.4,.25),smoothstep(.2,.0,u)*.3);
  emis=vec3(.9,.35,.1)*.08*(1.-wedge); trans=.3; rough=.35;
 } else if(uSp==3){ // angelfish
  vec3 sil=mix(vec3(.62,.64,.62),vec3(.85,.8,.65),smoothstep(.3,1.,d)*.5); alb=sil;
  float b1=band(u,.075,.115,.015),b2=band(u,.36,.43,.025),b3=band(u,.7,.76,.02); float bars=max(b1,max(b2,b3)); alb=mix(alb,vec3(.01,.01,.012),bars*.92);
  float fres=pow(1.-max(dot(N,V),0.),2.); emis=vec3(.25,.3,.4)*fres*.15; rough=.25; trans=.15;
 } else { // corydoras panda
  alb=mix(vec3(.82,.76,.66),vec3(.9,.7,.62),smoothstep(0.,-.8,d)*.5);
  float eyeb=band(u,.115,.17,.02)*smoothstep(-.9,-.1,d); float dorsal=band(u,.46,.62,.03)*smoothstep(.0,.3,d); float tail=band(u,.9,1.05,.02);
  alb=mix(alb,vec3(.01),max(eyeb,max(dorsal,tail))*.95); rough=.4; trans=.1;
 }
 Mt m=Mt(alb,rough,spec,trans,emis,.9);
 vec3 c=shadeWater(m,N,p); c+=uLampCol*spark*1.8*(.4+uCausI*.6);
 if(eye){ vec3 Rr=reflect(-V,N); vec3 L=waterLightDir(p); c+=uLampCol*pow(max(dot(Rr,L),0.),220.)*30.*shadowAt(p); }
 c=waterFog(c,p); gl_FragColor=vec4(c,1.); }`;
const FFIN = /* glsl */`
uniform float uL; uniform int uSp; uniform sampler2D tScene; uniform sampler2D tDepth; uniform vec2 uRes;
varying vec3 vLoc; varying vec3 vB; varying vec2 vU; varying float vVar; varying vec3 vNw;
float band(float x,float a,float b,float s){ return smoothstep(a-s,a+s,x)*(1.-smoothstep(b-s,b+s,x)); }
void main(){
 if(gl_FragCoord.z>texture2D(tDepth,gl_FragCoord.xy/uRes).r+1e-6) discard;
 vec3 p=vW; float id=vB.x; float r=vB.y; float u=vB.z; vec3 N=normalize(vNw); if(!gl_FrontFacing) N=-N;
 float rays=.5+.5*cos(u*(id==1.?60.:id==2.||id==3.?42.:22.)*3.14159); rays=mix(.55,1.,rays);
 float memb=1.-smoothstep(.55,1.,r)*.5; float a=.34*rays*memb;
 vec3 col=vec3(.75,.78,.78);
 if(uSp==0){ a*=.6; col=vec3(.7,.7,.72); if(id==3.||id==1.) col=mix(col,vec3(.8,.15,.1),.0); if(id==3.) col=mix(col,vec3(.8,.12,.08),.25*(1.-r)); }
 else if(uSp==1){ col=vec3(.85); if(id==1.){ float lobe=abs(u-.5)*2.; float bands=step(.5,fract(u*6.+.0)); float z=band(r,.25,.7,.06); col=mix(vec3(.95),vec3(.01),z*step(.5,fract((u-.5)*7.+.25))*0.+z*bands); a=.85*memb; } else a*=.7; }
 else if(uSp==2){ col=vec3(.9,.5,.25); a*=1.4; if(id==2.){ col=mix(col,vec3(.02),smoothstep(.55,.0,r)*.0+band(u,.0,.3,.1)*.5);} }
 else if(uSp==3){ col=vec3(.72,.74,.74); a*=1.1; if(id==2.||id==3.){ float bk=band(u,.18,.32,.04)+band(u,.55,.66,.04)*.0; col=mix(col,vec3(.02),bk*.9); a=mix(a,.8,bk); } if(id==5.){ a=.7; col=vec3(.9); } }
 else { col=vec3(.85,.8,.75); if(id==2.){ col=vec3(.02); a=.9; } if(id==4.) a*=.8; }
 Mt m=Mt(col,.5,.2,.9,vec3(0.),1.); vec3 c=shadeWater(m,N,p); c=waterFog(c,p);
 gl_FragColor=vec4(c,clamp(a,0.,.95)); }`;

export class Fish {
  constructor(app) {
    this.app = app; this.groups = []; this.all = []; this.rng = rand(2024);
    const counts = [35, 14, 12, 3, 6];
    SPECIES.forEach((sp, si) => {
      const { g, pr } = bodyParts(sp.L, sp.table, sp.eye); const fg = finGeo(sp.L, sp.fins(pr), pr);
      const n = counts[si]; const iA = new Float32Array(n * 4);
      const attr = new THREE.InstancedBufferAttribute(iA, 4); attr.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('iA', attr); fg.setAttribute('iA', attr);
      const ex = { uL: { value: sp.L }, uSp: { value: si } };
      const bm = mkMat(FVERT, FBODY, ex); const bodyMesh = new THREE.InstancedMesh(g, bm, n); bodyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      addUnder(app.scene, bodyMesh, bm);
      const fm = mkMat(FVERT, FFIN, Object.assign({}, ex, T), { transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
      const finMesh = new THREE.InstancedMesh(fg, fm, n); finMesh.instanceMatrix = bodyMesh.instanceMatrix; finMesh.frustumCulled = false; finMesh.renderOrder = 2; app.trans.add(finMesh);
      const grp = { sp, si, n, attr, bodyMesh, fish: [], target: new THREE.Vector3(), tT: 0 }; this.groups.push(grp);
      const layers = [[10, 26], [24, 38], [30, 43], [22, 42], [0, 0]][si];
      for (let i = 0; i < n; i++) {
        const R = this.rng; const f = { g: grp, i, pos: new THREE.Vector3((R() - .5) * 90, layers[0] + R() * (layers[1] - layers[0]), (R() - .5) * 38), vel: new THREE.Vector3(R() - .5, 0, R() - .5).normalize().multiplyScalar(sp.speed * .6),
          fwd: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0), ph: R() * 6.28, bend: 0, spd: sp.speed * .6, mode: 0, mt: R() * 3, layer: layers, ly: layers[0] + R() * (layers[1] - layers[0]), variant: si === 0 ? (i < 22 ? R() * .1 : .75 + R() * .25) : R(), scare: 0, rise: 0, scale: .92 + R() * .2 };
        if (si === 3) f.scale = .8 + R() * .35; if (si === 4) f.pos.y = 3;
        f.fwd.copy(f.vel).normalize(); grp.fish.push(f); this.all.push(f);
        iA[i * 4] = f.ph; iA[i * 4 + 3] = f.variant;
      }
    });
    this.m4 = new THREE.Matrix4(); this.tmp = new THREE.Vector3(); this.tmp2 = new THREE.Vector3(); this.scareT = 0; this.scareP = new THREE.Vector3();
  }
  scare(x, y, z) { this.scareP.set(x, y, z); this.scareT = 1.6; }
  update(dt, time, food) {
    const R = this.rng, tv = this.tmp, tw = this.tmp2, acc = new THREE.Vector3();
    this.scareT = Math.max(0, this.scareT - dt);
    for (const grp of this.groups) {
      const sp = grp.sp, si = grp.si;
      grp.tT -= dt; if (grp.tT <= 0) { grp.tT = 6 + R() * 8; grp.target.set((R() - .5) * 100, grp.fish[0].layer[0] + R() * (grp.fish[0].layer[1] - grp.fish[0].layer[0]), (R() - .5) * 40); }
      for (const f of grp.fish) {
        const p = f.pos; acc.set(0, 0, 0);
        const school = si <= 2;
        if (school) {
          let cx = 0, cy = 0, cz = 0, ax = 0, ay = 0, az = 0, nn = 0;
          for (const o of grp.fish) { if (o === f) continue; const dx = o.pos.x - p.x, dy = o.pos.y - p.y, dz = o.pos.z - p.z, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < 196) { nn++; cx += o.pos.x; cy += o.pos.y; cz += o.pos.z; ax += o.vel.x; ay += o.vel.y; az += o.vel.z; if (d2 < 9) { const k = (3 - Math.sqrt(d2)) / 3 * 14 / (Math.sqrt(d2) + .1); acc.x -= dx * k; acc.y -= dy * k; acc.z -= dz * k; } } }
          if (nn) { acc.x += (cx / nn - p.x) * .9 + (ax / nn - f.vel.x) * 1.1; acc.y += (cy / nn - p.y) * .9 + (ay / nn - f.vel.y) * 1.1; acc.z += (cz / nn - p.z) * .9 + (az / nn - f.vel.z) * 1.1; }
          acc.x += (grp.target.x - p.x) * .16; acc.z += (grp.target.z - p.z) * .16;
        } else if (si === 3) {
          f.mt -= dt; if (f.mt <= 0) { f.mt = 5 + R() * 8; f.tgt = new THREE.Vector3((R() - .5) * 90, f.layer[0] + R() * (f.layer[1] - f.layer[0]), (R() - .5) * 36); }
          if (f.tgt) { acc.x += (f.tgt.x - p.x) * .35; acc.z += (f.tgt.z - p.z) * .35; f.ly += (f.tgt.y - f.ly) * dt * .3; }
          for (const o of grp.fish) { if (o === f) continue; tv.subVectors(p, o.pos); const d = tv.length(); if (d < 14) acc.addScaledVector(tv, 12 / (d * d + 1)); }
        } else {
          f.mt -= dt; if (f.mt <= 0) { f.mt = 3 + R() * 6; f.tgt = new THREE.Vector3((R() - .5) * 100, 0, (R() - .5) * 42); if (R() < .08) f.rise = 5; }
          if (f.tgt) { acc.x += (f.tgt.x - p.x) * .5; acc.z += (f.tgt.z - p.z) * .5; }
          for (const o of grp.fish) { if (o === f) continue; tv.subVectors(p, o.pos); const d = tv.length(); if (d < 8) acc.addScaledVector(tv, 10 / (d * d + 1)); }
        }
        // layer
        const floor = terrainH(p.x, p.z);
        if (si === 4) { if (f.rise > 0) { f.rise -= dt; f.ly = WL - 6; if (f.rise < 2.5) f.ly = floor + 1; } else f.ly = floor + 1.1; acc.y += (f.ly - p.y) * 3; }
        else { const ly = si === 3 ? f.ly : f.ly + Math.sin(time * .3 + f.ph) * 3; acc.y += (ly - p.y) * .7; }
        // obstacles
        for (const [sx, sy, sz, r] of obstacles.spheres) { tv.set(p.x - sx, p.y - sy, p.z - sz); const d = tv.length(), lim = r + 3.5; if (d < lim) acc.addScaledVector(tv, (lim - d) / (d + .01) * 18); }
        for (const c of obstacles.capsules) { const abx = c[3] - c[0], aby = c[4] - c[1], abz = c[5] - c[2]; const apx = p.x - c[0], apy = p.y - c[1], apz = p.z - c[2];
          let t = (apx * abx + apy * aby + apz * abz) / (abx * abx + aby * aby + abz * abz + 1e-6); t = Math.max(0, Math.min(1, t));
          tv.set(apx - abx * t, apy - aby * t, apz - abz * t); const d = tv.length(), lim = c[6] + 2.5; if (d < lim) acc.addScaledVector(tv, (lim - d) / (d + .01) * 14); }
        if (si !== 4 && p.y < floor + 2.5) acc.y += (floor + 2.5 - p.y) * 10;
        const mx = 57 - 3, mz = 22.5;
        if (p.x > mx - 2) acc.x -= (p.x - (mx - 2)) * 6; if (p.x < -mx + 2) acc.x -= (p.x - (-mx + 2)) * 6;
        if (p.z > mz - 2) acc.z -= (p.z - (mz - 2)) * 7; if (p.z < -mz + 2) acc.z -= (p.z - (-mz + 2)) * 7;
        if (p.y > WL - 5) acc.y -= (p.y - (WL - 5)) * 8;
        // food
        let boost = 0;
        if (food && si !== 3 || (food && si === 3)) { const fl = food.nearest(p, si === 4); if (fl) { tv.subVectors(fl.pos, p); const d = tv.length(); if (d < 45 || fl.pos.y > p.y - 40) { acc.addScaledVector(tv.normalize(), 22); boost = 1; if (d < 1.3) food.eat(fl); } } }
        // scare
        if (this.scareT > 0) { tv.subVectors(p, this.scareP); const d = tv.length(); if (d < 55) { acc.addScaledVector(tv.normalize(), 90 * this.scareT / 1.6 * (1 - d / 60)); f.mode = 1; f.mt = .6; boost = 2; } }
        // dart / glide
        f.mt -= dt * (si > 3 ? .3 : 1);
        let target = sp.speed * f.scale * (.55 + .2 * Math.sin(time * .5 + f.ph));
        if (si === 4) target = sp.speed * .55;
        if (f.mode === 1) { target *= (si === 3 ? 1.6 : 2.5); if (f.mt <= 0) { f.mode = 0; f.mt = 1 + R() * 2.5; } } else if (f.mode === 0 && f.mt <= 0 && R() < dt * 1.2 && si !== 4) { f.mode = 1; f.mt = .2 + R() * .35; }
        if (boost) target = sp.speed * (boost === 2 ? 3.4 : 1.7);
        f.vel.addScaledVector(acc, dt);
        let spd = f.vel.length(); const k = target > spd ? 4 : 1.2; spd += (target - spd) * Math.min(1, dt * k);
        if (spd < .3) { f.vel.set(f.fwd.x, 0, f.fwd.z); spd = .3; }
        f.vel.setLength(spd);
        // limit vertical fraction
        if (Math.abs(f.vel.y) > spd * .55) f.vel.y = Math.sign(f.vel.y) * spd * .55;
        p.addScaledVector(f.vel, dt);
        p.x = Math.max(-58.3, Math.min(58.3, p.x)); p.z = Math.max(-23.8, Math.min(23.8, p.z)); p.y = Math.max(floor + (si === 4 ? .7 : 1.4), Math.min(WL - 2.5, p.y));
        // orientation
        const old = f.fwd.clone(); tw.copy(f.vel).normalize(); f.fwd.lerp(tw, Math.min(1, dt * 7)).normalize();
        const yaw = (old.z * f.fwd.x - old.x * f.fwd.z) / Math.max(dt, 1e-3); // + -> turning toward -z in local frame
        const bt = THREE.MathUtils.clamp(-yaw * .03, -.5, .5) * (si === 3 ? .5 : 1); f.bend += (bt - f.bend) * Math.min(1, dt * 6);
        f.spd = spd; 
        const worldUp = tw.set(0, 1, 0); let up = f.up.copy(worldUp).addScaledVector(f.fwd, -f.fwd.y);
        // roll with turn
        const roll = THREE.MathUtils.clamp(yaw * .05, -.35, .35) * (si === 3 ? .3 : 1);
        const zax = new THREE.Vector3().crossVectors(f.fwd, up.normalize()).normalize();
        up.addScaledVector(zax, Math.sin(roll)).normalize(); const z2 = new THREE.Vector3().crossVectors(f.fwd, up).normalize();
        const s = sp.L * 0 + f.scale; this.m4.makeBasis(f.fwd.clone().multiplyScalar(s), up.clone().multiplyScalar(s), z2.multiplyScalar(s)); this.m4.setPosition(p);
        grp.bodyMesh.setMatrixAt(f.i, this.m4);
        const ia = grp.attr.array; ia[f.i * 4] = f.ph + time * 0; ia[f.i * 4 + 1] = f.bend; ia[f.i * 4 + 2] = spd / sp.speed * (si === 4 ? .8 : 1) * 1.1 + (f.mode ? .6 : 0);
      }
      grp.bodyMesh.instanceMatrix.needsUpdate = true; grp.attr.needsUpdate = true;
    }
  }
}
