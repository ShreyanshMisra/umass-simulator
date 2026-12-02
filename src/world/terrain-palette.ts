import { Color, DataTexture, LinearFilter, MeshLambertMaterial, RepeatWrapping, RGBAFormat, Vector2, Vector4, type Texture } from 'three';
import { patchHorizonFog } from '../engine/horizon-fog';

function lattice(x: number, z: number): number {
  let seed = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  seed = Math.imul(seed ^ (seed >>> 13), 1274126177);
  return ((seed ^ (seed >>> 16)) >>> 0) / 4294967295;
}

let sharedNoiseTexture: DataTexture | undefined;
/** Tileable 256x256 value-noise texture replacing per-pixel procedural hashes in the ground fragment shader. */
function getGrassNoiseTexture(): DataTexture {
  if (sharedNoiseTexture) return sharedNoiseTexture;
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = Math.round(lattice(x, y) * 255);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  sharedNoiseTexture = texture;
  return texture;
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

/** World-space rectangle the aerial texture covers: its north-west corner and extent in metres. */
export interface GroundOrthoRegion { xMin: number; zMin: number; width: number; depth: number }

/** Share of the graded aerial photo in the final ground colour (roadmap range 25-40%). */
export const ORTHO_WEIGHT = 0.36;

/** Autumn gradient-map stops for vegetated ground, in sRGB. */
export const ORTHO_GRADE = { russet: '#6e4a2c', olive: '#8c8a4c', ochre: '#c4a35e', pavement: '#a89a86' } as const;

/** Linear sRGB triple for a GLSL vec3 literal. */
const vec3 = (hex: string) => {
  const c = new Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};

/**
 * Fine grass variation sits below the vertex spacing. Fade each octave as its
 * screen footprint shrinks to a pixel to keep distant slopes steady.
 *
 * With an `ortho` region the material also blends the baked MassGIS aerial
 * (`ground_ortho.webp`) under the procedural colour. The photo is leaf-off
 * spring imagery, so the shader grades it before mixing:
 * - flattens its contrast, lifting the spring shadows that fall the wrong way
 *   for our afternoon sun and taming bright roofs and plazas;
 * - gradient-maps vegetated pixels onto russet, olive and ochre;
 * - keeps low-saturation pavement a warm neutral so lots and plazas read;
 * - retains part of the photo's own hue so courts, turf and tracks stay legible.
 * The blend fades out near the core edge to meet the far terrain ring cleanly.
 * Roads, paths and pond water are separate meshes drawn on top, so stay crisp.
 * Until `setOrtho` supplies the texture the material renders exactly as before.
 */
export function createGroundMaterial(ortho?: GroundOrthoRegion) {
  const material = new MeshLambertMaterial({ vertexColors: true });
  const uniforms = {
    uGrassNoise: { value: getGrassNoiseTexture() },
    uOrtho: { value: null as Texture | null },
    uOrthoWeight: { value: 0 },
    uLandCover: { value: null as Texture | null },
    uAthletics: { value: null as Texture | null },
    uFieldRegions: { value: Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0)) },
    uHasLandCover: { value: 0 },
    uOrthoOrigin: { value: new Vector2(ortho?.xMin ?? 0, ortho?.zMin ?? 0) },
    uOrthoSize: { value: new Vector2(ortho?.width ?? 1, ortho?.depth ?? 1) },
  };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec2 vGroundXZ;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vGroundXZ = position.xz;');
    shader.fragmentShader = `
      varying vec2 vGroundXZ;
      uniform sampler2D uGrassNoise;
      float grassNoise(vec2 p) {
        float n = texture2D(uGrassNoise, p / 256.0).r;
        vec2 width = fwidth(p);
        return (n - 0.5) * (1.0 - smoothstep(0.35, 1.4, max(width.x, width.y)));
      }
    ` + (ortho ? `
      uniform sampler2D uOrtho, uLandCover, uAthletics;
      uniform vec4 uFieldRegions[4];
      uniform float uOrthoWeight, uHasLandCover;
      uniform vec2 uOrthoOrigin, uOrthoSize;
      // October grade for leaf-off aerial pixels (all colours linear).
      vec3 gradeOrtho(vec3 photo) {
        float luma = dot(photo, vec3(0.2126, 0.7152, 0.0722));
        // Flatten toward a mid value: lifts baked shadows, tames white roofs.
        float graded = mix(luma, 0.15, 0.22);
        graded = graded / (1.0 + graded * 0.9) * 1.55;
        float t = clamp(sqrt(graded) * 1.7 - 0.22, 0.0, 1.0);
        vec3 autumn = t < 0.5 ? mix(${vec3(ORTHO_GRADE.russet)}, ${vec3(ORTHO_GRADE.olive)}, t * 2.0)
                              : mix(${vec3(ORTHO_GRADE.olive)}, ${vec3(ORTHO_GRADE.ochre)}, t * 2.0 - 1.0);
        float high = max(max(photo.r, photo.g), photo.b), low = min(min(photo.r, photo.g), photo.b);
        float saturation = (high - low) / max(high, 1e-4);
        // Dark asphalt lots stay dark, plazas and walks read light; vegetation spans a wider range.
        vec3 pavement = ${vec3(ORTHO_GRADE.pavement)} * min(1.0, 0.35 + graded * 2.2);
        vec3 ground = mix(pavement, autumn * min(1.15, 0.6 + graded * 2.0), smoothstep(0.06, 0.22, saturation));
        // Keep some of the photo's own hue, warmed, at the graded brightness.
        vec3 hue = photo / max(luma, 1e-4) * min(graded, 0.3) * vec3(1.12, 0.98, 0.78);
        return mix(ground, hue, 0.3);
      }
    ` : '') + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float paved = 0.0;
      ${ortho ? `
      vec2 orthoUv = (vGroundXZ - uOrthoOrigin) / uOrthoSize;
      vec2 edge = min(orthoUv, 1.0 - orthoUv) * uOrthoSize;
      float edgeFade = smoothstep(0.0, 60.0, min(edge.x, edge.y));
      float orthoMix = uOrthoWeight * edgeFade;
      if (orthoMix > 0.0) {
        diffuseColor.rgb = mix(diffuseColor.rgb, gradeOrtho(texture2D(uOrtho, orthoUv).rgb), orthoMix);
      }
      if (uHasLandCover > 0.5 && edgeFade > 0.0) {
        vec4 lc = texture2D(uLandCover, orthoUv);
        paved = lc.a * edgeFade;
        diffuseColor.rgb = mix(diffuseColor.rgb, lc.rgb, paved);
      }
      for (int field = 0; field < 4; field++) {
        vec4 region = uFieldRegions[field];
        vec2 uv = (vGroundXZ - region.xy) * region.zw;
        if (all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)))) {
          vec2 tile = vec2(mod(float(field), 2.0), floor(float(field) / 2.0));
          vec4 turf = texture2D(uAthletics, (tile + uv) * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, turf.rgb, turf.a);
          // The McGuirk tile receives the stadium banks' cool evening fill.
          if (field == 0) totalEmissiveRadiance += uNight * turf.a * turf.rgb * vec3(0.70, 0.80, 0.88);
          paved = max(paved, turf.a);
        }
      }` : ''}
      float grainWeight = mix(1.0, 0.32, paved);
      diffuseColor.rgb *= 1.0 + grainWeight * (0.14 * grassNoise(vGroundXZ * 0.43)
                              + 0.11 * grassNoise(vGroundXZ * vec2(3.5, 5.0)));
    `);
  };
  // Core and far-ring materials share onBeforeCompile source but differ in shader.
  material.customProgramCacheKey = () => ortho ? 'ground-ortho' : 'ground';
  patchHorizonFog(material);
  return Object.assign(material, {
    /** Supply the decoded aerial texture (north row first, no Y flip). */
    setOrtho(texture: Texture) {
      uniforms.uOrtho.value = texture;
      uniforms.uOrthoWeight.value = ORTHO_WEIGHT;
    },
    setAthletics(texture: Texture, regions: Vector4[]) {
      uniforms.uAthletics.value = texture;
      uniforms.uFieldRegions.value = regions;
    },
    setLandCover(texture: Texture) {
      uniforms.uLandCover.value = texture;
      uniforms.uHasLandCover.value = 1;
    },
  });
}
