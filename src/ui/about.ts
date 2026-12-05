import './about.css';

export function mountAbout(parent: HTMLDialogElement, id: string) {
  const button = parent.querySelector<HTMLButtonElement>('[data-about]')!;
  const dialog = document.createElement('dialog');
  dialog.className = 'about-dialog';
  dialog.setAttribute('aria-labelledby', id);
  dialog.innerHTML = `
    <header><h2 id="${id}">About UMass Simulator</h2><button type="button" autofocus>Close ×</button></header>
    <div class="about-copy">
      <p>Thank you for playing! To the UMass community, I hope this brings good memories of being on campus. To future Minutemen, you’re going to have an unforgettable time.</p>
      <section>
        <h3>Send Feedback, Feature Requests, or Report Bugs</h3>
        <p>Reach out on <a href="https://x.com/shreyanshmisra6" target="_blank" rel="noopener">Twitter</a> or <a href="https://github.com/ShreyanshMisra" target="_blank" rel="noopener">GitHub</a>.</p>
        <p>This is an open-source project, so contributions are highly encouraged.</p>
      </section>
      <section>
        <h3>Acknowledgements</h3>
        <p>Thanks to <a href="https://x.com/thijs" target="_blank" rel="noopener">@thijs</a> for popularizing browser-based recreations of real places, and to <a href="https://x.com/matthewyuart" target="_blank" rel="noopener">@matthewyuart</a>, whose <a href="https://stanfordsimulator.com/" target="_blank" rel="noopener">Stanford Simulator</a> inspired UMass Simulator.</p>
        <p>Thanks also to the creators of
          <a href="https://x.com/AydenSoderblom/status/2127856396805021737" target="_blank" rel="noopener">MIT Simulator</a>,
          <a href="https://x.com/rikh1l/status/2127312116453687791" target="_blank" rel="noopener">Berkeley Simulator</a>,
          <a href="https://x.com/sefika_ozturk_/status/2127309992768508332" target="_blank" rel="noopener">Vanderbilt Simulator</a>,
          <a href="https://x.com/caden_mcmann/status/2127500234121183513" target="_blank" rel="noopener">UW Madison Simulator</a>,
          <a href="https://x.com/dev1niscoool/status/2127886660948144376" target="_blank" rel="noopener">Harvard Simulator</a>,
          and <a href="https://gta7.sebland.com/" target="_blank" rel="noopener">Grand Theft Allston</a>.</p>
      </section>
    </div>`;
  parent.append(dialog);
  button.onclick = () => dialog.showModal();
  dialog.querySelector('button')!.onclick = () => dialog.close();
  dialog.addEventListener('keydown', event => event.stopPropagation());
  parent.addEventListener('close', () => dialog.close());
}
