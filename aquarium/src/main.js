import { App } from './app.js';
(async () => {
const canvas = document.getElementById('c');
const app = new App(canvas); window.app = app;
await app.init(async () => {});
let last = performance.now(), t0 = last;
function loop(now) { const dt = Math.min(.05, (now - last) / 1000); last = now; app.frame(dt, (now - t0) / 1000); requestAnimationFrame(loop); }
app.cam.position.set(0, 32, 170); app.cam.lookAt(0, 26, 0); app.cam.updateMatrixWorld();
requestAnimationFrame(loop);
})();
