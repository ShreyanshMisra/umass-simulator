import { MathUtils } from 'three';
import type { AudioSystem } from '../audio';
import type { LandmarkAnchor } from '../world/geodata';
import { toLocal, toWorld } from '../world/landmarks';
import { createAvatar } from './avatar';
import type { createController } from './controller';

type PassTick = 1 | 2 | 3 | 4 | 5;
export type QuarterbackCue = PassTick | 'air' | 'touchdown';
type Position = { x: number; y: number; z: number };
const HAND_HEIGHT = 1.38;
const CATCH_GRACE = 0.68;

export function createQuarterbackPass(origin: Position, receiver: Position, velocity: Position) {
  const duration = MathUtils.clamp(Math.hypot(receiver.x - origin.x, receiver.z - origin.z) / 26, 0.85, 3.4);
  const leadTime = Math.min(0.25, 2.4 / Math.max(1, Math.hypot(velocity.x, velocity.z)));
  const target = { x: receiver.x + velocity.x * leadTime, y: receiver.y + HAND_HEIGHT, z: receiver.z + velocity.z * leadTime };
  return {
    duration,
    expires: duration + CATCH_GRACE,
    sample(age: number, current: Position) {
      const t = Math.min(age, duration);
      const progress = t / duration;
      // The initial throw leads the runner. A smooth late correction meets their hands
      // even if they turn, stop, or jump after release.
      const correction = MathUtils.smoothstep(progress, 0.35, 1);
      const grace = Math.max(0, age - duration);
      return {
        x: MathUtils.lerp(origin.x, target.x, progress) + (current.x - target.x) * correction,
        y: MathUtils.lerp(origin.y, target.y, progress) + 6.5 * t * (duration - t) +
          (current.y + HAND_HEIGHT - target.y) * correction - 1.2 * grace,
        z: MathUtils.lerp(origin.z, target.z, progress) + (current.z - target.z) * correction,
      };
    },
  };
}

export function createQuarterback(
  anchor: LandmarkAnchor,
  ground: (x: number, z: number) => number,
  player: ReturnType<typeof createController>,
  audio: AudioSystem,
  launch: (origin: Position) => boolean,
) {
  const [x, z] = toWorld(anchor, [-19, -37]);
  const y = ground(x, z);
  const avatar = createAvatar({ number: 5, skin: '#75452f' });
  avatar.model.position.set(x, y, z);
  avatar.model.name = 'McGuirk Quarterback #5';
  avatar.model.visible = false;
  const facing = Math.atan2(anchor.x - x, z - anchor.z);
  let elapsed: number | undefined;
  let tick: PassTick | undefined;
  let followThrough = 0;
  let air = 0;

  return {
    model: avatar.model,
    get cue() { return tick ?? (air > 0 ? 'air' : undefined); },
    near() {
      return player.state.onFootballField && Math.abs(player.pos.y - y) < 2 &&
        Math.hypot(x - player.pos.x, z - player.pos.z) < 3.4;
    },
    start() {
      if (elapsed !== undefined) return;
      elapsed = 0;
      tick = 5;
      audio.playPassTick(false);
    },
    inEndZone() {
      return player.state.onFootballField && Math.abs(toLocal(anchor, [player.pos.x, player.pos.z])[1]) >= 45.72;
    },
    reset() {
      elapsed = tick = undefined;
      air = followThrough = 0;
    },
    update(dt: number) {
      const { pos } = player;
      const distance = Math.hypot(x - pos.x, z - pos.z);
      const yaw = elapsed !== undefined || followThrough > 0 || distance < 5 ? Math.atan2(pos.x - x, z - pos.z) : facing;
      if (elapsed !== undefined) {
        elapsed += dt;
        const remaining = 5 - elapsed;
        if (remaining <= 1e-8) {
          elapsed = tick = undefined;
          const launched = launch({
            x: x + Math.sin(yaw) * 0.43 + Math.cos(yaw) * 0.23,
            y: y + 1.65,
            z: z - Math.cos(yaw) * 0.43 + Math.sin(yaw) * 0.23,
          });
          if (launched) {
            air = 0.72;
            followThrough = 0.32;
            audio.playThrowWhoosh();
          }
        } else {
          const nextTick = Math.ceil(remaining - 1e-8) as PassTick;
          if (nextTick !== tick) {
            tick = nextTick;
            audio.playPassTick(nextTick === 1 || nextTick === 2);
          }
        }
      }
      const wave = elapsed !== undefined && elapsed < 1.1 ? elapsed * 16 : undefined;
      const windup = elapsed === undefined ? 0 : MathUtils.smoothstep(elapsed, 4.35, 5);
      avatar.model.visible = distance < 100;
      if (avatar.model.visible) {
        avatar.model.rotation.y = -yaw;
        avatar.animate({
          character: 'football', riding: false, phase: 0, steer: 0, lean: 0,
          strideAmp: 0, sprinting: false, airHeight: 0, airPitch: 0, landDip: 0,
          hasFootball: elapsed !== undefined || (air === 0 && followThrough === 0),
          throwCharge: windup, throwRelease: followThrough > 0 ? Math.max(0.01, 1 - followThrough / 0.32) : 0,
          ...(wave === undefined ? {} : { wavePhase: wave }),
        });
      }
      followThrough = Math.max(0, followThrough - dt);
      air = Math.max(0, air - dt);
    },
    dispose: avatar.dispose,
  };
}
