import type { TimeOfDay } from '../engine/horizon-fog';

/** Real landmark positions in world metres. */
const CHAPEL = [-104, -43] as const, LIBRARY = [-126, -139] as const, SOUTHWEST = [-300, 640] as const, BAND = [-766, 1256] as const;
const DINING = [[130, -517], [343, -74], [-313, 528], [-266, 741]] as const;
const AMHERST_HOUR = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: true });

const fade = (distance: number, near: number, far: number) => {
  const t = Math.max(0, Math.min(1, (far - distance) / (far - near)));
  return t * t;
};

export interface PlaceMix { dining: number; band: number; southwest: number; hush: number; bells: number }

/** How loud each place is from (x, z), 0 to 1. `hush` is how much the library quiets everything around it. */
export function placeMix(x: number, z: number, time: TimeOfDay): PlaceMix {
  const to = ([px, pz]: readonly [number, number]) => Math.hypot(x - px, z - pz);
  return {
    dining: Math.max(...DINING.map(hall => fade(to(hall), 14, 62))),
    // Heard across the fields, never up close: practice ends as you walk into the stadium.
    band: time === 'night' ? 0 : fade(to(BAND), 130, 560) * (1 - fade(to(BAND), 40, 130)),
    southwest: time === 'night' ? fade(to(SOUTHWEST), 45, 270) : 0,
    hush: fade(to(LIBRARY), 22, 55),
    bells: Math.max(0.05, fade(to(CHAPEL), 20, 620)),
  };
}

/** Strikes for the hour that has just begun in Amherst, or undefined between hours. */
export function hourStrike(previous: Date, now: Date): number | undefined {
  // Only an hour that turns while you are playing rings: not one that passed in a sleeping tab.
  const elapsed = now.getTime() - previous.getTime();
  if (elapsed < 0 || elapsed > 5000 || now.getUTCHours() === previous.getUTCHours()) return;
  return parseInt(AMHERST_HOUR.format(now), 10);
}

/** Quiet beds and small one-shots that make places recognisable with your eyes shut. Everything is synthesized. */
export function createPlaceSounds(context: AudioContext, output: AudioNode, noise: AudioBuffer) {
  function bed(frequency: number, q: number) {
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
    source.buffer = noise;
    source.loop = true;
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = q;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(output);
    source.start(0, Math.random() * 3);
    return gain.gain;
  }
  const chatter = bed(520, 1.5), party = bed(430, 1.1);

  function tone(type: OscillatorType, frequency: number, start: number, attack: number, length: number, volume: number, cutoff?: number) {
    const osc = context.createOscillator(), gain = context.createGain();
    const filter = cutoff ? context.createBiquadFilter() : undefined;
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    if (filter) {
      filter.frequency.value = cutoff!;
      osc.connect(filter).connect(gain);
    } else osc.connect(gain);
    gain.connect(output);
    osc.onended = () => { osc.disconnect(); filter?.disconnect(); gain.disconnect(); };
    osc.start(start);
    osc.stop(start + length);
    return osc;
  }
  function tap(start: number, frequency: number, length: number, volume: number) {
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
    source.buffer = noise;
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    gain.gain.setValueAtTime(Math.max(0.0002, volume), start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(gain).connect(output);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
    source.start(start, Math.random() * 3, length);
  }

  /** A bronze bell: hum, prime, minor third, fifth, octave and a bright strike. */
  function bell(frequency: number, start: number, volume: number) {
    for (const [ratio, level, length] of [[0.5, 0.42, 5.4], [1, 0.6, 4.2], [1.2, 0.36, 2.9], [1.5, 0.2, 2.1], [2, 0.4, 1.9], [2.67, 0.13, 0.9], [4.1, 0.09, 0.35]] as const) {
      tone('sine', frequency * ratio, start, 0.006, length, volume * level);
    }
  }
  function chime(strikes: number, volume: number) {
    const start = context.currentTime + 0.1;
    // A short falling peal, then the hour on the big bell.
    [523.25, 440, 392, 329.63].forEach((note, i) => bell(note, start + i * 0.72, volume * 0.55));
    for (let i = 0; i < strikes; i++) bell(196, start + 3.9 + i * 1.9, volume);
  }

  let clink = 0, bar = 0, beat = 0, bars = 0, last = new Date(), applied = '';
  return {
    chime,
    update(mix: PlaceMix) {
      const now = context.currentTime, date = new Date();
      const strikes = hourStrike(last, date);
      last = date;
      if (strikes) chime(strikes, 0.30 * mix.bells);

      const key = `${mix.dining.toFixed(2)}/${mix.southwest.toFixed(2)}`;
      if (key !== applied) {
        applied = key;
        chatter.setTargetAtTime(mix.dining * 0.075, now, 0.4);
        party.setTargetAtTime(mix.southwest * 0.05, now, 0.5);
      }
      if (mix.dining > 0.04 && now > clink) {
        // Plates, forks and the odd stack of trays.
        clink = now + 0.12 + Math.random() ** 2 * 1.3;
        const pitch = 2300 + Math.random() * 2700, volume = mix.dining * (0.012 + Math.random() * 0.022);
        tone('sine', pitch, now + 0.02, 0.002, 0.10 + Math.random() * 0.14, volume);
        tone('sine', pitch * 1.52, now + 0.02, 0.002, 0.07, volume * 0.5);
        if (Math.random() < 0.12) for (let i = 0; i < 3; i++) tap(now + 0.05 + i * 0.05, 1700 - i * 240, 0.07, mix.dining * 0.12);
      }
      if (mix.band > 0.02) {
        if (now > bar) {
          // Two bars of cadence at a time, with a brass answer every other phrase.
          const start = Math.max(now + 0.05, bar), step = 60 / 116 / 4, level = mix.band;
          for (let i = 0; i < 32; i++) {
            const accent = i % 8 === 0 || i % 16 === 6 || i % 16 === 10 || i === 27 || i === 30;
            if (accent || i % 2 === 0) tap(start + i * step, 1250, 0.055, level * (accent ? 0.15 : 0.05));
            if (i % 8 === 0 || i === 22) tone('sine', 62, start + i * step, 0.006, 0.24, level * 0.15);
          }
          if (bars++ % 2) for (const [at, note, held] of [[0, 233.08, 3], [4, 293.66, 3], [8, 349.23, 6], [16, 311.13, 3], [20, 293.66, 3], [24, 233.08, 7]] as const) {
            for (const [ratio, part] of [[1, 1], [0.5, 0.7], [1.26, 0.45]] as const) {
              tone('sawtooth', note * ratio, start + at * step, 0.03, held * step, level * 0.028 * part, 850);
            }
          }
          bar = start + 32 * step;
        }
      } else bar = 0;
      if (mix.southwest > 0.02) {
        if (now > beat) {
          // Somebody's speakers, five floors up and three towers over.
          const start = Math.max(now + 0.05, beat), step = 60 / 104;
          for (let i = 0; i < 4; i++) {
            tone('sine', 54, start + i * step, 0.012, 0.23, mix.southwest * 0.16);
            tone('triangle', [65.4, 65.4, 77.8, 58.3][i]!, start + (i + 0.5) * step, 0.02, 0.26, mix.southwest * 0.055, 190);
          }
          beat = start + 4 * step;
        }
      } else beat = 0;
    },
  };
}
