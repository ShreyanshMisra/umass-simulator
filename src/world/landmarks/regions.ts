import type { LandmarkBuilder } from './kit';

type Loader = () => Promise<{ default: LandmarkBuilder }>;

// Registration controls both runtime construction and Vite's regional chunks.
const regions: Record<string, Record<string, Loader>> = {
  'core': {
    'sam-minuteman-statue': () => import('./sam-minuteman-statue'),
    'haigis-mall': () => import('./haigis-mall'),
    'campus-pond': () => import('./campus-pond'),
    'south-college': () => import('./south-college'),
    'goodell-hall': () => import('./goodell-hall'),
    'thompson-hall': () => import('./thompson-hall'),
    'du-bois': () => import('./du-bois'),
    'old-chapel': () => import('./old-chapel'),
    'fine-arts-center': () => import('./fine-arts-center'),
    'campus-center': () => import('./campus-center'),
    'student-union': () => import('./student-union'),
  },
  'athletics-sw': {
    'mcguirk-stadium': () => import('./mcguirk-stadium'),
    'garber-field': () => import('./garber-field'),
    'track-complex': () => import('./track-complex'),
    'baseball-field': () => import('./baseball-field'),
    'boyden-gym': () => import('./boyden-gym'),
    'mullins-center': () => import('./mullins-center'),
    'rec-center': () => import('./rec-center'),
    'commonwealth-honors-college': () => import('./commonwealth-honors-college'),
    'southwest-basketball-court': () => import('./southwest-basketball-court'),
    'southwest-rail-jam': () => import('./southwest-rail-jam'),
    'berkshire-dining': () => import('./berkshire-dining'),
    'hampshire-dining': () => import('./hampshire-dining'),
    'curry-hicks-cage': () => import('./curry-hicks-cage'),
  },
  'north-east': {
    'lederle': () => import('./lederle'),
    'isb': () => import('./isb'),
    'ilc': () => import('./ilc'),
    'life-science-laboratories': () => import('./life-science-laboratories'),
    'durfee-conservatory': () => import('./durfee-conservatory'),
    'cics': () => import('./cics'),
    'conte': () => import('./conte'),
    'physical-sci-building': () => import('./physical-sci-building'),
    'worcester-dining': () => import('./worcester-commons'),
    'franklin-dining': () => import('./franklin-dining'),
    'orchard-hill-quad': () => import('./orchard-hill-quad'),
    'design-building': () => import('./design-building'),
    'herter-hall': () => import('./herter-hall'),
    'whitmore': () => import('./whitmore'),
    'isenberg': () => import('./isenberg'),
    'newman-center': () => import('./newman-center'),
    'pub-health': () => import('./pub-health'),
    'umass-skate-park': () => import('./umass-skate-park'),
  },
  'downtown': {
    'rec-room': () => import('./rec-room'),
    'the-spoke': () => import('./the-spoke'),
    'stackers': () => import('./stackers'),
    'monkey-bar': () => import('./monkey-bar'),
    'mcmurphys': () => import('./mcmurphys'),
    'antonios': () => import('./antonios'),
    'amherst-cinema': () => import('./amherst-cinema'),
    'amherst-town-common': () => import('./amherst-town-common'),
    'amherst-rotary': () => import('./amherst-rotary'),
    'downtown-corridor': () => import('./downtown-corridor'),
  },
};

export const landmarkRegions = Object.fromEntries(
  Object.entries(regions).map(([region, builders]) => [region, Object.keys(builders)]),
);
export const LANDMARK_MODULES: Record<string, Loader> = Object.assign({}, ...Object.values(regions));
