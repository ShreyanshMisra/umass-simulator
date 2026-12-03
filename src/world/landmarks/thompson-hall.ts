import { groundRange, samplePoints, type LandmarkBuilder, type Paint } from './kit';

const trim: Paint = { surface: 'buffLimestone' };
const build: LandmarkBuilder = (kit, site) => {
  const ring = site.footprints['way/147156729']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(ring, 2));
  const floor = terrain.max, footing = terrain.min - 1.2;
  kit.box([-32,footing,-26],[29,floor+8,4],{surface:'brickWindow'}, {top:{surface:'metalRoof'}});
  kit.box([10,footing,4],[15,floor+4.3,49],{surface:'curtain'});
  // The square tower stands apart from the long classroom wing.
  kit.box([-12,footing,18],[10,floor+3.9,40],{surface:'storefront'});
  kit.box([-12,floor+3.9,18],[10,floor+32,40],{surface:'oldBrick'});
  kit.box([-11.3,floor+32,18.7],[9.3,floor+34.6,39.3],{surface:'ribs',color:0xbfb3a6});
  for (let face = 0; face < 4; face++) {
    kit.at(-1,floor,29,face*Math.PI/2,() => {
      for (let bay = 0; bay < 6; bay++) {
        const x = -9.6 + bay * 3.65;
        kit.wall(x,11.04,x+1.35,11.04,3.9,32,{surface:'slit',fit:[1,8]});
        kit.box([x-0.15,3.9,11],[x,32,11.18],trim);
        kit.box([x-0.3,footing-floor,11],[x+0.2,3.9,11.22],trim);
      }
      for (let row = 0; row <= 8; row++) {
        const y = 3.9 + row * 3.5;
        kit.box([-11,y,11],[11,y+0.15,11.22],trim);
      }
    });
  }
};
export default build;
