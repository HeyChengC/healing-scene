// 地面：一张大平面，Lambert（能接树影），onBeforeCompile 把颜色换成世界坐标里的 groundColor(p)。
// 每个地貌写自己的 groundColor（GLSL 字符串）和 uniforms；云影是解析的软椭圆，不走阴影贴图。
import * as THREE from 'three';
import { GLSL_COMMON } from './noise.js';

export const shared = {
  uTime: { value: 0 },                                                  // 秒，水纹之类的轻动
  uSun: { value: new THREE.Vector3(0, 1, 0) },                          // 指向太阳
  uCloudSh: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },   // (x, z, 半径, 浓度)
};

export function groundMaterial(key, glsl, uniforms = {}) {
  const U = {};
  for (const [k, v] of Object.entries(uniforms)) U[k] = (v && v.value !== undefined) ? v : { value: typeof v === 'string' ? new THREE.Color(v) : v };
  Object.assign(U, shared);
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.customProgramCacheKey = () => 'ground-' + key;     // 不写这个，几种地面会共用第一个编译出来的着色器
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    const decl = Object.keys(U).map(k => {
      const v = U[k].value;
      if (Array.isArray(v)) return `uniform vec4 ${k}[${v.length}];`;
      if (typeof v === 'number') return `uniform float ${k};`;
      if (v.isVector2) return `uniform vec2 ${k};`;
      if (v.isVector4) return `uniform vec4 ${k};`;
      return `uniform vec3 ${k};`;
    }).join('\n');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${decl}\n${GLSL_COMMON}\n${glsl}`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( groundColor(vWPos.xz), opacity );')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float cs = 1.0;
        for (int i = 0; i < 12; i++) { vec4 c = uCloudSh[i]; if (c.z <= 0.0) continue;
          float d = length((vWPos.xz - c.xy) / vec2(1.0, 0.85)) / c.z;
          cs *= 1.0 - c.w * (1.0 - smoothstep(0.45, 1.1, d)); }
        reflectedLight.directDiffuse *= cs; reflectedLight.indirectDiffuse *= mix(1.0, cs, 0.4);`);
  };
  return m;
}
