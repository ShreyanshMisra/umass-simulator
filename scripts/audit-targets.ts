import { DEBUG_VIEWS } from '../src/engine/debug-views';
import type { AuditDistrict } from './audit-shared';

export interface AuditTargetSpec {
  id: string;
  name: string;
  district: AuditDistrict;
  type: 'landmark' | 'generic';
  /** Landmark id in zones.json / LANDMARK_MODULES when type === 'landmark'. */
  landmarkId?: string;
  /** OSM footprint IDs in buildings.json or zones.json landmarkFootprints. */
  buildingIds: string[];
  /** Key in DEBUG_VIEWS when starting from an existing debug view. */
  debugView?: keyof typeof DEBUG_VIEWS;
  /** Override desired camera [x, z] if different from debugView.position. */
  desiredCamXZ?: [number, number];
  /** Override game-only camera [x, z] when Street View pano fell inside a building box. */
  gameCamXZ?: [number, number];
  /** Fallback camera height above ground if no Street View pano is found. */
  fallbackCamH?: number;
  /** Override building target [x, z] instead of computing centroid from footprints. */
  targetXZ?: [number, number];
  /** Override target look height above ground (defaults to mid-height of building). */
  targetAboveGround?: number;
}

export const AUDIT_TARGETS: readonly AuditTargetSpec[] = [
  // =========================================================================
  // 1. ACADEMIC CORE (25 spots: 19 landmarks + 6 major generic clusters)
  // =========================================================================
  {
    id: 'du-bois',
    name: 'W.E.B. Du Bois Library',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'du-bois',
    buildingIds: ['relation/4054634', 'way/40694454'],
    debugView: 'dubois',
  },
  {
    id: 'old-chapel',
    name: 'Old Chapel',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'old-chapel',
    buildingIds: ['way/147156753'],
    debugView: 'old_chapel',
    targetAboveGround: 10,
  },
  {
    id: 'herter',
    name: 'Herter Hall',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'herter-hall',
    buildingIds: ['way/147156701'],
    debugView: 'herter',
  },
  {
    id: 'isenberg',
    name: 'Isenberg School of Management',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'isenberg',
    buildingIds: ['relation/17798539'],
    debugView: 'isenberg',
  },
  {
    id: 'south-college',
    name: 'South College',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'south-college',
    buildingIds: ['way/495323096'],
    debugView: 'south_college',
  },
  {
    id: 'goodell',
    name: 'Goodell Hall',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'goodell-hall',
    buildingIds: ['way/147156711'],
    debugView: 'goodell',
  },
  {
    id: 'thompson',
    name: 'Thompson Hall',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'thompson-hall',
    buildingIds: ['way/147156729'],
    debugView: 'thompson',
  },
  {
    id: 'whitmore',
    name: 'Whitmore Administration Building',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'whitmore',
    buildingIds: ['relation/9408496'],
    debugView: 'whitmore',
  },
  {
    id: 'design-building',
    name: 'John W. Olver Design Building',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'design-building',
    buildingIds: ['way/483220334'],
    debugView: 'design_building',
  },
  {
    id: 'ilc',
    name: 'Integrative Learning Center',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'ilc',
    buildingIds: ['way/292876549'],
    debugView: 'ilc',
    desiredCamXZ: [119, -287], // N Pleasant St east side facing ILC
  },
  {
    id: 'fac',
    name: 'Fine Arts Center',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'fine-arts-center',
    buildingIds: ['way/30698359'],
    debugView: 'fac',
  },
  {
    id: 'fac-south',
    name: 'Fine Arts Center (South / Haigis Mall)',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'fine-arts-center',
    buildingIds: ['way/30698359'],
    debugView: 'fac_south',
  },
  {
    id: 'campus-center',
    name: 'Campus Center / Blue Wall',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'campus-center',
    buildingIds: ['way/30698361'],
    debugView: 'campus_center',
  },
  {
    id: 'student-union',
    name: 'Student Union',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'student-union',
    buildingIds: ['way/30698362'],
    debugView: 'student_union',
  },
  {
    id: 'curry-hicks',
    name: 'Curry Hicks Cage',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'curry-hicks-cage',
    buildingIds: ['way/147156702'],
    debugView: 'curry_hicks',
    gameCamXZ: [-182, 222],
    fallbackCamH: 5.5,
  },
  {
    id: 'boyden-gym',
    name: 'Boyden Gymnasium',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'boyden-gym',
    buildingIds: ['way/130730304'],
    debugView: 'boyden_gym',
    desiredCamXZ: [-371, 251], // Commonwealth Ave west of Boyden
  },
  {
    id: 'rec-center',
    name: 'Recreation Center',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'rec-center',
    buildingIds: ['way/147156712'],
    debugView: 'rec_center',
  },
  {
    id: 'mullins',
    name: 'Mullins Center',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'mullins-center',
    buildingIds: ['way/30698363'],
    debugView: 'mullins',
  },
  {
    id: 'chc',
    name: 'Commonwealth Honors College',
    district: 'academic-core',
    type: 'landmark',
    landmarkId: 'commonwealth-honors-college',
    buildingIds: ['way/304034779', 'way/220564406', 'way/220564407'],
    debugView: 'chc',
    desiredCamXZ: [-375, 110], // Commonwealth Ave / Honors College edge at eye level
    fallbackCamH: 4,
  },
  {
    id: 'machmer-hall',
    name: 'Machmer Hall',
    district: 'academic-core',
    type: 'generic',
    buildingIds: ['way/40693158'],
    desiredCamXZ: [-208, -245], // Hicks Way / Campus Center Way
  },
  {
    id: 'bartlett-hall',
    name: 'Bartlett Hall',
    district: 'academic-core',
    type: 'generic',
    buildingIds: ['way/147156714'],
    desiredCamXZ: [-200, 92], // Hicks Way
  },
  {
    id: 'tobin-hall',
    name: 'Tobin Hall',
    district: 'academic-core',
    type: 'generic',
    buildingIds: ['way/147156703'],
    desiredCamXZ: [-187, 115], // Hicks Way
  },
  {
    id: 'morrill-ii',
    name: 'Morrill II',
    district: 'academic-core',
    type: 'generic',
    buildingIds: ['way/131281207'],
    desiredCamXZ: [138, -155], // North Pleasant St
  },
  {
    id: 'morrill-iv-north',
    name: 'Morrill IV North',
    district: 'academic-core',
    type: 'generic',
    buildingIds: ['way/110428294'],
    desiredCamXZ: [126, -241], // North Pleasant St
  },
  {
    id: 'studio-arts',
    name: 'Studio Arts Building',
    district: 'academic-core',
    type: 'generic',
    buildingIds: ['way/217243375'],
    desiredCamXZ: [360, 116], // Thatcher Rd
  },

  // =========================================================================
  // 2. SOUTHWEST (13 spots: 4 landmarks + 9 towers/low-rise dorm clusters)
  // =========================================================================
  {
    id: 'southwest-towers',
    name: 'Southwest Residential Towers',
    district: 'southwest',
    type: 'generic',
    buildingIds: ['way/187132545', 'way/1391493913', 'way/1391493914', 'way/1391493915', 'way/1391493916'],
    debugView: 'southwest',
    desiredCamXZ: [-155, 450], // Sunset Ave / Mass Ave edge
  },
  {
    id: 'berkshire-dining',
    name: 'Berkshire Dining Commons',
    district: 'southwest',
    type: 'landmark',
    landmarkId: 'berkshire-dining',
    buildingIds: ['way/184350201'],
    debugView: 'berkshire_commons',
  },
  {
    id: 'hampshire-dining',
    name: 'Hampshire Dining Commons',
    district: 'southwest',
    type: 'landmark',
    landmarkId: 'hampshire-dining',
    buildingIds: ['way/184350299'],
    debugView: 'hampshire_commons',
  },
  {
    id: 'mcguirk',
    name: 'Warren McGuirk Alumni Stadium',
    district: 'southwest',
    type: 'landmark',
    landmarkId: 'mcguirk-stadium',
    buildingIds: ['way/145173738', 'way/145173739'],
    debugView: 'mcguirk',
    desiredCamXZ: [-624, 1278], // Stadium Drive
  },
  {
    id: 'coolidge-hall',
    name: 'Coolidge Hall',
    district: 'southwest',
    type: 'generic',
    buildingIds: ['way/187132545'],
    desiredCamXZ: [-296, 612], // Southwest Circle
  },
  {
    id: 'washington-hall',
    name: 'Washington Hall',
    district: 'southwest',
    type: 'generic',
    buildingIds: ['way/1391493913'],
    desiredCamXZ: [-186, 838], // Fearing St
  },
  {
    id: 'kennedy-hall',
    name: 'Kennedy Hall',
    district: 'southwest',
    type: 'generic',
    buildingIds: ['way/1391493915'],
    desiredCamXZ: [-163, 485], // Sunset Ave
  },
  {
    id: 'cance-hall',
    name: 'Cance Hall',
    district: 'southwest',
    type: 'generic',
    buildingIds: ['way/187132539'],
    desiredCamXZ: [-255, 861], // Fearing St
  },
  {
    id: 'moore-hall',
    name: 'Moore Hall',
    district: 'southwest',
    type: 'generic',
    buildingIds: ['way/187132540'],
    desiredCamXZ: [-360, 687], // Southwest Circle
  },
  {
    id: 'pierpont-hall',
    name: 'Pierpont Hall',
    district: 'southwest',
    type: 'generic',
    buildingIds: ['way/187132543'],
    desiredCamXZ: [-418, 772], // University Dr
  },
  {
    id: 'thoreau-hall',
    name: 'Thoreau Hall',
    district: 'southwest',
    type: 'generic',
    buildingIds: ['way/187132541'],
    desiredCamXZ: [-280, 403], // Massachusetts Ave
  },
  {
    id: 'emerson-hall',
    name: 'Emerson Hall',
    district: 'southwest',
    type: 'generic',
    buildingIds: ['way/187132542'],
    desiredCamXZ: [-431, 588], // University Dr
  },
  {
    id: 'patterson-hall',
    name: 'Patterson Hall',
    district: 'southwest',
    type: 'generic',
    buildingIds: ['way/184350150'],
    desiredCamXZ: [-102, 793], // Sunset Ave
  },

  // =========================================================================
  // 3. CENTRAL & ORCHARD HILL (12 spots: 5 landmarks + 7 dorms/UHS)
  // =========================================================================
  {
    id: 'franklin-dining',
    name: 'Franklin Dining Commons',
    district: 'central-ohill',
    type: 'landmark',
    landmarkId: 'franklin-dining',
    buildingIds: ['way/217243328'],
    debugView: 'franklin_commons',
    desiredCamXZ: [380, -85], // Thatcher Rd
  },
  {
    id: 'durfee',
    name: 'Durfee Conservatory',
    district: 'central-ohill',
    type: 'landmark',
    landmarkId: 'durfee-conservatory',
    buildingIds: ['way/217243405'],
    debugView: 'durfee',
    desiredCamXZ: [359, -255], // Thatcher Rd
  },
  {
    id: 'newman-center',
    name: 'Newman Catholic Center',
    district: 'central-ohill',
    type: 'landmark',
    landmarkId: 'newman-center',
    buildingIds: ['way/1290335069'],
    debugView: 'newman_center',
    desiredCamXZ: [352, 137], // Thatcher Rd
  },
  {
    id: 'ohill-quad',
    name: 'Orchard Hill Quad (Dickinson / Field / Grayson)',
    district: 'central-ohill',
    type: 'landmark',
    landmarkId: 'orchard-hill-quad',
    buildingIds: ['way/217242584', 'way/217242648', 'way/217242684', 'way/304031887'],
    debugView: 'ohill_quad',
    desiredCamXZ: [637, -451], // Orchard Hill Dr north of quad
    fallbackCamH: 6,
  },
  {
    id: 'ohill-grayson',
    name: 'Orchard Hill (Grayson / Field)',
    district: 'central-ohill',
    type: 'landmark',
    landmarkId: 'orchard-hill-quad',
    buildingIds: ['way/217242648'],
    desiredCamXZ: [550, -315], // Orchard Hill Dr
  },
  {
    id: 'chadbourne-hall',
    name: 'Chadbourne Hall',
    district: 'central-ohill',
    type: 'generic',
    buildingIds: ['way/217242668'],
    desiredCamXZ: [670, -45], // Orchard Hill Dr / Clark Hill Rd
  },
  {
    id: 'baker-hall',
    name: 'Baker Hall',
    district: 'central-ohill',
    type: 'generic',
    buildingIds: ['way/217242795'],
    desiredCamXZ: [629, -148], // Orchard Hill Dr
  },
  {
    id: 'gorman-hall',
    name: 'Gorman Hall',
    district: 'central-ohill',
    type: 'generic',
    buildingIds: ['way/217243049'],
    desiredCamXZ: [492, 98], // Butterfield Terrace
  },
  {
    id: 'van-meter-hall',
    name: 'Van Meter Hall',
    district: 'central-ohill',
    type: 'generic',
    buildingIds: ['way/217242529'],
    desiredCamXZ: [629, -148], // Orchard Hill Dr
  },
  {
    id: 'butterfield-hall',
    name: 'Butterfield Hall',
    district: 'central-ohill',
    type: 'generic',
    buildingIds: ['way/217242558'],
    desiredCamXZ: [729, -37], // Clark Hill Rd
  },
  {
    id: 'wheeler-hall',
    name: 'Wheeler Hall',
    district: 'central-ohill',
    type: 'generic',
    buildingIds: ['way/217243078'],
    desiredCamXZ: [467, -36], // Infirmary Way
  },
  {
    id: 'uhs-building',
    name: 'University Health Services',
    district: 'central-ohill',
    type: 'generic',
    buildingIds: ['way/217243172'],
    desiredCamXZ: [418, -168], // Infirmary Way
  },

  // =========================================================================
  // 4. NORTHEAST (13 spots: 8 landmarks + 5 engineering/brick dorm clusters)
  // =========================================================================
  {
    id: 'isb',
    name: 'Integrated Sciences Building',
    district: 'northeast',
    type: 'landmark',
    landmarkId: 'isb',
    buildingIds: ['way/217244017'],
    debugView: 'isb',
  },
  {
    id: 'worcester-dining',
    name: 'Worcester Dining Commons',
    district: 'northeast',
    type: 'landmark',
    landmarkId: 'worcester-dining',
    buildingIds: ['way/217056238'],
    debugView: 'worcester_commons',
  },
  {
    id: 'lsl',
    name: 'Life Science Laboratories',
    district: 'northeast',
    type: 'landmark',
    landmarkId: 'life-science-laboratories',
    buildingIds: ['way/217243843'],
    debugView: 'lsl',
    desiredCamXZ: [269, -400], // Thatcher Rd
  },
  {
    id: 'psb',
    name: 'Physical Sciences Building',
    district: 'northeast',
    type: 'landmark',
    landmarkId: 'physical-sci-building',
    buildingIds: ['way/678935094', 'way/719082383'],
    debugView: 'psb',
  },
  {
    id: 'lederle',
    name: 'Lederle Graduate Research Center',
    district: 'northeast',
    type: 'landmark',
    landmarkId: 'lederle',
    buildingIds: ['way/122196717', 'way/122196721'],
    debugView: 'lederle',
  },
  {
    id: 'conte',
    name: 'Silvio O. Conte Polymer Center',
    district: 'northeast',
    type: 'landmark',
    landmarkId: 'conte',
    buildingIds: ['way/122196718'],
    debugView: 'conte',
  },
  {
    id: 'cics',
    name: 'CICS Building',
    district: 'northeast',
    type: 'landmark',
    landmarkId: 'cics',
    buildingIds: ['way/1456797029', 'way/51650200'],
    debugView: 'cics',
  },
  {
    id: 'pub-health',
    name: 'SPHHS Hub',
    district: 'northeast',
    type: 'landmark',
    landmarkId: 'pub-health',
    buildingIds: ['way/1482052846'],
    debugView: 'pub_health',
  },
  {
    id: 'goessmann-lab',
    name: 'Goessmann Laboratory',
    district: 'northeast',
    type: 'generic',
    buildingIds: ['way/51648973'],
    desiredCamXZ: [57, -547], // N Pleasant St
  },
  {
    id: 'marston-hall',
    name: 'Marston Hall',
    district: 'northeast',
    type: 'generic',
    buildingIds: ['way/51649170'],
    desiredCamXZ: [-232, -640], // Natural Resources Rd / Governors Dr
  },
  {
    id: 'eng-lab-ii',
    name: 'Engineering Laboratory II',
    district: 'northeast',
    type: 'generic',
    buildingIds: ['way/149698363'],
    desiredCamXZ: [-387, -636], // North Service Rd / Governors Dr
  },
  {
    id: 'knowlton-hall',
    name: 'Knowlton Hall',
    district: 'northeast',
    type: 'generic',
    buildingIds: ['way/216996570'],
    desiredCamXZ: [44, -578], // N Pleasant St
  },
  {
    id: 'lewis-hall',
    name: 'Lewis Hall',
    district: 'northeast',
    type: 'generic',
    buildingIds: ['way/216996572'],
    desiredCamXZ: [249, -736], // Thatcher Rd
  },

  // =========================================================================
  // 5. SYLVAN & NORTH (7 spots: Sylvan concrete suites + North Apts + North edge)
  // =========================================================================
  {
    id: 'brown-hall',
    name: 'Brown Hall (Sylvan)',
    district: 'sylvan-north',
    type: 'generic',
    buildingIds: ['way/216996564'],
    desiredCamXZ: [331, -930], // Eastman Ln
  },
  {
    id: 'cashin-hall',
    name: 'Cashin Hall (Sylvan)',
    district: 'sylvan-north',
    type: 'generic',
    buildingIds: ['way/216996565'],
    desiredCamXZ: [404, -948], // Eastman Ln
  },
  {
    id: 'mcnamara-hall',
    name: 'McNamara Hall (Sylvan)',
    district: 'sylvan-north',
    type: 'generic',
    buildingIds: ['way/216996574'],
    desiredCamXZ: [288, -1084], // North Residential Dr
  },
  {
    id: 'north-a',
    name: 'North Apartments A',
    district: 'sylvan-north',
    type: 'generic',
    buildingIds: ['way/216955124'],
    desiredCamXZ: [172, -1052], // North Residential Dr
  },
  {
    id: 'north-b',
    name: 'North Apartments B',
    district: 'sylvan-north',
    type: 'generic',
    buildingIds: ['way/216955125'],
    desiredCamXZ: [242, -859], // Eastman Ln
  },
  {
    id: 'totman-gym',
    name: 'Totman Gym',
    district: 'sylvan-north',
    type: 'generic',
    buildingIds: ['way/216955133'],
    desiredCamXZ: [87, -780], // Eastman Ln
  },
  {
    id: 'furcolo-hall',
    name: 'Furcolo Hall',
    district: 'sylvan-north',
    type: 'generic',
    buildingIds: ['relation/2875758'],
    desiredCamXZ: [5, -1001], // North Residential Dr
  },

  // =========================================================================
  // 6. DOWNTOWN AMHERST (12 spots: 9 landmarks + 3 downtown generic blocks)
  // =========================================================================
  {
    id: 'antonios',
    name: "Antonio's Pizza",
    district: 'downtown',
    type: 'landmark',
    landmarkId: 'antonios',
    buildingIds: ['way/354595951'],
    debugView: 'antonios',
  },
  {
    id: 'bars',
    name: "Downtown Bar Strip (Stacker's / Monkey Bar)",
    district: 'downtown',
    type: 'landmark',
    landmarkId: 'stackers',
    buildingIds: ['way/354595950', 'way/1458778031'],
    debugView: 'bars',
  },
  {
    id: 'mcmurphys',
    name: "McMurphy's",
    district: 'downtown',
    type: 'landmark',
    landmarkId: 'mcmurphys',
    buildingIds: ['way/217242823'],
    debugView: 'mcmurphys',
  },
  {
    id: 'the-spoke',
    name: 'The Spoke',
    district: 'downtown',
    type: 'landmark',
    landmarkId: 'the-spoke',
    buildingIds: ['way/207135976'],
    debugView: 'the_spoke',
  },
  {
    id: 'rec-room',
    name: 'The Rec Room',
    district: 'downtown',
    type: 'landmark',
    landmarkId: 'rec-room',
    buildingIds: ['way/217242563'],
    desiredCamXZ: [664, 955], // Pray St
  },
  {
    id: 'amherst-cinema',
    name: 'Amherst Cinema',
    district: 'downtown',
    type: 'landmark',
    landmarkId: 'amherst-cinema',
    buildingIds: ['way/217242982'],
    debugView: 'amherst_cinema',
  },
  {
    id: 'town-common',
    name: 'Amherst Town Common',
    district: 'downtown',
    type: 'landmark',
    landmarkId: 'amherst-town-common',
    buildingIds: ['way/217242512', 'way/217242605', 'way/217242609'],
    debugView: 'town_common',
  },
  {
    id: 'one-east',
    name: 'One East Pleasant',
    district: 'downtown',
    type: 'landmark',
    landmarkId: 'downtown-corridor',
    buildingIds: ['way/705564962'],
    debugView: 'one_east',
  },
  {
    id: 'amherst-rotary',
    name: 'Amherst Rotary',
    district: 'downtown',
    type: 'landmark',
    landmarkId: 'amherst-rotary',
    buildingIds: ['amherst-rotary-island'],
    debugView: 'amherst_rotary',
  },
  {
    id: 'amherst-fire',
    name: 'Amherst Fire Department',
    district: 'downtown',
    type: 'generic',
    buildingIds: ['way/217242830'],
    desiredCamXZ: [559, 1311], // North Pleasant St
  },
  {
    id: 'st-brigids',
    name: "St Brigid's Church",
    district: 'downtown',
    type: 'generic',
    buildingIds: ['way/207132876'],
    desiredCamXZ: [558, 1211], // North Pleasant St
  },
  {
    id: 'downtown-npleasant-south',
    name: 'North Pleasant Downtown Block',
    district: 'downtown',
    type: 'generic',
    buildingIds: ['way/1458778025'],
    desiredCamXZ: [563, 1420], // Amity / South Pleasant corner
  },
];
