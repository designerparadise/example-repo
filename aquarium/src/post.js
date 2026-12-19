import * as THREE from 'three';
import { U, WL } from './core.js';
import { COMMON, FS_VERT } from './glsl.js';
import { SURF } from './sim.js';

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
const fsScene = new THREE.Scene(); fsScene.add(quad); const fsCam = new THREE.Camera();
const fsMat = (frag, uniforms, o = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false, ...o });
const rtOpts = (extra = {}) => ({ type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...extra });

const SAFE = /* glsl */`vec3 SAFE(vec3 c){ return (any(isnan(c))||any(isinf(c)))?vec3(0.):clamp(c,0.,400.); }`;
const LIN = SAFE + /* glsl */`uniform sampler2D tDepth; uniform vec2 uNF; float linZ(float d){ return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-(2.*d-1.)*(uNF.y-uNF.x)); }`;

export class Post {
  constructor(renderer) {
    this.r = renderer; this.q = { msaa: 4, volSteps: 24, volScale: .5, dof: 20, bloom: true };
    this.size = new THREE.Vector2(1, 1);
    this.uVol = { tDepth: { value: null }, uInvVP: { value: new THREE.Matrix4() }, uSteps: { value: 24 }, uNF: { value: new THREE.Vector2(2, 600) }, uJit: { value: 0 } };
    this.matVol = new THREE.ShaderMaterial({
      uniforms: Object.assign({}, U, this.uVol), vertexShader: FS_VERT, depthTest: false, depthWrite: false,
      fragmentShader: '#define FRAG\n' + COMMON + `varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uInvVP; uniform int uSteps; uniform float uJit;
      float hg(float c,float g){ return (1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*c,1.5)); }
      void main(){
       float d=texture2D(tDepth,vUv).r; vec4 w=uInvVP*vec4(vUv*2.-1.,d*2.-1.,1.); w/=w.w;
       vec3 o=uCamPos; vec3 dv=w.xyz-o; float len=length(dv); vec3 dir=dv/len; if(d>=.99999) len=2000.;
       vec3 inv=1./(dir+vec3(1e-6)); vec3 t0v=(vec3(-60.,0.,-25.)-o)*inv,t1v=(vec3(60.,WL,25.)-o)*inv;
       vec3 tn=min(t0v,t1v),tf=max(t0v,t1v); float a=max(max(max(tn.x,tn.y),tn.z),0.),b=min(min(min(tf.x,tf.y),tf.z),len);
       if(b<=a){gl_FragColor=vec4(0.);return;}
       float ds=(b-a)/float(uSteps); float jit=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+uJit)*43758.5453);
       vec3 acc=vec3(0.);
       for(int i=0;i<64;i++){ if(i>=uSteps)break; float t=a+(float(i)+jit)*ds; vec3 p=o+dir*t;
        float sh=shadowAt(p); vec3 L=waterLightDir(p); vec3 caus=causticsAt(p,L,2.5); vec3 att=waterAtten(WL-p.y,L.y);
        float ph=hg(dot(L,dir),.45)*4.+.35;
        vec3 Tv=exp(-vec3(.0065,.0022,.0032)*(t-a));
        acc+=uLampCol*att*sh*mix(vec3(1.),caus,.9*uCausI)*ph*Tv*ds*.0042;
       }
       gl_FragColor=vec4(acc,1.); }` });
    this.matComp = fsMat(SAFE + `varying vec2 vUv; uniform sampler2D tA; uniform sampler2D tV; void main(){ gl_FragColor=vec4(SAFE(texture2D(tA,vUv).rgb)+SAFE(texture2D(tV,vUv).rgb),1.); }`, { tA: { value: null }, tV: { value: null } });
    this.uDof = { tC: { value: null }, tDepth: { value: null }, uNF: this.uVol.uNF, uFocus: { value: 170 }, uAp: { value: 1 }, uTaps: { value: 20 }, uRes: { value: new THREE.Vector2() } };
    this.matDof = fsMat(LIN + `varying vec2 vUv; uniform sampler2D tC; uniform float uFocus,uAp; uniform int uTaps; uniform vec2 uRes;
      float coc(float z){ return clamp(uAp*abs(z-uFocus)/z*uRes.y*.012,0.,uRes.y*.022); }
      void main(){ vec4 c=vec4(SAFE(texture2D(tC,vUv).rgb),1.); float zc=linZ(texture2D(tDepth,vUv).r); float cc=coc(zc);
       vec3 acc=c.rgb; float ws=1.; float mr=uRes.y*.022;
       if(uTaps>0){
        for(int i=0;i<40;i++){ if(i>=uTaps)break; float fi=(float(i)+.5)/float(uTaps); float r=sqrt(fi); float an=float(i)*2.39996;
         vec2 off=vec2(cos(an),sin(an))*r; vec2 uv=vUv+off*mr/uRes*max(cc,mr*.5*step(.5,uAp)*0.+0.);
         // radius depends on max of centre coc and sample coc: use sample coc test
         vec2 uv2=vUv+off*mr/uRes; float zs=linZ(texture2D(tDepth,uv2).r); float cs=coc(zs); float dist=r*mr;
         float w=smoothstep(dist-1.,dist+1.,max(cs,0.))* (zs<zc? 1.: smoothstep(0.,2.,cc));
         vec3 sc=SAFE(texture2D(tC,uv2).rgb); w*=1.+dot(sc,vec3(.3,.59,.11))*.12; acc+=sc*w; ws+=w; }
       }
       gl_FragColor=vec4(acc/ws,1.); }`, this.uDof);
    this.uBlur = { tS: { value: null }, uTexel: { value: new THREE.Vector2() }, uPre: { value: 0 } };
    this.matDown = fsMat(SAFE + `varying vec2 vUv; uniform sampler2D tS; uniform vec2 uTexel; uniform float uPre;
      vec3 pre(vec3 c){ float l=dot(c,vec3(.3,.59,.11)); return c*(.12+smoothstep(.8,3.5,l)*1.3)*min(1.,40./(l+1.)); }
      void main(){ vec2 t=uTexel; vec3 s=vec3(0.);
       s+=texture2D(tS,vUv+t*vec2(-1.,-1.)).rgb; s+=texture2D(tS,vUv+t*vec2(1.,-1.)).rgb; s+=texture2D(tS,vUv+t*vec2(-1.,1.)).rgb; s+=texture2D(tS,vUv+t*vec2(1.,1.)).rgb; s*=.25;
       s=SAFE(s); if(uPre>.5) s=pre(s); gl_FragColor=vec4(s,1.); }`, this.uBlur);
    this.matUp = fsMat(`varying vec2 vUv; uniform sampler2D tS; uniform vec2 uTexel;
      void main(){ vec2 t=uTexel; vec3 s=texture2D(tS,vUv).rgb*4.; s+=texture2D(tS,vUv+vec2(t.x,0.)).rgb*2.; s+=texture2D(tS,vUv-vec2(t.x,0.)).rgb*2.; s+=texture2D(tS,vUv+vec2(0.,t.y)).rgb*2.; s+=texture2D(tS,vUv-vec2(0.,t.y)).rgb*2.;
       s+=texture2D(tS,vUv+t).rgb+texture2D(tS,vUv-t).rgb+texture2D(tS,vUv+vec2(t.x,-t.y)).rgb+texture2D(tS,vUv+vec2(-t.x,t.y)).rgb; gl_FragColor=vec4(s/16.*.9,1.); }`, this.uBlur, { blending: THREE.AdditiveBlending });
    this.uFin = { tC: { value: null }, tB: { value: null }, uBloom: { value: .5 }, uExp: { value: 1 }, uTime: U.uTime, uRes: { value: new THREE.Vector2() }, uGrain: { value: .02 }, uFade: { value: 1 } };
    this.matFin = fsMat(SAFE + `varying vec2 vUv; uniform sampler2D tC; uniform sampler2D tB; uniform float uBloom,uExp,uTime,uGrain,uFade; uniform vec2 uRes;
      vec3 aces(vec3 x){ x*=.6; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      float h(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
      void main(){ vec3 c=SAFE(texture2D(tC,vUv).rgb); vec3 b=SAFE(texture2D(tB,vUv).rgb); c+=b*uBloom; c*=uExp;
       vec2 q=vUv-.5; float vig=1.-dot(q,q*vec2(1.,1.2))*1.15; c*=clamp(vig,0.,1.); c*=mix(1.,smoothstep(.9,.25,length(q)),.25);
       c=aces(c); c=pow(c,vec3(1./2.2));
       float g=h(gl_FragCoord.xy+fract(uTime)*91.)+h(gl_FragCoord.xy*1.7+fract(uTime*1.3)*57.)-1.; c+=g*uGrain;
       gl_FragColor=vec4(c*uFade,1.); }`, this.uFin);
    this.targets = {};
  }
  pass(mat, target) { quad.material = mat; this.r.setRenderTarget(target); this.r.render(fsScene, fsCam); }
  resize(w, h, q) {
    this.q = q; this.size.set(w, h);
    for (const k in this.targets) this.targets[k].dispose();
    const dt = new THREE.DepthTexture(w, h); dt.type = THREE.UnsignedIntType; dt.minFilter = dt.magFilter = THREE.NearestFilter;
    this.rtA = new THREE.WebGLRenderTarget(w, h, rtOpts({ samples: q.msaa, depthBuffer: true, depthTexture: dt }));
    this.rtB = new THREE.WebGLRenderTarget(w, h, rtOpts()); this.rtC = new THREE.WebGLRenderTarget(w, h, rtOpts());
    const vw = Math.max(2, Math.round(w * q.volScale)), vh = Math.max(2, Math.round(h * q.volScale)); this.rtV = new THREE.WebGLRenderTarget(vw, vh, rtOpts());
    this.bloom = []; let bw = w >> 1, bh = h >> 1;
    for (let i = 0; i < 6; i++) { this.bloom.push(new THREE.WebGLRenderTarget(Math.max(2, bw), Math.max(2, bh), rtOpts())); bw >>= 1; bh >>= 1; }
    this.targets = { A: this.rtA, B: this.rtB, C: this.rtC, V: this.rtV }; this.bloom.forEach((t, i) => this.targets['b' + i] = t);
    this.uFin.uRes.value.set(w, h); this.uDof.uRes.value.set(w, h);
  }
  // after opaque scene is in rtA
  volume(cam, dt, time) {
    this.uVol.tDepth.value = this.rtA.depthTexture; this.uVol.uInvVP.value.copy(cam.projectionMatrixInverse).premultiply(cam.matrixWorld);
    this.uVol.uNF.value.set(cam.near, cam.far); this.uVol.uSteps.value = this.q.volSteps; this.uVol.uJit.value = time * 13.7 % 100;
    this.matVol.uniforms.uSteps = this.uVol.uSteps;
    if (this.q.volSteps > 0) this.pass(this.matVol, this.rtV); else { this.r.setRenderTarget(this.rtV); this.r.setClearColor(0, 1); this.r.clear(); }
    this.matComp.uniforms.tA.value = this.rtA.texture; this.matComp.uniforms.tV.value = this.rtV.texture; this.pass(this.matComp, this.rtB);
  }
  finish(focus, ap, bloomOn, expo) {
    let src = this.rtB;
    if (this.q.dof > 0) { this.uDof.tC.value = this.rtB.texture; this.uDof.tDepth.value = this.rtA.depthTexture; this.uDof.uFocus.value = focus; this.uDof.uAp.value = ap; this.uDof.uTaps.value = this.q.dof; this.pass(this.matDof, this.rtC); src = this.rtC; }
    let bl = this.bloom;
    if (bloomOn) {
      let prev = src, first = true;
      for (let i = 0; i < bl.length; i++) { this.uBlur.tS.value = prev.texture; this.uBlur.uTexel.value.set(.5 / prev.width, .5 / prev.height); this.uBlur.uPre.value = first ? 1 : 0; this.pass(this.matDown, bl[i]); prev = bl[i]; first = false; }
      for (let i = bl.length - 1; i > 0; i--) { this.uBlur.tS.value = bl[i].texture; this.uBlur.uTexel.value.set(1 / bl[i].width, 1 / bl[i].height); this.pass(this.matUp, bl[i - 1]); }
    }
    this.uFin.tC.value = src.texture; this.uFin.tB.value = bl[0].texture; this.uFin.uBloom.value = bloomOn ? .55 : 0; this.uFin.uExp.value = expo;
    this.pass(this.matFin, null);
  }
}
