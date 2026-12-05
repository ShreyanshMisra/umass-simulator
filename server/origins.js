export function createOriginAllowlist(extraOrigins = '') {
  const allowed = new Set([
    'https://www.umasssimulator.com',
    'https://umasssimulator.com',
    ...extraOrigins.split(',').map(origin => origin.trim()).filter(Boolean),
  ]);

  return origin => {
    if (typeof origin !== 'string') return false;
    const url = URL.canParse(origin) ? new URL(origin) : null;
    return url !== null && origin === url.origin &&
      (allowed.has(origin) || (url.protocol === 'http:' &&
        (url.hostname === 'localhost' || url.hostname === '127.0.0.1')));
  };
}
