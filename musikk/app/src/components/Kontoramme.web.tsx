/// <reference types="expo/types/global" />
import { useEffect, useRef, useState } from 'react';
import { Tema } from '../tema';
import { colors } from '../theme';
import { Image } from 'react-native';
import type { RammeProps } from './Kontoramme';
import './kontoramme.css';

// Hele nettversjonen deler oppsett med Mac og Windows.
export const skrivebord = true;
const bolge = Array.from({ length: 88 }, (_, i) =>
  7 + Math.abs(48 * Math.sin(i * .144 + .8) + 22 * Math.cos(i * .34)) * (.9 + .44 * Math.sin(i * 1.57)));

export function Kontoramme({ children, demo, opptatt, server, login, meny, lokal, aktiv }: RammeProps) {
  const [apen, settApen] = useState(false);
  const knapp = useRef<HTMLButtonElement>(null);
  const gruppe = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!apen) return;
    const utenfor = (e: Event) => {
      if (!gruppe.current?.contains(e.target as Node)) settApen(false);
    };
    const tast = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { settApen(false); knapp.current?.focus(); }
    };
    document.addEventListener('pointerdown', utenfor);
    document.addEventListener('focusin', utenfor);
    document.addEventListener('keydown', tast);
    return () => {
      document.removeEventListener('pointerdown', utenfor);
      document.removeEventListener('focusin', utenfor);
      document.removeEventListener('keydown', tast);
    };
  }, [apen]);
  return (
    <div className="fjordpuls">
      <div className="fp-land" aria-hidden="true">
        <Image source={require('../../assets/kontofjord.jpg')} resizeMode="cover" />
      </div>
      <header className="fp-topp">
        <div className="fp-merke">
          <Image source={require('../../assets/kontoikon.png')} style={{ width: 37, height: 37, borderRadius: 10 }} />
          Skjold Musikk
        </div>
        <nav className="fp-nav" aria-label="Innlogging">
          {server && <button disabled={opptatt} aria-current={aktiv === 'server'} onClick={server}>Server</button>}
          {login && <button disabled={opptatt} aria-current={aktiv === 'login'} onClick={login}>Logg inn</button>}
          {(meny || demo || lokal) && (
            <div className="fp-meny" ref={gruppe}>
              <button ref={knapp} disabled={opptatt} aria-expanded={apen} aria-current={aktiv === 'meny'}
                onClick={() => settApen(!apen)}>Flere valg　☰</button>
              {apen && <div className="fp-liste">
                {meny && <button disabled={opptatt} onClick={() => { settApen(false); meny(); }}>Velg innlogging</button>}
                {demo && <button disabled={opptatt} onClick={() => { settApen(false); demo(); }}>Prøv demo</button>}
                {lokal && <button disabled={opptatt} onClick={() => { settApen(false); lokal(); }}>Lokale enheter</button>}
              </div>}
            </div>
          )}
        </nav>
      </header>
      <aside className="fp-motiv" aria-hidden="true">
        <div className="fp-bolge">{bolge.map((h,i) => <i key={i} style={{ height: h + '%' }} />)}</div>
        <strong>Din musikk.<br />Ditt sted.</strong>
        <p>Album, spillelister og podkaster fra din egen server.</p>
      </aside>
      <div className="fp-panel"><Tema.Provider value={colors}>{children}</Tema.Provider></div>
    </div>
  );
}
