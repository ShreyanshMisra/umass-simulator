export type QualityPreset = 'low' | 'medium' | 'high' | 'extreme';
export type QualityMode = 'auto' | QualityPreset;

export const QUALITY_ORDER: readonly QualityMode[] = ['auto', 'high', 'extreme', 'medium', 'low'];
export const QUALITY_LABELS: Record<QualityMode, string> = {
  auto: 'Auto',
  high: 'High',
  medium: 'Medium',
  extreme: 'Extreme',
  low: 'Low',
};

export type SurfaceDetail = 0 | 1 | 2 | 3;

/** 0 draws straight to the canvas. 1 adds temporal anti-aliasing and bloom. 2 adds occlusion, light shafts and motion blur. */
export type PostTier = 0 | 1 | 2;

export interface QualityProfile {
  preset: QualityPreset;
  maxPixels: number;
  maxDpr: number;
  shadowSize: number;
  shadowStride: number;
  reflections: boolean;
  surfaceDetail: SurfaceDetail;
  drunkPost: boolean;
  detailScale: number;
  landCoverSize: number;
  post: PostTier;
  /** Size the world is drawn at before the temporal filter brings it up to full size. */
  renderScale: number;
}

const STORAGE_KEY = 'umass_quality';

export function loadSavedQuality(fallback: QualityMode = 'auto'): QualityMode {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (raw && QUALITY_ORDER.includes(raw as QualityMode)) return raw as QualityMode;
  } catch { /* ignore storage errors */ }
  return fallback;
}

export function saveQuality(mode: QualityMode): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, mode);
  } catch { /* ignore storage errors */ }
}

export function isMobileClient(): boolean {
  if (typeof matchMedia === 'undefined') return false;
  return matchMedia('(pointer: coarse)').matches;
}

export function profileFor(preset: QualityPreset, mobile = isMobileClient()): QualityProfile {
  if (preset === 'low') {
    return {
      preset,
      maxPixels: 1_000_000,
      maxDpr: mobile ? 1.15 : 1.0,
      shadowSize: 1024,
      shadowStride: 3,
      reflections: false,
      surfaceDetail: 0,
      drunkPost: false,
      detailScale: 0.45,
      landCoverSize: 1024,
      post: mobile ? 0 : 1,
      renderScale: mobile ? 1 : 0.8,
    };
  }
  if (preset === 'medium') {
    return {
      preset,
      maxPixels: mobile ? 1_650_000 : 2_300_000,
      maxDpr: mobile ? 1.35 : 1.5,
      shadowSize: mobile ? 1024 : 2048,
      shadowStride: 2,
      reflections: !mobile,
      surfaceDetail: 1,
      drunkPost: true,
      detailScale: 0.72,
      landCoverSize: mobile ? 1024 : 2048,
      post: 1,
      renderScale: 0.8,
    };
  }
  if (preset === 'extreme') {
    return {
      preset,
      maxPixels: mobile ? 2_600_000 : 5_400_000,
      maxDpr: 1.5,
      shadowSize: 2048,
      shadowStride: 1,
      reflections: true,
      surfaceDetail: 3,
      drunkPost: true,
      detailScale: 1.35,
      landCoverSize: mobile ? 1024 : 2048,
      post: 2,
      renderScale: 1,
    };
  }
  return {
    preset,
    maxPixels: mobile ? 2_000_000 : 3_700_000,
    maxDpr: 1.5,
    shadowSize: 2048,
    shadowStride: 1,
    reflections: true,
    surfaceDetail: 2,
    drunkPost: true,
    detailScale: 1.0,
    landCoverSize: mobile ? 1024 : 2048,
    post: 2,
    renderScale: 0.85,
  };
}

export function computeEffectiveDpr(width: number, height: number, maxDpr: number, maxPixels: number, resScale = 1): number {
  const native = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const target = Math.min(native, maxDpr) * resScale;
  const pixels = Math.max(1, width * height);
  const cappedByBudget = Math.sqrt((maxPixels * resScale * resScale) / pixels);
  return Math.max(0.65, Math.min(target, cappedByBudget));
}

export function createQualityScaler(
  onApply: (profile: QualityProfile, resScale: number) => void,
  initialMode: QualityMode = loadSavedQuality(),
) {
  const mobile = isMobileClient();
  let mode: QualityMode = initialMode;
  let preset: QualityPreset = mode === 'auto' ? (mobile ? 'medium' : 'high') : mode;
  let resScale = 1.0;
  let frameAcc = 0;
  let frameCount = 0, stableWindows = 0;
  // Phones in low power mode and some monitors refresh at 30 or 50 Hz. A steady frame there is not a slow one.
  let refreshMs = 1000 / 60;
  let idle: number[] = [];

  function apply() {
    onApply(profileFor(preset, mobile), resScale);
  }

  function setMode(next: QualityMode) {
    mode = next;
    saveQuality(next);
    preset = next === 'auto' ? (mobile ? 'medium' : 'high') : next;
    resScale = 1.0;
    frameAcc = frameCount = stableWindows = 0;
    apply();
  }

  /** Frame intervals measured while nothing is drawn, which show how fast the display itself refreshes. */
  function recordIdle(frameMs: number) {
    if (frameMs <= 0 || frameMs > 200) return;
    idle.push(frameMs);
    if (idle.length < 24) return;
    refreshMs = Math.min(1000 / 24, Math.max(1000 / 60, idle.sort((a, b) => a - b)[8]!));
    idle = [];
  }

  function recordFrame(frameMs: number) {
    if (mode !== 'auto' || frameMs <= 0 || frameMs > 200) return;
    frameAcc += frameMs;
    frameCount++;
    if (frameCount < 45) return;
    const avg = frameAcc / frameCount;
    frameAcc = frameCount = 0;
    // One slow window reduces load. Require four stable windows before recovery.
    stableWindows = avg < refreshMs * 1.05 ? stableWindows + 1 : 0;
    if (avg > refreshMs * 1.17) {
      if (resScale > 0.72) {
        resScale = Math.max(0.7, Math.round((resScale - 0.12) * 100) / 100);
        apply();
      } else if (preset === 'high') {
        preset = 'medium';
        resScale = 0.92;
        apply();
      } else if (preset === 'medium') {
        preset = 'low';
        resScale = 0.85;
        apply();
      }
    } else if (stableWindows >= 4) {
      stableWindows = 0;
      if (resScale < 1) {
        resScale = Math.min(1, Math.round((resScale + 0.08) * 100) / 100);
      } else if (preset === 'low' || (preset === 'medium' && !mobile)) {
        preset = preset === 'low' ? 'medium' : 'high';
        resScale = 0.8;
      } else return;
      apply();
    }
  }

  return {
    get mode() { return mode; },
    get label() { return QUALITY_LABELS[mode]; },
    get profile() { return profileFor(preset, mobile); },
    get resScale() { return resScale; },
    setMode,
    cycle() {
      const next = QUALITY_ORDER[(QUALITY_ORDER.indexOf(mode) + 1) % QUALITY_ORDER.length]!;
      setMode(next);
      return next;
    },
    recordFrame,
    recordIdle,
    dispose() {},
  };
}
