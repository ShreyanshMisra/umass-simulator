import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial, ShapeUtils, Vector2, type Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchHorizonFog } from '../engine/horizon-fog';
import { buildingAtlas } from './building-atlas';
import type { BuildingFootprint, Point } from './geodata';

type Ground = (x:number,z:number)=>number;
type Vertex = [number,number,number];
export function buildingGeometry(b: BuildingFootprint, ground: Ground) {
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
  const area=Math.abs(ShapeUtils.area(outer));
  const dorm=['central_ohill_dorm','northeast_brick','southwest_lowrise'].includes(b.archetype);
  const small=/^(shed|garage|garages|outbuilding|hut)$/.test(b.use??'') || (area<52 && b.use==='yes');
  const house=/^(house|detached|residential|semidetached_house|terrace)$/.test(b.use??'') ||
    (b.archetype==='generic_campus' && area<250 && b.height<=10 && !small && b.use==='yes');
  const pitched=b.roof ? /gabled|hipped|pyramidal|gambrel/.test(b.roof) :
    (b.roofStyle==='pitched_slate' || (b.roofStyle!=='flat' && b.roofStyle!=='metal' && (dorm || house || small)));
  let seed=0; for(const c of b.id) seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
  const wall=b.facadeRow ?? (small?5:house?4:b.archetype==='southwest_tower'?1:b.archetype==='southwest_lowrise'?13:
    b.archetype==='chc_modern'?8:b.archetype==='sylvan_concrete'?9:
    dorm || b.material==='brick' || b.archetype==='downtown_storefront'?0:
    b.material==='concrete'?2:[0,10,2,4][seed%4]!);
  const roofRow=b.roofStyle==='metal'?14:b.roofStyle==='pitched_slate'?15:6;
  const widthCoord=(p:Vector2)=>-axisZ*p.x+axisX*p.y;
  const offsets=outer.map(widthCoord), low=Math.min(...offsets), upper=Math.max(...offsets);
  const ridge=(low+upper)/2, half=Math.max(0.01,(upper-low)/2);
  const rise=pitched?Math.min(half*0.5,b.height*0.32,5):0;
  const floor=(base+high)/2, roof=Math.max(high+1,floor+b.height), eave=roof-rise;
  const roofY=(p:Vector2)=>roof-rise*Math.min(1,Math.abs(widthCoord(p)-ridge)/half);
  const pos:number[]=[], uv:number[]=[], colors:number[]=[], rows:number[]=[];
  const tint=new Color().setScalar(0.78+(seed%23)/100);
  function vertex(p:Vector2,y:number,u:number,v:number,row:number) {
    pos.push(p.x,y,p.y); uv.push(u,v); colors.push(tint.r,tint.g,tint.b); rows.push(row);
  }
  // Split faces at the ridge so concave outlines and holes keep their original roofs.
  function split(poly:Vector2[],side:number) {
    const out:Vector2[]=[];
    for(const [i,p] of poly.entries()){
      const q=poly[(i+1)%poly.length]!, a=side*(widthCoord(p)-ridge), c=side*(widthCoord(q)-ridge);
      if(a>=0) out.push(p);
      if(a*c<0) out.push(p.clone().lerp(q,a/(a-c)));
    }
    return out;
  }
  for(const tri of ShapeUtils.triangulateShape(outer,rings.slice(1))){
    const poly=tri.map(i=>points[i]!);
    for(const face of rise?[split(poly,1),split(poly,-1)]:[poly]){
      for(let j=1;j+1<face.length;j++) for(const p of [face[0]!,face[j+1]!,face[j]!])
        vertex(p,roofY(p),p.x/4,p.y/4,roofRow);
    }
  }
  // A raised mechanical enclosure gives the five Southwest towers their stepped skyline.
  const along=outer.map(p=>axisX*p.x+axisZ*p.y);
  const span=Math.max(...along)-Math.min(...along), midAlong=(Math.max(...along)+Math.min(...along))/2;
  if (b.archetype==='southwest_tower') {
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>{
      const a=midAlong+u!*span*0.23, w=ridge+v!*half*0.42;
      return new Vector2(axisX*a-axisZ*w,axisZ*a+axisX*w);
    });
    const top=roof+2.2;
    for(const [i,p] of corners.entries()){
      const q=corners[(i+1)%4]!;
      for(const [pt,y] of [[p,roof],[p,top],[q,top],[p,roof],[q,top],[q,roof]] as const)
        vertex(pt,y,pt.x/4,y/3,7);
    }
    for(const i of [0,2,1,0,3,2]) vertex(corners[i]!,top,0.5,0.5,6);
  }
  const floors=Math.max(1,Math.round((eave-floor)/3.25));
  for(const ring of rings) for(const [i,p] of ring.entries()){
    const q=ring[(i+1)%ring.length]!, bays=Math.max(1,Math.round(p.distanceTo(q)/(house?4:3.4)));
    function band(lo:number,hi:number,tile:number,repeats:number){
      const verts:Vertex[]=[[0,lo,0],[0,hi,repeats],[1,hi,repeats],[0,lo,0],[1,hi,repeats],[1,lo,0]];
      for(const [end,y,v] of verts) vertex(end?q:p,y,end*bays,v,tile);
    }
    band(base-1,floor,7,1);
    const shop=b.archetype==='downtown_storefront';
    const swTower=b.archetype==='southwest_tower';
    const swLow=b.archetype==='southwest_lowrise';
    const ap=axisX*p.x+axisZ*p.y-midAlong, aq=axisX*q.x+axisZ*q.y-midAlong;
    const isTowerEndPier = swTower && ap*aq>0 && Math.max(Math.abs(ap), Math.abs(aq)) > span*0.455;
    const firstTop=shop||swTower||swLow?Math.min(eave,floor+3.4):floor;
    if(shop) band(floor,firstTop,3,1);
    else if(swTower||swLow) band(floor,firstTop,7,1);
    if(firstTop<eave) {
      if(isTowerEndPier) {
        band(firstTop,eave,7,Math.max(1,floors-1));
      } else if(swTower && eave-floor>50) {
        const louv0=floor+48.5, louv1=floor+51.6;
        band(firstTop,louv0,wall,Math.max(1,Math.round((louv0-firstTop)/3.25)));
        band(louv0,louv1,7,1);
        band(louv1,eave,wall,Math.max(1,Math.round((eave-louv1)/3.25)));
      } else {
        band(firstTop,eave,wall,Math.max(1,floors-Number(shop||swTower||swLow)));
      }
    }
    if(rise){
      const hits=[p,q], a=widthCoord(p)-ridge,c=widthCoord(q)-ridge;
      if(a*c<0) hits.splice(1,0,p.clone().lerp(q,a/(a-c)));
      for(let j=1;j<hits.length;j++){
        const l=hits[j-1]!,r=hits[j]!;
        for(const [pt,y] of [[l,eave],[l,roofY(l)],[r,roofY(r)],[l,eave],[r,roofY(r)],[r,eave]] as const)
          vertex(pt,y,p.distanceTo(pt)/4,(y-eave)/3,7);
      }
    }
  }
  const g=new BufferGeometry();
  for(const [name,data,size] of [['position',pos,3],['color',colors,3],['uv',uv,2],['atlasRow',rows,1]] as const)
    g.setAttribute(name,new Float32BufferAttribute(data,size));
  g.computeVertexNormals();
  return g;
}

