import puppeteer from 'puppeteer-core';
const [,, out='/tmp/s.png', wait='8', js='', w='1280', h='720'] = process.argv;
const b = await puppeteer.launch({ executablePath: '/opt/avi-workbench/ms-playwright/chromium-1243/chrome-linux64/chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl','--allow-file-access-from-files'] });
const p = await b.newPage(); await p.setViewport({ width: +w, height: +h });
const logs = []; p.on('console', m => logs.push(m.type() + ': ' + m.text().slice(0, 1500))); p.on('pageerror', e => logs.push('PAGEERR: ' + e.message.slice(0, 1500)));
await p.goto('file:///home/user/work/aq/aquarium.html');
await new Promise(r => setTimeout(r, 4000));
if (js) { try { console.log('eval:', JSON.stringify(await p.evaluate(js))); } catch (e) { console.log('evalerr', e.message); } }
await new Promise(r => setTimeout(r, +wait * 1000));
await p.screenshot({ path: out });
console.log([...new Set(logs)].slice(0, 6).join('\n')); await b.close();
