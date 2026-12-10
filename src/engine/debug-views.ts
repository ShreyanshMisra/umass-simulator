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
  pond_ripples: { position: [-13, 1.65, -34], look: [25, 0, -102] },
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
  isenberg: { position: [86, 4.5, 132], look: [152, 10, 152] },
  south_college: { position: [-160, 5, -55], look: [-212, 10, -108] },
  whitmore: { position: [32, 6, 362], look: [-5, 8, 298] },
  ilc: { position: [-12, 4.5, -215], look: [58, 11, -268] },
  isb: { position: [95, 4.5, -432], look: [152, 13, -435] },
  worcester_commons: { position: [68, 4.5, -472], look: [126, 9, -512] },
  lederle: { position: [25, 5, -595], look: [-68, 30, -592] },
  conte: { position: [-88, 5, -700], look: [-115, 16, -648] },
  rec_center: { position: [-465, 5, 42], look: [-405, 10, -24] },
  lsl: { position: [168, 9, -392], look: [238, 13, -386] },
  psb: { position: [56, 4.5, -512], look: [2, 9, -560] },
  boyden_gym: { position: [-252, 4.5, 295], look: [-309, 10, 245] },
  berkshire_commons: { position: [-215, 4.5, 732], look: [-258, 6, 742] },
  hampshire_commons: { position: [-362, 4.5, 522], look: [-313, 6, 528] },
  // Durfee Conservatory's glass gable from the garden seat walls.
  durfee: { position: [326, 2.2, -199], look: [343, 5, -229] },
  franklin_commons: { position: [298, 4.5, -116], look: [342, 7, -74] },
  curry_hicks: { position: [-182, 5.5, 222], look: [-126, 9, 158] },
  newman_center: { position: [348, 5, 118], look: [388, 7, 148] },
  pub_health: { position: [45, 4.5, -782], look: [2, 8, -822] },
  cics: { position: [-273, 5.5, -710], look: [-299, 8.5, -743] },
  chc: { position: [-448, 42, 110], look: [-315, 12, 95] },
  sw_courts: { position: [-290, 5.5, 690], look: [-314, 3.5, 646] },
  ohill_quad: { position: [548, 28, -445], look: [690, 15, -300] },
  sam_statue: { position: [-34, 4.5, -68], look: [-48, 3.5, -67] },
  haigis_mall: { position: [94, 4.5, 355], look: [100, 5.5, 326] },
  campus_pond: { position: [51, 4.5, -86], look: [20, 3.0, -96] },
  amherst_cinema: { position: [524, 4.5, 1412], look: [506, 6.0, 1448] },
  town_common: { position: [606, 5.5, 1482], look: [658, 12.0, 1475] },
  one_east: { position: [635, 6.5, 1020], look: [596, 10.0, 1068] },
  amherst_rotary: { position: [592, 4.5, 798], look: [608, 2.5, 781] },
  lorden: { position: [-665, 10, -212], look: [-725, 4, -158] },
  track: { position: [-808, 12, 745], look: [-865, 3, 660] },
  design_building: { position: [191, 6, 68], look: [243, 9, 51] },
  goodell: { position: [-147, 3.5, -44], look: [-178, 6.5, -22] },
  thompson: { position: [-183, 4, -122], look: [-230, 15, -172] },
  campus_wayfinding: { position: [-54, 1.75, -4], look: [-73, 3.0, -19] },
  butterfield_gateway: { position: [409, 1.85, 398], look: [421, 2.1, 380] },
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
