import { BoxGeometry, Color, Float32BufferAttribute, Mesh, MeshLambertMaterial, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchHorizonFog } from '../engine/horizon-fog';
import type { createController } from './controller';
import { LECTURE_START } from './lecture-route';
import { resolveStatsBaseUrl } from '../stats/config';
import type { Point } from '../world/geodata';
import { ringDistance } from '../world/terrain-sampler';
import './time-trial.css';


const FINISH = [140, -405] as const;
const FINISH_MARGIN = 10; // Metres beyond the ISB footprint, matching landmark discovery.
const LIMIT = 60_000;
const timeLabel = (ms: number) => `${(ms / 1000).toFixed(2)}s`;
type Board = { day: string; entries: { tag: string; timeMs: number; at: number }[] };

function createFinishArch(ground: (x: number, z: number) => number) {
  const parts = [
    [-4, 2.6, 0.65, 5.2, '#881c1c'], [4, 2.6, 0.65, 5.2, '#881c1c'],
    [0, 5.2, 8.65, 0.75, '#881c1c'], [0, 5.22, 8.05, 0.18, '#ffc452'],
    [-4, 0.25, 0.95, 0.5, '#ffc452'], [4, 0.25, 0.95, 0.5, '#ffc452'],
  ] as const;
  const geometries = parts.map(([x, y, width, height, hex]) => {
    const geometry = new BoxGeometry(width, height, 0.64).translate(x, y, 0);
    const color = new Color(hex);
    const colors = [];
    for (let i = 0; i < geometry.attributes.position!.count; i++) colors.push(color.r, color.g, color.b);
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    return geometry;
  });
  const geometry = mergeGeometries(geometries);
  geometries.forEach(part => part.dispose());
  const material = patchHorizonFog(
    new MeshLambertMaterial({ vertexColors: true, emissive: '#b85721', emissiveIntensity: 0.52 }), { rough: 0.5 });
  const mesh = new Mesh(geometry, material);
  mesh.position.set(FINISH[0], ground(...FINISH), FINISH[1]);
  mesh.rotation.y = -0.38;
  mesh.visible = false;
  return mesh;
}

