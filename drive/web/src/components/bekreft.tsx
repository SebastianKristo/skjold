import { render } from 'preact';
import { Icon } from './icons';

/** Nettleserens dialoglag gir tastaturfokus og blokkerer innholdet bak. */
export function bekreft(tekst: string, handling: string, fare = true): Promise<boolean> {
  if (document.querySelector('dialog.drive-valg[open]')) return Promise.resolve(false);
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'drive-valg';
    dialog.setAttribute('aria-labelledby', 'valg-tittel');
    dialog.setAttribute('aria-describedby', 'valg-tekst');
    document.body.append(dialog);
    const stopp = () => dialog.close();
    dialog.addEventListener('close', () => {
      window.removeEventListener('popstate', stopp);
      window.removeEventListener('pagehide', stopp);
      render(null, dialog);
      dialog.remove();
      resolve(dialog.returnValue === 'ja');
    }, { once: true });
    window.addEventListener('popstate', stopp);
    window.addEventListener('pagehide', stopp);
    dialog.onkeydown = e => e.stopPropagation();
    dialog.onclick = e => { if (e.target === dialog) stopp(); };
    render(<div class="valg-innhold">
      <header><span class="valg-symbol"><Icon name={handling.startsWith('Slett') ? 'trash' : 'info'} size={22} /></span>
        <h2 id="valg-tittel">{handling}?</h2>
        <button class="ikonknapp" aria-label="Lukk" onClick={stopp}><Icon name="close" /></button>
      </header>
      <p id="valg-tekst">{tekst}</p>
      <footer><button class="knapp" autofocus onClick={stopp}>Avbryt</button>
        <button class={fare ? 'knapp fare' : 'knapp hoved'} onClick={() => dialog.close('ja')}>{handling}</button>
      </footer>
    </div>, dialog);
    dialog.showModal();
  });
}
