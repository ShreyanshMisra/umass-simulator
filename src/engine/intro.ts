/**
 * Cinematic attract loop and the entry move into play (roadmap Task 5.1).
 *
 * Four slow shots, each with its own camera and look-at endpoints. Heights are
 * metres above the terrain so the shots survive a terrain rebake. Shots
 * crossfade by freezing the outgoing frame in a 2D canvas and fading it out.
 * `play()` flies a short pair of centripetal splines (camera and look-at) onto
 * the gameplay camera pose; any key or click during that move snaps to it.
 * Reduced motion holds one still composition and cuts straight to play.
 */
import { CatmullRomCurve3, MathUtils, Quaternion, Vector3, type PerspectiveCamera } from 'three';

type Spot = [x: number, aboveGround: number, z: number];
interface Shot {
  name: string;
  from: { camera: Spot; look: Spot };
  to: { camera: Spot; look: Spot };
}

export const INTRO_SHOTS: Shot[] = [
  // Low glide in from the east bank across Campus Pond toward Old Chapel and the bank fires.
  { name: 'pond', from: { camera: [78, 6, -30], look: [-104, 9, -48] }, to: { camera: [30, 3.4, -46], look: [-104, 12, -44] } },
  // Rise from the lawn above the crimson canopy as the library tower comes up.
  { name: 'du-bois', from: { camera: [-6, 5, -42], look: [-126, 14, -139] }, to: { camera: [-20, 30, -56], look: [-126, 52, -139] } },
  // Slow panorama off Orchard Hill, west over the whole campus.
  { name: 'orchard-hill', from: { camera: [585, 20, -300], look: [-150, 30, -180] }, to: { camera: [560, 24, -215], look: [-60, 20, -10] } },
  // Evening sweep south down North Pleasant Street past the bar strip.
  { name: 'north-pleasant', from: { camera: [604, 18, 900], look: [590, 4, 1060] }, to: { camera: [568, 11, 1270], look: [578, 3, 1420] } },
];

export const SHOT_SECONDS = 7;
const FADE_SECONDS = 1.4;
const INTRO_FOV = 50;
/** The still composition used when the viewer prefers reduced motion. */
const STILL = { camera: [44, 3.6, -40] as Spot, look: [-104, 11, -45] as Spot };

