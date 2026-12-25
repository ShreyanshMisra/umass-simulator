import { DoubleSide, Matrix4, BufferGeometry, Color, Float32BufferAttribute, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshLambertMaterial, ShapeUtils, Vector2, type Texture, type Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchHorizonFog } from '../engine/horizon-fog';
import { emitStructure } from './open-structures';
import type { LandmarkPhysics } from '../player/landmark-physics';
import type { SurfaceAtlas } from '../engine/surface-maps';
import { ATLAS_RELIEF, ATLAS_ROWS, buildingAtlas } from './building-atlas';
import type { BuildingFootprint, Point, RoofStyle } from './geodata';

type Ground = (x:number,z:number)=>number;
type Vertex = [number,number,number];

interface RuntimeRule {
  wall?: number;
  roofStyle?: RoofStyle;
  pitched?: boolean;
  gambrel?: boolean;
  dormers?: boolean;
  chimneys?: boolean;
  floors?: number;
  bayStep?: number;
  cornice?: boolean;
  beltBand?: boolean;
  lowerBrickBand?: boolean;
  groundPlinth?: boolean;
  groundColonnade?: boolean;
  steppedUpper?: boolean;
  stairTowerSlot?: boolean;
  stepCenterGym?: boolean;
  maxHeight?: number;
  /** Tall slate roof with closely spaced dormers. */
  steep?: boolean;
  /** White lantern over the middle of the roof. */
  cupola?: boolean;
  /** Multiplies the wall texture, for painted siding. */
  paint?: readonly [number, number, number];
}

/** Lifts the clapboard and stone tiles to painted white trim. */
const WHITE = new Color(1.3, 1.4, 1.55);

const RUNTIME_RULES: readonly [RegExp, RuntimeRule][] = [
  [/^bartlett hall$/i, { wall: 16, roofStyle: 'flat', pitched: false, floors: 3, bayStep: 5.0, cornice: true }],
  [/^morrill ii$/i, { wall: 16, roofStyle: 'flat', pitched: false, floors: 3, bayStep: 4.6, cornice: true }],
  [/^morrill iv (north|south)$/i, { wall: 16, roofStyle: 'flat', pitched: false, bayStep: 4.8, cornice: true }],
  [/^engineering laboratory ii$/i, { wall: 16, roofStyle: 'flat', pitched: false, floors: 4, bayStep: 5.2, cornice: true }],
  [/^studio arts building$/i, { wall: 0, roofStyle: 'flat', pitched: false, floors: 2, groundPlinth: false, cornice: true, bayStep: 3.4 }],
  [/^marston hall$/i, { wall: 0, roofStyle: 'flat', pitched: false, floors: 3, beltBand: true, cornice: true }],
  [/^goessmann laboratory$/i, { wall: 10, roofStyle: 'flat', pitched: false, floors: 4, bayStep: 3.6, cornice: true }],
  [/^machmer hall$/i, { wall: 10, roofStyle: 'flat', pitched: false, lowerBrickBand: true, cornice: true }],
  [/^university health services$/i, { wall: 16, roofStyle: 'flat', pitched: false, floors: 1, steppedUpper: true, cornice: true, bayStep: 4.8 }],
  [/^butterfield hall$/i, { wall: 0, roofStyle: 'pitched_slate', pitched: true, gambrel: true, dormers: true, chimneys: true }],
  [/^(baker|chadbourne|greenough) hall$/i, { wall: 0, roofStyle: 'pitched_slate', pitched: true, dormers: true, chimneys: true }],
  [/^van meter hall$/i, { wall: 0, roofStyle: 'pitched_slate', pitched: true, dormers: true, cupola: true }],
  [/^knowlton hall$/i, { wall: 0, roofStyle: 'pitched_slate', pitched: true, dormers: true }],
  [/^lewis hall$/i, { wall: 0, roofStyle: 'pitched_slate', pitched: true, dormers: true, cupola: true }],
  [/^wheeler hall$/i, { wall: 0, roofStyle: 'flat', pitched: false, floors: 4, beltBand: true, cornice: true }],
  [/^gorman hall$/i, { wall: 17, roofStyle: 'flat', pitched: false, floors: 4, cornice: true, bayStep: 4.2 }],
  [/^north [a-d]$/i, { wall: 0, roofStyle: 'pitched_slate', pitched: true, dormers: true, steep: true, bayStep: 3.8 }],
  [/^furcolo hall$/i, { wall: 4, roofStyle: 'pitched_slate', pitched: true, chimneys: true, floors: 2, bayStep: 4.0, paint: [1.16, 1.26, 1.42] }],
  [/^totman gym$/i, { wall: 0, roofStyle: 'flat', pitched: false, floors: 2, maxHeight: 8.6, groundColonnade: true, stepCenterGym: true, cornice: true, bayStep: 4.0 }],
  [/^thoreau hall$/i, { wall: 13, roofStyle: 'flat', pitched: false, groundColonnade: true, stairTowerSlot: true, cornice: true, bayStep: 3.3 }],
];

const ID_RULES: Record<string, RuntimeRule> = {
  'way/217242830': { wall: 13, roofStyle: 'flat', pitched: false, floors: 2, maxHeight: 7.2, groundColonnade: true, cornice: true, bayStep: 4.5 },
  'way/207132876': { wall: 10, roofStyle: 'pitched_slate', pitched: true, floors: 2, bayStep: 4.2 },
};