export function createBuildings(buildings: BuildingFootprint[], ground: Ground){
  const group=new Group(), texture=buildingAtlas();
  const material=new MeshLambertMaterial({map:texture,vertexColors:true});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float atlasRow; varying float vAtlasRow;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n vAtlasRow=atlasRow;');
    shader.fragmentShader='varying float vAtlasRow;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',
        'vec2 tileUV=vec2(vMapUv.x,(15.0-vAtlasRow+mix(0.00390625,0.99609375,fract(vMapUv.y)))/16.0); diffuseColor*=textureGrad(map,tileUV,dFdx(vMapUv)*vec2(1.,0.0625),dFdy(vMapUv)*vec2(1.,0.0625));')
      .replace('#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float rowId = floor(vAtlasRow + 0.5);
        bool hasWindows = (rowId < 4.5) || (rowId > 7.5 && rowId < 13.5);
        if (uNight > 0.01 && hasWindows) {
          vec2 cell = floor(vMapUv);
          vec2 f = fract(vMapUv);
          float wx = rowId < 0.5 ? 0.22 : rowId < 1.5 ? 0.19 : rowId < 2.5 ? 0.16 : rowId < 3.5 ? 0.06 :
            rowId < 4.5 ? 0.30 : rowId < 8.5 ? 0.14 : rowId < 9.5 ? 0.11 : rowId < 10.5 ? 0.17 :
            rowId < 11.5 ? 0.04 : rowId < 12.5 ? 0.27 : 0.17;
          float wy0 = rowId < 1.5 ? (rowId < 0.5 ? 0.20 : 0.16) : rowId < 2.5 ? 0.21 : rowId < 3.5 ? 0.09 :
            rowId < 4.5 ? 0.23 : rowId < 8.5 ? 0.16 : rowId < 9.5 ? 0.27 : rowId < 10.5 ? 0.20 :
            rowId < 11.5 ? 0.11 : rowId < 12.5 ? 0.14 : 0.23;
          float wy1 = rowId < 1.5 ? (rowId < 0.5 ? 0.81 : 0.84) : rowId < 2.5 ? 0.78 : rowId < 3.5 ? 0.81 :
            rowId < 4.5 ? 0.78 : rowId < 8.5 ? 0.86 : rowId < 9.5 ? 0.78 : rowId < 10.5 ? 0.81 :
            rowId < 11.5 ? 0.89 : rowId < 12.5 ? 0.86 : 0.81;
          float inGlass = step(wx, f.x) * step(f.x, 1.0 - wx) * step(wy0, f.y) * step(f.y, wy1);
          float mullion = rowId > 12.5 ? step(0.04, abs(f.x - 0.5)) : step(0.025, abs(f.x - 0.5));
          float h = fract(dot(cell + vec2(rowId * 7.0, 3.0), vec2(0.3183099, 0.3678794)));
          h = fract(h * (17.0 + rowId * 5.0));
          float modern = step(7.5, rowId) * step(rowId, 11.5) * (1.0 - step(8.5, rowId) * step(rowId, 10.5));
          float litChance = (rowId > 2.5 && rowId < 3.5) ? step(0.08, h) * 1.15 :
            modern > 0.5 ? step(0.24, h) * (0.55 + 0.45 * fract(h * 11.0)) :
            step(0.34, h) * (0.45 + 0.55 * fract(h * 13.0));
          totalEmissiveRadiance += vec3(1.0, 0.76, 0.38) * inGlass * mullion * litChance * uNight * 0.95;
        }`);
  };
  patchHorizonFog(material, 'roof');
  const chunks=new Map<string,BufferGeometry[]>();
  const originX=Math.min(...buildings.map(b=>b.polygon[0]![0]![0]));
  const originZ=Math.min(...buildings.map(b=>b.polygon[0]![0]![1]));
  // Group the expanded west strip into the existing aerial-view draw budget.
  const chunkSize=300;
  for(const b of buildings){
    const [x,z]=b.polygon[0]![0]! as Point;
    const key=Math.floor((x-originX)/chunkSize)+','+Math.floor((z-originZ)/chunkSize);
    if(!chunks.has(key)) chunks.set(key,[]);
    chunks.get(key)!.push(buildingGeometry(b,ground));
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
    update(cameraPosition: Vector3) {
      const overview = cameraPosition.y > 140;
      for (const chunk of chunkEntries) {
        if (overview) { chunk.mesh.visible = true; continue; }
        const dx = chunk.cx - cameraPosition.x, dz = chunk.cz - cameraPosition.z;
        chunk.mesh.visible = dx * dx + dz * dz <= chunk.maxDistSq;
      }
    },
    dispose(){for(const m of group.children)(m as Mesh).geometry.dispose(); material.dispose();texture.dispose();},
  };
}
