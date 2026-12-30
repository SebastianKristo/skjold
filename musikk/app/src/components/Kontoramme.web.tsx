/// <reference types="expo/types/global" />
import { Tema } from '../tema';
import { colors } from '../theme';
import { Image } from 'react-native';
import type { RammeProps } from './Kontoramme';
import { erMusikkVindu } from '../musikkVindu';
import './kontoramme.css';

// Begge skrivebordsappene setter samme merke før nettsiden starter.
export const skrivebord = typeof window !== 'undefined' && erMusikkVindu(window);

export function Kontoramme({ children, demo, opptatt }: RammeProps) {
  if (!skrivebord) return <>{children}</>;
  return (
    <div className="musikk-konto">
      <div className="kunst" aria-hidden="true">
        <div className="album">
          <div className="vinyl" />
          <div className="omslag">
            <Image source={require('../../assets/kontofjord.jpg')} style={{ width: '100%', height: '100%' }} />
          </div>
        </div>
      </div>
      <header>
        <Image source={require('../../assets/kontoikon.png')} style={{ width: 44, height: 44, borderRadius: 12 }} />
        Skjold Musikk
        {demo && <button disabled={opptatt} onClick={demo}>Prøv demo</button>}
      </header>
      <div className="konto-felt"><Tema.Provider value={colors}>{children}</Tema.Provider></div>
    </div>
  );
}
