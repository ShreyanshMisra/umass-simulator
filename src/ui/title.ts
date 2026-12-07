import { createWordmark } from './brand';
import './title.css';
import { mountAbout } from './about';

export function mountTitle(container: HTMLElement, onPlay: (mode: 'play' | 'explore') => void, invited = false) {
  const lockup = document.createElement('div');
  lockup.className = 'title-lockup';
  const heading = document.createElement('h1');
  heading.append(createWordmark());
  const choices = document.createElement('div');
  choices.className = 'title-choices';
  let playCaption: HTMLElement | undefined;
  const buttons = (['play', 'explore'] as const).map(mode => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `title-choice title-${mode}`;
    button.textContent = `[ ${mode.toUpperCase()} ]`;
    const caption = document.createElement('small');
    caption.textContent = mode === 'play' ? (invited ? "Join friend's room" : 'Multiplayer') : 'Solo';
    if (mode === 'play') playCaption = caption;
    button.append(caption);
    button.onclick = () => press(mode);
    choices.append(button);
    return button;
  });
  const about = document.createElement('button');
  about.type = 'button';
  about.className = 'title-choice title-about';
  about.textContent = 'About';
  about.setAttribute('data-about', '');
  about.setAttribute('aria-haspopup', 'dialog');
  lockup.append(heading, choices, about);
  container.append(lockup);
  mountAbout(lockup, 'start-about-title');
  document.body.classList.add('intro');
  let pressed = false;
  function press(mode: 'play' | 'explore') {
    if (pressed) return;
    pressed = true;
    for (const button of buttons) button.disabled = true;
    about.disabled = true;
    lockup.classList.add('leaving');
    document.body.classList.remove('intro');
    setTimeout(() => lockup.remove(), 450);
    onPlay(mode);
  }
  buttons[0]?.focus({ preventScroll: true });
  return {
    /** Live count from /health, e.g. "Multiplayer · 14 online". */
    setOnline(count: number) {
      if (playCaption && count > 0 && !invited) playCaption.textContent = `Multiplayer · ${count} online`;
    },
    dispose() {
      for (const button of buttons) button.onclick = null;
      lockup.remove();
      document.body.classList.remove('intro');
    },
  };
}
