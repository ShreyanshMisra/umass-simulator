import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Mesh, MeshLambertMaterial, TorusGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchHorizonFog } from '../engine/horizon-fog';
import { rimHeight, stations } from '../player/shot-ski';

/** One rigid mesh, origin on the rim axis. +Z faces the camera. */
export function buildShotSki() {
  const parts: BufferGeometry[] = [];
  function add(g: BufferGeometry, tint: number, x: number, y: number, z = 0) {
    const color = new Color(tint);
    const colors = new Float32Array(g.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    parts.push(g.translate(x, y, z));
  }
  const mint = 0x86e4de, coral = 0xfa5866;
  add(new BoxGeometry(2.7, 0.035, 0.13), mint, 0, -rimHeight);
  add(new BoxGeometry(2.7, 0.009, 0.132), 0x196975, 0, -rimHeight - 0.018);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const a = (i + 0.5) * 0.18;
      add(new BoxGeometry(0.046, 0.035, 0.13).rotateZ(side * a), mint,
        side * (1.35 + 0.21 * Math.sin(a)), -rimHeight + 0.21 * (1 - Math.cos(a)));
    }
    for (let i = 0; i < 3; i++) {
      add(new BoxGeometry(0.055, 0.052, 0.132), coral, side * (0.60 + i * 0.08), -rimHeight);
    }
  }
  for (const x of stations) {
    add(new CylinderGeometry(0.053, 0.05, 0.036, 16), 0x191522, x, -0.108);
    add(new CylinderGeometry(0.058, 0.04, 0.098, 20), 0xe91e2c, x, -0.051);
    add(new TorusGeometry(0.057, 0.006, 6, 24).rotateX(Math.PI / 2), 0xfff9ed, x, 0);
    add(new CylinderGeometry(0.052, 0.052, 0.002, 20), 0x502124, x, -0.002);
  }
  const mesh = new Mesh(mergeGeometries(parts), patchHorizonFog(new MeshLambertMaterial({ vertexColors: true }), { rough: 0.24 }));
  parts.forEach(g => g.dispose());
  mesh.visible = false;
  return mesh;
}
