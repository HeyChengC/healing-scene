// 白纸上的窗：整幅先渲到贴图，再做 Kuwahara（油画感）+ 手撕纸边遮罩，合到白纸上。
// 所有像素量按 840px 设计坐标写，换分辨率（手机、高清屏）只是采样更细，样子不变。
import * as THREE from 'three';
import { GLSL_COMMON } from './noise.js';

export function createPaper() {
  const rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  const mat = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: rt.texture }, uRes: { value: 840 }, uKR: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D tScene; uniform float uRes; uniform float uKR; varying vec2 vUv;
      ${GLSL_COMMON}
      vec3 kuwahara(vec2 uv){
        if (uKR < 0.5) return texture2D(tScene, uv).rgb;
        vec2 t = vec2(1.0 / 840.0);                                    // 半径 3 个设计像素
        vec3 m[4]; vec3 s2[4];
        for (int k = 0; k < 4; k++) { m[k] = vec3(0); s2[k] = vec3(0); }
        const int R = 3;
        for (int j = -R; j <= R; j++) for (int i = -R; i <= R; i++) {
          vec3 c = texture2D(tScene, uv + vec2(i, j) * t).rgb;
          if (i <= 0 && j <= 0) { m[0] += c; s2[0] += c*c; }
          if (i >= 0 && j <= 0) { m[1] += c; s2[1] += c*c; }
          if (i <= 0 && j >= 0) { m[2] += c; s2[2] += c*c; }
          if (i >= 0 && j >= 0) { m[3] += c; s2[3] += c*c; }
        }
        float n = float((R + 1) * (R + 1)); float best = 1e9; vec3 outc = vec3(0);
        for (int k = 0; k < 4; k++) { vec3 mu = m[k] / n; vec3 v = abs(s2[k] / n - mu*mu); float sv = v.r + v.g + v.b;
          if (sv < best) { best = sv; outc = mu; } }
        return outc;
      }
      void main(){
        vec2 px = vUv * 840.0; vec2 c = px - 420.0;
        float hw = 420.0 - 21.0;
        vec2 q = abs(c); bool vert = q.x > q.y; float along = vert ? c.y : c.x;        // 边线起伏：低频大摆 + 中频小抖
        float wob = (fbm(vec2(along * 0.006, vert ? 3.0 : 9.0) + (vert ? sign(c.x) : sign(c.y)) * 5.0) - 0.5) * 34.0
                  + (vnoise(vec2(along * 0.05, 1.0)) - 0.5) * 8.0;
        float d = max(q.x, q.y) - (hw + wob);                                           // >0 在纸外
        float soft = smoothstep(2.0, -16.0, d);
        float g = h21(floor(px)) * 0.85;                                                // 喷溅颗粒（阈值 ×0.85，否则满屏白点）
        float a = smoothstep(g - 0.08, g + 0.08, soft * soft);
        gl_FragColor = vec4(mix(vec3(1.0), kuwahara(vUv), a), 1.0);
        #include <colorspace_fragment>
      }`,
    depthTest: false, depthWrite: false,
  });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    setSize(px) { rt.setSize(px, px); mat.uniforms.uRes.value = px; },
    setPainterly(on) { mat.uniforms.uKR.value = on ? 1 : 0; },
    render(renderer, world, camera) {
      renderer.setRenderTarget(rt); renderer.setClearColor(0xffffff, 1); renderer.render(world, camera);
      renderer.setRenderTarget(null); renderer.render(scene, cam);
    },
  };
}
