import type { LandmarkBuilder, Paint, V3 } from './kit';

const concrete: Paint = { surface: 'concrete', color: '#c2b9ad' };
const aluminum: Paint = { surface: 'plain', color: '#bdc6cb' };
const steel: Paint = { surface: 'plain', color: '#535860' };
const maroon: Paint = { surface: 'plain', color: '#881c1c' };
const glass: Paint = { surface: 'curtain', color: '#a9cbd6' };
const gold: Paint = { surface: 'plain', color: '#ffde21' };

const build: LandmarkBuilder = (kit, site) => {
  function beam(a: V3, b: V3, width: number, paint = steel) {
    kit.beam(a, b, width, paint);
  }

  // The stands bow away from the sidelines near midfield. Split each deck into
  // bays with narrow concrete aisles and leave entry tunnels open at the lower rows.
  for (const side of [-1,1]) {
    for (let bay = 0; bay < 8; bay++) {
      const z0 = -70 + bay * 17.5, z1 = z0 + 17.5;
      const edge = (z: number) => 46.5 - 5.3 * (z/70)**2;
      const pt = (z: number, depth: number, y: number): V3 => [side*(edge(z)+depth), y, z];
      const tunnel = bay === 2 || bay === 5;
      for (let row = 0; row < 22; row++) {
        const d = row * 1.07, y = 1.6 + row*0.52;
        const start = z0 + (tunnel && row < 7 ? 4 : 0);
        kit.poly([pt(start,d,y),pt(z1,d,y),pt(z1,d+1.07,y),pt(start,d+1.07,y)],aluminum,[0,1,0]);
        kit.poly([pt(start,d,y-0.52),pt(z1,d,y-0.52),pt(z1,d,y),pt(start,d,y)],concrete,[-side,0,0]);
        kit.poly([pt(start,d,y+.025),pt(start+0.85,d,y+.025),pt(start+0.85,d+1.07,y+.025),pt(start,d+1.07,y+.025)],bay%2 ? maroon : steel,[0,1,0]);
      }
      const rear = 22*1.07;
      kit.poly([pt(z0,rear,-1.5),pt(z1,rear,-1.5),pt(z1,rear,12.52),pt(z0,rear,12.52)],concrete,[side,0,0]);
      for (const z of [z0,z1]) kit.poly([pt(z,0,-1.5),pt(z,rear,-1.5),pt(z,rear,12.5),pt(z,0,1.1)],concrete,[0,0,z===z0?-1:1]);
      beam(pt(z0,rear,13.65),pt(z1,rear,13.65),0.12,aluminum);
      beam(pt(z0,rear,12.5),pt(z0,rear,13.7),0.14);
    }
  }

  // West press box cantilevers out over the upper deck.
  for (const z of [-25,-12,0,12,25]) kit.box([-75,-1.6,z-1],[-72,13,z+1],concrete);
  kit.box([-78,12.7,-29],[-66.5,15.4,29],steel);
  kit.poly([[-66.4,15.4,29],[-66.4,15.4,-29],[-65.3,19.7,-29],[-65.3,19.7,29]],{...glass, glow:-1},[1,0,0]);
  kit.box([-78,15.4,-29],[-67,19.7,29],glass);
  kit.box([-78.8,19.7,-30],[-64.7,20.3,30],aluminum);
  kit.decal('stadiumSign',[-66.45,14,0],[1,0,0],41,2.25);

  const center = site.footprints['way/307329662']!;
  kit.prism(center.polygon,-1.8,8.8,{surface:'brick'}, {top:steel});
  kit.box([-31,4,-82],[31,8.95,-76],glass);
  kit.box([-32,4,-77],[32,4.45,-73.5],steel);
  beam([-32,5.55,-73.6],[32,5.55,-73.6],0.16,aluminum);
  for (let x=-32;x<=32;x+=4) beam([x,4.4,-73.6],[x,5.6,-73.6],0.12);
  kit.box([-32,8.95,-83],[32,9.45,-74.6],steel);

  for (const end of [-1,1]) {
    const z = end*54.86, post = z+end*2.2, y = site.ground(0,post);
    beam([0,y-.3,post],[0,y+2.4,post],0.24,gold);
    beam([0,y+2.4,post],[0,y+3.05,z],0.24,gold);
    beam([-2.82,y+3.05,z],[2.82,y+3.05,z],0.19,gold);
    for (const x of [-2.82,2.82]) beam([x,y+3.05,z],[x,y+11,z],0.14,gold);
  }
  // South scoreboard and landscaped berm flank an open approach to the field.
  const boardZ = 79;
  for (const x of [-8,8]) beam([x,site.ground(x,boardZ)-.4,boardZ],[x,12,boardZ],0.52);
  for (const y of [1,4]) {
    beam([-8,y,boardZ],[8,y+3,boardZ],0.2);
    beam([8,y,boardZ],[-8,y+3,boardZ],0.2);
  }
  kit.box([-12,7,78],[12,15,80],steel);
  kit.decal('scoreboard',[0,11,77.96],[0,0,-1],23,7.3,{glow:0.85});
  for (const x of [-23,23]) {
    const grass: Paint = {surface:'plain',color:'#6c874a'};
    kit.loft([[x-11,-1,76],[x+11,-1,76],[x+11,-1,86],[x-11,-1,86]],
      [[x-7,2.1,80],[x+7,2.1,80],[x+7,2.1,82],[x-7,2.1,82]],grass,[x,0,81]);
    kit.box([x-7,2,80],[x+7,2.1,82],grass);
  }
  for (const x of [-64,64]) for (const z of [-59,59]) {
    beam([x,-1.5,z],[x,36,z],0.65,aluminum);
    kit.box([x-.55,34,z-3.7],[x+.55,36.7,z+3.7],steel);
    for (let col=0;col<6;col++) for (let row=0;row<2;row++) {
      const face = x - Math.sign(x)*.59;
      kit.box([face-.08,34.25+row*1.2,z-3.4+col*1.15],[face+.08,35.15+row*1.2,z-2.49+col*1.15],
        {surface:'plain',color:'#fff6d9',glow:-3});
    }
  }
};
export default build;
