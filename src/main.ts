import './style.css';

const container = document.querySelector<HTMLElement>('#app');
if (!container) throw new Error('Missing #app mount point.');

function isStatsRoute(): boolean {
  const path = location.pathname.replace(/\/+$/, '');
  return path.endsWith('/stats') || new URLSearchParams(location.search).has('stats');
}

let cleanup: (() => void) | undefined;
let disposed = false;

const bootStatus = document.querySelector<HTMLElement>('#boot-status');
const reloadKey = 'umass-chunk-reload';
let recovering = false;

function recoverChunk(error: unknown) {
  if (disposed || recovering) return;
  recovering = true;
  console.error(error);
  try {
    if (!sessionStorage.getItem(reloadKey)) {
      sessionStorage.setItem(reloadKey, '1');
      location.reload();
      return;
    }
  } catch {
    // Storage may be blocked. Offer a manual retry to avoid a reload loop.
  }
  // A later lazy chunk can fail after the game has removed its boot screen.
  if (!bootStatus) return;
  const status = bootStatus.cloneNode(true) as HTMLElement;
  bootStatus.remove();
  document.body.append(status);
  const label = status.querySelector('#boot-label');
  const note = status.querySelector('#boot-note');
  if (label) label.textContent = 'Could not load the latest update. Click Reload to refresh.';
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.textContent = '[ Reload ]';
  reload.onclick = () => location.reload();
  note?.replaceChildren(reload);
}

function onPreloadError(event: Event & { payload?: unknown }) {
  recoverChunk(event.payload);
}

function clearChunkReload() {
  try {
    sessionStorage.removeItem(reloadKey);
  } catch {
    // Storage may be blocked.
  }
}

window.addEventListener('vite:preloadError', onPreloadError);

if (isStatsRoute()) {
  void import('./stats/page').then(({ mountStatsPage }) => {
    if (disposed || recovering) return;
    const view = mountStatsPage(container);
    cleanup = () => view.dispose();
    clearChunkReload();
  }).catch(recoverChunk);
} else {
  console.log('Curious how UMass Simulator works? Come build with us! Open a PR at https://github.com/ShreyanshMisra/umass-simulator');
  void import('./game').then(({ bootGame }) => {
    if (disposed || recovering) return;
    cleanup = bootGame(container);
    clearChunkReload();
  }).catch(recoverChunk);
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.removeEventListener('vite:preloadError', onPreloadError);
    disposed = true;
    cleanup?.();
  });
}