function resolveRule(b: BuildingFootprint): RuntimeRule {
  if (ID_RULES[b.id]) return ID_RULES[b.id]!;
  const name = b.name?.trim() ?? '';
  for (const [pattern, rule] of RUNTIME_RULES) {
    if (pattern.test(name)) return rule;
  }
  return {};
}

function minDistToRings(x: number, z: number, rings: Vector2[][]): number {
  let bestSq = Infinity;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const dx = b.x - a.x;
      const dz = b.y - a.y;
      const lenSq = dx * dx + dz * dz;
      const t = lenSq ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.y) * dz) / lenSq)) : 0;
      const px = a.x + t * dx - x;
      const pz = a.y + t * dz - z;
      bestSq = Math.min(bestSq, px * px + pz * pz);
    }
  }
  return Math.sqrt(bestSq);
}

function pointInRings(x: number, z: number, rings: Vector2[][]): boolean {
  const insideRing = (ring: Vector2[]) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j]!, b = ring[i]!;
      if ((a.y > z) !== (b.y > z) && x < a.x + ((z - a.y) * (b.x - a.x)) / (b.y - a.y)) inside = !inside;
    }
    return inside;
  };
  if (!rings.length || !insideRing(rings[0]!)) return false;
  for (let i = 1; i < rings.length; i++) if (insideRing(rings[i]!)) return false;
  return true;
}

/** Watertight edge-threshold subdivision so adjacent triangles make identical edge split choices. */
function subdivideTriangles(tris: [Vector2, Vector2, Vector2][], maxLen: number, depth = 3): [Vector2, Vector2, Vector2][] {
  let current = tris;
  for (let d = 0; d < depth; d++) {
    const next: [Vector2, Vector2, Vector2][] = [];
    let changed = false;
    for (const [a, b, c] of current) {
      const ab = a.distanceTo(b) > maxLen;
      const bc = b.distanceTo(c) > maxLen;
      const ca = c.distanceTo(a) > maxLen;
      if (!ab && !bc && !ca) {
        next.push([a, b, c]);
        continue;
      }
      changed = true;
      const mab = ab ? a.clone().lerp(b, 0.5) : null;
      const mbc = bc ? b.clone().lerp(c, 0.5) : null;
      const mca = ca ? c.clone().lerp(a, 0.5) : null;
      if (ab && bc && ca) {
        next.push([a, mab!, mca!], [mab!, b, mbc!], [mca!, mbc!, c], [mab!, mbc!, mca!]);
      } else if (ab && bc) {
        next.push([mab!, b, mbc!], [a, mab!, mbc!], [a, mbc!, c]);
      } else if (bc && ca) {
        next.push([mbc!, c, mca!], [b, mbc!, mca!], [b, mca!, a]);
      } else if (ca && ab) {
        next.push([mca!, a, mab!], [c, mca!, mab!], [c, mab!, b]);
      } else if (ab) {
        next.push([a, mab!, c], [mab!, b, c]);
      } else if (bc) {
        next.push([b, mbc!, a], [mbc!, c, a]);
      } else {
        next.push([c, mca!, b], [mca!, a, b]);
      }
    }
    current = next;
    if (!changed) break;
  }
  return current;
}

