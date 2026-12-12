import './about.css';

export function mountAbout(parent: HTMLElement, id: string) {
  const button = parent.querySelector<HTMLButtonElement>('[data-about]')!;
  const dialog = document.createElement('dialog');
  dialog.className = 'about-dialog';
  dialog.setAttribute('aria-labelledby', id);
  dialog.innerHTML = `
    <header><h2 id="${id}">About UMass Simulator</h2><button type="button" autofocus>Close ×</button></header>
    <div class="about-copy">
      <p>Thank you for playing! To the UMass community, I hope this brings back good memories of being on campus. To future Minutemen, you’re going to have an unforgettable time.</p>
      <section>
        <h3>Send Feedback, Feature Requests, or Report Bugs</h3>
        <p>Reach out on <a href="https://x.com/shreyanshmisra6" target="_blank" rel="noopener">Twitter</a> or <a href="https://github.com/ShreyanshMisra" target="_blank" rel="noopener">GitHub</a>.</p>
        <p>This is an open-source project, so contributions are highly encouraged.</p>
      </section>
      <section>
        <h3>Acknowledgements</h3>
        <p>Thanks to <a href="https://x.com/thijs" target="_blank" rel="noopener">@thijs</a> for popularizing browser-based recreations of real places, and to <a href="https://x.com/matthewyuart" target="_blank" rel="noopener">@matthewyuart</a>, whose <a href="https://stanfordsimulator.com/" target="_blank" rel="noopener">Stanford Simulator</a> inspired UMass Simulator.</p>
        <p>Thank you to our contributors so far! <a href="https://x.com/shreyanshmisra6" target="_blank" rel="noopener">Shrey</a>, <a href="https://sammcgrail.com/" target="_blank" rel="noopener">Sam McGrail</a>, and <a href="https://github.com/sai-educ" target="_blank" rel="noopener">Sai Gattupalli</a>.</p>
      </section>
      <section>
        <h3>License</h3>
        <p>UMass Simulator<br>Copyright © 2026 Shreyansh Misra</p>
        <p>GNU Affero General Public License, version 3</p>
      </section>
      <section>
        <h3>Disclaimer</h3>
        <p>UMass Simulator is an independent project and is neither affiliated with nor endorsed by the University of Massachusetts Amherst.</p>
      </section>
    </div>`;
  parent.append(dialog);
  button.onclick = () => dialog.showModal();
  dialog.querySelector('button')!.onclick = () => dialog.close();
  dialog.addEventListener('keydown', event => event.stopPropagation());
  if (parent instanceof HTMLDialogElement) parent.addEventListener('close', () => dialog.close());
}
