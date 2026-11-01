// 小飞机：白色、圆身子、上单翼。钉在相机下方（窗内横 50%、竖 60%），在世界里沿一条正弦航线蛇行，机头跟着转。
import * as THREE from 'three';

export function createPlane(scene) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xeeeeea });
  const plane = new THREE.Group();
  const add = (geo, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; plane.add(m); };
  add(new THREE.CapsuleGeometry(0.12, 1.3, 4, 10), 0, 0, 0, Math.PI / 2);
  const wing = new THREE.Shape([new THREE.Vector2(-1.15, 0.08), new THREE.Vector2(1.15, 0.08), new THREE.Vector2(1.08, -0.18), new THREE.Vector2(-1.08, -0.18)]);
  const wg = new THREE.ExtrudeGeometry(wing, { depth: 0.06, bevelEnabled: false }); wg.rotateX(-Math.PI / 2); add(wg, 0, 0.1, -0.12);
  const tail = new THREE.Shape([new THREE.Vector2(-0.45, 0.08), new THREE.Vector2(0.45, 0.08), new THREE.Vector2(0.38, -0.14), new THREE.Vector2(-0.38, -0.14)]);
  const tg = new THREE.ExtrudeGeometry(tail, { depth: 0.05, bevelEnabled: false }); tg.rotateX(-Math.PI / 2); add(tg, 0, 0.05, 0.78);
  add(new THREE.BoxGeometry(0.05, 0.32, 0.26), 0, 0.2, 0.8);
  const prop = new THREE.Mesh(new THREE.CircleGeometry(0.34, 20), new THREE.MeshBasicMaterial({ color: 0x9a9a9a, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
  prop.position.set(0, 0, -0.86); plane.add(prop);
  plane.scale.setScalar(0.85); scene.add(plane);

  // 航线：x = A·sin(2π z/λ + ph)。A=2.1、λ=25 → 屏上横摆约 ±6% 窗
  const A = 2.1, LAM = 25;
  function update({ t, tau, z, ph, h }) {
    const k = 2 * Math.PI / LAM, x = A * Math.sin(k * z + ph), dxdz = A * k * Math.cos(k * z + ph);
    plane.position.set(x, h, z + 0.8 * Math.sin(tau * 0.9));
    plane.rotation.set(0, Math.atan(dxdz), 0); plane.rotateZ(-dxdz * 0.5);
    prop.rotation.z = t * 40;
    return { x, z: plane.position.z };
  }
  return { update };
}
