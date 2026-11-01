// 秋 · 秋林湖畔：西边一大片红黄橙的树林，林里一条奶白的小径；东边是深蓝的湖，湖岸一圈沙。
// 陪着走的东西：湖上一条小船，几乎和我们同速往北开，身后拖一道浅浅的水纹（全片只有这一场有）。
// 主色：橙红（≥50%）+ 深蓝（湖，互补）+ 奶白（小径、沙岸）。
import * as THREE from 'three';
import { hf } from '../engine/noise.js';

const shoreX = z => 9.0 + 6.0 * Math.sin(z / 16.0 + 1.1) + 2.2 * Math.sin(z / 6.7 + 0.3);
const pathX = z => -12.0 + 3.5 * Math.sin(z / 12.0 + 2.0) + 1.0 * Math.sin(z / 4.9);
const LEAF = ['#E8742A', '#D9472B', '#F2AE35', '#E05A2A', '#F08A2C', '#C93A2C', '#F4C443'];
const boat = new THREE.Vector3(0, 0, -100);

export const autumn = {
  light: { sky: 0xd8e2f2, ground: 0x6b4a35, hemi: 0.9, sun: 3.1, sunColor: 0xfff0dc },
  uniforms: {
    uFloor: '#B8642E', uFloorB: '#D9893A', uPath: '#F0DFC0', uSand: '#E8D2A0',
    uShallow: '#3D7FC0', uDeep: '#1D4E96', uBoat: { value: boat },
  },
  glsl: /* glsl */`
    float shoreX(float z){ return 9.0 + 6.0*sin(z/16.0 + 1.1) + 2.2*sin(z/6.7 + 0.3); }
    float pathX(float z){ return -12.0 + 3.5*sin(z/12.0 + 2.0) + 1.0*sin(z/4.9); }
    vec3 groundColor(vec2 p){
      vec3 col = mix(uFloor, uFloorB, smoothstep(0.35, 0.7, fbm(p*0.25)));
      col *= 0.92 + 0.14*vnoise(p*2.2);
      float dp = abs(p.x - pathX(p.y));
      col = mix(col, uPath * (0.95 + 0.06*vnoise(p*4.0)), 1.0 - smoothstep(0.55, 0.7, dp));
      float d = p.x - shoreX(p.y) + (fbm(p*0.35) - 0.5) * 1.4;
      col = mix(col, uSand, smoothstep(-0.9, -0.6, d));
      vec3 w = mix(uShallow, uDeep, smoothstep(0.5, 7.0, d));
      float rip = vnoise(vec2(p.x*0.9, p.y*2.6 + uTime*0.9));                      // 风吹的细纹，顺着风往南
      w = mix(w, w*1.25 + 0.05, smoothstep(0.78, 0.9, rip) * 0.6);
      vec2 r = p - uBoat.xz;                                                          // 船尾的八字水纹
      if (r.y > 0.4 && r.y < 9.0) { float wd = 0.2 + r.y * 0.2; float k = 1.0 - smoothstep(0.0, 0.18 + r.y*0.03, abs(abs(r.x) - wd));
        w = mix(w, vec3(0.86, 0.93, 1.0), k * (1.0 - r.y / 9.0) * 0.7); }
      col = mix(col, w, smoothstep(-0.1, 0.15, d));
      return col;
    }`,
  place(P, { z0, z1, cz, tau, speed }) {
    for (let gi = Math.floor(z0 / 1.45); gi <= z1 / 1.45; gi++) for (let gj = -32; gj <= 12; gj++) {
      const x = gj * 1.45 + 1.1 * (hf(gi + 31, gj) - 0.5), z = gi * 1.45 + 1.1 * (hf(gi, gj + 31) - 0.5);
      const sh = shoreX(z), dp = Math.abs(x - pathX(z));
      if (x > sh - 1.3 || dp < 1.25) continue;
      const h = hf(gi + 900, gj);
      if (h > (dp < 3 || x > sh - 3 ? 0.55 : 0.82)) continue;               // 林子很密；路边、湖边稍稀
      if (h < 0.07) { const r = 0.5 + 0.2 * hf(gi, gj + 5);                  // 夹几棵深绿的松
        P.put('cone', x, 0, z, r, r * 3.2, r, '#2F5C3F'); continue; }
      const r = 0.75 + 0.5 * hf(gi, gj + 7), c = LEAF[hu7(gi, gj)];
      P.put('ico', x, r * 1.25, z, r, r * 0.85, r, c);
      P.put('ico', x + 0.35 * r, r * 1.45, z - 0.3 * r, r * 0.62, r * 0.55, r * 0.62, LEAF[hu7(gi + 3, gj)]);
    }
    // 小船：起点在飞机前方偏东，比我们慢 0.25 单位/秒，一场下来只往后让出两米
    const bz = cz - 7 + 0.25 * tau, bx = shoreX(bz) + 5.0, a = Math.atan(6.0 / 16.0 * Math.cos(bz / 16.0 + 1.1) + 2.2 / 6.7 * Math.cos(bz / 6.7 + 0.3));
    boat.set(bx, 0, bz);
    P.put('box', bx, 0.18, bz, 0.55, 0.3, 1.5, '#F5F1EA', -a); P.put('box', bx, 0.42, bz + 0.15, 0.4, 0.22, 0.55, '#C8452E', -a);
  },
};
function hu7(a, b) { return Math.floor(hf(a + 77, b + 13) * 7); }
