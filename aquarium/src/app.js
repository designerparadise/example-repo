import * as THREE from 'three';
import { U, WL, reg, allMats } from './core.js';
import { WaterSim, Caustics } from './sim.js';
import { Post } from './post.js';
import { buildRoom, buildTerrain, buildStones, buildWood, buildPebbles } from './world.js';
import { buildSurface, buildGlass, T } from './tank.js';

export const QUALITY = {
  low:    { pr: .6,  msaa: 0, shadow: [512, 256],   grid: [128, 64],  volSteps: 10, volScale: .35, refl: 0,   dof: 0,  bloom: true, dens: .4 },
  medium: { pr: .8,  msaa: 2, shadow: [1024, 512],  grid: [192, 96],  volSteps: 16, volScale: .5,  refl: .35, dof: 12, bloom: true, dens: .7 },
  high:   { pr: 1,   msaa: 4, shadow: [2048, 1024], grid: [256, 128], volSteps: 24, volScale: .5,  refl: .5,  dof: 20, bloom: true, dens: 1 },
  ultra:  { pr: 1.5, msaa: 4, shadow: [2048, 1024], grid: [384, 192], volSteps: 36, volScale: .75, refl: .75, dof: 28, bloom: true, dens: 1 },
};
export const LIGHTS = {
  day:    { lamp: [1.55, 1.5, 1.4], amb: [.050, .105, .105], room: [.30, .30, .28], on: 1, glow: 1, exp: 1.0, bg: 1 },
  sunset: { lamp: [1.5, .78, .34], amb: [.055, .060, .060], room: [.42, .2, .1], on: .8, glow: .8, exp: 1.0, bg: 1 },
  night:  { lamp: [.05, .09, .22], amb: [.006, .012, .024], room: [.015, .02, .035], on: .12, glow: .25, exp: 1.25, bg: 1 },
};

