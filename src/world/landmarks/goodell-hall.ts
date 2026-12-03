import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const white: Paint = { surface: 'plain', color: 0xf4f0e7 };
const build: LandmarkBuilder = (kit, site) => {
  const ring = site.footprints['way/147156711']!.polygon[0]!;
  const ground = groundRange(site.ground, samplePoints(ring, 2));
  const floor = ground.max + 0.1;
  kit.box([-33, ground.min - 1.2, -21], [5, floor + 11.8, 20], { surface: 'brickWindow' }, { top: { surface: 'metalRoof' } });
  kit.box([5, ground.min - 1.2, -26], [27, floor + 9.5, 26], { surface: 'georgianBrick' });
  kit.roof({ x0: 5, x1: 27, z0: -26, z1: 26, along: 'z', ends: ['hip','hip'], eave: floor + 9.5, ridge: floor + 13.2 });
  kit.box([26.9, ground.min - 1.2, -7], [33, floor + 0.35, 7], { surface: 'granite' });
  for (const z of [-6,-2,2,6]) {
    const column: Ring = Array.from({length: 12}, (_, i) => [32 + 0.46 * Math.cos(i*Math.PI/6), z + 0.46 * Math.sin(i*Math.PI/6)]);
    kit.prism([column], floor + 0.35, floor + 9.3, white);
    kit.box([31.35,floor+9.05,z-0.65],[32.65,floor+9.5,z+0.65],white);
  }
  kit.box([26.8,floor+9.5,-7.2],[33,floor+10.2,7.2],white);
  kit.roof({ x0: 26.8,x1: 33,z0: -7.2,z1: 7.2,along:'x',eave:floor+10.2,ridge:floor+13.35,gableWall:white });
  for (let bay = -5; bay <= 5; bay++) {
    const z = bay * 4.5;
    if (bay !== 0) kit.decal('sashWindow', [27.04, floor + 2.7, z], [1,0,0], 1.65, 3.4);
    kit.decal('sashWindow', [27.04, floor + 7.45, z], [1,0,0], 1.55, 2.4);
  }
  kit.decal('arch', [33.5, floor + 11.25, 0], [1,0,0], 1.65, 1.1);
  kit.decal('door',[27.05,floor+1.8,0],[1,0,0],2.3,3.1);
  kit.box([14,floor+12,-2],[18,floor+15.1,2],white);
  kit.box([14.6,floor+15.1,-1.4],[17.4,floor+17.2,1.4],{surface:'ribs'});
  kit.pyramid(16,0,3.4,3.4,floor+17.2,floor+20,{surface:'slate'});
};
export default build;
