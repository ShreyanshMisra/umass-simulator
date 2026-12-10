export const COMBO_LINK_WINDOW = 2.6;
export const COMBO_BANKED_DISPLAY = 1.8;
export const BEST_COMBO_STORAGE_KEY = 'umass-best-combo';
export const GRIND_LOCK_POINTS = 200;
export const GRIND_POINTS_PER_SEC = 160;

export type ComboStatus = 'idle' | 'building' | 'landed';

export interface TrickComboSnapshot {
  active: boolean;
  status: ComboStatus;
  tricks: string[];
  basePoints: number;
  multiplier: number;
  total: number;
  timerFrac: number;
  isNewBest: boolean;
  bestCombo: number;
}

interface ParsedTrick {
  label: string;
  points: number;
  isGrind: boolean;
}

const EXACT_TRICK_POINTS: Record<string, number> = {
  'OLLIE': 100,
  'POP SHUVIT': 250,
  'KICKFLIP': 300,
  'HEELFLIP': 300,
  '360 FLIP': 450,
  'LIP AIR': 400,
  'WALLIE': 350,
  'BIG DROP': 250,
  'BOARDSLIDE POP-OUT': 250,
  '50-50 POP-OUT': 250,
  // Rail Jam aerials (500–750 pts)
  'INDY GRAB': 500,
  'BACKFLIP': 600,
  'FRONTFLIP': 600,
  '360 MUTE GRAB': 650,
  'RODEO 540': 750,
};

const IGNORED_CUES = new Set(['DROP IN', 'SEND IT', 'STOMPED', 'SKETCHY LANDING']);

function loadBestCombo(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const raw = localStorage.getItem(BEST_COMBO_STORAGE_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  } catch {
    return 0;
  }
}

function saveBestCombo(value: number): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(BEST_COMBO_STORAGE_KEY, String(Math.round(value)));
  } catch {
    // Ignore storage denial in private browsing or headless contexts.
  }
}

export function classifyComboTrick(rawText: string): ParsedTrick | undefined {
  const label = rawText.trim().replace(/!+$/, '').toUpperCase();
  if (!label || IGNORED_CUES.has(label)) return undefined;

  const exact = EXACT_TRICK_POINTS[label];
  if (exact !== undefined) return { label, points: exact, isGrind: false };

  if (
    label.includes('GRIND') ||
    label.includes('SLIDE') ||
    label.includes('COPING') ||
    label.includes('50-50') ||
    label.includes('5-0') ||
    label.includes('RAIL JAM') ||
    label === 'WALLRIDE'
  ) {
    return { label, points: GRIND_LOCK_POINTS, isGrind: true };
  }

  return { label, points: 200, isGrind: false };
}

/**
 * Pure Tony Hawk-style trick combo engine shared by street skateboarding and
 * the Southwest Beach Rail Jam.
 */
export class TrickComboTracker {
  private status: ComboStatus = 'idle';
  private tricks: string[] = [];
  private distinctTricks = new Set<string>();
  private basePoints = 0;
  private multiplier = 0;
  private linkTimer = 0;
  private landedTimer = 0;
  private isNewBest = false;
  private bestCombo: number;
  private onBank?: ((multiplier: number, total: number, isNewBest: boolean) => void) | undefined;

  constructor(
    initialBest = loadBestCombo(),
    onBank?: (multiplier: number, total: number, isNewBest: boolean) => void,
  ) {
    this.bestCombo = initialBest;
    this.onBank = onBank;
  }

  setOnBank(cb?: (multiplier: number, total: number, isNewBest: boolean) => void): void {
    this.onBank = cb;
  }

  recordTrick(rawText: string): boolean {
    const parsed = classifyComboTrick(rawText);
    if (!parsed) return false;

    if (this.status === 'landed') {
      this.clearRunState();
    }

    this.status = 'building';
    this.tricks.push(parsed.label);
    this.distinctTricks.add(parsed.label);
    this.basePoints += parsed.points;
    this.multiplier = this.distinctTricks.size;
    this.linkTimer = COMBO_LINK_WINDOW;
    this.isNewBest = false;
    return true;
  }

  /**
   * Advance combo timers, continuous grind scoring, and link expiry banking.
   */
  step(dt: number, state: { airborne: boolean; grinding: boolean }): void {
    if (dt <= 0) return;

    if (this.status === 'building') {
      if (state.grinding) {
        this.basePoints += GRIND_POINTS_PER_SEC * dt;
        this.linkTimer = COMBO_LINK_WINDOW;
        return;
      }
      if (state.airborne) {
        this.linkTimer = COMBO_LINK_WINDOW;
        return;
      }
      this.linkTimer -= dt;
      if (this.linkTimer <= 0) {
        this.bank();
      }
      return;
    }

    if (this.status === 'landed') {
      this.landedTimer -= dt;
      if (this.landedTimer <= 0) {
        this.clearRunState();
        this.status = 'idle';
      }
    }
  }

  /** Immediately bank an active building combo (e.g. on Rail Jam finish). */
  bank(): number {
    if (this.status !== 'building') return 0;
    const total = this.currentTotal();
    const mult = this.multiplier;
    this.isNewBest = total > this.bestCombo && total > 0;
    if (this.isNewBest) {
      this.bestCombo = total;
      saveBestCombo(this.bestCombo);
    }
    this.status = 'landed';
    this.linkTimer = 0;
    this.landedTimer = COMBO_BANKED_DISPLAY;
    this.onBank?.(mult, total, this.isNewBest);
    return total;
  }

  /** Discard any active or banked display cleanly without awarding phantom points. */
  cancel(): void {
    this.clearRunState();
    this.status = 'idle';
  }

  private clearRunState(): void {
    this.tricks = [];
    this.distinctTricks.clear();
    this.basePoints = 0;
    this.multiplier = 0;
    this.linkTimer = 0;
    this.landedTimer = 0;
    this.isNewBest = false;
  }

  private currentTotal(): number {
    return Math.round(this.basePoints * this.multiplier);
  }

  get snapshot(): TrickComboSnapshot {
    const base = Math.round(this.basePoints);
    const total = Math.round(base * this.multiplier);
    const timerFrac = this.status === 'building'
      ? Math.max(0, Math.min(1, this.linkTimer / COMBO_LINK_WINDOW))
      : 0;
    return {
      active: this.status !== 'idle',
      status: this.status,
      tricks: [...this.tricks],
      basePoints: base,
      multiplier: this.multiplier,
      total,
      timerFrac,
      isNewBest: this.isNewBest,
      bestCombo: this.bestCombo,
    };
  }
}