export class App {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    if (!r.capabilities.isWebGL2) throw new Error('webgl2');
    r.autoClear = false; r.setClearColor(0x000000, 1);
    this.scene = new THREE.Scene(); this.trans = new THREE.Scene(); this.under = []; this.updaters = [];
    this.cam = new THREE.PerspectiveCamera(38, 1, 2, 700);
    this.qName = 'high'; this.auto = true; this.q = QUALITY.high; this.pr = 1; this.clock = 0;
    this.light = { cur: structuredClone(LIGHTS.day), mode: 'day' }; this.cinema = false; this.bubblesOn = true;
    this.focus = 170; this.ap = 1.0;
  }
  init(progress) {
    const r = this.r, tick = async (p, t) => { progress && await progress(p, t); };
    return (async () => {
      await tick(.05, 'Вода и свет…');
      this.sim = new WaterSim(r); this.caus = new Caustics(r, this.q.grid);
      this.shadowRT = new THREE.WebGLRenderTarget(...this.q.shadow, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
      U.tShadow.value = this.shadowRT.texture;
      this.shadowCam = new THREE.OrthographicCamera(-62, 62, 27, -27, 1, 90); this.shadowCam.position.set(0, 80, 0); this.shadowCam.up.set(0, 0, -1); this.shadowCam.lookAt(0, 0, 0); this.shadowCam.updateMatrixWorld(); this.shadowCam.updateProjectionMatrix();
      this.post = new Post(r);
      await tick(.12, 'Комната и аквариум…');
      buildRoom(this.scene); this.glass = buildGlass(this.trans, this.scene); this.surface = buildSurface(this.trans);
      await tick(.2, 'Грунт…'); buildTerrain(this.scene);
      await tick(.3, 'Камни и коряга…'); buildStones(this.scene); buildWood(this.scene); buildPebbles(this.scene);
      if (this.extra) await this.extra(this, tick);
      await tick(.96, 'Запуск…');
      this.resize(); this.reflRT = [0, 1, 2].map(() => null); this.makeRefl();
    })();
  }
  makeRefl() {
    this.reflRT.forEach(t => t && t.dispose());
    const w = Math.max(2, Math.round(this.post.size.x * this.q.refl)), h = Math.max(2, Math.round(this.post.size.y * this.q.refl));
    this.reflRT = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }));
    T.tReflTop.value = this.reflRT[0].texture; T.tReflR.value = this.reflRT[1].texture; T.tReflL.value = this.reflRT[2].texture;
    this.glass.right.userData.m.uniforms.tRefl.value = this.reflRT[1].texture; this.glass.left.userData.m.uniforms.tRefl.value = this.reflRT[2].texture;
  }
  setQuality(name) {
    this.qName = name; this.auto = name === 'auto'; const q = QUALITY[this.auto ? 'high' : name]; this.q = { ...q };
    this.applyQ(); if (this.auto) { this.autoLevel = 2; this.pr = 1; this.autoMs = []; }
  }
  applyQ() {
    this.caus.setGrid(this.q.grid);
    this.shadowRT.setSize(...this.q.shadow);
    this.resize(); this.makeRefl(); this.onQuality && this.onQuality(this.q);
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.q.pr > 1 ? 2 : 1.25);
    const cw = this.canvas.clientWidth || innerWidth, ch = this.canvas.clientHeight || innerHeight;
    const s = Math.min(this.q.pr, 1.5) * this.pr * (this.q.pr > 1 ? dpr / 1.25 : 1) * (this.q.pr <= 1 ? dpr : 1);
    const w = Math.max(64, Math.round(cw * s)), h = Math.max(64, Math.round(ch * s));
    this.r.setPixelRatio(1); this.r.setSize(w, h, false);
    this.cam.aspect = cw / ch; this.cam.updateProjectionMatrix();
    this.post.resize(w, h, this.q); T.uRes.value.set(w, h);
    if (this.reflRT && this.reflRT[0]) this.makeRefl();
  }
  setLight(mode) { this.light.mode = mode; }
  updateLight(dt) {
    const tgt = LIGHTS[this.light.mode], c = this.light.cur, k = 1 - Math.exp(-dt * 1.8);
    for (const key of ['lamp', 'amb', 'room']) for (let i = 0; i < 3; i++) c[key][i] += (tgt[key][i] - c[key][i]) * k;
    for (const key of ['on', 'glow', 'exp']) c[key] += (tgt[key] - c[key]) * k;
    U.uLampCol.value.set(...c.lamp); U.uAmbCol.value.set(...c.amb); U.uRoomCol.value.set(...c.room); U.uLampOn.value = c.on; U.uGlow.value = c.glow;
    U.uCausI.value = this.light.mode === 'night' ? .35 : 1;
  }
  mirrorPass(i, dt) {
    const r = this.r, cam = this.cam, M = new THREE.Matrix4();
    // planes: 0: y=WL ; 1: x=+60 ; 2: x=-60
    const cp = this.cam.position.clone();
    if (i === 0) { M.set(1, 0, 0, 0, 0, -1, 0, 2 * WL, 0, 0, 1, 0, 0, 0, 0, 1); cp.y = 2 * WL - cp.y; }
    else if (i === 1) { M.set(-1, 0, 0, 120, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1); cp.x = 120 - cp.x; }
    else { M.set(-1, 0, 0, -120, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1); cp.x = -120 - cp.x; }
    U.uMirror.value.copy(M); U.uCamPos.value.copy(cp);
    for (const m of allMats) m.side = m.userData.baseSide === THREE.FrontSide ? THREE.BackSide : m.userData.baseSide === THREE.BackSide ? THREE.FrontSide : m.side;
    cam.layers.set(1);
    r.setRenderTarget(this.reflRT[i]); r.setClearColor(0x010305, 1); r.clear(); r.render(this.scene, cam);
    for (const m of allMats) m.side = m.userData.baseSide;
    cam.layers.enable(0); U.uMirror.value.identity(); U.uCamPos.value.copy(this.cam.position);
  }
  frame(dt, time) {
    const r = this.r, cam = this.cam; U.uTime.value = time; U.uCamPos.value.copy(cam.position);
    this.updateLight(dt);
    for (const u of this.updaters) u(dt, time);
    this.sim.step(dt);
    this.caus.render();
    // shadow pass
    for (const e of reg) e.mesh.material = e.sm;
    cam.layers.enable(1); this.shadowCam.layers.set(2);
    r.setRenderTarget(this.shadowRT); r.setClearColor(0x000000, 1); r.clearColor(); r.setClearColor(new THREE.Color(-100, 0, 0), 1); r.clear(); r.render(this.scene, this.shadowCam);
    for (const e of reg) e.mesh.material = e.mat;
    // reflections
    if (this.q.refl > 0) { cam.layers.set(1); for (let i = 0; i < 3; i++) this.mirrorPass(i, dt); }
    cam.layers.enable(0); cam.layers.enable(1);
    // main opaque
    const P = this.post; r.setRenderTarget(P.rtA); r.setClearColor(0x000000, 1); r.clear(); r.render(this.scene, cam);
    cam.updateMatrixWorld();
    P.volume(cam, dt, time);
    T.tScene.value = P.rtA.texture; T.tDepth.value = P.rtA.depthTexture;
    r.setRenderTarget(P.rtB); r.render(this.trans, cam);
    P.finish(this.focus, this.ap, this.q.bloom, this.light.cur.exp);
  }
}
