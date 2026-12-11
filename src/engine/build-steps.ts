/**
 * Lets a long build hand the main thread back to the browser between its phases, so the page can paint (the boot
 * screen's progress bar) and handle input instead of freezing for the whole build.
 *
 * MessageChannel rather than setTimeout(0): it is not clamped to 4 ms after nesting, nor throttled to 1 s in a
 * background tab, so a tab opened in the background still boots at full speed.
 */
export function yieldToBrowser(): Promise<void> {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(undefined);
  });
}

/**
 * Returns the pause to await between `phases` build phases. Each call reports `done / phases` to `onProgress`, yields
 * to the browser, and resolves to false if the build should stop (the engine was disposed during the yield).
 */
export function createBuildPause(
  phases: number,
  stopped: () => boolean,
  onProgress?: (fraction: number) => void,
  yieldNow: () => Promise<void> = yieldToBrowser,
): () => Promise<boolean> {
  let done = 0;
  return async () => {
    done = Math.min(phases, done + 1);
    onProgress?.(done / phases);
    await yieldNow();
    return !stopped();
  };
}
