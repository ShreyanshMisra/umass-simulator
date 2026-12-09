import { groundRange, insideRing, ringArea, samplePoints, type LandmarkBuilder, type Paint, type Ring, type V3 } from './kit';

/**
 * W.E.B. Du Bois Library (1973): a 28-storey square tower of red brick piers
 * with narrow full-height window slots, notched corners and a solid brick
 * crown, standing on a paved entrance plaza with a sunken courtyard.
 *
 * Local frame: origin at the tower centroid, +X along the tower's longest
 * mapped wall. The plaza and courtyard extend toward -X (south, toward Old
 * Chapel); the entrance canopy faces the courtyard.
 */

const BRICK: Paint = { surface: 'brick' };
const PIER_SHADE: Paint = { surface: 'brick', color: 0xe9ded8 };
const CONCRETE: Paint = { surface: 'concrete' };
const TRIM: Paint = { surface: 'plain', color: 0xd9cdb4 };
const UP: V3 = [0, 1, 0], DOWN: V3 = [0, -1, 0];

const W = 17.05;        // fin plane: half-width of the tower envelope
const G = 16.05;        // glass plane, one metre behind the fins
const L = 12.7;         // half-span of the slotted part of each face
const NOTCH = 15.0;     // end piers stop here, leaving a 2 m notch at each corner
const SLOTS = 9;
const SLOT = 1.15;
const PITCH = (2 * L - SLOT) / (SLOTS - 1);
const FLOOR = 3.11;
const CROWN = 4.6;

