import './style.css';

const container = document.querySelector<HTMLElement>('#app');
if (!container) throw new Error('Missing #app mount point.');

function isStatsRoute(): boolean {
  const path = location.pathname.replace(/\/+$/, '');
  return path.endsWith('/stats') || new URLSearchParams(location.search).has('stats');
}

let cleanup: (() => void) | undefined;
let disposed = false;

if (isStatsRoute()) {
  void import('./stats/page').then(({ mountStatsPage }) => {
    if (disposed) return;
    const view = mountStatsPage(container);
    cleanup = () => view.dispose();
  });
} else {
  void import('./game').then(({ bootGame }) => {
    if (disposed) return;
    cleanup = bootGame(container);
  });
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    disposed = true;
    cleanup?.();
  });
}
