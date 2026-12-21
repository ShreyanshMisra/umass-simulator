import type { TimeOfDay } from '../engine/horizon-fog';
import { createPlaceSounds, placeMix } from './places';

export interface AudioSystem {
  unlock(): Promise<void>;
  setMuted(muted: boolean): void;
  /** Stops the audio clock while the tab is hidden, and picks it up again on return. */
  setActive(active: boolean): void;
  update(groundElevation: number, nearestFireDistance: number): void;
  /** Bells, dining halls, the band, Southwest and the library, mixed for where you are. */
  updatePlaces(x: number, z: number, time: TimeOfDay): void;
  playFootstep(): void;
  setBusEngine(speed: number | undefined): void;
  playBusChime(): void;
  playBusThanks(): void;
  playWaterSplash(): void;
  playFreewheel(): void;
  setSkateRoll(speed: number | undefined): void;
  setSkateGrind(speed: number | undefined): void;
  setSnowCarve(speed: number | undefined): void;
  playSkateOllie(): void;
  playSkateFlip(): void;
  playSkateLand(): void;
  playComboBank(multiplier: number, isNewBest?: boolean): void;
  playParachuteOpen(): void;
  playParachuteLand(): void;
  setParachuteWind(speed: number | undefined): void;
  playRailJamFinish(): void;
  playGrabBeer(): void;
  playBottlePop(): void;
  playGulp(): void;
  playShotSki(cue: 'tap' | 'gulp' | 'cheer'): void;
  playPuff(inhale: boolean): void;
  playBreakerClunk(): void;
  playGooseHonk(distance: number): void;
  playThrowWhoosh(): void;
  playPassTick(urgent: boolean): void;
  playSlapshot(): void;
  playBallSpike(): void;
  playGoalPostClang(): void;
  playCelebration(kind: 'football' | 'hockey' | 'basketball'): void;
  dispose(): void;
}

function makeAmbience(context: AudioContext) {
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);

  // Generate once. The fire uses short, unevenly spaced bursts of embers.
  const length = Math.ceil(context.sampleRate * 4);
  const pink = context.createBuffer(1, length, context.sampleRate);
  const embers = context.createBuffer(1, length, context.sampleRate);
  const windData = pink.getChannelData(0);
  const fireData = embers.getChannelData(0);
  let low = 0, mid = 0, high = 0, spark = 0;
  const decay = Math.exp(-1 / (0.004 * context.sampleRate));
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    low = 0.99765 * low + white * 0.099046;
    mid = 0.963 * mid + white * 0.2965164;
    high = 0.57 * high + white * 1.0526913;
    windData[i] = (low + mid + high + white * 0.1848) * 0.16;
    if (Math.random() < 13 / context.sampleRate) spark = 0.1 + Math.random() ** 2 * 0.9;
    fireData[i] = white * (spark + 0.025);
    spark *= decay;
  }

  function layer(buffer: AudioBuffer, frequency: number, type: BiquadFilterType = 'lowpass', q = 1) {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    gain.gain.value = 0;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    source.buffer = buffer;
    source.loop = true;
    source.connect(filter).connect(gain).connect(master);
    source.start();
    return { gain, filter };
  }
  const wind = layer(pink, 950).gain;
  const fire = layer(embers, 4200).gain;
  const skateRoll = layer(pink, 380, 'bandpass', 0.9);
  const skateGrind = layer(embers, 2200, 'bandpass', 2.8);
  const parachuteWind = layer(pink, 640, 'bandpass', 0.65);
  const engine = context.createOscillator();
  const engineGain = context.createGain();
  engine.type = 'triangle';
  engine.frequency.value = 49;
  engineGain.gain.value = 0;
  engine.connect(engineGain).connect(master);
  engine.start();
  return { master, wind, fire, skateRoll, skateGrind, parachuteWind, pink, engine, engineGain };
}

