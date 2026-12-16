import { groundRange, samplePoints, type LandmarkBuilder, type Paint } from './kit';

const brick: Paint = { surface: 'terracottaBrick', color: 0xc99c8e };
const concrete: Paint = { surface: 'concrete', color: 0xcfc7b8 };
const concreteBeam: Paint = { surface: 'concrete', color: 0xdad2c4 };
const darkRecess: Paint = { surface: 'plain', color: 0x22201e };
const glass: Paint = { surface: 'curtain', color: 0x2f4352 };
const lobbyGlass: Paint = { surface: 'warmGlass', color: 0x3b5262, glow: -0.2 };
const mullion: Paint = { surface: 'metalRoof', color: 0x454a50 };
const roofMat: Paint = { surface: 'metalRoof', color: 0xb9b4aa };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/184350299']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const doorG = site.ground(0, 20.22);
  const footing = terrain.min - 1.2;

  const midY = floor + 4.5;
  const roofY = floor + 9.6;
  const monitorTop = floor + 11.4;

  // 1. Ground-Floor Brick Core (x = -29.6..29.7, z = -20.1..20.1)
  kit.box([-29.6, footing, -20.1], [29.7, midY, 20.1], brick);
  // Four projecting concrete vestibule stair towers along North (-Z) and South (+Z) flanks.
  for (const [x0, x1] of [[-24.7, -15.2], [15.3, 25.0]] as const) {
    kit.box([x0, footing, -22.2], [x1, roofY - 1.0, -20.1], concrete);
    kit.box([x0, footing, 20.1], [x1, roofY - 1.0, 22.2], concrete);
  }
  // North (-Z) service wall bay & South (+Z) main plaza entry doors (ENTRANCES [0, 20.22] kept clear).
  kit.wall(5.0, -20.15, -5.0, -20.15, floor + 0.4, midY - 0.5, darkRecess);
  kit.wall(-8.0, 20.15, 8.0, 20.15, doorG + 0.1, midY - 0.5, lobbyGlass);
  kit.decal('door', [0, doorG + 1.5, 20.18], [0, 0, 1], 3.4, 2.9);

  // West (-X = -29.6, facing Street View!) recessed loading dock & entrance bay + flanking steps.
  kit.box([-29.75, floor + 0.1, -9.2], [-27.6, midY - 0.35, 9.2], darkRecess);
  kit.box([-30.4, footing, -10.8], [-29.55, floor + 0.75, -8.8], concrete);
  kit.box([-30.4, footing, 8.8], [-29.55, floor + 0.75, 10.8], concrete);
  kit.box([-30.4, footing, -8.8], [-29.55, floor + 0.35, 8.8], concrete);
  // Ground-floor window slots on East (+X = 29.7) wing as well.
  kit.wall(29.76, -12.0, 29.76, 12.0, floor + 1.4, midY - 0.8, lobbyGlass);

  // 2. Exposed Concrete Mid-Floor Balcony Beam Ledge + Precast Piers on ALL 4 Sides
  kit.box([-30.8, midY, -21.2], [30.9, midY + 0.85, 21.2], concreteBeam, { skip: [] });
  for (let x = -28.8; x <= 28.8; x += 9.6) {
    kit.box([x - 0.4, footing, -21.1], [x + 0.4, midY, -20.0], concrete);
    kit.box([x - 0.4, footing, 20.0], [x + 0.4, midY, 21.1], concrete);
  }
  for (let z = -18.0; z <= 18.0; z += 9.0) {
    kit.box([-30.7, footing, z - 0.4], [-29.5, midY, z + 0.4], concrete);
    kit.box([29.6, footing, z - 0.4], [30.8, midY, z + 0.4], concrete);
  }

  // 3. Upper 2nd-Floor Glazed Curtain Dining Pavilion Wrapping ALL 4 Sides + Concrete Columns/Mullions
  kit.box([-29.3, midY + 0.85, -19.8], [29.4, roofY - 1.15, 19.8], glass);
  for (let x = -28.0; x <= 28.0; x += 7.0) {
    kit.box([x - 0.16, midY + 0.85, -20.1], [x + 0.16, roofY - 1.15, -19.5], mullion);
    kit.box([x - 0.16, midY + 0.85, 19.5], [x + 0.16, roofY - 1.15, 20.1], mullion);
  }
  for (let z = -18.0; z <= 18.0; z += 6.0) {
    kit.box([-29.6, midY + 0.85, z - 0.16], [-29.0, roofY - 1.15, z + 0.16], concrete);
    kit.box([29.1, midY + 0.85, z - 0.16], [29.7, roofY - 1.15, z + 0.16], concrete);
  }
  // Horizontal mid-window concrete/metal rail wrapping the upper glass curtain.
  kit.box([-29.45, midY + 2.35, -19.95], [29.55, midY + 2.52, 19.95], mullion);

  // Cantilevered deep precast concrete roof beam fascia.
  kit.box([-31.2, roofY - 1.15, -21.6], [31.3, roofY + 0.2, 21.6], concreteBeam, { top: roofMat, skip: [] });

  // 4. Central Glazed Clerestory Roof Monitor
  kit.box([-16.0, roofY + 0.2, -11.0], [16.0, monitorTop, 11.0], glass, { top: roofMat });
  kit.box([-16.4, monitorTop - 0.3, -11.4], [16.4, monitorTop + 0.15, 11.4], concreteBeam, { top: roofMat, skip: [] });

  kit.decal('hampshireSign', [0, roofY - 0.5, 21.65], [0, 0, 1], 7.4, 1.1);
  kit.decal('hampshireSign', [0, roofY - 0.5, -21.65], [0, 0, -1], 7.4, 1.1);
  kit.decal('hampshireSign', [-31.25, roofY - 0.5, 0], [-1, 0, 0], 7.4, 1.1);
};

export default build;
