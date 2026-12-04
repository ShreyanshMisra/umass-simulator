import { garberFence, garberStand } from './garber-layout';
import type { LandmarkBuilder, Paint, V3 } from './kit';

const silver: Paint = { surface: 'plain', color: '#c4c9c9' };
const iron: Paint = { surface: 'plain', color: '#35383a' };
const maroon: Paint = { surface: 'plain', color: '#881c1c' };
const cord: Paint = { surface: 'plain', color: '#d2c7ae' };

const build: LandmarkBuilder = (kit, site) => {
  const ground = site.ground;
  const {west, east, north, south} = garberStand;
  const deck = Math.max(ground(east,north),ground(east,south),ground(west,0));
  // Three seating blocks leave aisles either side of the central press box.
  for (let row=0; row<12; row++) {
    const x = east-row*0.75, y = deck+0.48+row*0.46;
    for (const [start,end] of [[north,-10],[-9,9],[10,south]] as const) {
      kit.poly([[x-.75,y,start],[x,y,start],[x,y,end],[x-.75,y,end]],silver,[0,1,0]);
      kit.wall(x,end,x,start,y-.46,y,silver);
      kit.poly([[x-.68,y+.17,start],[x-.42,y+.17,start],[x-.42,y+.17,end],[x-.68,y+.17,end]],silver,[0,1,0]);
      kit.wall(x-.42,end,x-.42,start,y,y+.17,silver);
    }
  }
  for (let z=north; z<=south; z+=5.8)
    kit.beam([west,ground(west,z)-0.6,z],[west,deck+6.8,z],0.15,iron);
  kit.box([west-0.08,deck+5.4,north],[west+0.08,deck+6.8,south],maroon);
  kit.box([west,deck+5.7,-5],[west+3.6,deck+7,5],maroon);
  kit.box([west,deck+7,-5],[west+3.6,deck+9.2,5],{surface:'curtain'});
  kit.box([west-.35,deck+9.2,-5.35],[west+4,deck+9.55,5.35],silver);
  kit.decal('garberSign',[west+3.62,deck+6.35,0],[1,0,0],9.4,1.18);

  // East Gatehouse Entrance Arch & Cast-Stone Piers opposite midfield (photo 03)
  const stonePier: Paint = { surface: 'concrete', color: '#d8cab0' };
  const stoneCap: Paint = { surface: 'concrete', color: '#b8aa92' };
  const gateY = ground(33, 0);
  for (const s of [-1, 1]) {
    kit.box([32.55, gateY - 0.4, s * 3.15 - 0.55], [33.65, gateY + 3.9, s * 3.15 + 0.55], stonePier);
    kit.box([32.45, gateY + 3.9, s * 3.15 - 0.65], [33.75, gateY + 4.18, s * 3.15 + 0.65], stoneCap, { skip: [] });
    // Flanking stone curb + maroon athletics banner adjacent to piers.
    kit.box([32.9, ground(33, s * 7) - 0.3, Math.min(s * 3.7, s * 10.5)], [33.4, ground(33, s * 7) + 0.45, Math.max(s * 3.7, s * 10.5)], stoneCap);
    kit.box([33.0, ground(33, s * 7) + 0.45, Math.min(s * 3.7, s * 10.5)], [33.3, ground(33, s * 7) + 1.65, Math.max(s * 3.7, s * 10.5)], maroon);
  }
  kit.box([32.75, gateY + 3.65, -3.5], [33.45, gateY + 4.1, 3.5], maroon, { skip: [] });
  for (let i = 0; i < 6; i++) {
    const z0 = -3.0 + i * 1.0, z1 = z0 + 1.0;
    const h0 = Math.sin((i / 6) * Math.PI) * 1.25;
    const h1 = Math.sin(((i + 1) / 6) * Math.PI) * 1.25;
    kit.beam([33.1, gateY + 4.1 + h0, z0], [33.1, gateY + 4.1 + h1, z1], 0.32, maroon);
  }
  // North-east barrel-roofed green-metal concession booth (photo 02)
  const sy0 = ground(27, -55);
  const shedRoof: Paint = { surface: 'metalRoof', color: '#5f8f68' };
  kit.box([24.5, sy0 - 0.4, -56.6], [29.5, sy0 + 2.5, -53.2], silver, { top: shedRoof });
  kit.box([24.3, sy0 + 2.5, -56.8], [29.7, sy0 + 3.15, -53.0], shedRoof, { skip: [] });
  kit.solidBox(24.5, -56.6, 29.5, -53.2);

  // Keep the east gate opposite midfield open between the team benches.
  for (const z of [-19,19]) {
    const y = ground(30,z);
    for (const dz of [-2.5,0,2.5]) kit.seat(29.8,y+0.61,z+dz,-Math.PI/2);
    kit.box([29.5,y+0.43,z-4],[30.2,y+0.61,z+4],silver);
    kit.box([30.1,y+0.61,z-4],[30.24,y+1.0,z+4],maroon);
    for (const foot of [-3,3]) kit.box([29.65,y-.2,z+foot],[30.1,y+.43,z+foot+.2],iron);
  }
  const tableY = ground(30,7);
  kit.box([29.7,tableY,5],[30.6,tableY+.98,9],maroon,{top:silver});

  function meshPanel(x: number,y: number,z: number,nx: number,nz: number,w: number,h: number) {
    for (const side of [-1,1])
      kit.decal('garberMesh',[x,y,z],[side*nx,0,side*nz],w,h);
  }
  for (const [x,z,ex,ez] of garberFence) {
    const length = Math.hypot(ex-x,ez-z), bays = Math.ceil(length/6);
    for (let i=0;i<=bays;i++) {
      const px=x+(ex-x)*i/bays, pz=z+(ez-z)*i/bays, y=ground(px,pz);
      kit.beam([px,y-.24,pz],[px,y+1.5,pz],0.095,iron);
      if (i === bays) break;
      const qx=px+(ex-x)/bays, qz=pz+(ez-z)/bays, qy=ground(qx,qz);
      kit.beam([px,y+1.42,pz],[qx,qy+1.42,qz],0.09,iron);
      meshPanel((px+qx)/2,(y+qy)/2+.74,(pz+qz)/2,(ez-z)/length,(x-ex)/length,length/bays,1.36);
    }
  }
  for (const side of [-1,1]) {
    const z=side*37, y=ground(0,z), half=0.9144, h=1.8288, back=z+side*1.8;
    const apex: V3 = [0,y+.04,back];
    kit.beam([-half,y+h,z],[half,y+h,z],0.065,maroon);
    for (const x of [-half,half]) {
      kit.beam([x,y,z],[x,y+h,z],0.065,maroon);
      kit.beam([x,y,z],apex,0.05,maroon);
      for (let j=1;j<=5;j++) kit.beam([x,y+h*j/5,z],apex,0.016,cord);
    }
    for (let j=1;j<8;j++) kit.beam([-half+2*half*j/8,y+h,z],apex,0.018,cord);
    for (let j=1;j<6;j++) {
      const k=j/6, netZ=z+(back-z)*k;
      kit.beam([-half*(1-k),y+h*(1-k),netZ],[half*(1-k),y+h*(1-k),netZ],0.018,cord);
    }
    const end=side*57.8;
    for (const x of [-12,-6,0,6,12]) {
      const g=ground(x,end);
      kit.beam([x,g-.35,end],[x,g+7,end],0.15,iron);
      if (x<12) meshPanel(x+3,g+3.6,end,0,1,6,6.8);
    }
  }

  const sy=ground(16,-58);
  for (const x of [13,19]) kit.beam([x,sy-.4,-58],[x,sy+5,-58],.22,iron);
  kit.box([11.8,sy+3,-58.3],[20.2,sy+6.9,-57.8],maroon);
  kit.decal('garberScoreboard',[16,sy+4.95,-57.8],[0,0,1],8,3.4,{glow:.65});
  for (const x of [-31,32]) for (const z of [-44,44]) {
    const y=ground(x,z);
    kit.beam([x,y-.65,z],[x,y+19,z],.34,silver);
    kit.box([x-.35,y+18.7,z-1.9],[x+.35,y+20.4,z+1.9],iron);
    const face=x-Math.sign(x)*.38;
    for (let i=0;i<4;i++) for (let j=0;j<2;j++) {
      kit.box([face-.05,y+18.85+j*.75,z-1.7+i*.89],[face+.05,y+19.43+j*.75,z-1.02+i*.89],
        {surface:'plain',color:'#fff5d9',glow:-3});
    }
  }
};
export default build;
