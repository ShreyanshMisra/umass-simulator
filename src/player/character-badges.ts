import {
  CanvasTexture,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Object3D,
} from 'three';
import { patchHorizonFog } from '../engine/horizon-fog';
import type { CharacterId } from './index';

export interface CharacterBadgeSet {
  meshes: Mesh[];
  update(activeChar: CharacterId, torsoMatrix: Object3D['matrixWorld'], headMatrix: Object3D['matrixWorld']): void;
  dispose(): void;
}

function makePlane(material: MeshLambertMaterial, u0: number, v0: number, u1: number, v1: number, w: number, h: number) {
  const geo = new PlaneGeometry(w, h);
  const uv = geo.attributes.uv!;
  // PlaneGeometry UVs: TL(0,1), TR(1,1), BL(0,0), BR(1,0)
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
  const mesh = new Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/**
 * Shared single-atlas decal badges (jersey names/numbers, UMass helmet script, NASA patches).
 * Returns null cleanly when running in headless Node unit tests without a DOM.
 */
export function createCharacterBadges(footballNumber = 13, carried = { value: 0 }): CharacterBadgeSet | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Tile 0 (top-left UV x:[0,.5], y:[.5,1]): Cale Makar Jersey Back ("MAKAR / 16")
  ctx.fillStyle = '#f3f2ee';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#7b161a';
  ctx.font = 'bold 42px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MAKAR', 128, 60);
  ctx.strokeStyle = '#9b9da1';
  ctx.lineWidth = 6;
  ctx.font = 'bold 124px Impact, Arial Black, sans-serif';
  ctx.strokeText('16', 128, 162);
  ctx.fillStyle = '#7b161a';
  ctx.fillText('16', 128, 162);

  // Tile 1 (top-right UV x:[.5,1], y:[.5,1]): Cale Makar Jersey Front ("UMASS")
  ctx.fillStyle = '#f3f2ee';
  ctx.fillRect(256, 0, 256, 256);
  ctx.fillStyle = '#1b1918';
  ctx.fillRect(334, 48, 100, 140);
  ctx.fillStyle = '#7b161a';
  ctx.fillRect(340, 54, 88, 128);
  ctx.fillStyle = '#f5f4f0';
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillText('U', 384, 96);
  ctx.font = 'bold 28px Georgia, serif';
  ctx.fillText('MASS', 384, 152);

  // Tile 2 (bottom-left UV x:[0,.5], y:[0,.5]): Football Jersey ("MASSACHUSETTS / 13")
  ctx.fillStyle = '#7d161a';
  ctx.fillRect(0, 256, 256, 256);
  ctx.fillStyle = '#f5f4f0';
  ctx.font = 'bold 25px Impact, Arial Narrow, sans-serif';
  ctx.fillText('MASSACHUSETTS', 128, 324);
  ctx.font = 'bold 122px Impact, Arial Black, sans-serif';
  ctx.fillText(String(footballNumber), 128, 418);

  // Tile 3 (bottom-right UV x:[.5,1], y:[0,.5]): Top = Cady NASA Chest / Bottom = Sam/Helmet crest
  ctx.fillStyle = '#e2e6ec';
  ctx.fillRect(256, 256, 256, 128);
  // NASA blue meatball & red chevron + COLEMAN nameplate
  ctx.fillStyle = '#194596';
  ctx.beginPath();
  ctx.arc(328, 318, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d62828';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(294, 328);
  ctx.lineTo(366, 304);
  ctx.stroke();
  ctx.fillStyle = '#1b356e';
  ctx.fillRect(386, 294, 100, 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px Tahoma, sans-serif';
  ctx.fillText('COLEMAN', 436, 312);

  // Basketball jersey in the bottom-right strip
  ctx.fillStyle = '#7d161a';
  ctx.fillRect(256, 384, 256, 128);
  ctx.fillStyle = '#f5f4f0';
  ctx.font = 'bold 30px Georgia, serif';
  ctx.fillText('UMASS', 384, 411);
  ctx.font = 'bold 78px Arial, sans-serif';
  ctx.fillText('32', 384, 461);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;

  const material = patchHorizonFog(new MeshLambertMaterial({ map: texture }), { rough: 0.75, carried });

  const makarBack = makePlane(material, 0, 0.5, 0.5, 1, 0.28, 0.30);
  const makarFront = makePlane(material, 0.5, 0.5, 1, 1, 0.24, 0.26);
  const footballBack = makePlane(material, 0, 0, 0.5, 0.5, 0.28, 0.30);
  const footballFront = makePlane(material, 0, 0, 0.5, 0.5, 0.26, 0.28);
  const basketballFront = makePlane(material, 0.5, 0, 1, 0.25, 0.30, 0.34);
  const basketballBack = makePlane(material, 0.5, 0, 1, 0.25, 0.30, 0.34);
  const cadyChest = makePlane(material, 0.5, 0.25, 1, 0.5, 0.22, 0.14);

  const offsets = new Map<Mesh, { local: number[] }>([
    [makarBack, { local: [0, 0.27, 0.149, 0] }],
    [makarFront, { local: [0, 0.27, -0.149, Math.PI] }],
    [footballBack, { local: [0, 0.27, 0.156, 0] }],
    [footballFront, { local: [0, 0.27, -0.156, Math.PI] }],
    [basketballFront, { local: [0, 0.255, -0.123, Math.PI] }],
    [basketballBack, { local: [0, 0.255, 0.123, 0] }],
    [cadyChest, { local: [0, 0.26, -0.186, Math.PI] }],
  ]);

  const meshes = [makarBack, makarFront, footballBack, footballFront, basketballFront, basketballBack, cadyChest];

  return {
    meshes,
    update(activeChar, torsoMatrix, _headMatrix) {
      makarBack.visible = makarFront.visible = activeChar === 'makar';
      footballBack.visible = footballFront.visible = activeChar === 'football';
      basketballFront.visible = basketballBack.visible = activeChar === 'basketball';
      cadyChest.visible = activeChar === 'cady';

      for (const mesh of meshes) {
        if (!mesh.visible) continue;
        const [x, y, z, rotY] = offsets.get(mesh)!.local;
        mesh.position.set(x!, y!, z!);
        mesh.rotation.set(0, rotY!, 0);
        mesh.updateMatrix();
        mesh.matrix.premultiply(torsoMatrix);
      }
    },
    dispose() {
      meshes.forEach((m) => m.geometry.dispose());
      material.dispose();
      texture.dispose();
    },
  };
}