/** Smoothstep easing, 0 to 1. */
export const smoothstep = (t: number) => {
  const x = MathUtils.clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

export interface CameraPose {
  position: Vector3;
  quaternion: Quaternion;
  fov: number;
}

type Ground = (x: number, z: number) => number;

export function createIntro(camera: PerspectiveCamera, ground: Ground, canvas: HTMLCanvasElement, container: HTMLElement) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fade = document.createElement('canvas');
  fade.className = 'intro-fade';
  fade.setAttribute('aria-hidden', 'true');
  fade.style.opacity = '0';
  container.append(fade);
  const fadeContext = fade.getContext('2d');

  let phase: 'attract' | 'entry' | 'done' = 'attract';
  let shot = 0,
    shotTime = 0,
    fadeTime = FADE_SECONDS,
    capture = false;
  const look = new Vector3();
  const a = new Vector3(),
    b = new Vector3();

  function place(spot: Spot, out: Vector3) {
    return out.set(spot[0], ground(spot[0], spot[2]) + spot[1], spot[2]);
  }
  /** Interpolate in plan and in height above ground, so the path hugs the terrain. */
  function blend(from: Spot, to: Spot, t: number, out: Vector3) {
    const x = MathUtils.lerp(from[0], to[0], t),
      z = MathUtils.lerp(from[2], to[2], t);
    return out.set(x, ground(x, z) + MathUtils.lerp(from[1], to[1], t), z);
  }
  function pose(t: number) {
    const s = INTRO_SHOTS[shot]!;
    const e = smoothstep(t);
    blend(s.from.camera, s.to.camera, e, camera.position);
    blend(s.from.look, s.to.look, e, look);
    camera.lookAt(look);
  }

  // Entry move state.
  let entry: { camera: CatmullRomCurve3; look: CatmullRomCurve3; seconds: number; fov0: number; target: CameraPose } | undefined;
  let entryTime = 0;
  let finish: (() => void) | undefined;

  function attract(dt: number) {
    camera.fov = INTRO_FOV;
    camera.updateProjectionMatrix();
    if (reducedMotion) {
      place(STILL.camera, camera.position);
      camera.lookAt(place(STILL.look, look));
      return;
    }
    shotTime += dt;
    if (shotTime >= SHOT_SECONDS) {
      // Hold the outgoing shot's last pose for this frame and freeze it for the crossfade.
      pose(1);
      capture = true;
      shotTime = 0;
      shot = (shot + 1) % INTRO_SHOTS.length;
      return;
    }
    pose(shotTime / SHOT_SECONDS);
  }

  function snapToTarget() {
    if (!entry) return;
    camera.position.copy(entry.target.position);
    camera.quaternion.copy(entry.target.quaternion);
    camera.fov = entry.target.fov;
    camera.updateProjectionMatrix();
    phase = 'done';
    entry = undefined;
    fade.remove();
    window.removeEventListener('keydown', skip, true);
    window.removeEventListener('pointerdown', skip, true);
    window.removeEventListener('touchstart', skip, true);
    finish?.();
  }

  function skip(event: Event) {
    if (phase !== 'entry') return;
    if (event instanceof KeyboardEvent && (event.repeat || event.ctrlKey || event.metaKey || event.altKey)) return;
    snapToTarget();
  }

  function fly(dt: number) {
    if (!entry) return;
    entryTime += dt;
    const t = Math.min(1, entryTime / entry.seconds);
    const u = smoothstep(t);
    entry.camera.getPoint(u, camera.position);
    // Clamp to the terrain; the margin shrinks to the gameplay camera's own clearance on landing.
    const floor = ground(camera.position.x, camera.position.z) + MathUtils.lerp(2, 0.35, u);
    camera.position.y = Math.max(camera.position.y, floor);
    camera.lookAt(entry.look.getPoint(u, look));
    camera.fov = MathUtils.lerp(entry.fov0, entry.target.fov, u);
    camera.updateProjectionMatrix();
    if (t >= 1) snapToTarget();
  }

  return {
    get phase() {
      return phase;
    },
    /** Point the frame is about, on the ground, for the sun shadow and nearby effects. */
    focus(out: Vector3) {
      const { x, y, z } = camera.position;
      const below = ground(x, z);
      return y - below < 18 ? out.set(x, below, z) : out.set(look.x, ground(look.x, look.z), look.z);
    },
    /** Position the camera for this frame. */
    update(dt: number) {
      if (phase === 'attract') attract(dt);
      else if (phase === 'entry') fly(dt);
      if (fadeTime < FADE_SECONDS) {
        fadeTime += dt;
        fade.style.opacity = (1 - smoothstep(fadeTime / FADE_SECONDS)).toFixed(3);
      }
    },
    /** Call right after rendering; freezes the frame when a shot has just ended. */
    afterRender() {
      if (!capture) return;
      capture = false;
      if (!fadeContext) return;
      if (fade.width !== canvas.width || fade.height !== canvas.height) {
        fade.width = canvas.width;
        fade.height = canvas.height;
      }
      fadeContext.drawImage(canvas, 0, 0);
      fade.style.opacity = '1';
      fadeTime = 0;
    },
    /**
     * Fly to the gameplay camera pose and call `done` on landing. Reduced motion
     * (or `instant`) cuts straight there.
     */
    play(target: CameraPose, done: () => void, instant = reducedMotion) {
      if (phase !== 'attract') return;
      finish = done;
      const start = camera.position.clone();
      const startLook = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).multiplyScalar(40).add(start);
      const end = target.position.clone();
      const endLook = new Vector3(0, 0, -1).applyQuaternion(target.quaternion).multiplyScalar(12).add(end);
      const distance = start.distanceTo(end);
      // Lift the middle of the move so long flights arc over the campus instead of skimming it.
      const lift = Math.min(120, 6 + distance * 0.12);
      const top = Math.max(start.y, end.y) + lift;
      const m1 = a.lerpVectors(start, end, 0.4).setY(top).clone();
      const m2 = b.lerpVectors(start, end, 0.82).setY(MathUtils.lerp(top, end.y + 4, 0.7)).clone();
      const l1 = new Vector3().lerpVectors(startLook, endLook, 0.45);
      entry = {
        camera: new CatmullRomCurve3([start, m1, m2, end], false, 'centripetal'),
        look: new CatmullRomCurve3([startLook, l1, endLook], false, 'centripetal'),
        seconds: MathUtils.clamp(1.6 + distance / 700, 1.8, 3.4),
        fov0: camera.fov,
        target,
      };
      entryTime = 0;
      phase = 'entry';
      fade.style.opacity = '0';
      fadeTime = FADE_SECONDS;
      if (instant) snapToTarget();
      else {
        window.addEventListener('touchstart', skip, { capture: true, passive: true });
        // Defer so the click that pressed PLAY does not count as a skip.
        setTimeout(() => {
          if (phase !== 'entry') return;
          window.addEventListener('keydown', skip, true);
          window.addEventListener('pointerdown', skip, true);
        });
      }
    },
    dispose() {
      phase = 'done';
      window.removeEventListener('keydown', skip, true);
      window.removeEventListener('pointerdown', skip, true);
      window.removeEventListener('touchstart', skip, true);
      fade.remove();
    },
  };
}
