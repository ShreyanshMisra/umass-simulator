import { SEASON_LABELS, type Season } from '../engine/season';
import { QUALITY_LABELS, type QualityMode, type QualityProfile } from '../engine/quality';
import type { SelectableCharacterId } from '../player';
import { RIDE_LABELS, type RideType } from '../player/ride-preference';
import './pause-menu.css';
import { mountAbout } from './about';

export interface PauseMenuActions {
  getSelectedCharacter: () => SelectableCharacterId;
  isOnBasketballCourt: () => boolean;
  isOnFootballField: () => boolean;
  isRailJamActive?: () => boolean;
  onExitRailJam?: () => void;
  onSelectCharacter: (id: SelectableCharacterId) => void;
  onOpenMap: () => void;
  onRespawnPond: () => void;
  onToggleView?: () => void;
  onToggleRecord?: () => void;
  onSnap?: () => void;
  onInvite?: () => Promise<string>;
  onCycleTime: () => string | undefined;
  getSeason: () => Season;
  onSetSeason: (season: Season) => void;
  getRidePreference: () => RideType;
  onSetRidePreference: (ride: RideType) => void;
  onSetQuality: (mode: QualityMode) => void;
  onToggleMute: () => boolean;
  getTimeLabel: () => string;
  getGraphics: () => { mode: QualityMode; profile: QualityProfile };
  isMuted: () => boolean;
  onClose?: () => void;
}

const CHARACTERS: {
  id: SelectableCharacterId;
  name: string;
  desc: string;
  perk: string;
  swatches: [string, string, string];
}[] = [
  {
    id: 'sam',
    name: 'Sam',
    desc: 'UMass maroon hoodie, canvas backpack, jeans & baseball cap',
    perk: 'Default UMass Student',
    swatches: ['#881c1c', '#2c3d55', '#f4ebd9'],
  },
  {
    id: 'minuteman',
    name: 'Sam the Minuteman',
    desc: 'Maroon tricorn hat, sculpted mascot jaw, waistcoat & gloves',
    perk: 'Campus Colonial Mascot',
    swatches: ['#7d161a', '#ebe6dc', '#d9ac46'],
  },
  {
    id: 'makar',
    name: 'Cale Makar #16',
    desc: 'White #16 MAKAR jersey, maroon helmet, stick & ice skates',
    perk: 'Ability: Pond Hockey Skating + Ice Trail',
    swatches: ['#f3f2ee', '#7d161a', '#a8e6ff'],
  },
  {
    id: 'cady',
    name: 'Cady Coleman',
    desc: 'NASA astronaut in white EVA suit, PLSS pack & gold visor',
    perk: 'Ability: Mid-Air Double Jump',
    swatches: ['#f1f3f6', '#d49a22', '#1d448f'],
  },
];

const CONTROLS: [string, string][] = [
  ['WASD / Arrows', 'Walk / Push / Steer'],
  ['Shift / 2× W', 'Sprint'],
  ['Space', 'Jump / Ollie (2× = Flip Trick / Cady Jet · Air Tricks at the Rail Jam)'],
  ['Drag Mouse', 'Orbit Camera'],
  ['B / K', 'Mount Ride / Swap Bike & Skateboard'],
  ['V', 'First / Third-Person View'],
  ['E', 'Beer · NPCs / Food · Sports · Racks · Du Bois Parachute · Sit'],
  ['A/D · W/S (Glide)', 'Parachute Steer · Dive / Flare (Space near ground releases)'],
  ['F / Right-Click', 'Hold & Release to Throw Football / Shoot Puck or Basketball'],
  ['G', 'Thank PVTA Bus Driver (while riding)'],
  ['M', 'Campus Map, Passport & Share Link'],
  ['L', 'Passport: Class Year, Dorm & Stamps'],
  ['1 / 2 / 3', 'Bike Bell · Wave · Cheers (Play mode)'],
  ['P', 'Save Postcard PNG Snapshot'],
  ['T / Q / N / R', 'Time · Quality · Audio · 9:16 Frame'],
  ['ESC', 'Open / Close Menu'],
];

