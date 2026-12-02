/**
 * Screen layers for the beer and drunk loop: the floating `[E] Drink Beer`
 * prompt, the warm drunk vignette and the blackout card.
 */
export function mountDrunkOverlay(container: HTMLElement, onDrink: () => void) {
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
  action.textContent = touch ? 'Tap: Drink Beer' : '[E] Drink Beer';
  const place = document.createElement('span');
  place.className = 'beer-prompt-place';
  prompt.append(action, place);
  prompt.addEventListener('click', onDrink);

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
  let vignetteOpacity = '0';

  return {
    /** Place the prompt over a screen point (CSS pixels), or hide it. */
    showPrompt(x: number, y: number, label: string) {
      prompt.hidden = false;
      prompt.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
      if (place.textContent !== label) place.textContent = label;
    },
    hidePrompt() {
      if (!prompt.hidden) prompt.hidden = true;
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
      prompt.removeEventListener('click', onDrink);
      vignette.remove();
      blackout.remove();
      prompt.remove();
    },
  };
}

export type DrunkOverlay = ReturnType<typeof mountDrunkOverlay>;
