// 散布的小东西：几种低多边形实例。每帧按当前视野清空、重新放（位置只由世界坐标哈希决定，所以不会闪）。
//   P.put(kind, x, y, z, sx, sy, sz, color, rotY)   kind: ico 树冠/灌木 · cone 松树（底在 y=0）· box 房子/车/牲口 · cyl 树干
import * as THREE from 'three';

function toonRamp(steps) {
  const d = new Uint8Array(steps.length * 4); steps.forEach((v, i) => d.set([v, v, v, 255], i * 4));
  const t = new THREE.DataTexture(d, steps.length, 1, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}

export function createProps(scene, cap = 7000) {
  const RAMP = toonRamp([70, 200, 255]);
  const flat = () => new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const cone = new THREE.ConeGeometry(1, 1, 7); cone.translate(0, 0.5, 0);
  const defs = {
    ico: [new THREE.IcosahedronGeometry(1, 1), flat()],
    cone: [cone, flat()],
    box: [new THREE.BoxGeometry(1, 1, 1), new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: RAMP })],
    cyl: [new THREE.CylinderGeometry(1, 1, 1, 7), flat()],
  };
  const M = {};
  for (const [k, [g, m]] of Object.entries(defs)) {
    const im = new THREE.InstancedMesh(g, m, cap); im.castShadow = im.receiveShadow = true; im.frustumCulled = false;
    im.setColorAt(0, new THREE.Color(1, 1, 1)); im.count = 0; scene.add(im); M[k] = im;
  }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const cols = new Map(); const col = c => { let v = cols.get(c); if (!v) { v = new THREE.Color(c); cols.set(c, v); } return v; };
  return {
    put(kind, x, y, z, sx, sy, sz, color, rotY = 0) {
      const im = M[kind]; if (im.count >= cap) return;
      Q.setFromAxisAngle(UP, rotY); M4.compose(V.set(x, y, z), Q, S.set(sx, sy, sz));
      im.setMatrixAt(im.count, M4); im.setColorAt(im.count, col(color)); im.count++;
    },
    clear() { for (const im of Object.values(M)) im.count = 0; },
    flush() { for (const im of Object.values(M)) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; } },
  };
}
