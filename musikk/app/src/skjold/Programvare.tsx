import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button, T } from '../components/ui';
import { success, warn } from '../haptics';
import { colors, fonts } from '../theme';
import { enhet } from './enheter';
import { oppdateringTekst, tolkOppdatering, type Oppdatering } from './logikk';
import { skjoldStil } from './ui';

// Programvaren på enheten: versjonen, «Se etter oppdatering» og «Oppdater nå» (GET/POST /api/update), som
// DeviceUpdateView i Skjold-appen. Under oppdateringen starter tjenesten på nytt: vi tåler 3 minutter uten svar.

export function Programvare({ vert }: { vert: string }) {
  const [info, setInfo] = useState<Oppdatering | null>(null);
  const [laster, setLaster] = useState(false);
  const [feil, setFeil] = useState('');
  const [folger, setFolger] = useState(false);
  const levende = useRef(true);
  useEffect(() => () => { levende.current = false; }, []);

  const hent = async (sjekk: boolean) => tolkOppdatering(await enhet.hent(vert, sjekk ? '/api/update' : '/api/update?check=0', 15_000));

  const last = async (sjekk: boolean) => {
    setLaster(true);
    setFeil('');
    try {
      const i = await hent(sjekk);
      if (!levende.current) return;
      setInfo(i);
      if (i.kjorer) void folg();
    } catch (e) {
      if (levende.current) setFeil((e as Error).message);
    } finally {
      if (levende.current) setLaster(false);
    }
  };
  useEffect(() => { void last(false); }, [vert]);

  const folg = async () => {
    setFolger(true);
    let sistSvar = Date.now();
    while (levende.current) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const i = await hent(false);
        sistSvar = Date.now();
        setInfo(i);
        if (!i.kjorer) {
          if (i.resultat.startsWith('ok')) success(); else warn();
          setFeil(i.resultat.startsWith('ok') ? '' : `Oppdateringen feilet${i.resultat ? `: ${i.resultat}` : '.'}`);
          void last(true);
          break;
        }
      } catch {
        if (Date.now() - sistSvar > 180_000) { setFeil('Enheten har ikke svart på 3 minutter. Sjekk at den har strøm.'); break; }
      }
    }
    if (levende.current) setFolger(false);
  };

  const start = async () => {
    setFeil('');
    try {
      await enhet.send(vert, '/api/update', {}, 15_000);
      void folg();
    } catch (e) {
      warn();
      setFeil((e as Error).message);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <T size={14} style={{ fontFamily: fonts.mono }}>{info ? oppdateringTekst(info) : laster ? 'Henter versjonen …' : '–'}</T>
      {folger && info?.logg.length ? (
        <T size={11} color={colors.textFaint} style={{ fontFamily: fonts.mono }}>{info.logg.slice(-4).join('\n')}</T>
      ) : null}
      {feil ? <T size={13} style={skjoldStil.feil}>{feil}</T> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title={laster ? 'Sjekker …' : 'Se etter oppdatering'} variant="secondary" onPress={() => void last(true)} disabled={laster || folger} style={{ flex: 1 }} />
        {info?.tilgjengelig && info.kan ? (
          <Button title={folger ? 'Oppdaterer …' : 'Oppdater nå'} onPress={() => void start()} loading={folger} disabled={folger} style={{ flex: 1 }} />
        ) : null}
      </View>
    </View>
  );
}
