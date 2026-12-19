import * as THREE from 'three';
import { U, WL, mkMat, addUnder, rand, terrainH, pathX } from './core.js';
import { T } from './tank.js';

const DT = `uniform sampler2D tDepth; uniform vec2 uRes; uniform float uPx;`;
export class FX {
  constructor(app) {
    this.app = app; this.rng = rand(555); this.time = 0;
    this.bubbleN = 420; this.bubbles = Array.from({ length: this.bubbleN }, () => ({ on: false, p: new THREE.Vector3(), v: 0, r: .2, ph: 0, big: 0 }));
    this.bAcc = 0; this.pearlAcc = 0; this.enabled = true; this.dens = 1;
    this.pearlSpots = [[-30, -15, 14], [36, -14, 12], [14, -15, 10], [-18, -20, 12], [-52, -12, 8], [23, -19, 12]].map(([x, z, dy]) => [x, terrainH(x, z) + dy, z]);
    this.airstone = [46, terrainH(46, -16) + 1, -16];
    // bubbles mesh (transparent)
    const g = new THREE.IcosahedronGeometry(1, 2);
    const m = mkMat(`varying vec3 vN; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vN=normalize(mat3(modelMatrix*instanceMatrix)*normal); FINISH(w.xyz) }`,
      DT + `varying vec3 vN; void main(){ if(gl_FragCoord.z>texture2D(tDepth,gl_FragCoord.xy/uRes).r+1e-6) discard;
       vec3 N=normalize(vN); vec3 V=normalize(uCamPos-vW); float nv=max(dot(N,V),0.); float F=.03+.97*pow(1.-nv,4.);
       vec3 R=reflect(-V,N); vec3 L=waterLightDir(vW);
       float up=smoothstep(-.4,.9,R.y); vec3 att=waterAtten(max(WL-vW.y,0.),L.y);
       vec3 env=mix(vec3(.01,.025,.03),vec3(.35,.7,.65)*uLampCol*att*.55+uAmbCol*2.,up);
       vec3 c=env*F*2.2+uLampCol*att*pow(max(dot(R,L),0.),90.)*22.;
       c+=uLampCol*att*pow(max(dot(-R,L),0.),60.)*3.*(1.-nv);
       c=waterFog(c,vW); float a=clamp(F*1.15+.05+pow(max(dot(R,L),0.),90.)*2.,0.,1.); gl_FragColor=vec4(c,a); }`, T, { transparent: true, depthWrite: false, depthTest: false });
    this.bmesh = new THREE.InstancedMesh(g, m, this.bubbleN); this.bmesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.bmesh.frustumCulled = false; this.bmesh.renderOrder = 3; app.trans.add(this.bmesh);
    this.dummy = new THREE.Object3D();
    // particles
    const mkPoints = (n, vert, frag, blending) => {
      const pos = new Float32Array(n * 3), seed = new Float32Array(n); const r = this.rng; for (let i = 0; i < n; i++) { seed[i] = r(); pos[i * 3] = r(); pos[i * 3 + 1] = r(); pos[i * 3 + 2] = r(); }
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.setAttribute('aS', new THREE.BufferAttribute(seed, 1));
      const mm = mkMat(vert, frag, Object.assign({ uPx: { value: 800 } }, T), { transparent: true, depthWrite: false, depthTest: false, blending });
      const pts = new THREE.Points(gg, mm); pts.frustumCulled = false; pts.renderOrder = 4; app.trans.add(pts); return pts;
    };
    const PF = DT + `varying float vA; varying vec3 vCol; varying float vSz; void main(){ if(gl_FragCoord.z>texture2D(tDepth,gl_FragCoord.xy/uRes).r+1e-6) discard; vec2 q=gl_PointCoord-.5; float d=length(q)*2.; float a=smoothstep(1.,.2,d)*vA; gl_FragColor=vec4(vCol*a,a); }`;
    this.dust = mkPoints(1600, `attribute float aS; varying float vA; varying vec3 vCol; uniform float uPx;
      void main(){ float t=uTime; vec3 b=vec3(position.x*116.-58.,position.y*(WL-6.)+3.,position.z*46.-23.);
       vec3 w=vec3(sin(t*.09+aS*40.),sin(t*.07+aS*23.),cos(t*.08+aS*31.))*5.+vec3(t*.35+aS*100.,0.,0.); b.x=mod(b.x+60.+w.x*0.+t*.35,120.)-60.; b+=vec3(0.,w.y,w.z)*.8;
       b.y=clamp(b.y,1.,WL-1.);
       vec3 L=waterLightDir(b); float sh=shadowAt(b); vec3 cs=causticsAt(b,L,1.2); vec3 att=waterAtten(WL-b.y,L.y);
       float tw=.55+.45*sin(t*(1.5+aS*3.)+aS*60.); vec3 lit=uLampCol*att*sh*(.35+cs*cs*1.3)*tw;
       vA=.5; vCol=lit*2.2+uAmbCol*.4; vec4 mv=viewMatrix*vec4(b,1.); gl_Position=projectionMatrix*mv; gl_PointSize=max(1.,uPx*(.07+.06*aS)/-mv.z); vW=b; }`, PF, THREE.AdditiveBlending);
    this.mist = mkPoints(1800, `attribute float aS; varying float vA; varying vec3 vCol; uniform float uPx; uniform float uMist; uniform float uFlow;
      void main(){ float life=14.; float ag=mod(uTime*.9+aS*life*7.,life); float k=ag/life;
       vec3 e=vec3(-51.,20.,-11.); vec3 b=e+vec3(2.2+4.*cos(aS*40.),2.4,.0)*ag*.7+vec3(sin(aS*50.+ag*.6)*1.2,0.,cos(aS*30.+ag*.5)*1.2)*(.4+ag*.3)+vec3(0.,ag*1.1*(.5+fract(aS*17.)),0.);
       b.x+=uFlow*ag*.9; b.y=min(b.y,WL-1.);
       vec3 L=waterLightDir(b); float sh=shadowAt(b); vec3 cs=causticsAt(b,L,1.5); vec3 att=waterAtten(WL-b.y,L.y);
       vA=(1.-k)*smoothstep(0.,.05,k)*uMist*.7; vCol=uLampCol*att*sh*(.4+cs*1.2)*1.5+uAmbCol; vec4 mv=viewMatrix*vec4(b,1.); gl_Position=projectionMatrix*mv; gl_PointSize=max(1.,uPx*(.07+.07*fract(aS*13.))/-mv.z); vW=b; }`, PF, THREE.AdditiveBlending);
    this.mist.material.uniforms.uMist = { value: 1 };
    this.mist.material.uniforms.uFlow = U.uFlow;
    // food
    this.food = new FoodSys(app);
  }
  setDensity(d) { this.dens = d; this.dust.geometry.setDrawRange(0, Math.floor(1600 * d)); this.mist.geometry.setDrawRange(0, Math.floor(1800 * d)); }
  spawn(x, y, z, r, v, big = 0) { const b = this.bubbles.find(b => !b.on); if (!b) return; b.on = true; b.p.set(x, y, z); b.r = r; b.v = v; b.ph = this.rng() * 6.28; b.big = big; }
  update(dt, time) {
    this.time = time; const R = this.rng, sim = this.app.sim;
    this.dust.material.uniforms.uPx.value = this.mist.material.uniforms.uPx.value = this.app.r.domElement.height * .5 / Math.tan(this.app.cam.fov * Math.PI / 360) * (this.app.post.size.y / this.app.r.domElement.height || 1);
    // filter outflow ripples
    this.fa = (this.fa || 0) + dt; while (this.fa > .1) { this.fa -= .1; sim.drop(-53 + R() * 2, -21 + R() * 2, 1.1, .05 * (.5 + R())); }
    if (this.app.bubblesOn) {
      this.bAcc += dt * 20; while (this.bAcc > 1) { this.bAcc--; const s = .12 + R() * R() * .3; this.spawn(this.airstone[0] + (R() - .5) * 1.4, this.airstone[1], this.airstone[2] + (R() - .5) * 1.4, s, 14 + s * 45 + R() * 4); }
      this.pearlAcc += dt * 5 * this.dens; while (this.pearlAcc > 1) { this.pearlAcc--; const sp = this.pearlSpots[Math.floor(R() * this.pearlSpots.length)]; this.spawn(sp[0] + (R() - .5), sp[1] + (R() - .5), sp[2] + (R() - .5), .04 + R() * .05, 7 + R() * 4, 1); }
    }
    this.mist.material.uniforms.uMist.value = this.app.bubblesOn ? 1 : .0;
    const d = this.dummy; let i = 0;
    for (const b of this.bubbles) {
      if (b.on) {
        b.p.y += b.v * dt; const wob = Math.min(1, (b.p.y - this.airstone[1]) / 25); b.ph += dt * (4 + 8 * b.r);
        b.p.x += Math.sin(b.ph) * dt * (.7 + b.r * 4) * (b.big ? .3 : 1) + dt * .5 * U.uFlow.value; b.p.z += Math.cos(b.ph * .9) * dt * (.6 + b.r * 3) * (b.big ? .3 : 1);
        if (b.p.y > WL - .2 + b.r) { b.on = false; if (!b.big || R() < .3) sim.drop(b.p.x, b.p.z, .8 + b.r * 2, .08 + b.r * .6); if (!b.big && this.app.audio) this.app.audio.pop(b.r); }
        d.position.copy(b.p); const s = b.r * (1 + (b.p.y / WL) * .5); d.scale.set(s * (1 + .08 * Math.sin(b.ph * 2)), s * (1 - .08 * Math.sin(b.ph * 2)), s); d.updateMatrix(); this.bmesh.setMatrixAt(i, d.matrix);
      } else { d.scale.setScalar(0); d.position.set(0, -100, 0); d.updateMatrix(); this.bmesh.setMatrixAt(i, d.matrix); }
      i++;
    }
    this.bmesh.instanceMatrix.needsUpdate = true;
    this.food.update(dt, time, sim);
  }
}

