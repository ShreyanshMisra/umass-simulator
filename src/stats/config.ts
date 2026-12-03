export function resolveStatsBaseUrl(): string | undefined {
  const explicit = import.meta.env.VITE_STATS_URL?.trim();
  if (explicit) {
    if (explicit === '/' || explicit === 'same-origin') return '';
    return explicit.replace(/\/+$/, '');
  }
  const mp = import.meta.env.VITE_MP_URL?.trim();
  if (!mp) return undefined;
  return mp
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/+$/, '');
}

export function isTelemetryDisabled(): boolean {
  if (typeof navigator !== 'undefined' && navigator.webdriver) return true;
  if (typeof location === 'undefined') return true;
  const params = new URLSearchParams(location.search);
  return params.has('debugCam') || params.get('launch') === '1' || params.get('perf') === '1';
}
