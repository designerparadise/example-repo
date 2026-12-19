import { build } from 'esbuild';
import fs from 'fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: !process.env.DEV, format: 'iife', target: 'es2020', write: false, legalComments: 'none' });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const tpl = fs.readFileSync('src/template.html', 'utf8');
fs.writeFileSync('aquarium.html', tpl.replace('/*__BUNDLE__*/', () => js));
console.log('aquarium.html', (fs.statSync('aquarium.html').size / 1024).toFixed(0) + ' KB');
