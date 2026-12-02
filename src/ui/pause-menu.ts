import type { SelectableCharacterId } from '../player';
import './pause-menu.css';

export interface PauseMenuActions {
  getSelectedCharacter: () => SelectableCharacterId;
  isOnFootballField: () => boolean;
  onSelectCharacter: (id: SelectableCharacterId) => void;
  onOpenMap: () => void;
  onRespawnPond: () => void;
  onCycleTime: () => string | undefined;
  onCycleQuality: () => string | undefined;
  onToggleMute: () => boolean;
  getTimeLabel: () => string;
  getQualityLabel: () => string;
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
    perk: 'Ability: Skate Glide + Ice Trail',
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
  ['WASD / Arrows', 'Walk / Skate'],
  ['Shift / 2× W', 'Sprint'],
  ['Space', 'Jump (2× = Double Jump w/ Cady)'],
  ['Drag Mouse', 'Orbit Camera'],
  ['B', 'Bike (Hold S to Reverse Slowly)'],
  ['V', 'First / Third-Person View'],
  ['E', 'Beer Cooler · Stadium Lights · Overlook Lift'],
  ['M', 'Campus Map, Viewpoints & Share Link'],
  ['P', 'Save Postcard PNG Snapshot'],
  ['T / Q / N / R', 'Time · Quality · Audio · 9:16 Frame'],
  ['ESC', 'Open / Close Menu'],
];

/**
 * Classic beveled UMass Simulator ESC pause menu with Character Selection,
 * Controls Reference, and Quick Actions/Settings.
 */
export function createPauseMenu(container: HTMLElement, actions: PauseMenuActions) {
  const dialog = document.createElement('dialog');
  dialog.className = 'pause-menu';
  dialog.setAttribute('aria-label', 'Game menu');
  dialog.innerHTML = `<header><h2>UMass Simulator Menu</h2><button type="button" data-close aria-label="Resume game">Resume [ESC]</button></header>
    <div class="pause-body">
      <section>
        <h3>Choose Character</h3>
        <p class="pause-field-note" hidden>McGuirk Field Gameday Suit Active (1.5× Speed) — selected character resumes when leaving the turf.</p>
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
          <button type="button" data-quality></button>
          <button type="button" data-audio></button>
          <button type="button" data-pond>Respawn at Pond</button>
        </div>
      </section>
    </div>`;
  container.append(dialog);

  const fieldNote = dialog.querySelector<HTMLElement>('.pause-field-note')!;
  const charGrid = dialog.querySelector<HTMLElement>('.char-grid')!;
  const controlsGrid = dialog.querySelector<HTMLElement>('.controls-grid')!;
  const timeBtn = dialog.querySelector<HTMLButtonElement>('[data-time]')!;
  const qualityBtn = dialog.querySelector<HTMLButtonElement>('[data-quality]')!;
  const audioBtn = dialog.querySelector<HTMLButtonElement>('[data-audio]')!;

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

  for (const [keys, label] of CONTROLS) {
    const row = document.createElement('div');
    row.className = 'controls-row';
    row.innerHTML = `<kbd>${keys}</kbd><span>${label}</span>`;
    controlsGrid.append(row);
  }

  function sync() {
    const selected = actions.getSelectedCharacter();
    for (const [id, btn] of charButtons) {
      btn.setAttribute('aria-pressed', String(id === selected));
    }
    fieldNote.hidden = !actions.isOnFootballField();
    timeBtn.textContent = `Time: ${actions.getTimeLabel()}`;
    qualityBtn.textContent = `Quality: ${actions.getQualityLabel()}`;
    audioBtn.textContent = `Audio: ${actions.isMuted() ? 'Muted' : 'On'}`;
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
  timeBtn.onclick = () => {
    actions.onCycleTime();
    sync();
  };
  qualityBtn.onclick = () => {
    actions.onCycleQuality();
    sync();
  };
  audioBtn.onclick = () => {
    actions.onToggleMute();
    sync();
  };

  return {
    toggle,
    close,
    sync,
    get open() {
      return dialog.open;
    },
    dispose() {
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}
