import { useFarger } from '../tema';
import { useEffect, useRef, useState } from 'react';
import { Versjonskort } from './Versjonskort';
import { StyleSheet, View } from 'react-native';
import { Button, T } from '../components/ui';
import { success, warn } from '../haptics';
import { fonts } from '../theme';
import { enhet } from './enheter';
import { tolkOppdatering, type Oppdatering } from './logikk';
import { useSkjoldStil } from './ui';

// Programvaren på enheten: versjonen, «Se etter oppdatering» og «Oppdater nå» (GET/POST /api/update), som
// DeviceUpdateView i Skjold-appen. Under oppdateringen starter tjenesten på nytt: vi tåler 3 minutter uten svar.

export function Programvare({ vert, navn, modell, vedAktiv }: {
  vert: string; navn?: string; modell?: string; vedAktiv?: (aktiv: boolean) => void;
}) {
  const skjoldStil = useSkjoldStil();
  const colors = useFarger();
  const [info, setInfo] = useState<Oppdatering | null>(null);
  const [laster, setLaster] = useState(false);
  const [feil, setFeil] = useState('');
  const [folger, setFolger] = useState(false);
  const [starter, settStarter] = useState(false);
  const levende = useRef(true);
  useEffect(() => { levende.current = true; return () => { levende.current = false; }; }, []);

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
  useEffect(() => { void last(true); }, [vert]);

  const folg = async () => {
    setFolger(true);
    let sistSvar = Date.now();
    while (levende.current) {
      await new Promise((r) => setTimeout(r, 2000));
      if (!levende.current) break;
      try {
        const i = await hent(false);
        if (!levende.current) break;
        sistSvar = Date.now();
        setInfo(i);
        if (!i.kjorer) {
          if (i.resultat.startsWith('ok')) success(); else warn();
          setFeil(i.resultat.startsWith('ok') ? '' : `Oppdateringen feilet${i.resultat ? `: ${i.resultat}` : '.'}`);
          if (i.resultat.startsWith('ok')) void last(true);
          break;
        }
      } catch {
        if (Date.now() - sistSvar > 180_000) { setFeil('Enheten har ikke svart på 3 minutter. Sjekk at den har strøm.'); break; }
      }
    }
    if (levende.current) setFolger(false);
  };

  const start = async () => {
    if (starter || folger || laster) return;
    settStarter(true);
    setFeil('');
    try {
      await enhet.send(vert, '/api/update', {}, 15_000);
      void folg();
    } catch (e) {
      warn();
      setFeil((e as Error).message);
    } finally { settStarter(false); }
  };

  const aktiv = folger || starter;
  const klar = !!info?.tilgjengelig && info.kan && !info.feil;
  useEffect(() => { vedAktiv?.(aktiv); }, [aktiv, vedAktiv]);
  useEffect(() => () => vedAktiv?.(false), [vedAktiv]);
  const status = aktiv ? 'Oppdaterer …' : laster ? 'Sjekker …' : feil || info?.feil ? 'Kunne ikke sjekke status' :
    info?.tilgjengelig ? 'Oppdatering tilgjengelig' : info?.nyeste && info.na ? 'Du har nyeste versjon' : 'Installert versjon';
  const versjon = (info?.tilgjengelig && info.nyeste) || info?.na || '–';
  return (
    <View style={{ gap: 16 }}>
      <T accessibilityRole="header" weight="bold" size={25} style={{ letterSpacing: -0.75 }}>Programvare</T>
      <Versjonskort versjon={versjon} modell={modell || 'Skjold'} status={status} />
      <View style={{ gap: 8 }}>
        <T weight="semibold" size={17}>{navn || modell || 'Skjold'}</T>
        <T size={13} color={colors.textDim} style={{ fontFamily: fonts.mono }}>
          {['Installert ' + (info?.na || '–'), info?.kanal].filter(Boolean).join('  ·  ')}
        </T>
        {info?.tilgjengelig && info.nyeste && <T size={14} color={colors.textDim}>Ny versjon · {info.nyeste}</T>}
      </View>
      <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 14, gap: 10 }}>
        <T color={colors.textDim} size={14} style={{ lineHeight: 21 }}>
          {aktiv ? 'La strømmen stå på. Enheten kan forsvinne fra nettet mens den starter på nytt.'
            : klar ? 'Avspillingen kan stoppe under oppdateringen. La enheten stå tilkoblet strøm og nett.'
            : info?.tilgjengelig ? 'Denne enheten kan ikke installere oppdateringen fra appen.'
            : 'Enheten sjekker selv om det finnes en ny versjon. Du kan også gjøre dette senere.'}
        </T>
        {folger && info?.logg.length ? <T size={11} color={colors.textFaint} style={{ fontFamily: fonts.mono }}>{info.logg.slice(-4).join('\n')}</T> : null}
        {feil || info?.feil ? <T accessibilityRole="alert" size={14} style={skjoldStil.feil}>{feil || info?.feil}</T> : null}
      </View>
      {klar && !aktiv && !feil && <Button title="Oppdater nå" onPress={() => void start()} disabled={laster} />}
      <Button title={aktiv ? 'Oppdaterer …' : laster ? 'Sjekker …' : 'Se etter oppdatering'} variant="secondary"
        onPress={() => void last(true)} loading={aktiv || laster} disabled={laster || aktiv} />
    </View>
  );
}
