// 云 = 风。所有云在世界里按风速往南（屏幕下方）飘，和地面怎么走无关；越高离相机越近，屏上走得越快。
//   边云：左右两条云道，按"随风平移后的世界 z"哈希摆，同时 2–5 朵，贴窗的左右边。
//   大云：一场一朵，在 at 秒时正好飘到飞机所在的位置；飞机以南的部分化成半透明的雾，飞机周围挖一个洞。
import * as THREE from 'three';
import { GLSL_COMMON, hf, hash1 } from './noise.js';

export const WIND_EDGE = 0.25, WIND_BIG = 0.2;        // 世界单位/秒，朝南

function cloudMaterial(sunDir, soft) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uSun: { value: sunDir }, uMist: { value: 0 }, uMistZ: { value: 0 }, uPlane: { value: new THREE.Vector2() }, uSoft: { value: soft } },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vV; varying vec3 vW;
      ${GLSL_COMMON}
      void main(){
        vec3 p = position;
        float bump = vnoise(normal.xy * 2.3 + normal.z * 1.7 + 3.1) * 0.22 + vnoise(normal.xz * 5.1 + 1.3) * 0.08;
        p += normal * bump;
        vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uSun; uniform float uMist, uMistZ, uSoft; uniform vec2 uPlane; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      ${GLSL_COMMON}
      void main(){
        vec3 n = normalize(vN);
        float l = dot(n, uSun) * 0.5 + 0.5;
        vec3 col = mix(vec3(0.82, 0.85, 0.91), vec3(1.0), smoothstep(0.2, 0.8, l));
        float behind = smoothstep(uMistZ - 1.0, uMistZ + 3.0, vW.z) * uMist;     // 穿云：飞机以南化成雾
        col = mix(col, vec3(0.97, 0.98, 1.0), behind * 0.7);
        float a = smoothstep(0.0, uSoft, dot(n, vV));
        float wisp = fbm(vW.xz * 0.45 + vec2(0.0, vW.y * 0.1));
        a *= mix(1.0, 0.22 + 0.55 * smoothstep(0.35, 0.75, wisp), behind);
        float hole = (1.0 - smoothstep(1.0, 3.6, length(vW.xz - uPlane))) * uMist;
        a *= 1.0 - hole * (0.97 - 0.25 * wisp);                                  // 云是十几层球叠的，洞要挖得够狠
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
}

export function createSky(scene, sunDir, { camH, fov }) {
  const soft = cloudMaterial(sunDir, 0.75), crisp = cloudMaterial(sunDir, 0.32);
  const SPHERE = new THREE.IcosahedronGeometry(1, 5);
  function makeCloud(seed, mat, n) {
    const g = new THREE.Group();
    for (let i = 0; i < n; i++) {            // 中间几团大、高；外圈小、低：菜花顶
      const ring = i < 3 ? 0 : 1, a = (i / n) * Math.PI * 2 * 2.3 + hash1(seed + i) * 1.3;
      const d = ring ? 0.45 + 0.28 * hash1(seed + i + 40) : 0.18 * hash1(seed + i + 41);
      const s = ring ? 0.32 + 0.16 * hash1(seed + i + 80) : 0.55 + 0.12 * hash1(seed + i + 81);
      const m = new THREE.Mesh(SPHERE, mat);
      m.position.set(Math.cos(a) * d, (ring ? 0.0 : 0.18) + 0.1 * hash1(seed + i + 9), Math.sin(a) * d * 0.82); m.scale.set(s, s * 0.7, s);
      m.renderOrder = 10; g.add(m);
    }
    g.visible = false; scene.add(g); return g;
  }
  const bigs = new Map();
  const edges = Array.from({ length: 12 }, (_, i) => makeCloud(100 + i * 17, crisp, 11));
  const tanH = Math.tan(fov / 2 * Math.PI / 180);

  function edgeAt(cz, t, salt) {
    const out = [], shift = WIND_EDGE * t;
    for (const side of [-1, 1]) for (let k = Math.floor((cz - shift - 70) / 17); k <= (cz - shift + 70) / 17; k++) {
      if (hf(k + salt, side + 700) > 0.5) continue;
      const r = 2.6 + 4.4 * hf(k + salt, side + 710), hgt = 6 + 12 * hf(k + salt, side + 720);
      const half = (camH - hgt) * tanH;
      out.push({ x: side * (half * 0.80 + r * 0.12), y: hgt, z: k * 17 + 9 * hf(k + salt, side + 730) + shift, r });
    }
    return out;
  }

  // big: { x, h, r, seed, at }；planeZAtEvent = 飞机在 at 秒时的世界 z
  function update({ t, tau, cz, salt, big, planeZAtEvent, plane }) {
    for (const g of bigs.values()) g.visible = false;
    const shadows = [];
    if (big) {
      let g = bigs.get(big.seed); if (!g) { g = makeCloud(big.seed, soft, 18); bigs.set(big.seed, g); }
      const bz = planeZAtEvent + WIND_BIG * (tau - big.at);
      g.visible = true; g.position.set(big.x, big.h ?? 47, bz); g.scale.setScalar(big.r);
      const mistF = Math.min(1, Math.max(0, (bz - plane.z + 4) / 10));
      shadows.push({ x: big.x, y: big.h ?? 47, z: bz, r: big.r * 0.9, w: 0.32 * (1 - 0.75 * mistF) });
    }
    for (const m of [soft, crisp]) { m.uniforms.uMist.value = m === soft ? 1 : 0; m.uniforms.uMistZ.value = plane.z; m.uniforms.uPlane.value.set(plane.x, plane.z); }
    const ec = edgeAt(cz, t, salt);
    edges.forEach((g, i) => { const e = ec[i]; g.visible = !!e; if (e) { g.position.set(e.x, e.y, e.z); g.scale.setScalar(e.r); } });
    for (const e of ec.slice(0, 11)) shadows.push({ x: e.x, y: e.y, z: e.z, r: e.r * 0.9, w: 0.34 });
    return shadows;
  }
  return { update };
}
