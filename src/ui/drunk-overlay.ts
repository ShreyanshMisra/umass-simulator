/**
 * Screen layers for the beer and drunk loop: the contextual grab/drink
 * prompt, the warm drunk vignette and the blackout card.
 */
export function mountDrunkOverlay(container: HTMLElement, onPromptAction: () => void) {
  const touch = matchMedia('(pointer: coarse)').matches;

  const vignette = document.createElement('div');
  vignette.className = 'drunk-vignette';
  vignette.style.opacity = '0';

  const prompt = document.createElement('button');
  prompt.type = 'button';
  prompt.className = 'beer-prompt';
  prompt.hidden = true;
  const action = document.createElement('span');
  action.className = 'beer-prompt-action';
  const place = document.createElement('span');
  place.className = 'beer-prompt-place';
  const progressBar = document.createElement('span');
  progressBar.className = 'beer-prompt-bar';
  progressBar.hidden = true;
  const progressFill = document.createElement('i');
  progressBar.append(progressFill);
  prompt.append(action, place, progressBar);
  prompt.addEventListener('click', onPromptAction);

  const blackout = document.createElement('div');
  blackout.className = 'blackout';
  blackout.style.opacity = '0';
  blackout.setAttribute('role', 'status');
  const card = document.createElement('div');
  card.className = 'blackout-card';
  card.hidden = true;
  const headline = document.createElement('strong');
  const subline = document.createElement('span');
  card.append(headline, subline);
  blackout.append(card);

  container.append(vignette, blackout, prompt);
  let vignetteOpacity = '0',
    lastAction = '',
    lastDetail = '',
    lastProgress = -1;

  return {
    touch,
    showPrompt(actionLabel: string, detail = '', drinkProgress = 0) {
      if (prompt.hidden) prompt.hidden = false;
      if (actionLabel !== lastAction) action.textContent = lastAction = actionLabel;
      if (detail !== lastDetail) {
        place.textContent = lastDetail = detail;
        place.hidden = detail === '';
      }
      const clamped = Math.max(0, Math.min(1, drinkProgress));
      const pct = Math.round(clamped * 100);
      if (pct !== lastProgress) {
        lastProgress = pct;
        progressBar.hidden = pct === 0;
        progressFill.style.width = `${pct}%`;
      }
    },
    hidePrompt() {
      if (!prompt.hidden) prompt.hidden = true;
      lastProgress = -1;
      progressBar.hidden = true;
    },
    setVignette(opacity: number) {
      const value = opacity.toFixed(2);
      if (value !== vignetteOpacity) vignette.style.opacity = vignetteOpacity = value;
    },
    /** Black fade, 0 to 1. */
    setBlackout(opacity: number) {
      blackout.style.opacity = opacity.toFixed(3);
    },
    showMessage(lines: [string, string] | undefined) {
      card.hidden = !lines;
      if (lines) [headline.textContent, subline.textContent] = lines;
    },
    dispose() {
      prompt.removeEventListener('click', onPromptAction);
      vignette.remove();
      blackout.remove();
      prompt.remove();
    },
  };
}

export type DrunkOverlay = ReturnType<typeof mountDrunkOverlay>;
