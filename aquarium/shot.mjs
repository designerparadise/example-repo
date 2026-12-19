import puppeteer from 'puppeteer-core';
import fs from 'fs';
// usage: node shot.mjs out.png "js to eval before snapshot" frames w h
const [,, out='/tmp/s.png', js='', frames='30', w='1280', h='720'] = process.argv;
const b = await puppeteer.launch({ executablePath: '/opt/avi-workbench/ms-playwright/chromium-1243/chrome-linux64/chrome', headless: 'new', protocolTimeout: 600000, args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl','--allow-file-access-from-files'] });
const p = await b.newPage(); await p.setViewport({ width: +w, height: +h });
const logs = []; p.on('console', m => logs.push(m.type() + ': ' + m.text().slice(0, 1200))); p.on('pageerror', e => logs.push('PAGEERR: ' + e.message.slice(0, 1200)));
await p.goto('file:///home/user/work/aq/aquarium.html');
await p.waitForFunction('window.app && window.app.post && window.app.carpet && document.getElementById("load")===null', { timeout: 300000, polling: 1000 }).catch(e => logs.push('wait failed'));
await p.evaluate('window.__pause=true');
await new Promise(r => setTimeout(r, 1500));
if (js) { try { console.log('eval:', JSON.stringify(await p.evaluate(js))); } catch (e) { console.log('evalerr', e.message); } }
const data = await p.evaluate(`(async()=>{ const a=window.app; a.resize(); const n=${+frames}; for(let i=0;i<n;i++){ a.frame(1/30, 100+i/30+(window.__t0||0)); if(i%5==4) await new Promise(r=>setTimeout(r,0)); } a.frame(1/30, 100+n/30+(window.__t0||0)); return a.canvas.toDataURL('image/png'); })()`);
fs.writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'));
console.log([...new Set(logs)].slice(0, 8).join('\n')); await b.close();