export function buildingGeometry(b: BuildingFootprint, ground: Ground, glass?: number[]) {
  // Positive XZ area on the exterior, opposite winding on courtyard walls.
  const rings = b.polygon.map((ring,i)=>{
    const points = ring.map(([x,z])=>new Vector2(x,z));
    return (ShapeUtils.area(points)>0) === (i===0) ? points : points.reverse();
  });
  const outer = rings[0]!, points = rings.flat();
  let base = Infinity, high = -Infinity, longest = 0, axisX = 1, axisZ = 0;
  for (const ring of rings) for (const [i,p] of ring.entries()) {
    const q = ring[(i+1)%ring.length]!, dx=q.x-p.x, dz=q.y-p.y;
    const length=Math.hypot(dx,dz), steps=Math.max(1,Math.ceil(length/5));
    if (ring===outer && length>longest) { longest=length; axisX=dx/length; axisZ=dz/length; }
    for (let j=0;j<steps;j++) {
      const h=ground(p.x+dx*j/steps,p.y+dz*j/steps);
      base=Math.min(base,h); high=Math.max(high,h);
    }
  }
  let seed=0; for(const c of b.id) seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
  const pos:number[]=[], uv:number[]=[], colors:number[]=[], rows:number[]=[];
  const tint=new Color().setScalar(0.78+(seed%23)/100);
  function vertex(p:Vector2,y:number,u:number,v:number,row:number,shade=1,color=tint) {
    pos.push(p.x,y,p.y); uv.push(u,v); colors.push(color.r*shade,color.g*shade,color.b*shade); rows.push(row);
  }
  function finish() {
    const g=new BufferGeometry();
    for(const [name,data,size] of [['position',pos,3],['color',colors,3],['uv',uv,2],['atlasRow',rows,1]] as const)
      g.setAttribute(name,new Float32BufferAttribute(data,size));
    g.computeVertexNormals();
    return g;
  }
  const clearance = b.structure ? emitStructure(b,base,high,ground,vertex,glass) : undefined;
  if (b.structure && b.structure.kind !== 'passage') return finish();
  const rule = resolveRule(b);
  if (rule.paint) tint.setRGB(...rule.paint);
  const area=Math.abs(ShapeUtils.area(outer));
  const dorm=['central_ohill_dorm','northeast_brick','southwest_lowrise'].includes(b.archetype);
  const small=/^(shed|garage|garages|outbuilding|hut)$/.test(b.use??'') || (area<52 && b.use==='yes');
  const house=/^(house|detached|residential|semidetached_house|terrace)$/.test(b.use??'') ||
    (b.archetype==='generic_campus' && area<250 && b.height<=10 && !small && b.use==='yes');
  const roofStyle = rule.roofStyle ?? b.roofStyle;
  const pitched = rule.pitched ?? (b.roof ? /gabled|hipped|pyramidal|gambrel|saltbox|mansard/.test(b.roof) :
    (roofStyle==='pitched_slate' || (roofStyle!=='flat' && roofStyle!=='metal' && (dorm || house || small))));
  const wall=rule.wall ?? b.facadeRow ?? (small?5:house?4:b.archetype==='southwest_tower'?1:b.archetype==='southwest_lowrise'?13:
    b.archetype==='chc_modern'?8:b.archetype==='sylvan_concrete'?9:
    dorm || b.material==='brick' || b.archetype==='downtown_storefront'?0:
    b.material==='concrete'?2:[0,10,2,4][seed%4]!);
  const roofRow=roofStyle==='metal'?14:roofStyle==='pitched_slate'?15:6;
  const widthCoord=(p:Vector2)=>-axisZ*p.x+axisX*p.y;
  const offsets=outer.map(widthCoord), low=Math.min(...offsets), upper=Math.max(...offsets);
  const ridge=(low+upper)/2, half=Math.max(0.01,(upper-low)/2);
  const along=outer.map(p=>axisX*p.x+axisZ*p.y);
  const minAlong=Math.min(...along), maxAlong=Math.max(...along);
  const span=maxAlong-minAlong, midAlong=(minAlong+maxAlong)/2;
  const rectRatio = area / Math.max(1, span * (upper - low));
  const useMultiWingRoof = pitched && (rectRatio < 0.72 || half > 12);

  const midpoint=(base+high)/2;
  const floor=clearance ?? midpoint;
  const minRoof=clearance === undefined ? high+1 : clearance+3.5;
  const roof=Math.max(minRoof,midpoint+(rule.maxHeight ?? b.height));
  const baseTris = ShapeUtils.triangulateShape(outer,rings.slice(1)).map(
    tri => [points[tri[0]!]!, points[tri[1]!]!, points[tri[2]!]!] as [Vector2, Vector2, Vector2],
  );

  let rise = 0;
  let eave = roof;
  let wingHalf = half;
  const wingTris = useMultiWingRoof ? subdivideTriangles(baseTris, 6.5, 3) : [];
  if (pitched) {
    if (useMultiWingRoof) {
      let maxD = 0;
      for (const tri of wingTris) for (const pt of tri) maxD = Math.max(maxD, minDistToRings(pt.x, pt.y, rings));
      wingHalf = Math.min(8.5, Math.max(4.0, maxD * 0.95));
      rise = rule.steep ? Math.min(wingHalf * 0.95, 6.4) : Math.min(wingHalf * 0.58, b.height * 0.34, 4.8);
      eave = roof - rise;
    } else {
      rise = rule.gambrel ? Math.min(half * 0.55, b.height * 0.35, 5.2) : Math.min(half * 0.5, b.height * 0.32, 5);
      eave = roof - rise;
    }
  }

  const roofY = (p: Vector2): number => {
    if (!rise) return eave;
    if (useMultiWingRoof) {
      const d = minDistToRings(p.x, p.y, rings);
      return eave + rise * Math.min(1, d / wingHalf);
    }
    const d = Math.min(1, Math.abs(widthCoord(p) - ridge) / half);
    if (rule.gambrel) {
      const frac = d <= 0.52 ? 1 - (d / 0.52) * 0.28 : 0.72 * (1 - (d - 0.52) / 0.48);
      return eave + rise * frac;
    }
    return roof - rise * d;
  };

  function addBox(cx:number, cz:number, halfA:number, halfW:number, y0:number, y1:number, sideRow:number, topRow:number, shade=1, color=tint) {
    const corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>{
      const a = cx + u! * halfA, w = cz + v! * halfW;
      return new Vector2(axisX * a - axisZ * w, axisZ * a + axisX * w);
    });
    for(const [i,p] of corners.entries()){
      const q = corners[(i+1)%4]!;
      const len = p.distanceTo(q);
      const uSpan = Math.max(1, Math.round(len / 3));
      const vSpan = Math.max(1, Math.round((y1 - y0) / 3.25));
      for(const [pt,y,u,v] of [[p,y0,0,0],[p,y1,0,vSpan],[q,y1,uSpan,vSpan],[p,y0,0,0],[q,y1,uSpan,vSpan],[q,y0,uSpan,0]] as const)
        vertex(pt,y,u,v,sideRow,shade,color);
    }
    for(const i of [0,2,1,0,3,2]) vertex(corners[i]!,y1,0.5,0.5,topRow,shade);
  }

  // Lower the entire flat roof only when the upper wing fits. Otherwise
  // retain the original full-height building, including its exterior walls.
  if (rule.steppedUpper) {
    const stepA = midAlong - span * 0.14;
    for (const scale of [1, 0.8, 0.6, 0.4]) {
      const halfA = Math.min(16, span * 0.24) * scale;
      const halfW = Math.min(10, half * 0.45) * scale;
      const fits = [-1, 0, 1].every(u => [-1, 0, 1].every(v => {
        const a = stepA + u * (halfA + 0.05), w = ridge + v * (halfW + 0.05);
        return pointInRings(axisX * a - axisZ * w, axisZ * a + axisX * w, rings);
      }));
      if (!fits) continue;
      // The uphill edge at UHS sits above the nominal first story.
      eave = Math.max(floor + 4.6, high + 2.8);
      addBox(stepA, ridge, halfA, halfW, eave - 0.2, eave + 4, wall, 6);
      addBox(stepA, ridge, halfA + 0.05, halfW + 0.05, eave + 4, eave + 4.4, 7, 6);
      break;
    }
  }

  // Split faces along plane lines (e.g. ridge and gambrel knees) so concave outlines keep exact facets.
  function splitAtCoord(poly:Vector2[], coord:number, side:number) {
    const out:Vector2[]=[];
    for(const [i,p] of poly.entries()){
      const q=poly[(i+1)%poly.length]!, a=side*(widthCoord(p)-coord), c=side*(widthCoord(q)-coord);
      if(a>=0) out.push(p);
      if(a*c<0) out.push(p.clone().lerp(q,a/(a-c)));
    }
    return out;
  }

  if (useMultiWingRoof) {
    for (const [a, b2, c] of wingTris) {
      for (const p of [a, c, b2]) vertex(p, roofY(p), p.x / 4, p.y / 4, roofRow);
    }
  } else {
    for(const tri of baseTris){
      let faces: Vector2[][] = [tri];
      if (rise) {
        const splitLines = rule.gambrel ? [ridge - 0.52 * half, ridge, ridge + 0.52 * half] : [ridge];
        for (const coord of splitLines) {
          faces = faces.flatMap(f => [splitAtCoord(f, coord, 1), splitAtCoord(f, coord, -1)]).filter(f => f.length >= 3);
        }
      }
      for(const face of faces){
        for(let j=1;j+1<face.length;j++) for(const p of [face[0]!,face[j+1]!,face[j]!])
          vertex(p,roofY(p),p.x/4,p.y/4,roofRow);
      }
    }
  }

  // A raised mechanical enclosure gives the five Southwest towers (and Sylvan suites) their stepped skyline.
  const isSylvan = b.archetype === 'sylvan_concrete';
  if (b.archetype==='southwest_tower' || isSylvan) {
    const kA = isSylvan ? 0.14 : 0.28, kW = isSylvan ? 0.24 : 0.56;
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>{
      const a=midAlong+u!*span*kA, w=ridge+v!*half*kW;
      return new Vector2(axisX*a-axisZ*w,axisZ*a+axisX*w);
    });
    if (corners.every(c => pointInRings(c.x, c.y, rings))) {
      const top=roof+(isSylvan ? 2.0 : 4.2);
      for(const [i,p] of corners.entries()){
        const q=corners[(i+1)%4]!;
        for(const [pt,y] of [[p,roof],[p,top],[q,top],[p,roof],[q,top],[q,roof]] as const)
          vertex(pt,y,pt.x/4,y/3,7);
      }
      for(const i of [0,2,1,0,3,2]) vertex(corners[i]!,top,0.5,0.5,6);
    }
  }
  if (rule.stairTowerSlot) {
    // Plain precast circulation/stair tower headhouse rising cleanly inside Thoreau Hall footprint.
    const stA = midAlong, stW = ridge;
    const pt = new Vector2(axisX * stA - axisZ * stW, axisZ * stA + axisX * stW);
    if (pointInRings(pt.x, pt.y, rings)) addBox(stA, stW, 2.6, 2.6, roof - 0.3, roof + 2.2, 7, 6);
  }
  if (rule.stepCenterGym) {
    // Tall central limestone pilastered gymnasium block + upper clerestory glazing rising cleanly inside Totman Gym.
    const gymHalfA = Math.min(18, span * 0.24), gymHalfW = Math.min(14, half * 0.56);
    const gymCorners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
      const a = midAlong + u! * gymHalfA, w = ridge + v! * gymHalfW;
      return new Vector2(axisX * a - axisZ * w, axisZ * a + axisX * w);
    });
    if (gymCorners.every(c => pointInRings(c.x, c.y, rings))) {
      addBox(midAlong, ridge, gymHalfA, gymHalfW, roof - 0.3, roof + 3.4, 10, 6);
      addBox(midAlong, ridge, gymHalfA + 0.08, gymHalfW + 0.08, roof + 3.4, roof + 5.4, 11, 6);
      addBox(midAlong, ridge, gymHalfA + 0.22, gymHalfW + 0.22, roof + 5.4, roof + 6.0, 7, 6);
    }
  }

  // Optional classic campus roof dormers & brick end chimneys (kept strictly inside footprint).
  if (pitched && rule.chimneys) {
    if (!useMultiWingRoof) {
      for (const sgn of [-1, 1]) {
        const ca = midAlong + sgn * Math.max(1, span * 0.43);
        const pt = new Vector2(axisX * ca - axisZ * ridge, axisZ * ca + axisX * ridge);
        if (pointInRings(pt.x, pt.y, rings)) addBox(ca, ridge, 0.6, 0.6, roof - 0.5, roof + 1.6, 0, 7);
      }
    } else {
      // Single central chimney on historic converted house (Furcolo)
      const pt = new Vector2(axisX * midAlong - axisZ * ridge, axisZ * midAlong + axisX * ridge);
      if (pointInRings(pt.x, pt.y, rings)) addBox(midAlong, ridge, 0.7, 0.7, roof - 0.6, roof + 1.8, 0, 7);
    }
  }

  if (pitched && rule.cupola) {
    // On the highest part of the roof near the middle, well inside the walls.
    let best: Vector2 | undefined, score = -Infinity;
    for (let i = -6; i <= 6; i++) for (let j = -4; j <= 4; j++) {
      const along = (i / 6) * span * 0.3, across = (j / 4) * half * 0.8;
      const a = midAlong + along, w = ridge + across, pt = new Vector2(axisX * a - axisZ * w, axisZ * a + axisX * w);
      const inset = minDistToRings(pt.x, pt.y, rings);
      if (inset < 2.4 || !pointInRings(pt.x, pt.y, rings)) continue;
      const value = roofY(pt) * 6 - Math.hypot(along, across);
      if (value > score) [best, score] = [pt, value];
    }
    if (best) {
      const ca = axisX * best.x + axisZ * best.y, cw = widthCoord(best), y = roofY(best);
      for (const [size, lo, hi, side] of [[1.7, -0.8, 1.3, 7], [1.2, 1.3, 3.7, 4], [1.45, 3.7, 4.0, 7], [0.85, 4.0, 4.8, 15], [0.4, 4.8, 5.6, 15], [0.07, 5.6, 7.2, 7]] as const)
        addBox(ca, cw, size, size, y + lo, y + hi, side, side === 7 ? 7 : 15, 1, WHITE);
    }
  }

  if (pitched && rule.dormers) {
    if (!useMultiWingRoof && span > 20) {
      const count = Math.min(5, Math.max(2, Math.floor(span / 11)));
      for (let k = 0; k < count; k++) {
        const ca = minAlong + ((k + 0.5) / count) * span;
        for (const sgn of [-1, 1]) {
          const cw = ridge + sgn * half * 0.58;
          const pt = new Vector2(axisX * ca - axisZ * cw, axisZ * ca + axisX * cw);
          if (pointInRings(pt.x, pt.y, rings)) {
            const baseY = roofY(pt) - 0.3;
            addBox(ca, cw, 0.95, 1.05, baseY, baseY + 1.75, 4, roofRow, 1, WHITE);
          }
        }
      }
    } else if (useMultiWingRoof) {
      // Place dormers along long exterior edges inset cleanly onto the roof slope
      for (let i = 0; i < outer.length; i++) {
        const p = outer[i]!, q = outer[(i + 1) % outer.length]!;
        const len = p.distanceTo(q);
        if (len < 16) continue;
        const edx = (q.x - p.x) / len, edz = (q.y - p.y) / len;
        const inX = -edz, inZ = edx; // outer is positive area -> inward normal
        const count = rule.steep ? Math.floor(len / 7.6) : Math.min(4, Math.floor(len / 12));
        for (let k = 0; k < count; k++) {
          const t = (k + 0.5) / count;
          const mx = p.x + edx * len * t + inX * 2.2;
          const mz = p.y + edz * len * t + inZ * 2.2;
          if (!pointInRings(mx, mz, rings)) continue;
          const pt = new Vector2(mx, mz);
          const ca = axisX * mx + axisZ * mz;
          const cw = widthCoord(pt);
          const baseY = roofY(pt) - 0.3;
          addBox(ca, cw, 0.95, 0.95, baseY, baseY + (rule.steep ? 2.3 : 1.75), 4, roofRow, 1, WHITE);
        }
      }
    }
  }

  const swTower=b.archetype==='southwest_tower';
  const swLow=b.archetype==='southwest_lowrise';
  const cornice = (rule.cornice || swTower || swLow) && eave - floor > 3;
  const wallTop = cornice ? eave - (swTower ? 0.75 : 0.45) : eave;
  const floors=rule.floors ?? Math.max(1,Math.round((wallTop-floor)/3.25));
  const bayDiv = rule.bayStep ?? (house ? 4 : isSylvan ? 4.2 : 3.4);

  for(const ring of rings) for(const [i,p] of ring.entries()){
    const q=ring[(i+1)%ring.length]!, edgeLen=p.distanceTo(q), bays=Math.max(1,Math.round(edgeLen/bayDiv));
    const groundAO = (y: number, s: number) => s * (0.86 + 0.14 * Math.min(1, Math.max(0, (y - (floor - 0.25)) / 1.55)));
    function band(lo:number,hi:number,tile:number,repeats:number,shade=1){
      const loS = groundAO(lo, shade), hiS = groundAO(hi, shade);
      const verts:Vertex[]=[[0,lo,0],[0,hi,repeats],[1,hi,repeats],[0,lo,0],[1,hi,repeats],[1,lo,0]];
      for(const [end,y,v] of verts) vertex(end?q:p,y,end*bays,v,tile,y===lo?loS:hiS);
    }
    function bandSegment(a:Vector2, b2:Vector2, lo:number, hi:number, tile:number, u0:number, u1:number, vRep:number, shade=1){
      const loS = groundAO(lo, shade), hiS = groundAO(hi, shade);
      const verts:Vertex[]=[[0,lo,0],[0,hi,vRep],[1,hi,vRep],[0,lo,0],[1,hi,vRep],[1,lo,0]];
      for(const [end,y,v] of verts) vertex(end?b2:a,y,end?u1:u0,v,tile,y===lo?loS:hiS);
    }

    if(rise && !useMultiWingRoof){
      const splitCoords = rule.gambrel ? [ridge - 0.52 * half, ridge, ridge + 0.52 * half] : [ridge];
      const hits: { pt: Vector2; w: number }[] = [{ pt: p, w: widthCoord(p) }, { pt: q, w: widthCoord(q) }];
      const w0 = hits[0]!.w, w1 = hits[1]!.w;
      const extras: { pt: Vector2; w: number; t: number }[] = [];
      for (const coord of splitCoords) {
        const a = w0 - coord, c = w1 - coord;
        if (a * c < 0) {
          const t = a / (a - c);
          extras.push({ pt: p.clone().lerp(q, t), w: coord, t });
        }
      }
      extras.sort((x, y) => x.t - y.t);
      const allHits = [hits[0]!, ...extras, hits[1]!];
      for(let j=1;j<allHits.length;j++){
        const l=allHits[j-1]!.pt, r=allHits[j]!.pt;
        for(const [pt,y] of [[l,eave],[l,roofY(l)],[r,roofY(r)],[l,eave],[r,roofY(r)],[r,eave]] as const)
          vertex(pt,y,p.distanceTo(pt)/3.4,(y-eave)/3.25,wall);
      }
    }

    if (clearance !== undefined) {
      band(floor,wallTop,wall,Math.max(1,floors));
      if (cornice) band(wallTop,eave,7,1);
      continue;
    }
    band(base-1,floor,7,1);
    const shop=b.archetype==='downtown_storefront';
    const ap=axisX*p.x+axisZ*p.y-midAlong, aq=axisX*q.x+axisZ*q.y-midAlong;
    const isTowerEndPier = swTower && ap*aq>0 && Math.max(Math.abs(ap), Math.abs(aq)) > span*0.455;
    const hasGroundBand = shop || swTower || swLow || Boolean(rule.groundPlinth) || Boolean(rule.groundColonnade);
    const firstTop = hasGroundBand ? Math.min(wallTop, floor + (swTower ? 4.2 : 3.4)) : floor;

    if (shop && !rule.groundColonnade) {
      band(floor, firstTop, 3, 1);
    } else if (rule.groundColonnade || swLow || swTower) {
      // Recessed dark colonnade / tall entrance lobby glazing with concrete piloti piers and overhanging fascia beam
      const fasciaY = Math.max(floor + 0.5, firstTop - 0.65);
      for (let k = 0; k < bays; k++) {
        const t0 = k / bays, t1 = (k + (swTower ? 0.22 : 0.18)) / bays, t2 = (k + 1) / bays;
        const p0 = p.clone().lerp(q, t0);
        const p1 = p.clone().lerp(q, t1);
        const p2 = p.clone().lerp(q, t2);
        bandSegment(p0, p1, floor, fasciaY, 7, 0, 0.25, 1, 0.96);
        bandSegment(p1, p2, floor, fasciaY, swTower ? 3 : 7, 0, 0.75, 1, swTower ? 0.38 : 0.30);
      }
      band(fasciaY, firstTop, 7, 1);
    } else if (rule.groundPlinth) {
      band(floor, firstTop, 7, 1);
    }

    if (firstTop < wallTop) {
      if (isTowerEndPier) {
        band(firstTop, wallTop, 7, Math.max(1, floors - 1));
      } else if (swTower && wallTop - floor > 51.6) {
        const louv0=floor+48.5, louv1=floor+51.6;
        const midCore = bays >= 5 ? Math.floor(bays / 2) : -1;
        const nLo = Math.max(1, Math.round((louv0 - firstTop) / 3.25));
        const nHi = Math.max(1, Math.round((wallTop - louv1) / 3.25));
        if (midCore >= 0) {
          for (let k = 0; k < bays; k++) {
            const p0 = p.clone().lerp(q, k / bays), p1 = p.clone().lerp(q, (k + 1) / bays);
            const tTile = k === midCore ? 7 : wall;
            const sh = k === midCore ? 0.96 : 1;
            bandSegment(p0, p1, firstTop, louv0, tTile, k, k + 1, nLo, sh);
            bandSegment(p0, p1, louv1, wallTop, tTile, k, k + 1, nHi, sh);
          }
        } else {
          band(firstTop,louv0,wall,nLo);
          band(louv1,wallTop,wall,nHi);
        }
        band(louv0,louv1,7,1);
      } else if (rule.beltBand && wallTop - firstTop > 4.2) {
        // 3-story Marston Hall: ground brick + stone belt course + upper brick
        const b0 = Math.min(wallTop - 1, firstTop + 3.4);
        const b1 = Math.min(wallTop - 0.5, b0 + 0.65);
        band(firstTop, b0, wall, 1);
        band(b0, b1, 7, 1);
        band(b1, wallTop, wall, Math.max(1, floors - 1));
      } else if (rule.lowerBrickBand && wallTop - firstTop > 4.2) {
        // Machmer Hall: subtle reddish-brown brick lower band + light concrete spandrel + limestone upper
        const b0 = Math.min(wallTop - 1, firstTop + 3.4);
        const b1 = Math.min(wallTop - 0.5, b0 + 0.55);
        band(firstTop, b0, 13, 1);
        band(b0, b1, 7, 1);
        band(b1, wallTop, wall, Math.max(1, floors - 1));
      } else if (rule.stairTowerSlot && bays >= 5 && edgeLen >= 16) {
        // Vertical plain concrete stair-tower slot (Thoreau Hall facade core)
        const midBay = Math.floor(bays / 2);
        const uFloors = Math.max(1, floors);
        for (let k = 0; k < bays; k++) {
          const p0 = p.clone().lerp(q, k / bays);
          const p1 = p.clone().lerp(q, (k + 1) / bays);
          bandSegment(p0, p1, firstTop, wallTop, k === midBay ? 7 : wall, k, k + 1, uFloors, k === midBay ? 0.92 : 1);
        }
      } else {
        band(firstTop, wallTop, wall, Math.max(1, floors - Number(hasGroundBand)));
      }
    }

    if (cornice) {
      band(wallTop, eave, 7, 1);
    }
  }
  return finish();
}