const TOUCH_CONTROLS: [string, string][] = [
  ['Left Thumb', 'Drag to Walk · Push Far to Sprint'],
  ['Right Thumb', 'Drag to Look Around'],
  ['Two Fingers', 'Pinch to Zoom Camera'],
  ['Jump', 'Jump / Ollie (2× Flip Trick · Rail Jam Air Tricks)'],
  ['Bike / Board', 'Mount or Hop Off Selected Ride'],
  ['Action', 'Tap to Interact (Rail Jam, Du Bois Parachute, Racks) · Hold to Drink'],
  ['Throw / Shoot / Catch', 'Hold & Release to Throw / Shoot · Tap to Catch'],
  ['React', 'Bike Bell · Wave · Cheers (Play mode)'],
  ['Map', 'Campus Map, Passport & Fast Travel'],
  ['Menu', 'View · Time · Audio · 9:16 · Snap'],
];

const GRAPHICS_PRESETS: readonly QualityMode[] = ['auto', 'low', 'medium', 'high', 'extreme'];

const FEATURES = {
  low: ['Textured ground', 'Low-poly autumn canopy', 'Soft ripples and sky reflections'],
  medium: ['Textured ground and short blades', 'Low-poly autumn canopy', 'Layered ripples'],
  high: ['Dense grass and surface relief', 'Detailed crowns nearby (EZ-Tree)', 'Wind waves and blurred reflections'],
  extreme: ['Highest blade density and surface relief', 'Full crowns at longer range (EZ-Tree)', 'Fine waves, shoreline ripples and softer reflections'],
} as const;

/**
 * Classic beveled UMass Simulator ESC pause menu with Character Selection,
 * Controls Reference, and Quick Actions/Settings.
 */
