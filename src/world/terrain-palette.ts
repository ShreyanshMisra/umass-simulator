import { Color, MeshLambertMaterial } from 'three';

function lattice(x: number, z: number): number {
  let seed = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  seed = Math.imul(seed ^ (seed >>> 13), 1274126177);
  return ((seed ^ (seed >>> 16)) >>> 0) / 4294967295;
}

/** Smooth, deterministic patches of hay, olive grass and autumn leaf litter. */
function meadowNoise(x: number, z: number, scale: number): number {
  const u = x / scale, v = z / scale, i = Math.floor(u), j = Math.floor(v);
  const fx = u - i, fz = v - j;
  const tx = fx * fx * (3 - 2 * fx), tz = fz * fz * (3 - 2 * fz);
  const north = lattice(i, j) * (1 - tx) + lattice(i + 1, j) * tx;
  const south = lattice(i, j + 1) * (1 - tx) + lattice(i + 1, j + 1) * tx;
  return north * (1 - tz) + south * tz;
}

const olive = new Color(0x869456), straw = new Color(0xb8b274);
const russet = new Color(0xa98b60), pondSilt = new Color(0x747360);
const farMeadow = new Color(0x8a8f75);

export function terrainColor(out: Color, x: number, z: number, nx: number, nz: number,
  pondDepth: number, distanceFromCore = 0): Color {
  const meadow = meadowNoise(x, z, 96), litter = meadowNoise(x + 31, z, 37);
  out.copy(olive).lerp(straw, meadow).lerp(russet, Math.max(0, litter - 0.42) * 1.25);
  out.multiplyScalar(1 - Math.min(0.20, Math.hypot(nx, nz) * 0.42));
  out.lerp(pondSilt, Math.min(1, pondDepth / 1.3));
  return out.lerp(farMeadow, 0.35 * Math.min(1, distanceFromCore / 2500));
}

/** Fine grass variation sits below the 10 m vertex spacing. Fade each octave
 * as its screen footprint shrinks to a pixel to keep distant slopes steady. */
export function createGroundMaterial() {
  const material = new MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 vGroundXZ;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vGroundXZ = position.xz;');
    shader.fragmentShader = `
      varying vec2 vGroundXZ;
      float grassHash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float grassNoise(vec2 p) {
        vec2 cell = floor(p), f = fract(p);
        f = f*f*(3.0 - 2.0*f);
        float n = mix(mix(grassHash(cell), grassHash(cell + vec2(1,0)), f.x),
                      mix(grassHash(cell + vec2(0,1)), grassHash(cell + vec2(1,1)), f.x), f.y);
        vec2 width = fwidth(p);
        return (n - 0.5) * (1.0 - smoothstep(0.35, 1.4, max(width.x, width.y)));
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      diffuseColor.rgb *= 1.0 + 0.14 * grassNoise(vGroundXZ * 0.43)
                              + 0.11 * grassNoise(vGroundXZ * vec2(3.5, 5.0));
    `);
  };
  return material;
}
