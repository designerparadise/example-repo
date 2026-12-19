import * as THREE from 'three';
import { App } from './app.js';
import { U, WL, terrainH, obstacles } from './core.js';
import { woodPaths } from './world.js';
import { buildPlants, buildWoodPlants, plantMesh, buildCarpet } from './plants.js';
import { Fish } from './fish.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';

const $ = id => document.getElementById(id);
const msg = (t) => { $('loadtxt').textContent = t; };
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
(async () => {
  const canvas = $('c');
  const gl2 = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; } })();
  if (!gl2) { $('load').innerHTML = '<div class="err"><h2>WebGL 2 недоступен</h2><p>Для работы аквариума нужен браузер с поддержкой WebGL 2. Включите аппаратное ускорение в настройках браузера или обновите браузер / драйвер видеокарты.</p></div>'; return; }
  let app;
  try {
    app = new App(canvas); window.app = app;
    app.extra = async (a, tick) => {
      await tick(.45, 'Растения…');
      const pb = buildPlants(a.scene); await nextFrame();
      buildWoodPlants(pb, woodPaths); plantMesh(a.scene, pb);
      await tick(.62, 'Ковёр из 20 000 травинок…'); a.carpet = buildCarpet(a.scene, obstacles.capsules);
      await tick(.78, 'Рыбы…'); a.fish = new Fish(a);
      await tick(.9, 'Пузырьки и частицы…'); a.fx = new FX(a); a.audio = new Audio();
      a.updaters.push((dt, t) => { a.fish.update(dt, t, a.fx.food); a.fx.update(dt, t); });
      a.onQuality = q => { a.fx.setDensity(q.dens); if (a.carpet) a.carpet.g.instanceCount = q.dens < .5 ? Math.floor(a.carpet.nCarpet * .5) + (a.carpet.total - a.carpet.nCarpet) : a.carpet.total; };
    };
    await app.init(async (p, t) => { $('bar').style.width = (p * 100) + '%'; msg(t); await nextFrame(); });
    app.setQuality('auto'); app.onQuality(app.q);
  } catch (e) { console.error(e); $('load').innerHTML = '<div class="err"><h2>Не удалось запустить аквариум</h2><p>' + String(e.message || e).slice(0, 200) + '</p></div>'; return; }
  $('bar').style.width = '100%';
  setTimeout(() => { $('load').style.opacity = 0; setTimeout(() => $('load').remove(), 900); }, 300);

  // ---------- camera ----------
  const cam = app.cam, C = { az: 0, el: .1, dist: 175, tx: 0, ty: 27, tz: 0 }, S = { ...C };
  const camPos = new THREE.Vector3(), look = new THREE.Vector3(0, 27, 0); let cinemaShot = null;
  function applyCam(dt) {
    if (app.cinema) { cinema(dt); return; }
    const k = 1 - Math.exp(-dt * 8); for (const key in C) S[key] += (C[key] - S[key]) * k;
    camPos.set(S.tx + S.dist * Math.sin(S.az) * Math.cos(S.el), S.ty + S.dist * Math.sin(S.el), S.tz + S.dist * Math.cos(S.az) * Math.cos(S.el));
    look.set(S.tx, S.ty, S.tz); place(); app.focus = camPos.distanceTo(look); app.ap = .25 + Math.max(0, (175 - S.dist) / 175) * 1.6;
  }
  function place() { camPos.x = Math.max(-58, Math.min(58, camPos.x)); camPos.z = Math.max(31, camPos.z); camPos.y = Math.max(2, camPos.y); cam.position.copy(camPos); cam.lookAt(look); cam.updateMatrixWorld(); }
  const clampC = () => { C.az = Math.max(-.95, Math.min(.95, C.az)); C.el = Math.max(-.05, Math.min(.8, C.el)); C.dist = Math.max(40, Math.min(300, C.dist)); C.tx = Math.max(-45, Math.min(45, C.tx)); C.ty = Math.max(8, Math.min(48, C.ty)); };
  function newShot() {
    const fs = app.fish.all, f = fs[Math.floor(Math.random() * fs.length)]; const r = Math.random();
    cinemaShot = { t: 0, dur: 8 + Math.random() * 6, f, type: r < .55 ? 'close' : r < .8 ? 'follow' : 'wide', side: Math.random() < .5 ? -1 : 1 };
    if (cinemaShot.type === 'wide') { cinemaShot.a0 = -.5 * cinemaShot.side; cinemaShot.a1 = .5 * cinemaShot.side; }
  }
  const cLook = new THREE.Vector3(0, 27, 0), cPos = new THREE.Vector3(0, 30, 170);
  function cinema(dt) {
    if (!cinemaShot || (cinemaShot.t += dt) > cinemaShot.dur) newShot(); const s = cinemaShot, f = s.f.pos; let tp = new THREE.Vector3(), tl = new THREE.Vector3(), ap = 3;
    if (s.type === 'close') { const d = s.f.g.si === 3 ? 30 : 22; tp.set(f.x + s.side * 9 + s.f.fwd.x * -4, f.y + 1.5, 26 + d * .6); tl.copy(f).addScaledVector(s.f.fwd, 2); ap = 4.2; }
    else if (s.type === 'follow') { tp.set(f.x * .8 + s.side * 20, f.y + 8, 80); tl.copy(f); ap = 2.2; }
    else { const u = s.t / s.dur, a = s.a0 + (s.a1 - s.a0) * u; tp.set(Math.sin(a) * 150, 30 + 12 * Math.sin(u * 3), Math.cos(a) * 150); tl.set(0, 26, 0); ap = .6; }
    const k = 1 - Math.exp(-dt * (s.type === 'close' ? 2.4 : 1.2)); cPos.lerp(tp, k); cLook.lerp(tl, k * 1.2);
    camPos.copy(cPos); look.copy(cLook); place(); app.focus = camPos.distanceTo(look); app.ap += (ap - app.ap) * Math.min(1, dt * 2);
  }

  // ---------- input ----------
  const ptr = new Map(); let down = null, lastMove = performance.now(); const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let clickTimer = 0;
  const poke = () => { lastMove = performance.now(); $('ui').classList.remove('hide'); };
  function worldRay(ev) { const r = canvas.getBoundingClientRect(); ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height * 2 - 1)); ray.setFromCamera(ndc, cam); return ray.ray; }
  function hitWater(ev) { const r = worldRay(ev); if (Math.abs(r.direction.y) < 1e-4) return null; const t = (WL - r.origin.y) / r.direction.y; if (t < 0) return null; const p = r.origin.clone().addScaledVector(r.direction, t); return Math.abs(p.x) < 60 && Math.abs(p.z) < 25 ? p : null; }
  function hitGlass(ev) { const r = worldRay(ev); const t = (26 - r.origin.z) / r.direction.z; if (t < 0) return null; const p = r.origin.clone().addScaledVector(r.direction, t); return Math.abs(p.x) < 61 && p.y > 0 && p.y < 56 ? p : null; }
  function tap(ev) { const p = hitGlass(ev); if (!p) return; app.fish.scare(p.x, p.y, 20); app.sim.drop(p.x, 23.5, 2.2, .28); app.sim.drop(p.x, 22, 4, .12); app.audio.tick(); }
  function feedAt(x, z) { app.fx.food.drop(x, z, 7 + Math.floor(Math.random() * 4)); }
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, sh: e.shiftKey }); down = { x: e.clientX, y: e.clientY, t: performance.now(), n: ptr.size }; poke(); });
  canvas.addEventListener('pointermove', e => {
    poke(); const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; const prev = { ...p }; p.x = e.clientX; p.y = e.clientY;
    if (app.cinema) return;
    if (ptr.size === 2) { const [a, b] = [...ptr.values()]; const o = [...ptr.entries()].find(([id]) => id !== e.pointerId)[1]; const d1 = Math.hypot(p.x - o.x, p.y - o.y), d0 = Math.hypot(prev.x - o.x, prev.y - o.y); C.dist *= d0 / Math.max(d1, 1); C.tx -= dx * .1 * C.dist / 170 * .5; C.ty += dy * .1 * C.dist / 170 * .5; }
    else if (p.b === 2 || p.sh || p.b === 1) { C.tx -= dx * .12 * C.dist / 170; C.ty += dy * .12 * C.dist / 170; }
    else { C.az -= dx * .005; C.el += dy * .004; }
    clampC();
  });
  const up = e => { const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (!p || !down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t;
    if (moved < 5 && dt < 350 && down.n === 1 && p.b === 0) { const ev = { clientX: e.clientX, clientY: e.clientY }; clearTimeout(clickTimer); clickTimer = setTimeout(() => { const w = hitWater(ev); if (w) feedAt(w.x, w.z); }, 230); } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('dblclick', e => { clearTimeout(clickTimer); tap(e); });
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (!app.cinema) { C.dist *= Math.exp(e.deltaY * .0011); clampC(); } poke(); }, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', poke); addEventListener('keydown', poke);
  addEventListener('resize', () => app.resize());

  // ---------- UI ----------
  const modes = [['day', 'День'], ['sunset', 'Закат'], ['night', 'Ночь']]; let mi = 0;
  const qs = [['auto', 'Авто'], ['low', 'Низкое'], ['medium', 'Среднее'], ['high', 'Высокое'], ['ultra', 'Ультра']]; let qi = 0;
  const on = (id, fn) => $(id).addEventListener('click', e => { fn(e); poke(); e.stopPropagation(); });
  on('bFeed', () => feedAt((Math.random() - .5) * 40, (Math.random() - .5) * 20));
  on('bLight', () => { mi = (mi + 1) % 3; app.setLight(modes[mi][0]); $('bLight').textContent = 'Свет: ' + modes[mi][1]; });
  on('bBub', () => { app.bubblesOn = !app.bubblesOn; $('bBub').textContent = 'Пузырьки: ' + (app.bubblesOn ? 'вкл' : 'выкл'); $('bBub').classList.toggle('on', app.bubblesOn); });
  on('bCine', () => { app.cinema = !app.cinema; cinemaShot = null; if (app.cinema) { cPos.copy(cam.position); cLook.copy(look); } else { Object.assign(S, C); } $('bCine').textContent = 'Кино: ' + (app.cinema ? 'вкл' : 'выкл'); $('bCine').classList.toggle('on', app.cinema); });
  on('bQual', () => { qi = (qi + 1) % qs.length; app.setQuality(qs[qi][0]); $('bQual').textContent = 'Качество: ' + qs[qi][1]; });
  on('bSnd', () => { const s = app.audio.toggle(); $('bSnd').textContent = 'Звук: ' + (s ? 'вкл' : 'выкл'); $('bSnd').classList.toggle('on', s); });
  on('bFull', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); });
  $('bBub').classList.add('on');
  window.setInterval(() => { if (performance.now() - lastMove > 4000 && !$('ui').matches(':hover')) $('ui').classList.add('hide'); }, 500);

  // ---------- loop ----------
  let last = performance.now(), t0 = last, frames = 0, acc = 0, cool = 0;
  function loop(now) {
    if (window.__pause) { last = now; requestAnimationFrame(loop); return; }
    const dt = Math.min(.05, (now - last) / 1000); last = now; const time = (now - t0) / 1000;
    applyCam(dt); app.frame(dt, time);
    // auto quality
    if (app.auto && ++frames > 20) { acc += dt; if (frames % 45 === 0) { const ms = acc / 25 * 1000; acc = 0; cool--; autoQ(ms); } else if (frames % 45 === 20) acc = 0; }
    requestAnimationFrame(loop);
  }
  const order = ['low', 'medium', 'high'];
  function autoQ(ms) {
    if (cool > 0) return;
    if (ms > 28) {
      if (app.pr > .6) { app.pr = Math.max(.55, app.pr - .15); app.resize(); }
      else { const idx = order.findIndex(n => app.q.name === n); const cur = app.q.name ? idx : 2; if (cur > 0) { const n = order[cur - 1]; app.q = { ...QUALITY_[n], name: n }; app.pr = n === 'low' ? .7 : .8; app.applyQ(); } }
      cool = 3;
    } else if (ms < 13 && app.pr < 1 && app.q.name === 'high') { app.pr = Math.min(1, app.pr + .1); app.resize(); cool = 6; }
  }
  import('./app.js').then(m => { window.QUALITY_ = m.QUALITY; });
  const QUALITY_ = (await import('./app.js')).QUALITY; app.q.name = 'high';
  applyCam(.016); requestAnimationFrame(loop);
})();
