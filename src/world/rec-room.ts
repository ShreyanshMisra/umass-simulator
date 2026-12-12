import { Group, MathUtils, Vector3, type PerspectiveCamera } from 'three';
import type { AudioSystem } from '../audio';
import { createAvatar } from '../player/avatar';
import type { createController } from '../player/controller';
import { skiMotion, stations } from '../player/shot-ski';
import type { DrunkOverlay } from '../ui/drunk-overlay';
import type { LandmarkAnchor } from './geodata';
import { toWorld } from './landmarks';
import { buildShotSki } from './shot-ski';

const gulpTime = 3;
const names = ['Shrey', 'Ben', 'Nate'] as const;
const { lerp, smoothstep } = MathUtils;

export function createRecRoom(anchor: LandmarkAnchor, ground: (x: number, z: number) => number,
  player: ReturnType<typeof createController>, camera: PerspectiveCamera,
  overlay: Pick<DrunkOverlay, 'touch' | 'hidePrompt' | 'showDialogue' | 'hideDialogue' | 'offer' | 'cancelOffer'>,
  audio: Pick<AudioSystem, 'playShotSki'>, container: HTMLElement, onDrink: () => void) {
  const group = new Group();
  const [x, z] = toWorld(anchor, [-2.72, 10.55]);
  group.position.set(x, ground(x, z), z);
  group.rotation.y = anchor.rotY;
  group.updateMatrixWorld();
  const ski = buildShotSki();
  group.add(ski);
  const friends = names.map((name, i) => {
    const avatar = createAvatar(undefined, name);
    group.add(avatar.model);
    const home = new Vector3((i - 1) * 0.87, 0, i === 1 ? -0.18 : 0.1);
    const p = group.localToWorld(home.clone());
    home.y = ground(p.x, p.z) - group.position.y;
    return { avatar, home, station: stations[[0, 2, 3][i]!]! };
  });
  const skip = container.ownerDocument.createElement('button');
  skip.type = 'button';
  skip.className = 'rec-skip';
  skip.textContent = overlay.touch ? 'Skip' : '[Esc] Skip';
  skip.hidden = true;
  container.append(skip);

  let phase: 'idle' | 'intro' | 'offer' | 'toast' | 'ski' = 'idle';
  let elapsed = 0, clock = 0, armed = true;
  const savedCamera = camera.position.clone(), savedRotation = camera.quaternion.clone();
  const savedPlayer = player.model.position.clone(), savedFacing = player.model.quaternion.clone();
  let visible = true;
  const target = new Vector3(), eye = new Vector3();
  function finish() {
    if (phase === 'idle') return;
    // Release the camera and input lock before the bar can start a blackout.
    const drank = phase === 'ski' && elapsed >= gulpTime;
    const offered = phase === 'offer';
    phase = 'idle';
    if (offered) overlay.cancelOffer();
    overlay.hideDialogue();
    skip.hidden = true;
    container.classList.remove('rec-scene');
    ski.visible = false;
    player.model.visible = visible;
    player.model.position.copy(savedPlayer);
    player.model.quaternion.copy(savedFacing);
    camera.position.copy(savedCamera);
    camera.quaternion.copy(savedRotation);
    player.resetInput();
    if (drank) onDrink();
  }
  skip.addEventListener('click', finish);

  function start() {
    if (!armed || phase !== 'idle') return;
    armed = false;
    savedCamera.copy(camera.position);
    savedRotation.copy(camera.quaternion);
    savedPlayer.copy(player.model.position);
    savedFacing.copy(player.model.quaternion);
    visible = player.model.visible;
    player.resetInput();
    player.model.visible = false;
    overlay.hidePrompt();
    phase = 'intro';
    elapsed = 0;
    skip.hidden = false;
    container.classList.add('rec-scene');
    overlay.showDialogue('Shrey', 'Hey, I’m Shrey! We’ve got room for one more.', 10000);
  }
  function offer() {
    phase = 'offer';
    skip.hidden = true;
    overlay.hideDialogue();
    overlay.offer('Nate', 'Hi, I’m Nate! Wanna hit the shot ski with us?', 'I’m in', {
      accept() {
        if (phase !== 'offer') return;
        phase = 'toast';
        elapsed = 0;
        skip.hidden = false;
        overlay.showDialogue('Ben', 'I hope you like Jäger', 10000);
      },
      decline() {
        if (phase !== 'offer') return;
        finish();
        overlay.showDialogue('Nate', 'See you around!', 1700);
      },
    }, 'No thanks');
  }
  function update(dt: number) {
    const distance = group.position.distanceTo(player.pos);
    group.visible = distance < 48;
    if (phase === 'idle' && distance > 4.5) armed = true;
    if (!group.visible) return;
    clock += dt;
    const prev = elapsed;
    elapsed += dt;
    if (phase === 'intro') {
      if (prev < 2.25 && elapsed >= 2.25) overlay.showDialogue('Ben', 'Hey, I’m Ben. You ever done a shot ski?', 10000);
      if (elapsed >= 4.5) offer();
    } else if (phase === 'toast' && elapsed >= 1.7) {
      overlay.hideDialogue();
      phase = 'ski';
      elapsed = 0;
      player.model.visible = true;
    } else if (phase === 'ski') {
      if (prev < 0.85 && elapsed >= 0.85) audio.playShotSki('tap');
      if (prev < gulpTime && elapsed >= gulpTime) audio.playShotSki('gulp');
      if (prev < 4.25 && elapsed >= 4.25) audio.playShotSki('cheer');
      if (elapsed >= 5.15) finish();
    }
    const playing = phase === 'ski';
    const motion = playing ? skiMotion(elapsed) : undefined;
    const line = playing ? smoothstep(elapsed, 0, 0.8) * (1 - smoothstep(elapsed, 4.6, 5.15)) : 0;
    const speaker = phase === 'intro' ? (elapsed < 2.25 ? 0 : elapsed < 3.95 ? 1 : 2) : phase === 'toast' ? 1 : -1;
    friends.forEach(({ avatar, home, station }, i) => {
      const model = avatar.model;
      model.position.copy(home).multiplyScalar(1 - line);
      model.position.x += station * line;
      model.rotation.y = Math.PI + (1 - line) * (1 - i) * 0.29;
      const look = phase === 'idle' ? Math.sin(clock * 1.2 + i) * 0.23 : (i - 1) * 0.12 * (1 - line);
      avatar.poseAtRecRoom('sam', clock + i, look, speaker === i, motion);
    });
    if (phase === 'idle') return;
    if (motion) {
      ski.visible = motion.grip > 0;
      ski.scale.setScalar(smoothstep(motion.grip, 0, 0.3));
      ski.position.set(0, motion.height, motion.forward);
      ski.rotation.x = -motion.angle;
      group.localToWorld(player.model.position.set(stations[1]!, 0, (1 - line) * 0.85));
      player.model.rotation.set(0, Math.PI + anchor.rotY, 0);
      player.poseAtRecRoom(player.state.character, clock, 0, false, motion);
    }
    // Fit the full ski to the horizontal field of view even in portrait.
    const blend = phase === 'intro' ? smoothstep(elapsed, 0, 0.65) : playing ? 1 - smoothstep(elapsed, 4.55, 5.15) : 1;
    const tangent = Math.tan(camera.fov * Math.PI / 360);
    const depth = Math.max(1.15, lerp(1.53, 1.76, line) / camera.aspect) / tangent + 0.35;
    const arc = motion ? 0.53 * motion.lift : 0;
    group.localToWorld(eye.set(playing ? 0.62 * Math.sin(elapsed * 0.94) : 0,
      1.69 + depth * Math.sin(arc), depth * Math.cos(arc)));
    group.localToWorld(target.set(0, lerp(1.18, 1.12, line), 0));
    camera.position.copy(eye);
    camera.lookAt(target);
    camera.position.lerp(savedCamera, 1 - blend);
    camera.quaternion.slerp(savedRotation, 1 - blend);
  }
  return {
    group, update, finish,
    get active() { return phase !== 'idle'; },
    getPrompt() {
      if (!armed || phase !== 'idle' || player.state.mode !== 'walk' || player.airborne ||
        player.state.ridingBus || player.state.seated || group.position.distanceTo(player.pos) > 3.7) return;
      return { action: overlay.touch ? 'Talk to friends' : '[E] Talk to friends', detail: 'The Rec Room',
        availableWithBeer: true, trigger: start };
    },
    dispose() {
      finish();
      skip.remove();
      friends.forEach(f => f.avatar.dispose());
      ski.geometry.dispose();
      ski.material.dispose();
    },
  };
}
