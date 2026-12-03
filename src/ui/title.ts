import './title.css';
export function mountTitle(container: HTMLElement, onPlay: (mode: 'play' | 'explore') => void) {
  const lockup = document.createElement('div');
  lockup.className = 'title-lockup';
  const heading = document.createElement('h1');
  heading.textContent = 'UMASS SIMULATOR';
  const choices = document.createElement('div');
  choices.className = 'title-choices';
  const buttons = (['play', 'explore'] as const).map(mode => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `title-choice title-${mode}`;
    button.textContent = `[ ${mode.toUpperCase()} ]`;
    const caption = document.createElement('small');
    caption.textContent = mode === 'play' ? 'Silent multiplayer' : 'Solo';
    button.append(caption);
    button.onclick = () => press(mode);
    choices.append(button);
    return button;
  });
  lockup.append(heading, choices);
  container.append(lockup);
  document.body.classList.add('intro');
  let pressed = false;
  function press(mode: 'play' | 'explore') {
    if (pressed) return;
    pressed = true;
    for (const button of buttons) button.disabled = true;
    lockup.classList.add('leaving');
    document.body.classList.remove('intro');
    setTimeout(() => lockup.remove(), 450);
    onPlay(mode);
  }
  buttons[0]?.focus({ preventScroll: true });
  return {
    dispose() {
      for (const button of buttons) button.onclick = null;
      lockup.remove();
      document.body.classList.remove('intro');
    },
  };
}