export function createLectureTrial(
  container: HTMLElement, scene: Scene, player: ReturnType<typeof createController>,
  ground: (x: number, z: number) => number,
  isbOutline: Point[] | undefined,
  onStart: () => void, onFinish: (ms: number) => void, onDecline: () => void,
) {
  const arch = createFinishArch(ground);
  scene.add(arch);
  const hud = document.createElement('div');
  hud.className = 'lecture-hud';
  hud.hidden = true;
  hud.innerHTML = `<span class="lecture-arrow" aria-label="Direction to ISB">▲</span>
    <strong class="lecture-clock">60.0s</strong><button type="button">Cancel</button>`;
  const arrow = hud.querySelector<HTMLElement>('.lecture-arrow')!;
  const clock = hud.querySelector<HTMLElement>('.lecture-clock')!;
  hud.querySelector('button')!.onclick = stop;

  const miss = document.createElement('div');
  miss.className = 'lecture-hud';
  miss.hidden = true;
  miss.innerHTML = '<strong role="status">0/100 · Door locked.</strong><button type="button">Retry</button><button type="button" aria-label="Dismiss">×</button>';
  const [retryButton, dismissButton] = Array.from(miss.querySelectorAll('button'));
  retryButton!.onclick = start;
  dismissButton!.onclick = () => { miss.hidden = true; };

  const card = document.createElement('dialog');
  card.className = 'lecture-card';
  card.setAttribute('aria-labelledby', 'lecture-title');
  const base = resolveStatsBaseUrl();
  const endpoint = `${base ?? ''}/api/leaderboard/lecture`;
  let request: AbortController | undefined;
  let started: number | undefined;
  container.append(hud, miss, card);

  function stop() {
    started = undefined;
    player.setBikeRaceActive(false);
    arch.visible = false;
    hud.hidden = true;
    miss.hidden = true;
  }

  function start() {
    const spot = player.clearSpot(...LECTURE_START, 12);
    if (!spot) return;
    if (card.open) card.close();
    request?.abort();
    onStart();
    player.resetInput();
    player.teleport(spot[0], spot[1], Math.atan2(FINISH[0] - spot[0], spot[1] - FINISH[1]));
    player.setBikeRaceActive(true);
    player.toggleBike();
    if (player.state.mode !== 'bike') {
      player.setBikeRaceActive(false);
      return;
    }
    hud.classList.remove('urgent');
    clock.textContent = '60.0s';
    miss.hidden = true;
    arch.visible = true;
    hud.hidden = false;
    started = performance.now();
  }

  function showCard(finishMs?: number) {
    request?.abort();
    request = new AbortController();
    const { signal } = request;
    player.resetInput();
    miss.hidden = true;
    card.innerHTML = `<h2 id="lecture-title">Late for Lecture</h2>
      <p class="lecture-line"></p><div class="lecture-actions"></div>
      <h3>Daily Top 5</h3><ol></ol><small role="status">Loading times…</small>`;
    const line = card.querySelector('p')!;
    const actions = card.querySelector('.lecture-actions')!;
    const list = card.querySelector('ol')!;
    const status = card.querySelector('small')!;
    function button(text: string, action: () => void) {
      const element = document.createElement('button');
      element.type = 'button';
      element.textContent = text;
      element.onclick = action;
      actions.append(element);
    }
    function drawBoard(board: Board) {
      list.replaceChildren(...board.entries.map(entry => {
        const row = document.createElement('li');
        row.textContent = `${entry.tag} · ${timeLabel(entry.timeMs)}`;
        return row;
      }));
      status.textContent = board.entries.length ? '' : 'No times today.';
    }
    if (finishMs === undefined) {
      line.textContent = "Wait, isn't your Calc midterm in like 1 minute?";
      button('Accept Challenge: Bike to ISB (60s)', start);
      button('Decline (Take the 0)', () => { card.close(); onDecline(); });
      const hint = document.createElement('p');
      hint.textContent = matchMedia('(pointer: coarse)').matches ? 'Push the stick fully forward to sprint.' : 'Hold Shift to sprint.';
      actions.after(hint);
    } else {
      line.textContent = `Made it to ISB in ${timeLabel(finishMs)}.`;
      button('Retry', start);
      button('Close', () => card.close());
    }
    if (!card.open) card.showModal();
    void (async () => {
      try {
        const response = await fetch(endpoint, { signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Scores unavailable');
        const board: Board = await response.json();
        if (signal.aborted) return;
        drawBoard(board);
        if (finishMs === undefined || finishMs < 25_000 ||
            (board.entries.length >= 5 && finishMs >= board.entries[4]!.timeMs)) return;
        const runId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
        const form = document.createElement('form');
        form.innerHTML = '<label>Arcade tag <input required maxlength="3" pattern="[A-Za-z0-9]{3}" autocomplete="off" autocapitalize="characters"></label> <button type="submit">Submit</button>';
        card.insertBefore(form, list);
        form.onsubmit = async event => {
          event.preventDefault();
          const input = form.querySelector('input')!;
          const submit = form.querySelector('button')!;
          submit.disabled = true;
          try {
            const reply = await fetch(endpoint, {
              method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ runId, tag: input.value.toUpperCase(), timeMs: finishMs, day: board.day }),
            });
            if (reply.status === 429) {
              status.textContent = 'Try again in a minute.';
              return;
            }
            if (!reply.ok && reply.status !== 409) throw new Error('Submit failed');
            drawBoard(await reply.json());
            form.remove();
            status.textContent = reply.status === 409 ? 'The leaderboard changed.' : 'Time posted.';
          } catch {
            if (!signal.aborted) status.textContent = 'Could not submit time.';
          } finally {
            submit.disabled = false;
          }
        };
      } catch {
        if (!signal.aborted) status.textContent = 'Leaderboard unavailable.';
      }
    })();
  }

  card.addEventListener('close', () => { if (!card.open) request?.abort(); });
  return {
    get open() { return card.open; },
    get active() { return started !== undefined; },
    offer: () => showCard(),
    stop,
    retry() {
      if (miss.hidden) return false;
      start();
      return true;
    },
    update(now: number, canFinish = true) {
      if (started === undefined) return;
      const elapsed = now - started;
      if (elapsed >= LIMIT || player.state.mode !== 'bike') {
        stop();
        miss.hidden = false;
        return;
      }
      const dx = FINISH[0] - player.pos.x, dz = FINISH[1] - player.pos.z;
      if (canFinish && (dx * dx + dz * dz <= 4 ** 2 ||
          (isbOutline && ringDistance(player.pos.x, player.pos.z, isbOutline) >= -FINISH_MARGIN))) {
        const finishMs = Math.max(1, Math.floor(elapsed));
        stop();
        onFinish(finishMs);
        showCard(finishMs);
        return;
      }
      const remaining = LIMIT - elapsed;
      const label = `${(Math.ceil(remaining / 100) / 10).toFixed(1)}s`;
      if (clock.textContent !== label) clock.textContent = label;
      hud.classList.toggle('urgent', remaining < 10_000);
      arrow.style.transform = `rotate(${Math.atan2(dx, -dz) - player.cameraYaw}rad)`;
    },
    dispose() {
      stop();
      request?.abort();
      card.remove();
      hud.remove();
      miss.remove();
      arch.removeFromParent();
      arch.geometry.dispose();
      arch.material.dispose();
    },
  };
}
