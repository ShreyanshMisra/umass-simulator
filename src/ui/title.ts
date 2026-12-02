import './title.css';
/** Lower-third title lockup over the attract loop: `UMASS SIMULATOR` and a beveled `[ PLAY ]`. */
export function mountTitle(container: HTMLElement, onPlay: () => void) {
  const lockup = document.createElement('div');
  lockup.className = 'title-lockup';
  const heading = document.createElement('h1');
  heading.textContent = 'UMASS SIMULATOR';
  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'title-play';
  play.textContent = '[ PLAY ]';
  lockup.append(heading, play);
  container.append(lockup);
  document.body.classList.add('intro');
  let pressed = false;
  function press() {
    if (pressed) return;
    pressed = true;
    play.disabled = true;
    lockup.classList.add('leaving');
    document.body.classList.remove('intro');
    setTimeout(() => lockup.remove(), 450);
    onPlay();
  }
  play.addEventListener('click', press);
  play.focus({ preventScroll: true });
  return {
    dispose() {
      play.removeEventListener('click', press);
      lockup.remove();
      document.body.classList.remove('intro');
    },
  };
}