const build: LandmarkBuilder = (kit, site) => {
  const tower = site.footprints['way/40694454'];
  const podium = site.footprints['relation/4054634'];
  const height = tower?.height ?? 87.2;
  const top = height - CROWN;
  const floors = Math.round(top / FLOOR);

  // Plaza deck sits just above the highest ground under the podium so no terrain pokes through.
  const outer: Ring = podium?.polygon[0] ?? [[-72, -31], [28, -31], [28, 35], [-72, 35]];
  const hole: Ring | undefined = podium?.polygon[1];
  const samples = samplePoints(outer, 3).filter(([x, z]) => !hole || !insideRing(x, z, hole));
  const range = groundRange(site.ground, samples);
  const deck = Math.max(0.3, range.max + 0.15);
  const footing = range.min - 1.5;

  // --- Podium: concrete retaining edge, paver deck with the courtyard opening.
  kit.prism([outer], footing, deck, CONCRETE);
  kit.prism(hole ? [outer, hole] : [outer], footing, deck, null, { top: { surface: 'pavers' } });
  // Parapets where the plaza edge stands well above surrounding ground; broad access steps elsewhere.
  const ccw = ringArea(outer) > 0 ? outer.slice().reverse() : outer;
  for (let i = 0; i < ccw.length; i++) {
    const [ax, az] = ccw[i]!, [bx, bz] = ccw[(i + 1) % ccw.length]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 4) continue;
    const midDrop = deck - site.ground((ax + bx) / 2, (az + bz) / 2);
    // Inset 0.35 m toward the deck interior (left of the outward-facing wall direction).
    const ux = (bz - az) / length, uz = -(bx - ax) / length;
    if (midDrop >= 0.9) {
      const nx = ux * 0.35, nz = uz * 0.35;
      kit.wall(ax, az, bx, bz, deck, deck + 0.95, CONCRETE);
      kit.wall(bx + nx, bz + nz, ax + nx, az + nz, deck, deck + 0.95, CONCRETE);
      kit.poly([[ax + nx, deck + 0.95, az + nz], [bx + nx, deck + 0.95, bz + nz], [bx, deck + 0.95, bz], [ax, deck + 0.95, az]], TRIM, UP);
    } else if (midDrop > 0.22) {
      // Concrete step tread halfway down from deck so players can walk smoothly up onto the podium.
      const stepW = 0.8;
      const wx = ux * stepW, wz = uz * stepW;
      const treadY = deck - Math.min(0.42, midDrop * 0.5);
      kit.wall(ax - wx, az - wz, bx - wx, bz - wz, footing, treadY, CONCRETE);
      kit.poly([[ax, treadY, az], [bx, treadY, bz], [bx - wx, treadY, bz - wz], [ax - wx, treadY, az - wz]], { surface: 'pavers' }, UP);
    }
  }

  if (hole) sunkenCourtyard(hole, deck);

  // --- Tower: four identical faces around a square core.
  for (const rot of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    kit.at(0, deck, 0, rot, () => {
      // Glass slots, one strip per bay, with the cream mechanical-floor band near the top.
      for (let i = 0; i < SLOTS; i++) {
        const t0 = -L + i * PITCH, t1 = t0 + SLOT;
        kit.wall(t0, G, t1, G, 0, top, { surface: 'slit', fit: [1, floors] });
        const band = top - 3 * FLOOR;
        kit.wall(t0, G + 0.05, t1, G + 0.05, band - 0.9, band, TRIM);
        kit.wall(t0, G + 0.05, t1, G + 0.05, top - 0.7, top, TRIM);
      }
      // Brick fins between the slots.
      for (let i = 0; i + 1 < SLOTS; i++) {
        const t0 = -L + i * PITCH + SLOT, t1 = -L + (i + 1) * PITCH;
        kit.box([t0, 0, G], [t1, top, W], BRICK, { skip: ['top', 'bottom', 'north'] });
      }
      // Wide end piers and the notch walls of the core.
      kit.box([L, 0, G], [NOTCH, top, W], PIER_SHADE, { skip: ['top', 'bottom', 'north'] });
      kit.box([-NOTCH, 0, G], [-L, top, W], PIER_SHADE, { skip: ['top', 'bottom', 'north'] });
      kit.wall(NOTCH, G, G, G, 0, top, BRICK);
      kit.wall(-G, G, -NOTCH, G, 0, top, BRICK);
    });
  }

  // --- Crown: solid brick band with the same notched outline, roof and mechanical penthouse.
  // The fin envelope with an L-shaped groove at each corner. It is star-shaped
  // about the centre, so sorting by angle gives a simple ring.
  const crown: Ring = [];
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    for (const [a, b] of [[NOTCH, W], [NOTCH, G], [G, G], [G, NOTCH], [W, NOTCH]] as const) crown.push([sx * a, sz * b]);
  }
  crown.sort((p, q) => Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0]));
  kit.prism([crown], deck + top, deck + height, BRICK, { top: { surface: 'concrete', color: 0x9c958a }, bottom: BRICK });
  kit.prism([crown.map(([x, z]) => [x * 1.012, z * 1.012] as [number, number])], deck + height - 0.45, deck + height + 0.05, TRIM);
  kit.box([-7, deck + height, -5], [7, deck + height + 3.4, 5], CONCRETE, { top: { surface: 'concrete', color: 0x8c867c } });
  kit.box([2.5, deck + height + 3.4, -0.25], [3, deck + height + 12, 0.25], { surface: 'plain', color: 0x6b6b6b });

  // --- Entrance canopy on the courtyard face, carried by brick piers.
  kit.at(0, deck, 0, -Math.PI / 2, () => {
    const depth = W + 6.2;
    kit.box([-6, 3.4, W], [6, 4.7, depth], { surface: 'concrete', color: 0xe8e0cc }, { skip: ['north'] });
    for (const t of [-5.2, 5.2]) kit.box([t - 0.45, 0, depth - 1.1], [t + 0.45, 3.4, depth - 0.2], BRICK, { skip: ['bottom', 'top'] });
    kit.decal('duBoisSign', [0, 4.05, depth], [0, 0, 1], 10.5, 1.0);
    kit.decal('duBoisSign', [6, 4.05, W + 3.1], [1, 0, 0], 5.6, 0.55);
    kit.decal('duBoisSign', [-6, 4.05, W + 3.1], [-1, 0, 0], 5.6, 0.55);
    kit.wall(-4.5, W + 0.02, 4.5, W + 0.02, 0, 3.4, { surface: 'storefront', fit: [4, 1], glow: 0.25 });
  });

  // --- Concrete planters with autumn shrubs around the plaza.
  const planter = (x: number, z: number) => {
    kit.box([x - 0.9, deck, z - 0.9], [x + 0.9, deck + 0.7, z + 0.9], CONCRETE, { top: { surface: 'foliage' } });
  };
  if (hole) {
    const xs = hole.map(p => p[0]), zs = hole.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    for (let z = z0 + 4; z <= z1 - 3; z += 8) planter(x0 - 4.5, z);
    for (let x = x0 + 4; x <= x1 - 2; x += 8) { planter(x, z0 - 4.5); planter(x, z1 + 4.5); }
  }
  for (const z of [-24, 24]) for (const x of [-10, 10]) if (insideRing(x, z, outer)) planter(x, z);

  // --- Low brutalist concrete plaza benches / seat walls surrounding Du Bois (grindable ledges).
  const benchH = 0.48;
  const plazaBench = (x0: number, z0: number, x1: number, z1: number) => {
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    if (!insideRing(mx, mz, outer) || (hole && insideRing(mx, mz, hole))) return;
    const minX = Math.min(x0, x1) - 0.4, maxX = Math.max(x0, x1) + 0.4;
    const minZ = Math.min(z0, z1) - 0.4, maxZ = Math.max(z0, z1) + 0.4;
    kit.box([minX, deck, minZ], [maxX, deck + benchH, maxZ], { surface: 'concrete', color: 0xd8d0c0 }, { top: TRIM });
    kit.rail([x0, deck + benchH, z0], [x1, deck + benchH, z1], 'ledge', 'Du Bois Bench');
  };
  plazaBench(22.8, -20, 22.8, -12);
  plazaBench(22.8, 12, 22.8, 20);
  plazaBench(-56, -24.5, -46, -24.5);
  plazaBench(-38, -24.5, -28, -24.5);
  plazaBench(-56, 24.5, -46, 24.5);
  plazaBench(-38, 24.5, -28, 24.5);
  plazaBench(-66.5, -12, -66.5, -2);
  plazaBench(-66.5, 2, -66.5, 12);

  function sunkenCourtyard(ring: Ring, deckY: number) {
    const floor = deckY - 4.4, fascia = deckY - 1.25;
    kit.prism([ring], floor, floor, null, { top: { surface: 'pavers', color: 0xc9c4bc } });
    // Order the hole so each wall faces into the courtyard.
    const inward = ringArea(ring) > 0 ? ring : ring.slice().reverse();
    for (let i = 0; i < inward.length; i++) {
      const [ax, az] = inward[i]!, [bx, bz] = inward[(i + 1) % inward.length]!;
      const length = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / length, uz = (bz - az) / length;
      const nx = -uz, nz = ux; // into the courtyard
      // Lower-level glazing behind brick piers, under a cream concrete fascia.
      kit.wall(ax, az, bx, bz, floor, fascia, { surface: 'storefront', fit: [Math.round(length / 3), 1], glow: 0.15 });
      kit.wall(ax + nx * 0.4, az + nz * 0.4, bx + nx * 0.4, bz + nz * 0.4, fascia, deckY + 0.1, { surface: 'concrete', color: 0xf0e8d6 });
      kit.poly([[ax, fascia, az], [bx, fascia, bz], [bx + nx * 0.4, fascia, bz + nz * 0.4], [ax + nx * 0.4, fascia, az + nz * 0.4]], TRIM, DOWN);
      kit.poly([[ax + nx * 0.4, deckY + 0.1, az + nz * 0.4], [bx + nx * 0.4, deckY + 0.1, bz + nz * 0.4], [bx, deckY + 0.1, bz], [ax, deckY + 0.1, az]], TRIM, UP);
      const piers = Math.max(2, Math.round(length / 4.2));
      for (let k = 0; k <= piers; k++) {
        const t = 0.35 + (length - 0.7) * k / piers;
        const px = ax + ux * t, pz = az + uz * t;
        const c = [px - 0.35 * ux, pz - 0.35 * uz, px + 0.35 * ux, pz + 0.35 * uz] as const;
        kit.wall(c[0] + nx * 0.45, c[1] + nz * 0.45, c[2] + nx * 0.45, c[3] + nz * 0.45, floor, fascia, BRICK);
        kit.wall(c[0], c[1], c[0] + nx * 0.45, c[1] + nz * 0.45, floor, fascia, BRICK);
        kit.wall(c[2] + nx * 0.45, c[3] + nz * 0.45, c[2], c[3], floor, fascia, BRICK);
      }
      // Hedge along the railing on the plaza above.
      const hx = -nx * 0.9, hz = -nz * 0.9;
      kit.wall(bx + hx, bz + hz, ax + hx, az + hz, deckY, deckY + 0.85, { surface: 'foliage' });
      kit.poly([[ax + hx, deckY + 0.85, az + hz], [bx + hx, deckY + 0.85, bz + hz], [bx - nx * 0.1, deckY + 0.85, bz - nz * 0.1],
        [ax - nx * 0.1, deckY + 0.85, az - nz * 0.1]], { surface: 'foliage' }, UP);
      kit.wall(ax - nx * 0.1, az - nz * 0.1, bx - nx * 0.1, bz - nz * 0.1, deckY, deckY + 0.85, { surface: 'foliage' });
    }
    // Planting beds and a bench row in the courtyard.
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    for (const [dx, dz, w, d] of [[-7, -6, 6, 4], [6, 5, 7, 4], [-4, 8, 4, 3], [8, -8, 3, 5]] as const) {
      kit.box([cx + dx - w / 2, floor, cz + dz - d / 2], [cx + dx + w / 2, floor + 0.55, cz + dz + d / 2],
        { surface: 'concrete', color: 0xd8d0c0 }, { top: { surface: 'foliage' } });
    }
  }
};

export default build;
