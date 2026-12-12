import { MathUtils, type Group } from 'three';

const { smoothstep, lerp, clamp } = MathUtils;
export const stations = [-1.02, -0.34, 0.34, 1.02];
export const rimHeight = 0.14;

// The prop origin runs through the four rims. Rotate the bases out and up
// while the heads pivot back, keeping the drinking edge against the lips.
export function skiMotion(t: number) {
  const grip = smoothstep(t, 0.1, 0.85) * (1 - smoothstep(t, 4.45, 5));
  const lift = smoothstep(t, 1.05, 2.48) * (1 - smoothstep(t, 3.55, 4.5));
  const sip = smoothstep(t, 2.48, 3.14) * (1 - smoothstep(t, 3.32, 3.85));
  const angle = 0.82 * lift + 1.32 * sip;
  const head = 0.96 * sip;
  const height = lerp(1.04, 1.396, lift) + 0.125 * Math.sin(head);
  const forward = lerp(0.39, 0.17, lift) - 0.06 * (1 - Math.cos(head));
  return { grip, lift, angle, head, height, forward };
}
export type SkiMotion = ReturnType<typeof skiMotion>;

export function poseSki(motion: SkiMotion, scale: number, body: Group, headGroup: Group,
  legs: Group[], shins: Group[], arms: Group[], forearms: Group[]) {
  const { grip, lift, angle, head, height, forward } = motion;
  const drop = Math.max(0, 1.558 - 1.396 / scale) * lift;
  const knee = Math.acos(1 - drop / 0.78);
  body.position.y = -drop;
  headGroup.rotation.x = head;
  // Solve both arms in the sagittal plane. Shoulder and wrist are on the
  // same lateral line so grips stay clear of the cup and the next person.
  const reach = (forward + rimHeight * Math.sin(angle)) / scale;
  const down = 1.34 - drop - (height - rimHeight * Math.cos(angle)) / scale;
  const elbow = Math.acos(clamp((reach ** 2 + down ** 2 - 0.28 ** 2 - 0.30 ** 2) / (2 * 0.28 * 0.30), -1, 1));
  const shoulder = Math.atan2(reach, down) - Math.atan2(0.30 * Math.sin(elbow), 0.28 + 0.30 * Math.cos(elbow));
  for (let i = 0; i < 2; i++) {
    legs[i]!.rotation.set(knee, 0, 0);
    shins[i]!.rotation.set(-2 * knee, 0, 0);
    arms[i]!.rotation.set(shoulder * grip, 0, 0);
    forearms[i]!.rotation.set(elbow * grip, 0, 0);
  }
}
