import { groundRange, samplePoints, type LandmarkBuilder, type Paint } from './kit';

const cast: Paint = { surface: 'concrete', color: 0xe7dbbe };
const build: LandmarkBuilder = (kit, site) => {
  const ring = site.footprints['way/147156701']!.polygon[0]!;
  const range = groundRange(site.ground, samplePoints(ring, 2));
  const floor = range.max, footing = range.min - 1.2;
  kit.box([-39,footing,-5],[39,floor+6.2,8],{surface:'storefront'});
  kit.box([-40,floor+6.2,-5],[40,floor+25.5,10],cast);
  for (const z of [-5.05,10.05]) {
    const direction = Math.sign(z);
    kit.wall(-39.5*direction,z,39.5*direction,z,floor+6.65,floor+25,{surface:'panelGrid',fit:[36,5]});
    for (let bay=0; bay<=36; bay++) {
      const x=-39.55+bay*2.19;
      kit.box([x,floor+6.45,Math.min(z,z+direction*0.55)],[x+0.21,floor+25.2,Math.max(z,z+direction*0.55)],cast);
    }
    for (let row=0; row<=5; row++) {
      const y=floor+6.45+row*3.72;
      kit.box([-40,y,Math.min(z,z+direction*0.64)],[40,y+0.28,Math.max(z,z+direction*0.64)],cast);
    }
  }
  for (const x of [-32,-1,29]) kit.box([x-2.7,footing,-11],[x+2.7,floor+28.4,-4],cast);
  for (let x=-36; x<40; x+=9) kit.box([x,footing,8],[x+0.8,floor+6.2,9.5],cast);
  kit.box([-8,floor+25.5,-2],[13,floor+28,6],{surface:'ribs'});
};
export default build;
