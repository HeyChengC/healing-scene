// 逐帧渲染（治愈小场景用）：页面暴露 window.ready 和 window.seek(t)，Playwright 截图，ffmpeg 编码。
// 和 video-style-learn 的 frames.mjs 一样的契约；区别：用 playwright-core + 本机 Chrome（不下载浏览器），打开 GPU 的 WebGL2。
//   node render.mjs --dir <工程> --stills 0.5,3.2,10          → <工程>/out/still_*.png
//   node render.mjs --dir <工程> --video --h 720 [--range 0:8] → <工程>/out/visual_720.mp4（无声）
// 工程目录要有 index.html 和 timeline.json（duration、fps、aspect）。页面里不许用真实时间、rAF、CSS 动画。
import fs from 'node:fs/promises'; import fsSync from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import {spawn, spawnSync} from 'node:child_process'; import {once} from 'node:events'; import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const arg = k => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };
const has = k => process.argv.includes(k);

// ── 加速（2026-12-12）：浏览器优先用显卡画、视频优先用显卡压；哪一步用不了就自动退回 CPU，画面一样，只是慢 ──
// 环境变量：RENDER_GPU=0 浏览器不用显卡；RENDER_GPU=high 双显卡笔记本强制用独显（WebGL/3D 重的片子可能更快；普通页面集显截图反而快）
//           RENDER_ENC=libx264（或 h264_nvenc / h264_amf / h264_qsv / h264_videotoolbox）指定编码器，不自动试
const GPU_ARGS = process.env.RENDER_GPU === '0' ? [] : ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-gpu-rasterization', '--enable-unsafe-swiftshader',
  ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : process.platform === 'darwin' ? ['--use-angle=metal'] : []),
  ...(process.env.RENDER_GPU === 'high' ? ['--force_high_performance_gpu'] : [])];
// 同一个画质档（crf）在各编码器上的参数。实测（1080×1920，SSIM/PSNR）：nvenc -cq N 画质 ≥ libx264 -crf N；amf 要 qp = N-2 才追平
function encArgs(enc, crf, preset = 'medium') {
  const q = Number(crf);
  if (enc === 'h264_nvenc') return ['-c:v', enc, '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', String(q), '-b:v', '0', '-maxrate', '200M', '-bufsize', '400M', '-bf', '3', '-profile:v', 'high'];
  if (enc === 'h264_amf') return ['-c:v', enc, '-quality', 'quality', '-rc', 'cqp', '-qp_i', String(q - 2), '-qp_p', String(q - 2), '-qp_b', String(q - 2)];
  if (enc === 'h264_qsv') return ['-c:v', enc, '-preset', 'veryslow', '-global_quality', String(q - 2)];
  if (enc === 'h264_videotoolbox') return ['-c:v', enc, '-q:v', String(Math.round(100 - 2 * q)), '-allow_sw', '0'];
  return ['-c:v', 'libx264', '-preset', preset, '-crf', String(q)];
}
// 按 N卡 → A卡 → Intel核显 → Mac → CPU 的顺序，真的拿每个编码器压 8 帧试，压得出来才用（只看 ffmpeg -encoders 不可靠：没 N 卡的电脑也会列出 nvenc）。
// 主进程试一次写进环境变量，各路子进程继承：每段编码器一样，才能无损拼接
function pickEncoder(ff) {
  if (process.env.RENDER_ENC) return process.env.RENDER_ENC;
  const order = ['h264_nvenc', 'h264_amf', 'h264_qsv', ...(process.platform === 'darwin' ? ['h264_videotoolbox'] : [])];
  const ok = e => spawnSync(ff, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=640x360:r=30', '-frames:v', '8', ...encArgs(e, 18), '-pix_fmt', 'yuv420p', '-f', 'null', '-'], {stdio: 'ignore', timeout: 20000}).status === 0;
  return (process.env.RENDER_ENC = order.find(ok) ?? 'libx264');
}
// 截帧直接走 CDP（同样的 JPEG 质量，少一层包装，实测快 10–25%）；拿不到 CDP 就退回 page.screenshot
async function grabber(p) {
  try {
    const s = await p.context().newCDPSession(p);
    // CDP 截图不认 Playwright 的 deviceScaleFactor（实测 1.5 倍只截出 1280×720），在这条截图通道上再设一次
    const d = await p.evaluate(() => devicePixelRatio), v = p.viewportSize();
    if (d !== 1 && v) await s.send('Emulation.setDeviceMetricsOverride', {width: v.width, height: v.height, deviceScaleFactor: d, mobile: false});
    return async ({type = 'jpeg', quality = 90} = {}) => Buffer.from((await s.send('Page.captureScreenshot', type === 'png' ? {format: 'png', optimizeForSpeed: true} : {format: 'jpeg', quality})).data, 'base64');
  } catch { return o => p.screenshot(o); }
}
const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean).find(p => fsSync.existsSync(p));
const FFMPEG = [process.env.FFMPEG, path.join(process.env.USERPROFILE ?? '', '.local/bin/ffmpeg.exe')].filter(Boolean).find(p => fsSync.existsSync(p)) ?? 'ffmpeg';
if (!CHROME) { console.error('找不到 Chrome / Edge：设 CHROME_PATH'); process.exit(1); }

