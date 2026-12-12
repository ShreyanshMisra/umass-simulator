import { bindTouchButton } from '../player/touch-controls';
/**
 * Screen layers for the beer and drunk loop: the contextual grab/drink
 * prompt, the warm drunk vignette and the blackout card.
 */
export function mountDrunkOverlay(
  container: HTMLElement,
  onPromptAction: () => void,
  onPromptHold?: { start: () => void; end: () => void; cancel: () => void },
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
  const events = new AbortController();
  const options = { signal: events.signal };
  const reset = touch && onPromptHold
    ? bindTouchButton(prompt, events.signal, onPromptHold.start, onPromptHold.end, onPromptHold.cancel)
    : undefined;
  prompt.addEventListener('click', event => {
    if (!reset || event.detail === 0) onPromptAction();
  }, options);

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

  const shotOffer = document.createElement('dialog');
  shotOffer.className = 'shot-offer';
  shotOffer.setAttribute('aria-labelledby', 'shot-offer-title');
  shotOffer.setAttribute('aria-describedby', 'shot-offer-line');
  shotOffer.innerHTML = `<h2 id="shot-offer-title"></h2>
    <p id="shot-offer-line"></p>
    <div class="shot-offer-actions">
      <button type="button" data-accept></button>
      <button type="button" data-alt hidden></button>
      <button type="button" data-decline autofocus>[ Decline ]</button>
    </div>`;
  const offerTitle = shotOffer.querySelector('h2')!;
  const offerLine = shotOffer.querySelector('p')!;
  const acceptButton = shotOffer.querySelector<HTMLButtonElement>('[data-accept]')!;
  const altButton = shotOffer.querySelector<HTMLButtonElement>('[data-alt]')!;
  let shotActions: { accept: () => void; alt?: () => void; decline: () => void } | undefined;
  function resolveOffer(choice: 'accept' | 'alt' | 'decline') {
    const action = shotActions?.[choice];
    shotActions = undefined;
    declineButton.textContent = '[ Decline ]';
    altButton.hidden = true;
    shotOffer.close();
    action?.();
  }
  acceptButton.addEventListener('click', () => resolveOffer('accept'), options);
  altButton.addEventListener('click', () => resolveOffer('alt'), options);
  const declineButton = shotOffer.querySelector('[data-decline]')!;
  declineButton.addEventListener('click', () => resolveOffer('decline'), options);
  shotOffer.addEventListener('cancel', event => {
    event.preventDefault();
    resolveOffer('decline');
  }, options);

  container.append(vignette, blackout, dialogue, prompt, shotOffer);
  let vignetteOpacity = '0',
    lastAction = '',
    lastDetail = '',
    lastProgress = -1;

  return {
    touch,
    cancelOffer() {
      if (shotOffer.open) resolveOffer('decline');
    },
    get offerOpen() { return shotOffer.open; },
    offer(
      speaker: string, line: string, acceptLabel: string,
      actions: { accept: () => void; decline: () => void }, declineLabel = 'Decline',
    ) {
      if (shotOffer.open) return;
      offerTitle.textContent = speaker;
      offerLine.textContent = line;
      acceptButton.textContent = `[ ${acceptLabel} ]`;
      declineButton.textContent = `[ ${declineLabel} ]`;
      altButton.hidden = true;
      shotActions = actions;
      shotOffer.showModal();
    },
    offerChoice(
      speaker: string, line: string, firstLabel: string, secondLabel: string,
      actions: { first: () => void; second: () => void; decline: () => void },
    ) {
      if (shotOffer.open) return;
      offerTitle.textContent = speaker;
      offerLine.textContent = line;
      acceptButton.textContent = `[ ${firstLabel} ]`;
      altButton.textContent = `[ ${secondLabel} ]`;
      altButton.hidden = false;
      shotActions = { accept: actions.first, alt: actions.second, decline: actions.decline };
      shotOffer.showModal();
    },
    showPrompt(actionLabel: string, detail = '', drinkProgress = 0, accent?: 'catch') {
      prompt.classList.toggle('catch', accent === 'catch');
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
      reset?.();
      if (!prompt.hidden) prompt.hidden = true;
      lastProgress = -1;
      progressBar.hidden = true;
    },
    setVignette(opacity: number, green = false) {
      vignette.classList.toggle('green-haze', green);
      const value = opacity.toFixed(2);
      if (value !== vignetteOpacity) vignette.style.opacity = vignetteOpacity = value;
    },
    /** Black fade, 0 to 1. */
    setBlackout(opacity: number, green = false) {
      blackout.classList.toggle('greenout', green);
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
      events.abort();
      vignette.remove();
      blackout.remove();
      dialogue.remove();
      prompt.remove();
      shotActions = undefined;
      shotOffer.remove();
    },
  };
}

export type DrunkOverlay = ReturnType<typeof mountDrunkOverlay>;
