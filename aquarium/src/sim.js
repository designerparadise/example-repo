import * as THREE from 'three';
import { U, WL, mkMat } from './core.js';
import { FS_VERT } from './glsl.js';

export const SURF = /* glsl */`
vec2 simUV(vec2 xz){return (xz+vec2(60.,25.))/vec2(120.,50.);}
uniform float uFlow;
vec3 surfN(vec2 xz, out float h, bool men){
 vec2 uv=simUV(xz);vec2 e=vec2(1./256.,1./128.);
 vec4 c=texture2D(tSim,uv);
 float l=texture2D(tSim,uv-vec2(e.x,0.)).r,r=texture2D(tSim,uv+vec2(e.x,0.)).r,d=texture2D(tSim,uv-vec2(0.,e.y)).r,u=texture2D(tSim,uv+vec2(0.,e.y)).r;
 vec2 g=vec2(r-l,u-d)/(2.*.469);
 h=c.r;
 const vec2 D0=vec2(.96,.28),D1=vec2(-.6,.8),D2=vec2(.2,-.98),D3=vec2(-.9,-.43),D4=vec2(.55,.83);
 float t=uTime;
 float k;float ph;
 ph=dot(D0,xz)*.9-t*2.6; h+=.05*uFlow*sin(ph); g+=.05*.9*uFlow*cos(ph)*D0;
 ph=dot(D1,xz)*1.35-t*3.3; h+=.035*uFlow*sin(ph); g+=.035*1.35*uFlow*cos(ph)*D1;
 ph=dot(D2,xz)*.5-t*1.6; h+=.09*uFlow*sin(ph); g+=.09*.5*uFlow*cos(ph)*D2;
 ph=dot(D3,xz)*2.1-t*4.1; h+=.018*uFlow*sin(ph); g+=.018*2.1*uFlow*cos(ph)*D3;
 ph=dot(D4,xz)*3.3-t*5.0; h+=.008*uFlow*sin(ph); g+=.008*3.3*uFlow*cos(ph)*D4;
 if(men){vec2 ed=vec2(60.-abs(xz.x),25.-abs(xz.y));float ee=min(ed.x,ed.y);float hm=.5*exp(-ee/.5);h+=hm;
  vec2 dir=ed.x<ed.y?vec2(sign(xz.x),0.):vec2(0.,sign(xz.y));g+=dir*hm/.5;}
 return normalize(vec3(-g.x,1.,-g.y));}
`;

export class WaterSim {
  constructor(renderer) {
    this.r = renderer; const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping };
    this.a = new THREE.WebGLRenderTarget(256, 128, o); this.b = new THREE.WebGLRenderTarget(256, 128, o);
    this.drops = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 0));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tS: { value: null }, uDrops: { value: this.drops } }, vertexShader: FS_VERT, depthTest: false, depthWrite: false,
      fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tS; uniform vec4 uDrops[8];
      void main(){ vec2 e=vec2(1./256.,1./128.); vec4 s=texture2D(tS,vUv);
       float avg=(texture2D(tS,vUv+vec2(e.x,0.)).r+texture2D(tS,vUv-vec2(e.x,0.)).r+texture2D(tS,vUv+vec2(0.,e.y)).r+texture2D(tS,vUv-vec2(0.,e.y)).r)*.25;
       float v=s.g+(avg-s.r)*1.9; v*=.9925; float h=s.r+v;
       vec2 p=(vUv-.5)*vec2(120.,50.);
       for(int i=0;i<8;i++){ if(uDrops[i].w==0.) continue; vec2 d=p-uDrops[i].xy; float q=dot(d,d)/(uDrops[i].z*uDrops[i].z); h+=uDrops[i].w*exp(-q); }
       h=clamp(h,-1.5,1.5); gl_FragColor=vec4(h,v,0.,1.); }` });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.Camera();
    this.queue = []; this.acc = 0; U.tSim.value = this.a.texture;
  }
  drop(x, z, r = 1.6, s = .35) { this.queue.push([x, z, r, s]); }
  step(dt) {
    this.acc = Math.min(this.acc + dt, 1 / 20); let n = 0;
    while (this.acc >= 1 / 60) {
      this.acc -= 1 / 60;
      this.drops.forEach(d => d.set(0, 0, 1, 0));
      for (let i = 0; i < 8 && this.queue.length; i++) { const q = this.queue.shift(); this.drops[i].set(q[0], q[1], q[2], q[3]); }
      this.mat.uniforms.tS.value = this.a.texture;
      this.r.setRenderTarget(this.b); this.r.render(this.scene, this.cam);
      const t = this.a; this.a = this.b; this.b = t; n++;
    }
    if (this.queue.length > 40) this.queue.length = 40;
    U.tSim.value = this.a.texture;
  }
}

export class Caustics {
  constructor(renderer, grid = [256, 128]) {
    this.r = renderer;
    this.rt = new THREE.WebGLRenderTarget(1024, 512, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); this.meshes = [];
    this.setGrid(grid); U.tCaus.value = this.rt.texture;
  }
  setGrid(grid) {
    this.meshes.forEach(m => { this.scene.remove(m); m.geometry.dispose(); }); this.meshes = [];
    const g = new THREE.PlaneGeometry(120, 50, grid[0], grid[1]); g.rotateX(-Math.PI / 2);
    const iors = [1.325, 1.335, 1.352], cols = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.ShaderMaterial({
        uniforms: Object.assign({}, U, { uIor: { value: iors[i] }, uCh: { value: new THREE.Vector3(...cols[i]) }, uFlow: U.uFlow }),
        blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
        vertexShader: '#define VERT\n' + COMMON_C + SURF + /* glsl */`
        uniform float uIor; varying vec3 vOld; varying vec3 vNew; varying float vCos;
        void main(){ vec2 xz=position.xz; float h; vec3 N=surfN(xz,h,false);
         vec3 P=vec3(xz.x,WL+h,xz.y); vec3 din=normalize(P-lampQ(P)); vec3 r=refract(din,N,1./uIor);
         float t=(P.y-9.)/max(-r.y,.05); vec3 hit=P+r*t; vOld=vec3(xz.x,0.,xz.y); vNew=hit; vCos=max(-din.y,0.);
         gl_Position=vec4(hit.x/60.,hit.z/25.,0.,1.); }`,
        fragmentShader: /* glsl */`varying vec3 vOld; varying vec3 vNew; varying float vCos; uniform vec3 uCh;
        void main(){ float oa=length(dFdx(vOld))*length(dFdy(vOld)); float na=length(dFdx(vNew))*length(dFdy(vNew));
         float I=clamp(oa/max(na,1e-7),0.,14.)*vCos*1.05; gl_FragColor=vec4(uCh*I,1.); }` });
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; this.scene.add(mesh); this.meshes.push(mesh);
    }
  }
  render() {
    this.r.setRenderTarget(this.rt); this.r.setClearColor(0x000000, 0); this.r.clear(); this.r.render(this.scene, this.cam);
  }
}
import { COMMON } from './glsl.js';
const COMMON_C = COMMON;
