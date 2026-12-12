export function distribution(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = (p: number) => Number((sorted[Math.ceil(p * sorted.length) - 1] ?? 0).toFixed(2));
  return { median: percentile(0.5), p95: percentile(0.95) };
}

/** Only keep detailed samples in profiling mode. Pauses break the interval chain. */
export function createFrameMetrics(enabled: boolean) {
  let previous = 0, index = 0;
  const intervals: number[] = [], simulation: number[] = [], draw: number[] = [];
  let longTasks = 0;
  const observer = enabled && typeof PerformanceObserver !== 'undefined' &&
    PerformanceObserver.supportedEntryTypes.includes('longtask') ? new PerformanceObserver(list => {
      if (previous) longTasks += list.getEntries().length;
    }) : undefined;
  observer?.observe({ type: 'longtask' });
  function reset() {
    previous = index = longTasks = 0;
    intervals.length = simulation.length = draw.length = 0;
    observer?.takeRecords();
  }
  return {
    reset,
    pause() { previous = 0; },
    record(start: number, renderStart: number, end: number) {
      const elapsed = previous ? start - previous : 0;
      previous = start;
      if (enabled && elapsed > 0) {
        intervals[index] = elapsed;
        simulation[index] = renderStart - start;
        draw[index] = end - renderStart;
        index = (index + 1) % 600;
      }
      return elapsed;
    },
    summary: () => ({
      samples: intervals.length, intervalMs: distribution(intervals), simulationMs: distribution(simulation),
      drawMs: distribution(draw), longTasks: observer ? longTasks : null,
    }),
    dispose() { observer?.disconnect(); },
  };
}
