/** At most `limit` calls per address in each clock minute. */
export function createMinuteLimiter(limit, clock = Date.now) {
  const counts = new Map();
  let minute = -1;
  return address => {
    const now = Math.floor(clock() / 60_000);
    if (now !== minute) {
      counts.clear();
      minute = now;
    }
    const count = counts.get(address) ?? 0;
    if (count >= limit) return false;
    counts.set(address, count + 1);
    return true;
  };
}
