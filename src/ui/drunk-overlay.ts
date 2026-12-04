/**
 * Screen layers for the beer and drunk loop: the contextual grab/drink
 * prompt, the warm drunk vignette and the blackout card.
 */
export function mountDrunkOverlay(
  container: HTMLElement,
  onPromptAction: () => void,
  onPromptHold?: { start: () => void; end: () => void },
) {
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
  const onDown = () => onPromptHold?.start();
  const onUp = () => onPromptHold?.end();
  if (onPromptHold) {
    prompt.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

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

  const dialogue = document.createElement('div');
  dialogue.className = 'npc-dialogue';
  dialogue.setAttribute('role', 'status');
  dialogue.hidden = true;
  const dialogueSpeaker = document.createElement('strong');
  const dialogueLine = document.createElement('span');
  dialogue.append(dialogueSpeaker, dialogueLine);
  let dialogueTimer: ReturnType<typeof setTimeout> | undefined;

  container.append(vignette, blackout, dialogue, prompt);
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
    showDialogue(speaker: string, text: string, durationMs = 4500) {
      clearTimeout(dialogueTimer);
      dialogueSpeaker.textContent = speaker;
      dialogueLine.textContent = text;
      dialogue.hidden = false;
      dialogueTimer = setTimeout(() => { dialogue.hidden = true; }, durationMs);
    },
    hideDialogue() {
      clearTimeout(dialogueTimer);
      dialogue.hidden = true;
    },
    dispose() {
      clearTimeout(dialogueTimer);
      prompt.removeEventListener('click', onPromptAction);
      if (onPromptHold) {
        prompt.removeEventListener('pointerdown', onDown);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      }
      vignette.remove();
      blackout.remove();
      dialogue.remove();
      prompt.remove();
    },
  };
}

export type DrunkOverlay = ReturnType<typeof mountDrunkOverlay>;
