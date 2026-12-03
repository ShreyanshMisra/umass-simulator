import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const copper: Paint = { surface: 'zincPanel', color: 0xaf8574 };
const glazing: Paint = { surface: 'curtain', color: 0x77929b };
const build: LandmarkBuilder = (kit, site) => {
  const ring = site.footprints['way/483220334']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(ring, 2));
  const floor = terrain.max, footing = terrain.min - 1.2;
  kit.prism([ring], footing, floor + 4.3, glazing, {top:{surface:'metalRoof'}});
  const wings: Ring[] = [
    [[-31,1],[-22,-29],[35,-13],[29,3]],
    [[-25,23],[-27,10],[27,8],[24,24]],
  ];
  wings.forEach((wing, i) => {
    const roof = floor + (i ? 16.5 : 19.8);
    kit.prism([wing],floor+4.3,roof,copper,{top:{surface:'metalRoof'}});
    // Glazed western end, narrow punched windows along the cladding.
    for (let edge=0; edge<4; edge++) {
      const a=wing[edge]!, b=wing[(edge+1)%4]!;
      const dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz);
      const nx=dz/len, nz=-dx/len;
      const bays=edge===0 ? 1 : Math.max(2,Math.round(len/3.1));
      for (let bay=0; bay<bays; bay++) {
        const u=(bay+0.05)/bays, v=(bay+(edge===0 ? 0.95 : 0.43))/bays;
        const x=a[0]+nx*0.08, z=a[1]+nz*0.08;
        for (let row=0; row<3; row++) {
          const h=(roof-floor-4.3)/3, y=floor+4.3+row*h;
          kit.wall(x+dx*v,z+dz*v,x+dx*u,z+dz*u,y+0.45,y+h-0.25,{...glazing,fit:[edge===0 ? 10 : 1,1]});
        }
      }
    }
  });
};
export default build;
