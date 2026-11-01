// 噪声和哈希。放东西用整数哈希（JS 和 GLSL 逐位一致），纹理用 sin 哈希的值噪声（只在 GLSL 里用）。
export function hu(x, y) {
  let h = (Math.imul(x | 0, 1597334673) ^ Math.imul(y | 0, 3812015801)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822519) >>> 0; return (h ^ (h >>> 13)) >>> 0;
}
export const hf = (x, y) => hu(x, y) / 4294967295;
export function hash1(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

// 粗网格上的值噪声（JS 版，给"成片的林子"一类的放置用）：0..1，cell 是网格边长（世界单位）
export function patch(x, z, cell, salt = 0) {
  const qx = x / cell, qz = z / cell, ix = Math.floor(qx), iz = Math.floor(qz), fx = qx - ix, fz = qz - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz), h = (i, j) => hf(ix + i + salt, iz + j);
  return (h(0, 0) * (1 - ux) + h(1, 0) * ux) * (1 - uz) + (h(0, 1) * (1 - ux) + h(1, 1) * ux) * uz;
}

// Voronoi（输入已缩放到"一格 = 1"的空间）→ [到块边的距离（格单位）, 块 id 0..1]。GLSL 里同名函数结果一致。
export function voro(qx, qz) {
  const nx = Math.floor(qx), nz = Math.floor(qz), fx = qx - nx, fz = qz - nz;
  let md = 8, mrx = 0, mrz = 0, mgx = 0, mgz = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const ox = hf(nx + i, nz + j) * 0.8 + 0.1, oz = hf(nx + i + 17, nz + j + 59) * 0.8 + 0.1;
    const rx = i + ox - fx, rz = j + oz - fz, d = rx * rx + rz * rz;
    if (d < md) { md = d; mrx = rx; mrz = rz; mgx = i; mgz = j; }
  }
  md = 8;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const gx = mgx + i, gz = mgz + j;
    const ox = hf(nx + gx, nz + gz) * 0.8 + 0.1, oz = hf(nx + gx + 17, nz + gz + 59) * 0.8 + 0.1;
    const rx = gx + ox - fx, rz = gz + oz - fz, dx = rx - mrx, dz = rz - mrz, l = Math.hypot(dx, dz);
    if (l > 1e-4) md = Math.min(md, ((mrx + rx) * 0.5 * dx + (mrz + rz) * 0.5 * dz) / l);
  }
  return [md, hf(nx + mgx, nz + mgz)];
}

export const GLSL_COMMON = /* glsl */`
  uint hu(ivec2 v){ uvec2 u = uvec2(v); uint h = (u.x*1597334673u) ^ (u.y*3812015801u); h = (h ^ (h >> 16u)) * 2246822519u; return h ^ (h >> 13u); }
  float hf(ivec2 v){ return float(hu(v)) / 4294967295.0; }
  float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), u.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), u.x), u.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= 0.5; } return s; }
  vec2 voro(vec2 q){
    ivec2 n = ivec2(floor(q)); vec2 f = fract(q);
    float md = 8.0; vec2 mr = vec2(0); ivec2 mg = ivec2(0);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(hf(n + ivec2(i, j)), hf(n + ivec2(i + 17, j + 59))) * 0.8 + 0.1;
      vec2 r = vec2(i, j) + o - f; float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = ivec2(i, j); }
    }
    md = 8.0;
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      ivec2 g = mg + ivec2(i, j);
      vec2 o = vec2(hf(n + g), hf(n + g + ivec2(17, 59))) * 0.8 + 0.1;
      vec2 r = vec2(g) + o - f; vec2 dd = r - mr; float l = length(dd);
      if (l > 1e-4) md = min(md, dot(0.5*(mr + r), dd / l));
    }
    return vec2(md, hf(n + mg));
  }
`;
