// 打成单文件 HTML（电脑、手机双击就能开，不要服务器）：esbuild 把 film.js + 引擎 + three 打成一个脚本，塞进 index.html。
//   node bundle.mjs --dir <工程> --out <输出.html>
import fs from 'node:fs/promises'; import path from 'node:path'; import * as esbuild from 'esbuild';
const arg = k => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };
const dir = path.resolve(arg('--dir') ?? '.'), out = path.resolve(arg('--out') ?? path.join(dir, 'out', 'film.html'));
const lib = path.join(dir, 'lib', 'three.module.js');
const r = await esbuild.build({ entryPoints: [path.join(dir, 'film.js')], bundle: true, minify: true, format: 'esm', write: false, target: 'es2020',
  plugins: [{ name: 'three', setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: lib })); } }] });
let html = await fs.readFile(path.join(dir, 'index.html'), 'utf8');
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\/script');
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '').replace(/<script type="module" src="\.\/film\.js"><\/script>/, () => `<script type="module">${js}</script>`);
await fs.mkdir(path.dirname(out), { recursive: true }); await fs.writeFile(out, html);
console.log('bundled', (html.length / 1024).toFixed(0), 'KB ->', out);
