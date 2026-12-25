import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
} from 'three';
import { patchHorizonFog } from '../engine/horizon-fog';

interface FlockBird {
  cx: number;
  cz: number;
  radiusX: number;
  radiusZ: number;
  altitude: number;
  speed: number;
  phase: number;
  scale: number;
}

function createBirdGeometry(): BufferGeometry {
  // Simple swept glider silhouette in local space: -Z forward, +/-X wingtips.
  const positions = [
    // Left wing (root, tip, trailing root)
    -0.06, 0, -0.14,  -0.78, 0.06, 0.16,  -0.05, 0, 0.16,
    // Right wing
    0.06, 0, -0.14,   0.05, 0, 0.16,    0.78, 0.06, 0.16,
    // Slender body/tail diamond
    0, 0.02, -0.26,  -0.07, 0, 0.18,   0.07, 0, 0.18,
  ];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A few small, high-soaring bird flocks across campus (1 draw call, 16 birds, 48 triangles).
 */
export function createSkyBirds() {
  const flocks: [cx: number, cz: number, rx: number, rz: number, alt: number, count: number, dir: number][] = [
    [-40, -90, 155, 115, 118, 6, 1],
    [430, -230, 175, 130, 145, 5, -1],
    [-160, 270, 185, 140, 126, 5, 1],
  ];

  const birds: FlockBird[] = [];
  flocks.forEach(([cx, cz, rx, rz, alt, count, dir], fi) => {
    for (let i = 0; i < count; i++) {
      const spread = (i / count) * 0.85 + fi * 1.3;
      birds.push({
        cx: cx + Math.cos(i * 2.1) * 18,
        cz: cz + Math.sin(i * 1.7) * 18,
        radiusX: rx + (i % 3) * 14,
        radiusZ: rz + ((i + 1) % 3) * 12,
        altitude: alt + (i % 4) * 5.5,
        speed: dir * (0.095 + (i % 3) * 0.014),
        phase: spread + i * 0.42,
        scale: 0.9 + (i % 3) * 0.18,
      });
    }
  });

  const time = { value: 0 };
  const material = new MeshBasicMaterial({ side: DoubleSide, toneMapped: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBirdTime = time;
    shader.vertexShader =
      'uniform float uBirdTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float wingSpan = abs(position.x);
        float seed = dot(instanceMatrix[3].xz, vec2(0.037, 0.053));
        float glide = smoothstep(-0.15, 0.45, sin(uBirdTime * 0.52 + seed));
        float flap = sin(uBirdTime * 7.2 + seed * 3.0);
        transformed.y += wingSpan * (0.34 * flap * glide + 0.06 * (1.0 - glide));
      `,
      );
  };
  material.customProgramCacheKey = () => 'sky-birds';
  patchHorizonFog(material);

  const geometry = createBirdGeometry();
  const mesh = new InstancedMesh(geometry, material, birds.length);
  mesh.name = 'Soaring campus birds';
  mesh.frustumCulled = false;

  const pose = new Object3D();
  const color = new Color();
  birds.forEach((b, i) => {
    color.set(i % 3 === 0 ? '#d8dee8' : '#2f343d');
    mesh.setColorAt(i, color);
    void b;
  });
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  function update(seconds: number) {
    time.value = seconds;
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i]!;
      const theta = b.phase + seconds * b.speed;
      const x = b.cx + Math.cos(theta) * b.radiusX;
      const z = b.cz + Math.sin(theta) * b.radiusZ;
      const vx = -Math.sin(theta) * b.radiusX * b.speed;
      const vz = Math.cos(theta) * b.radiusZ * b.speed;
      const heading = Math.atan2(vx, -vz);
      const bank = Math.sign(b.speed) * 0.24;
      pose.position.set(x, b.altitude + Math.sin(theta * 2 + i) * 3.2, z);
      pose.rotation.set(0, -heading, bank, 'YXZ');
      pose.scale.setScalar(b.scale);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  update(0);

  return {
    mesh,
    update,
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