class FoodSys {
  constructor(app) {
    this.app = app; this.N = 80; this.list = []; this.rng = rand(9);
    const g = new THREE.CylinderGeometry(.5, .5, .08, 7); const m = mkMat(`varying vec3 vN; varying float vS; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vN=normalize(mat3(modelMatrix*instanceMatrix)*normal); vS=instanceMatrix[3][0]; FINISH(w.xyz) }`,
      `varying vec3 vN; varying float vS; void main(){ vec3 p=vW; float h=hash11(floor(vS*13.)); vec3 alb=mix(vec3(.55,.28,.08),vec3(.7,.5,.1),h); if(h>.8) alb=vec3(.55,.12,.06);
       Mt m=Mt(alb*(.8+.4*vnoise(p*9.)),.6,.3,.5,vec3(0.),1.); vec3 c; vec3 N=normalize(vN);
       if(p.y>WL-.3){ vec3 L=normalize(lampQ(p)-p); c=alb*(uLampCol*uLampOn*max(dot(N,L),0.)*1.2+uAmbCol*2.)+roomEnv(p,reflect(normalize(p-uCamPos),N))*.05; }
       else { c=shadeWater(m,N,p); c=waterFog(c,p); } gl_FragColor=vec4(c,1.); }`);
    this.mesh = new THREE.InstancedMesh(g, m, this.N); this.mesh.frustumCulled = false; this.mesh.layers.set(1); app.scene.add(this.mesh); this.dummy = new THREE.Object3D();
    this.mesh.count = this.N;
  }
  drop(x, z, n = 8) {
    const R = this.rng; for (let i = 0; i < n; i++) { if (this.list.length >= this.N) this.list.shift(); const a = R() * 6.28, r = R() * 3; const px = Math.max(-58, Math.min(58, x + Math.cos(a) * r)), pz = Math.max(-23, Math.min(23, z + Math.sin(a) * r));
      this.list.push({ pos: new THREE.Vector3(px, WL + .1, pz), vel: new THREE.Vector3(0, 0, 0), age: -R() * .3, state: 0, rot: new THREE.Euler(R() * 6, R() * 6, R() * 6), sz: .5 + R() * .45, hold: 4 + R() * 6 }); this.app.sim.drop(px, pz, 1.1, .22); }
    if (this.app.audio) this.app.audio.plop();
  }
  nearest(p, bottom) { let best = null, bd = 1e9; for (const f of this.list) { if (f.age < 0) continue; if (bottom && f.state !== 2) continue; if (!bottom && f.state === 2 && f.pos.y < terrainH(f.pos.x, f.pos.z) + 1) continue; const d = f.pos.distanceToSquared(p); if (d < bd) { bd = d; best = f; } } return best; }
  eat(f) { f.dead = true; this.app.sim.drop(f.pos.x, f.pos.z, .6, .06); }
  update(dt, time, sim) {
    const d = this.dummy; const U_ = U.uFlow.value;
    for (const f of this.list) {
      f.age += dt; if (f.age < 0) continue;
      if (f.state === 0) { f.hold -= dt; f.pos.y = WL + .08 + .03 * Math.sin(time * 3 + f.rot.x); f.pos.x += Math.sin(time * .5 + f.rot.y) * dt * .25 + dt * .6 * U_; if (f.hold <= 0) f.state = 1; }
      else if (f.state === 1) { f.pos.y -= dt * (1.2 + f.sz); f.pos.x += Math.sin(time * 1.3 + f.rot.z) * dt * .4 + dt * .5 * U_; f.pos.z += Math.cos(time * 1.1 + f.rot.y) * dt * .3; const g = terrainH(f.pos.x, f.pos.z); if (f.pos.y < g + .1) { f.pos.y = g + .1; f.state = 2; f.hold = 40; } }
      else { f.hold -= dt; if (f.hold <= 0) f.dead = true; }
    }
    this.list = this.list.filter(f => !f.dead);
    let i = 0; for (const f of this.list) { if (f.age < 0) continue; d.position.copy(f.pos); d.rotation.set(f.rot.x + time * (f.state === 1 ? 1 : .0), f.rot.y, f.rot.z); d.scale.setScalar(f.sz); d.updateMatrix(); this.mesh.setMatrixAt(i++, d.matrix); }
    this.mesh.count = i; this.mesh.instanceMatrix.needsUpdate = true;
  }
}