export function createSoundscape(): AudioSystem {
  let context: AudioContext | undefined;
  let ambience: ReturnType<typeof makeAmbience> | undefined;
  let places: ReturnType<typeof createPlaceSounds> | undefined;
  let hush = 0;
  let muted = false, disposed = false;
  let windLevel = 0.075, fireLevel = 0;
  let busSpeed: number | undefined;
  let rollSpeed: number | undefined;
  let carveSpeed: number | undefined;
  let grindSpeed: number | undefined;
  let chuteWindSpeed: number | undefined;

  function update(groundElevation: number, nearestFireDistance: number) {
    const hill = Math.min(1, Math.max(0, (groundElevation - 22) / 46));
    const proximity = Math.max(0, 1 - Math.max(0, nearestFireDistance) / 38);
    const wind = (0.075 + hill * 0.13) * (1 - 0.72 * hush);
    const fire = 0.32 * proximity ** 2;
    if (context && ambience) {
      if (Math.abs(wind - windLevel) > 0.0001) ambience.wind.gain.setTargetAtTime(wind, context.currentTime, 0.3);
      if (Math.abs(fire - fireLevel) > 0.0001 || (fire === 0 && fireLevel !== 0)) {
        ambience.fire.gain.setTargetAtTime(fire, context.currentTime, 0.12);
      }
    }
    if (Math.abs(wind - windLevel) > 0.0001) windLevel = wind;
    if (Math.abs(fire - fireLevel) > 0.0001 || fire === 0) fireLevel = fire;
  }

  function effect(noise: boolean, startHz: number, endHz: number, volume: number, duration: number, delay = 0) {
    if (!context || !ambience || muted || context.state !== 'running') return;
    const start = context.currentTime + delay;
    const end = start + duration;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    gain.connect(ambience.master);
    const filter = context.createBiquadFilter();
    let source: AudioBufferSourceNode | OscillatorNode;
    if (noise) {
      const burst = context.createBufferSource();
      burst.buffer = ambience.pink;
      filter.frequency.setValueAtTime(startHz, start);
      filter.frequency.exponentialRampToValueAtTime(endHz, end);
      burst.connect(filter).connect(gain);
      burst.start(start, Math.random() * 3);
      source = burst;
    } else {
      const tone = context.createOscillator();
      tone.frequency.setValueAtTime(startHz, start);
      tone.frequency.exponentialRampToValueAtTime(endHz, end);
      tone.connect(gain);
      tone.start(start);
      source = tone;
    }
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
    source.stop(end);
  }

  return {
    async unlock() {
      if (disposed || typeof AudioContext === 'undefined') return;
      try {
        if (!context) {
          context = new AudioContext();
          ambience = makeAmbience(context);
          places = createPlaceSounds(context, ambience.master, ambience.pink);
          ambience.wind.gain.value = windLevel;
          ambience.fire.gain.value = fireLevel;
          if (busSpeed !== undefined) {
            ambience.engineGain.gain.value = 0.035;
            ambience.engine.frequency.value = 49 + busSpeed * 1.5;
          }
          ambience.master.gain.setTargetAtTime(muted ? 0 : 0.62, context.currentTime, 0.02);
        }
        if (context.state !== 'running') await context.resume();
      } catch {
        // A browser can deny audio output. Keep exploration available.
      }
    },
    setMuted(value) {
      muted = value;
      if (context && ambience) ambience.master.gain.setTargetAtTime(value ? 0 : 0.62, context.currentTime, 0.004);
    },
    setActive(active) {
      if (!context || context.state === 'closed') return;
      void (active ? context.resume() : context.suspend()).catch(() => {});
    },
    update,
    updatePlaces(x, z, time) {
      const mix = placeMix(x, z, time);
      hush = mix.hush;
      if (!muted && context?.state === 'running') places?.update(mix);
    },
    setBusEngine(speed) {
      const rounded = speed === undefined ? undefined : Math.round(speed);
      if (busSpeed === rounded) return;
      busSpeed = rounded;
      if (context && ambience) {
        ambience.engineGain.gain.setTargetAtTime(rounded === undefined ? 0 : 0.035, context.currentTime, 0.18);
        ambience.engine.frequency.setTargetAtTime(49 + (rounded ?? 0) * 1.5, context.currentTime, 0.2);
      }
    },
    playBusChime() {
      effect(false, 660, 660, 0.065, 0.15);
      effect(false, 880, 880, 0.055, 0.20, 0.09);
    },
    playBusThanks() {
      effect(false, 330, 345, 0.085, 0.16);
      effect(false, 440, 460, 0.065, 0.17, 0.10);
    },
    playFootstep() { effect(true, 1050 + Math.random() * 300, 180, 0.31, 0.13); },
    playWaterSplash() { effect(true, 580 + Math.random() * 180, 190, 0.19, 0.16); },
    playFreewheel() {
      for (let i = 0; i < 4; i++) effect(true, 6300, 2500, 0.19, 0.014, i * 0.039);
    },
    setSkateRoll(speed) {
      const quant = speed === undefined || speed < 0.25 ? undefined : Math.round(speed * 2) / 2;
      if (rollSpeed === quant) return;
      rollSpeed = quant;
      if (context && ambience) {
        const now = context.currentTime;
        if (quant === undefined) {
          ambience.skateRoll.gain.gain.setTargetAtTime(0, now, 0.012);
        } else {
          ambience.skateRoll.gain.gain.setTargetAtTime(Math.min(0.11, 0.02 + quant * 0.007), now, 0.04);
          ambience.skateRoll.filter.frequency.setTargetAtTime(280 + quant * 38, now, 0.05);
        }
      }
    },
    setSkateGrind(speed) {
      const quant = speed === undefined ? undefined : Math.round(speed * 2) / 2;
      if (grindSpeed === quant) return;
      grindSpeed = quant;
      if (context && ambience) {
        const now = context.currentTime;
        if (quant === undefined) {
          ambience.skateGrind.gain.gain.setTargetAtTime(0, now, 0.012);
        } else {
          ambience.skateGrind.gain.gain.setTargetAtTime(Math.min(0.16, 0.075 + quant * 0.006), now, 0.018);
          ambience.skateGrind.filter.frequency.setTargetAtTime(1950 + quant * 85, now, 0.04);
        }
      }
    },
    setSnowCarve(speed: number | undefined) {
      // Carving and skateboard rolling share one layer, so carving only touches it when it changes.
      const quant = speed === undefined || speed <= 1.5 ? undefined : Math.round(speed * 2) / 2;
      if (carveSpeed === quant) return;
      carveSpeed = quant;
      rollSpeed = undefined;
      if (context && ambience) {
        const now = context.currentTime;
        ambience.skateRoll.gain.gain.setTargetAtTime(quant === undefined ? 0 : Math.min(0.095, 0.025 + quant * 0.004), now, 0.03);
        ambience.skateRoll.filter.frequency.setTargetAtTime(quant === undefined ? 320 : 1100 + quant * 75, now, 0.05);
      }
    },
    playRailJamFinish() {
      effect(true, 1650, 720, 0.25, 0.72);
      effect(false, 277.18, 275.0, 0.20, 0.42);
      effect(false, 349.23, 347.0, 0.20, 0.42, 0.02);
      effect(false, 523.25, 523.25, 0.14, 0.30, 0.15);
    },
    playSkateOllie() {
      effect(true, 3100, 920, 0.25, 0.048);
      effect(false, 250, 105, 0.17, 0.042);
    },
    playSkateFlip() {
      effect(true, 1900, 740, 0.13, 0.055);
    },
    playSkateLand() {
      effect(true, 1450, 260, 0.23, 0.042);
      effect(true, 1220, 220, 0.19, 0.045, 0.024);
      effect(false, 160, 72, 0.15, 0.04);
    },
    playComboBank(multiplier: number, isNewBest = false) {
      if (multiplier < 2 && !isNewBest) return;
      effect(false, 523.25, 523.25, 0.07, 0.12);
      effect(false, 659.25, 659.25, 0.075, 0.14, 0.065);
      if (multiplier >= 3 || isNewBest) {
        effect(false, 783.99, 783.99, 0.085, 0.19, 0.13);
      }
      if (isNewBest) {
        effect(false, 1046.5, 1046.5, 0.07, 0.24, 0.20);
      }
    },
    playParachuteOpen() {
      effect(true, 480, 1450, 0.24, 0.26);
      effect(false, 180, 92, 0.20, 0.14, 0.05);
      effect(true, 2600, 900, 0.18, 0.18, 0.06);
    },
    playParachuteLand() {
      effect(true, 880, 160, 0.26, 0.14);
      effect(false, 125, 55, 0.22, 0.11);
    },
    setParachuteWind(speed: number | undefined) {
      const quant = speed === undefined ? undefined : Math.round(speed * 2) / 2;
      if (chuteWindSpeed === quant) return;
      chuteWindSpeed = quant;
      if (context && ambience) {
        const now = context.currentTime;
        if (quant === undefined) {
          ambience.parachuteWind.gain.gain.setTargetAtTime(0, now, 0.12);
        } else {
          ambience.parachuteWind.gain.gain.setTargetAtTime(Math.min(0.22, 0.05 + quant * 0.011), now, 0.12);
          ambience.parachuteWind.filter.frequency.setTargetAtTime(420 + quant * 44, now, 0.12);
        }
      }
    },
    playGrabBeer() {
      effect(false, 940, 1560, 0.09, 0.04);
      effect(true, 3400, 1100, 0.15, 0.05, 0.012);
    },
    playBottlePop() {
      effect(false, 730, 250, 0.14, 0.045);
      effect(true, 4600, 800, 0.22, 0.08);
    },
    playPuff(inhale) {
      effect(true, inhale ? 370 : 1180, inhale ? 1050 : 350, 0.085, inhale ? 0.34 : 0.45);
    },
    playShotSki(cue) {
      if (cue === 'tap') {
        effect(false, 410, 145, 0.17, 0.085);
        effect(true, 3100, 800, 0.18, 0.065);
      } else if (cue === 'gulp') {
        for (const [i, pitch] of [190, 235, 155, 210].entries()) {
          effect(false, pitch, pitch * 1.65, 0.08, 0.085, i * 0.045);
          effect(false, pitch * 1.5, 105, 0.09, 0.12, 0.065 + i * 0.045);
        }
      } else {
        effect(true, 2600, 850, 0.15, 0.085);
        effect(true, 3100, 1200, 0.12, 0.08, 0.08);
        effect(true, 950, 1900, 0.22, 0.58, 0.1);
        for (const [i, pitch] of [255, 324, 390].entries()) {
          effect(false, pitch, pitch * 1.6, 0.046, 0.36, 0.09 + i * 0.055);
        }
      }
    },
    playGulp() {
      effect(false, 195, 320, 0.085, 0.08);
      effect(false, 260, 115, 0.09, 0.12, 0.07);
    },
    playBreakerClunk() {
      effect(true, 920, 140, 0.28, 0.06);
      effect(false, 135, 48, 0.24, 0.085);
      effect(false, 360, 740, 0.11, 0.07, 0.045);
    },
    playGooseHonk(distance: number) {
      if (!context || !ambience || muted || context.state !== 'running') return;
      const gainScale = Math.max(0, 1 - distance / 36);
      if (gainScale <= 0.02) return;
      const honk = (delay: number, startHz: number, endHz: number, dur: number, peak: number) => {
        if (!context || !ambience) return;
        const start = context.currentTime + delay;
        const end = start + dur;
        const osc = context.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(startHz, start);
        osc.frequency.exponentialRampToValueAtTime(endHz, end);
        const filter = context.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(820, start);
        filter.Q.value = 2.4;
        const gain = context.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(peak * gainScale, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        osc.connect(filter).connect(gain).connect(ambience.master);
        osc.onended = () => { osc.disconnect(); filter.disconnect(); gain.disconnect(); };
        osc.start(start);
        osc.stop(end);
      };
      // Classic two-syllable nasal Canada goose "ha-HONK".
      honk(0, 290, 355, 0.075, 0.11);
      honk(0.095, 420, 305, 0.16, 0.16);
    },
    playPassTick(urgent) {
      effect(false, urgent ? 1260 : 840, 330, 0.12, 0.085);
    },
    playThrowWhoosh() {
      effect(true, 1600, 420, 0.18, 0.14);
    },
    playSlapshot() {
      effect(true, 3400, 520, 0.34, 0.09);
      effect(false, 220, 75, 0.24, 0.08);
    },
    playBallSpike() {
      effect(true, 620, 110, 0.38, 0.16);
      effect(false, 145, 52, 0.32, 0.14);
    },
    playGoalPostClang() {
      effect(false, 980, 920, 0.24, 0.26);
      effect(false, 1470, 1420, 0.14, 0.20, 0.01);
    },
    playCelebration(kind: 'football' | 'hockey' | 'basketball') {
      if (kind === 'basketball') {
        effect(true, 3800, 1100, 0.19, 0.18);
        effect(true, 1500, 690, 0.19, 0.62, 0.08);
      } else if (kind === 'hockey') {
        // Arena goal horn + triumphant chime
        effect(false, 146.8, 145.0, 0.24, 0.55);
        effect(false, 185.0, 184.0, 0.20, 0.55, 0.02);
        effect(false, 523.25, 523.25, 0.12, 0.22, 0.12);
        effect(false, 659.25, 659.25, 0.13, 0.28, 0.24);
        effect(false, 783.99, 783.99, 0.15, 0.38, 0.36);
      } else {
        // Stadium crowd roar burst + touchdown triad fanfare
        effect(true, 1400, 750, 0.22, 0.65);
        effect(false, 440, 440, 0.12, 0.18, 0.05);
        effect(false, 554.37, 554.37, 0.13, 0.22, 0.16);
        effect(false, 659.25, 659.25, 0.16, 0.36, 0.28);
      }
    },
    dispose() {
      disposed = true;
      if (context && context.state !== 'closed') void context.close().catch(() => {});
      context = undefined;
      ambience = undefined;
      places = undefined;
    },
  };
}
