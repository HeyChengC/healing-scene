// 治愈小场景的引擎：一扇开在白纸上的窗，窗下大地匀速流过，风（云）始终朝屏幕下方吹，一架小飞机钉在窗里。
// 相机正俯视、不转不推不摇；只有相机沿 -z（北）匀速平移。换场 = 点标签硬切，文字同帧换。
// 地貌（地面着色、散布的东西、配色、光）不在引擎里，每片现写，见 createFilm 的 worlds。
//
// 页面契约：window.ready / window.seek(t)，画面只由 t 决定（逐帧渲染用）。
// 直接用浏览器打开（不是被自动化工具打开）时进入 live 模式：自动循环播放，可点标签跳场。
import * as THREE from 'three';
import { groundMaterial, shared } from './ground.js';
import { createProps } from './props.js';
import { createSky } from './sky.js';
import { createPlane } from './plane.js';
import { createPaper } from './paper.js';
import { createPage } from './page.js';

// 相机高 100、视角 36.6°：840px 的窗在地面上跨 66 单位（1 单位 ≈ 12.7px，1% 窗 ≈ 0.66 单位）。
export const CAM_H = 100, FOV = 36.6, PLANE_H = 45, PLANE_DZ = 3.6, UNIT_PER_PCT = 0.66;

/**
 * scenes[i]: { world, tab, dur, speed(单位/秒), sun:[x,y,z], title, poem:[两行], cap, big:{x,r,at,seed}, ph(飞机相位), salt(边云), z0(起点) }
 * worlds[key]: { glsl, uniforms, place(P, ctx), frame?(ctx), light?:{ sky, ground, hemi, sun, sunColor } }
 */
export function createFilm({ tabs, scenes, worlds }) {
  let acc = 0; for (const s of scenes) { s.t0 = acc; acc += s.dur; }
  const DUR = acc;
  const q = new URLSearchParams(location.search), render = q.has('render') || (navigator.webdriver && !q.has('live'));
  let jump = null;
  const page = createPage({ tabs, onTab: i => jump && jump(i) });

  const renderer = new THREE.WebGLRenderer({ canvas: page.canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 400); camera.up.set(0, 0, -1);   // 屏幕上方 = 北（-z）

  const mats = {}; for (const [k, w] of Object.entries(worlds)) mats[k] = groundMaterial(k, w.glsl, w.uniforms);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), mats[scenes[0].world]);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x6b5a45, 0.95); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff6e8, 3.05); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 2; sun.shadow.bias = -0.0006;
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 300 });
  scene.add(sun, sun.target);
  const SUN = shared.uSun.value;

  const P = createProps(scene);
  const sky = createSky(scene, SUN, { camH: CAM_H, fov: FOV });
  const plane = createPlane(scene);
  const paper = createPaper();

  function resize() {
    const css = page.layout();
    const px = render ? 840 : Math.min(1600, Math.round(css * (devicePixelRatio || 1)));
    renderer.setSize(px, px, false); paper.setSize(px);
  }
  resize();

  const sceneAt = t => { let s = scenes[0]; for (const x of scenes) if (t >= x.t0 - 1e-4) s = x; return s; };
  function draw(t) {
    const s = sceneAt(t), tau = t - s.t0, w = worlds[s.world], z0 = s.z0 ?? 0;
    page.set(s);
    ground.material = mats[s.world];
    const cz = z0 - s.speed * tau;
    camera.position.set(0, CAM_H, cz); camera.lookAt(0, 0, cz); camera.updateMatrixWorld();
    ground.position.set(0, 0, cz);
    SUN.set(...s.sun).normalize();
    const L = { sky: 0xcfe0ff, ground: 0x6b5a45, hemi: 0.95, sun: 3.05, sunColor: 0xfff6e8, ...(w.light ?? {}) };
    hemi.color.set(L.sky); hemi.groundColor.set(L.ground); hemi.intensity = L.hemi; sun.color.set(L.sunColor); sun.intensity = L.sun;
    sun.position.set(SUN.x * 150, SUN.y * 150, cz + SUN.z * 150); sun.target.position.set(0, 0, cz); sun.target.updateMatrixWorld();
    shared.uTime.value = t;

    const pl = plane.update({ t, tau, z: cz + PLANE_DZ, ph: s.ph ?? 0, h: PLANE_H });
    const sh = sky.update({ t, tau, cz, salt: s.salt ?? 0, big: s.big, planeZAtEvent: s.big ? z0 - s.speed * s.big.at + PLANE_DZ : 0, plane: pl });
    shared.uCloudSh.value.forEach((v, i) => { const c = sh[i]; if (!c) return v.set(0, 0, 0, 0);
      v.set(c.x - c.y * SUN.x / SUN.y, c.z - c.y * SUN.z / SUN.y, c.r, c.w); });   // 沿太阳方向投到地面

    const ctx = { t, tau, cz, z0: cz - 42, z1: cz + 42, scene: s, speed: s.speed };
    P.clear(); w.place(P, ctx); P.flush();
    w.frame?.(ctx);
    paper.render(renderer, scene, camera);
  }

  window.seek = t => draw(t);
  window.ready = Promise.all([document.fonts.ready, document.fonts.load('300 26px "Noto Serif SC"').catch(() => {})]).then(() => draw(0));

  if (!render) {
    let start = performance.now();
    jump = i => { const s = scenes.find(x => x.tab === i); if (s) start = performance.now() - s.t0 * 1000; };
    addEventListener('resize', resize);
    window.ready.then(() => { const loop = () => { draw(((performance.now() - start) / 1000) % DUR); requestAnimationFrame(loop); }; loop(); });
  }
  return { duration: DUR };
}