export function createPauseMenu(container: HTMLElement, actions: PauseMenuActions) {
  const dialog = document.createElement('dialog');
  dialog.className = 'pause-menu';
  dialog.setAttribute('aria-label', 'Game menu');
  dialog.innerHTML = `<header><h2>UMass Simulator Menu</h2><div class="pause-header-actions"><button type="button" data-about aria-haspopup="dialog">About</button><button type="button" data-close aria-label="Resume game">Resume [ESC]</button></div></header>
    <div class="pause-body">
      <section class="graphics-settings" aria-labelledby="graphics-heading">
        <h3 id="graphics-heading">Graphics</h3>
        <fieldset class="graphics-presets">
          <legend class="graphics-sr-only">Graphics preset</legend>
          ${GRAPHICS_PRESETS.map(mode => `<label><input type="radio" name="graphics-preset" value="${mode}"><span>${QUALITY_LABELS[mode]}</span></label>`).join('')}
        </fieldset>
        <p class="graphics-status" hidden></p>
        <dl class="graphics-features">
          <div><dt>Grass</dt><dd data-graphics-grass></dd></div>
          <div><dt>Trees</dt><dd data-graphics-trees></dd></div>
          <div><dt>Water</dt><dd data-graphics-water></dd></div>
          <div><dt>Shadows</dt><dd data-graphics-shadows></dd></div>
        </dl>
      </section>
      <section class="pause-toggles-row">
        <fieldset class="graphics-presets season-choices">
          <legend>Season</legend>
          ${(Object.keys(SEASON_LABELS) as Season[]).map(season => `<label><input type="radio" name="season" value="${season}"><span>${SEASON_LABELS[season]}</span></label>`).join('')}
        </fieldset>
        <fieldset class="graphics-presets season-choices">
          <legend>Ride</legend>
          ${(Object.keys(RIDE_LABELS) as RideType[]).map(ride => `<label><input type="radio" name="ride" value="${ride}"><span>${RIDE_LABELS[ride]}</span></label>`).join('')}
        </fieldset>
      </section>
      <section>
        <h3>Choose Character</h3>
        <p class="pause-field-note" hidden></p>
        <div class="char-grid"></div>
      </section>
      <section>
        <h3>Controls</h3>
        <div class="controls-grid"></div>
      </section>
      <section>
        <h3>Options &amp; Campus Shortcuts</h3>
        <div class="pause-actions">
          <button type="button" class="primary" data-resume>Resume Exploring</button>
          <button type="button" data-map>Campus Map [M]</button>
          <button type="button" data-time></button>
          <button type="button" data-audio></button>
          <button type="button" data-exit-railjam hidden>Exit Rail Jam</button>
          <button type="button" data-pond>Respawn at Pond</button>
          <button type="button" data-invite>Invite Friend</button>
          <button type="button" data-touch-only data-view>Switch View</button>
          <button type="button" data-touch-only data-record>9:16 Frame</button>
          <button type="button" data-touch-only data-snap>Snap Postcard</button>
        </div>
        <a class="pause-credit" data-touch-only href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
      </section>
    </div>`;
  container.append(dialog);
  mountAbout(dialog, 'pause-about-title');

  const fieldNote = dialog.querySelector<HTMLElement>('.pause-field-note')!;
  const charGrid = dialog.querySelector<HTMLElement>('.char-grid')!;
  const controlsGrid = dialog.querySelector<HTMLElement>('.controls-grid')!;
  const timeBtn = dialog.querySelector<HTMLButtonElement>('[data-time]')!;
  const graphics = dialog.querySelector<HTMLElement>('.graphics-settings')!;
  const choices = [...graphics.querySelectorAll<HTMLInputElement>('input[name="graphics-preset"]')];
  const seasons = [...dialog.querySelectorAll<HTMLInputElement>('input[name="season"]')];
  const rides = [...dialog.querySelectorAll<HTMLInputElement>('input[name="ride"]')];
  const status = graphics.querySelector<HTMLElement>('.graphics-status')!;
  const features = ['grass', 'trees', 'water', 'shadows'].map(name =>
    graphics.querySelector<HTMLElement>(`[data-graphics-${name}]`)!);
  const audioBtn = dialog.querySelector<HTMLButtonElement>('[data-audio]')!;
  const exitRailJamBtn = dialog.querySelector<HTMLButtonElement>('[data-exit-railjam]')!;

  const charButtons = new Map<SelectableCharacterId, HTMLButtonElement>();
  for (const c of CHARACTERS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'char-card';
    btn.innerHTML = `<span class="char-swatches">${c.swatches.map(h => `<i style="background:${h}"></i>`).join('')}</span>
      <strong>${c.name}</strong>
      <span>${c.desc}</span>
      <em>${c.perk}</em>`;
    btn.onclick = () => {
      actions.onSelectCharacter(c.id);
      sync();
    };
    charButtons.set(c.id, btn);
    charGrid.append(btn);
  }

  const touch = matchMedia('(pointer: coarse)').matches;
  if (!touch) for (const el of dialog.querySelectorAll('[data-touch-only]')) el.remove();
  else dialog.querySelector('[data-close]')!.textContent = 'Resume';
  for (const [keys, label] of touch ? TOUCH_CONTROLS : CONTROLS) {
    const row = document.createElement('div');
    row.className = 'controls-row';
    row.innerHTML = `<kbd>${keys}</kbd><span>${label}</span>`;
    controlsGrid.append(row);
  }

  function syncGraphics() {
    const { mode, profile } = actions.getGraphics();
    for (const input of choices) input.checked = input.value === mode;
    status.hidden = mode !== 'auto';
    status.textContent = `Auto is using ${QUALITY_LABELS[profile.preset]} detail.`;
    const [grass, trees, water] = FEATURES[profile.preset];
    const descriptions = [
      grass, trees, profile.preset === 'medium' && profile.reflections ? 'Layered ripples and soft reflections' : water,
      `${profile.shadowSize} px shadow map`,
    ];
    features.forEach((feature, i) => { feature.textContent = descriptions[i]!; });
  }

  function sync() {
    const selected = actions.getSelectedCharacter();
    for (const [id, btn] of charButtons) {
      btn.setAttribute('aria-pressed', String(id === selected));
    }
    const onCourt = actions.isOnBasketballCourt();
    fieldNote.hidden = !actions.isOnFootballField() && !onCourt;
    fieldNote.textContent = onCourt ? 'Southwest Basketball Courts · Court #32 Active · 1.5× Speed & Jump'
      : 'McGuirk Field Gameday Suit Active (1.5× Speed). Your character returns when you leave the turf.';
    timeBtn.textContent = `Time: ${actions.getTimeLabel()}`;
    syncGraphics();
    for (const input of seasons) input.checked = input.value === actions.getSeason();
    for (const input of rides) input.checked = input.value === actions.getRidePreference();
    audioBtn.textContent = `Audio: ${actions.isMuted() ? 'Muted' : 'On'}`;
    exitRailJamBtn.hidden = !actions.isRailJamActive?.();
  }

  function close() {
    if (!dialog.open) return;
    dialog.close();
    actions.onClose?.();
  }

  function toggle() {
    if (dialog.open) close();
    else {
      sync();
      dialog.showModal();
    }
  }

  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  dialog.querySelector<HTMLButtonElement>('[data-close]')!.onclick = close;
  dialog.querySelector<HTMLButtonElement>('[data-resume]')!.onclick = close;
  dialog.querySelector<HTMLButtonElement>('[data-map]')!.onclick = () => {
    close();
    actions.onOpenMap();
  };
  dialog.querySelector<HTMLButtonElement>('[data-pond]')!.onclick = () => {
    close();
    actions.onRespawnPond();
  };
  const closeThen = (fn?: () => void) => () => {
    close();
    fn?.();
  };
  dialog.querySelector<HTMLButtonElement>('[data-view]')?.addEventListener('click', closeThen(actions.onToggleView));
  dialog.querySelector<HTMLButtonElement>('[data-record]')?.addEventListener('click', closeThen(actions.onToggleRecord));
  dialog.querySelector<HTMLButtonElement>('[data-snap]')?.addEventListener('click', closeThen(actions.onSnap));
  const inviteBtn = dialog.querySelector<HTMLButtonElement>('[data-invite]')!;
  if (!actions.onInvite) inviteBtn.remove();
  let inviteTimer: ReturnType<typeof setTimeout> | undefined;
  inviteBtn.onclick = async () => {
    inviteBtn.textContent = await actions.onInvite!();
    clearTimeout(inviteTimer);
    inviteTimer = setTimeout(() => { inviteBtn.textContent = 'Invite Friend'; }, 1800);
  };
  timeBtn.onclick = () => {
    actions.onCycleTime();
    sync();
  };
  graphics.addEventListener('change', event => {
    const choice = event.target;
    if (!(choice instanceof HTMLInputElement) || !choice.checked) return;
    const mode = GRAPHICS_PRESETS.find(mode => choice.value === mode);
    if (mode) actions.onSetQuality(mode);
    syncGraphics();
  });
  for (const input of seasons) {
    input.addEventListener('change', () => {
      if (input.checked && (input.value === 'fall' || input.value === 'winter')) actions.onSetSeason(input.value);
    });
  }
  for (const input of rides) {
    input.addEventListener('change', () => {
      if (input.checked && (input.value === 'bike' || input.value === 'skate')) actions.onSetRidePreference(input.value);
    });
  }
  audioBtn.onclick = () => {
    actions.onToggleMute();
    sync();
  };
  exitRailJamBtn.onclick = () => {
    close();
    actions.onExitRailJam?.();
  };

  return {
    toggle,
    openGraphics() {
      if (!dialog.open) toggle();
      choices.find(choice => choice.checked)?.focus();
      graphics.scrollIntoView({ block: 'nearest' });
    },
    close,
    sync,
    syncGraphics,
    get open() {
      return dialog.open;
    },
    dispose() {
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}