const here = path.resolve(arg('--dir') ?? '.');
const T = JSON.parse(await fs.readFile(path.join(here, 'timeline.json'), 'utf8'));
const [aw, ah] = String(T.aspect ?? '16:9').split(':').map(Number);
const H = Number(arg('--h') ?? 720), W = Math.round(H * aw / ah / 2) * 2, out = path.join(here, 'out');
const scale = H / (T.designH ?? H);     // 页面按 designH 排版时，用 deviceScaleFactor 放大，不改布局
await fs.mkdir(out, {recursive: true});
const mime = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf'};
const worker = arg('--worker'); let server, port = Number(arg('--port'));
if (!worker) {
  server = http.createServer(async (q, r) => {
    try { const p = path.join(here, decodeURIComponent(new URL(q.url, 'http://x').pathname)); const body = await fs.readFile(p); r.writeHead(200, {'Content-Type': mime[path.extname(p)] ?? 'application/octet-stream'}).end(body); }
    catch { r.writeHead(404).end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); port = server.address().port;
}
async function page() {
  const b = await chromium.launch({executablePath: CHROME, args: ['--force-color-profile=srgb', '--disable-lcd-text', ...GPU_ARGS]});
  const p = await b.newPage({viewport: {width: Math.round(W / scale), height: Math.round(H / scale)}, deviceScaleFactor: scale}); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
  p.on('requestfailed', q => errs.push('请求失败 ' + q.url())); p.on('response', s => { if (s.status() >= 400) errs.push(s.status() + ' ' + s.url()); });
  await p.goto(`http://127.0.0.1:${port}/index.html${arg('--q') ? '?' + arg('--q') : ''}`); await p.evaluate(() => window.ready);
  if (!(await p.evaluate(() => typeof window.seek === 'function'))) { console.error('页面没有 window.seek：', errs.slice(0, 8)); process.exit(3); }
  return {b, p, errs};
}
if (arg('--stills')) {
  const {b, p, errs} = await page(); const ts = arg('--stills').split(',').map(Number); const tag = arg('--tag') ? arg('--tag') + '_' : '';
  for (const t of ts) { await p.evaluate(t => window.seek(t), t); await p.screenshot({path: path.join(out, `still_${tag}${t.toFixed(2)}.png`)}); }
  await b.close(); server.close(); if (errs.length) console.log('页面报错/警告（先修再看帧）：', [...new Set(errs)].slice(0, 8)); console.log('stills', ts.length, '→', out); process.exit(0);
}
const fps = T.fps ?? 30, N = Math.ceil(T.duration * fps);
if (worker) {
  const [a, z] = worker.split(':').map(Number); const {b, p, errs} = await page(); const grab = await grabber(p);
  const enc = spawn(FFMPEG, ['-v', 'error', '-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0', ...encArgs(pickEncoder(FFMPEG), H >= 1080 ? 14 : 18),
    '-pix_fmt', 'yuv420p', '-r', String(fps), path.join(out, `seg_${H}_${a}.mp4`)], {stdio: ['pipe', 'ignore', 'inherit']});
  for (let f = a; f < z; f++) { await p.evaluate(t => window.seek(t), f / fps); const buf = await grab({type: 'jpeg', quality: H >= 1080 ? 95 : 90}); if (!enc.stdin.write(buf)) await once(enc.stdin, 'drain'); }
  enc.stdin.end(); await once(enc, 'exit'); await b.close(); if (errs.length) { console.error([...new Set(errs)].slice(0, 5)); } process.exit(0);
}
if (!has('--video')) { console.log('用 --stills 或 --video'); server.close(); process.exit(1); }
const RG = arg('--range'), F0 = RG ? Math.round(Number(RG.split(':')[0]) * fps) : 0, F1 = RG ? Math.min(N, Math.round(Number(RG.split(':')[1]) * fps)) : N;
const K = Number(arg('--workers') ?? 4), size = Math.ceil((F1 - F0) / K), starts = []; const t0 = Date.now();
console.log(`编码器 ${pickEncoder(FFMPEG)}｜浏览器显卡 ${GPU_ARGS.length ? '开' : '关（RENDER_GPU=0）'}`);
await Promise.all(Array.from({length: K}, (_, i) => { const a = F0 + i * size, z = Math.min(F1, a + size); if (a >= z) return null; starts.push(a);
  return new Promise((res, rej) => { const c = spawn(process.execPath, [fileURLToPath(import.meta.url), '--dir', here, '--worker', `${a}:${z}`, '--port', String(port), '--h', String(H), ...(arg('--q') ? ['--q', arg('--q')] : [])], {stdio: 'inherit'}); c.on('exit', x => x === 0 ? res() : rej(new Error('worker ' + a))); }); }));
starts.sort((a, b) => a - b);
await fs.writeFile(path.join(out, `list_${H}.txt`), starts.map(s => `file 'seg_${H}_${s}.mp4'`).join('\n'));
const vout = path.join(out, arg('--out') ?? (RG ? `visual_${H}_range.mp4` : `visual_${H}.mp4`));
await new Promise((res, rej) => { const c = spawn(FFMPEG, ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(out, `list_${H}.txt`), '-c', 'copy', vout], {stdio: 'inherit'}); c.on('exit', x => x === 0 ? res() : rej()); });
for (const s of starts) await fs.rm(path.join(out, `seg_${H}_${s}.mp4`), {force: true});
server.close(); console.log('rendered', F1 - F0, 'frames in', ((Date.now() - t0) / 1000).toFixed(1), 's ->', vout);