export function createBuildings(buildings: BuildingFootprint[], ground: Ground, anisotropy = 1, physics?: LandmarkPhysics){
  const group=new Group(), texture=buildingAtlas();
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = anisotropy;
  const surface={value:null as Texture|null};
  const material=new MeshLambertMaterial({map:texture,vertexColors:true});
  material.customProgramCacheKey=()=>'buildings';
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float atlasRow; varying float vAtlasRow;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n vAtlasRow=atlasRow;');
    Object.assign(shader.uniforms,{uSurfaceMap:surface});
    shader.fragmentShader='varying float vAtlasRow; uniform sampler2D uSurfaceMap;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',
        'vec2 tileUV=vec2(vMapUv.x,(LAST_ROW-vAtlasRow+mix(0.00390625,0.99609375,fract(vMapUv.y)))/ROW_COUNT); vec2 tileDx=dFdx(vMapUv)/vec2(1.,ROW_COUNT),tileDy=dFdy(vMapUv)/vec2(1.,ROW_COUNT); diffuseColor*=textureGrad(map,tileUV,tileDx,tileDy);'
          .replaceAll('LAST_ROW',(ATLAS_ROWS-1).toFixed(1)).replaceAll('ROW_COUNT',ATLAS_ROWS.toFixed(1)))
      .replace('#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float rowId = floor(vAtlasRow + 0.5);
        bool hasWindows = (rowId < 4.5) || (rowId > 7.5 && rowId < 13.5) || rowId > 15.5;
        vec2 cell = floor(vMapUv);
        vec2 f = fract(vMapUv);
        float wx = rowId < 0.5 ? 0.28 : rowId < 1.5 ? 0.195 : rowId < 2.5 ? 0.156 : rowId < 3.5 ? 0.109 :
          rowId < 4.5 ? 0.297 : rowId < 8.5 ? 0.141 : rowId < 9.5 ? 0.352 : rowId < 10.5 ? 0.172 :
          rowId < 11.5 ? 0.039 : rowId < 12.5 ? 0.266 : rowId < 13.5 ? 0.180 : rowId < 16.5 ? 0.156 : 0.234;
        float wy0 = rowId < 0.5 ? 0.25 : rowId < 1.5 ? 0.242 : rowId < 2.5 ? 0.21 : rowId < 3.5 ? 0.078 :
          rowId < 4.5 ? 0.234 : rowId < 8.5 ? 0.156 : rowId < 9.5 ? 0.344 : rowId < 10.5 ? 0.172 :
          rowId < 11.5 ? 0.109 : rowId < 12.5 ? 0.141 : rowId < 13.5 ? 0.273 : rowId < 16.5 ? 0.391 : 0.344;
        float wy1 = rowId < 0.5 ? 0.805 : rowId < 1.5 ? 0.805 : rowId < 2.5 ? 0.78 : rowId < 3.5 ? 0.766 :
          rowId < 4.5 ? 0.781 : rowId < 8.5 ? 0.859 : rowId < 9.5 ? 0.703 : rowId < 10.5 ? 0.844 :
          rowId < 11.5 ? 0.891 : rowId < 12.5 ? 0.859 : rowId < 13.5 ? 0.805 : rowId < 16.5 ? 0.734 : 0.750;
        float inGlass = hasWindows ? step(wx, f.x) * step(f.x, 1.0 - wx) * step(wy0, f.y) * step(f.y, wy1) : 0.0;
        float pierGap = (rowId > 0.5 && rowId < 1.5) ? 0.117 : (rowId > 12.5 && rowId < 13.5) ? 0.125 :
          (rowId > 9.5 && rowId < 10.5) ? 0.062 : (rowId > 2.5 && rowId < 3.5) ? 0.047 : 0.020;
        float glassMask = inGlass * step(pierGap, abs(f.x - 0.5));
        if (uSpecQuality > 0.5) {
          if (glassMask > 0.5) {
            // Real panes never sit perfectly flush, so each catches a slightly different piece of sky.
            vec2 lean = fract(sin(vec2(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.14))) + rowId) * 43758.5) - 0.5;
            normal = normalize(normal + mat3(viewMatrix) * vec3(lean.x, lean.y * 0.6, -lean.x) * 0.035);
            umassSurface = UmassSurface(0.07, 0.0, 1.0, 0.09, 0.0);
          } else {
            vec4 relief = textureGrad(uSurfaceMap, tileUV, tileDx, tileDy);
            normal = umassTilt(normal, -vViewPosition, vMapUv, relief.rg * 2.0 - 1.0);
            umassSurface.rough = relief.b;
            umassSurface.cavity = relief.a;
            umassSurface.metal = abs(rowId - 12.0) < 0.1 ? 0.45 : abs(rowId - 14.0) < 0.1 ? 0.6 : abs(rowId - 11.0) < 0.1 ? 0.4 : 0.0;
          }
        }
        if (uNight > 0.01 && glassMask > 0.01) {
          float h = fract(dot(cell + vec2(rowId * 7.0, 3.0), vec2(0.3183099, 0.3678794)));
          h = fract(h * (17.0 + rowId * 5.0));
          float modern = step(7.5, rowId) * step(rowId, 11.5) * (1.0 - step(8.5, rowId) * step(rowId, 10.5));
          float litChance = (rowId > 2.5 && rowId < 3.5) ? step(0.08, h) * 1.15 :
            modern > 0.5 ? step(0.24, h) * (0.55 + 0.45 * fract(h * 11.0)) :
            step(0.34, h) * (0.45 + 0.55 * fract(h * 13.0));
          // Ceiling light pools at the top of the room, and some of the curtains are drawn.
          float room = mix(0.55, 1.45, smoothstep(wy0, wy1, f.y)) * mix(1.0, 0.62, step(0.72, fract(h * 29.0)));
          vec3 lamp = mix(vec3(1.0, 0.70, 0.33), vec3(1.0, 0.86, 0.62), fract(h * 47.0));
          totalEmissiveRadiance += lamp * glassMask * litChance * room * uNight * 1.25;
        }`);
  };
  patchHorizonFog(material, { snow: 'roof', receiver: true });
  const glass: number[] = [], identity = new Matrix4();
  const chunks=new Map<string,BufferGeometry[]>();
  const originX=Math.min(...buildings.map(b=>b.polygon[0]![0]![0]));
  const originZ=Math.min(...buildings.map(b=>b.polygon[0]![0]![1]));
  // Large enough that a long view stays inside the draw-call budget, small enough to skip what is behind you.
  const chunkSize=640;
  for(const b of buildings){
    const [x,z]=b.polygon[0]![0]! as Point;
    const key=Math.floor((x-originX)/chunkSize)+','+Math.floor((z-originZ)/chunkSize);
    if(!chunks.has(key)) chunks.set(key,[]);
    const part = buildingGeometry(b,ground,glass);
    if (b.structure) physics?.addLandmark('structure/'+b.id, identity, part, undefined, true);
    chunks.get(key)!.push(part);
  }
  const paneMaterial = patchHorizonFog(new MeshLambertMaterial({color:0x87bfd3, transparent:true, opacity:0.32, depthWrite:false, side:DoubleSide}), { rough: 0.05 });
  paneMaterial.forceSinglePass = true;
  if (glass.length) {
    const panes = new BufferGeometry().setAttribute('position',new Float32BufferAttribute(glass,3));
    panes.computeVertexNormals();
    group.add(new Mesh(panes,paneMaterial));
  }
  const chunkEntries:{mesh:Mesh;cx:number;cz:number;maxDistSq:number}[]=[];
  for(const [key,parts] of chunks){
    const merged=mergeGeometries(parts)!;
    merged.computeBoundingSphere();
    const sphere=merged.boundingSphere!;
    const mesh=new Mesh(merged,material);
    mesh.name='Buildings '+key; mesh.castShadow=mesh.receiveShadow=true;
    group.add(mesh);
    chunkEntries.push({mesh,cx:sphere.center.x,cz:sphere.center.z,maxDistSq:(1850+sphere.radius)**2});
    for(const g of parts) g.dispose();
  }
  return {
    group,
    material,
    /** The painted facades and how their relief is read, for the normal and roughness maps. */
    surface: { map: texture, columns: 1, rows: ATLAS_ROWS, relief: ATLAS_RELIEF, surface } satisfies SurfaceAtlas,
    update(cameraPosition: Vector3) {
      const overview = cameraPosition.y > 140;
      for (const chunk of chunkEntries) {
        if (overview) { chunk.mesh.visible = true; continue; }
        const dx = chunk.cx - cameraPosition.x, dz = chunk.cz - cameraPosition.z;
        chunk.mesh.visible = dx * dx + dz * dz <= chunk.maxDistSq;
      }
    },
    dispose(){for(const m of group.children)(m as Mesh).geometry.dispose(); paneMaterial.dispose();material.dispose();texture.dispose();},
  };
}
