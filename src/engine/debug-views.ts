/**
 * Fixed review cameras for the visual grading loop (`?debugCam=1&view=dubois`).
 * Heights are metres above the terrain at each point, so views survive a rebake.
 * `?cam=x,h,z&look=x,h,z` overrides either end for ad-hoc framing.
 */

export type Spot = [x: number, aboveGround: number, z: number];
export interface DebugView { position: Spot; look: Spot }

export const DEBUG_VIEWS = {
  // Low over the pond's west bank toward Old Chapel, Du Bois rising behind.
  pond_chapel: { position: [12, 3.2, -44], look: [-104, 9, -46] },
  // The library tower from the lawn south-east of the plaza.
  dubois: { position: [-52, 1.7, -30], look: [-126, 40, -138] },
  // Southwest towers across the playing fields.
  southwest: { position: [-60, 18, 420], look: [-235, 30, 590] },
  // From the slope below Orchard Hill's dorms, west across campus.
  ohill_view: { position: [540, 14, -250], look: [-126, 30, -139] },
  // Eye level on North Pleasant Street, looking south past the bar strip.
  downtown_strip: { position: [552, 1.7, 1296], look: [580, 3.5, 1362] },
  // High oblique over the whole campus.
  aerial: { position: [520, 520, 760], look: [-60, 0, -120] },
  // Old Chapel close up from the walk south-east of it.
  herter: { position: [26, 5, 188], look: [-38, 13, 149] },
  design_building: { position: [191, 6, 68], look: [243, 9, 51] },
  goodell: { position: [-147, 3.5, -44], look: [-178, 6.5, -22] },
  thompson: { position: [-183, 4, -122], look: [-230, 15, -172] },
  old_chapel: { position: [-58, 1.7, -8], look: [-104, 12, -44] },
  // Fine Arts Center across Campus Pond, and its south bar from Haigis Mall.
  fac: { position: [-5, 5, -95], look: [72, 12, 25] },
  fac_south: { position: [30, 1.7, 150], look: [72, 10, 70] },
  // Mullins Center entrance from the north lot.
  mullins: { position: [-505, 2, -235], look: [-555, 8, -110] },
  // Campus Center slab over its plaza, and the Student Union's curved entrance.
  campus_center: { position: [45, 1.7, -280], look: [-26, 20, -352] },
  student_union: { position: [-140, 1.7, -215], look: [-80, 6, -252] },
  // Close looks at the bar facades.
  antonios: { position: [565, 2.4, 1375], look: [575, 3.6, 1378] },
  bars: { position: [556, 1.7, 1305], look: [588, 4, 1338] },
  mcmurphys: { position: [556, 1.7, 1398], look: [532, 4, 1380] },
  the_spoke: { position: [588, 1.7, 958], look: [618, 3, 937] },
  // Phase 11 athletics, overlook & cherry blossom grading angles.
  mcguirk: { position: [-788, 14, 1332], look: [-765, 5, 1245] },
  garber: { position: [-172, 6, 200], look: [-213, 4, 227] },
  dubois_overlook: { position: [-108, 91.5, -125], look: [-10, 6, -45] },
  southwest_blossoms: { position: [-226, 7, 512], look: [-262, 4, 529] },
} as const satisfies Record<string, DebugView>;

function spot(value: string | null): Spot | undefined {
  const parts = value?.split(',').map(Number);
  return parts?.length === 3 && parts.every(Number.isFinite) ? parts as Spot : undefined;
}

export function readDebugView(search: string): DebugView | undefined {
  const params = new URLSearchParams(search);
  if (params.get('debugCam') !== '1') return undefined;
  const preset = DEBUG_VIEWS[params.get('view') as keyof typeof DEBUG_VIEWS] ?? DEBUG_VIEWS.aerial;
  return { position: spot(params.get('cam')) ?? preset.position, look: spot(params.get('look')) ?? preset.look };
}
