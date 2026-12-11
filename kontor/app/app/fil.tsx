import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../src/api';
import { useApi } from '../src/hooks';
import { åpne } from '../src/kontor';
import { lesFilLenke, sammeServer, visServer } from '../src/logikk/dyplenke';
import { endelserTekst } from '../src/logikk/variant';
import { settVentendeÅpning } from '../src/ventende';
import { Feil, FilIkon, Knapp, Laster, T } from '../src/ui';
import { colors } from '../src/theme';
import { erMinFil, VARIANT } from '../src/variant';

/**
 * En fil fra Skjold Drive-appen: `skjolddokument://fil?id=…&server=…&navn=…` (og skjoldregneark://, osv.). Drive åpner
 * Office-filer her når appen er installert (drive/app/src/core/kontorApper.ts).
 *
 * Logget inn på samme server: rett til redigeringen. Logget ut: filen venter mens du logger inn på serveren i
 * lenken. Logget inn på en annen server: du velger om du vil logge inn på den andre, eller prøve likevel.
 */
export default function Fil() {
  useApi(); // tegn på nytt når du logger inn eller ut
  const p = useLocalSearchParams();
  const inn = useSafeAreaInsets();
  const lenke = lesFilLenke(p);
  const [feil, setFeil] = useState('');
  const [prøvLikevel, setPrøvLikevel] = useState(false);
  const startet = useRef(false);

  const riktigType = !lenke?.navn || erMinFil(lenke.navn);
  const innlogget = api.loggedIn;
  const sammeDrive = Boolean(lenke && innlogget && sammeServer(lenke.server, api.serverUrl));
  const klar = Boolean(lenke && riktigType && innlogget && (sammeDrive || prøvLikevel));

  useEffect(() => {
    if (!klar || !lenke || startet.current) return;
    startet.current = true;
    åpne({ id: lenke.id, name: lenke.navn || undefined }, { erstatt: true }).catch((x: Error) => {
      startet.current = false;
      setFeil(x.message || 'Kunne ikke åpne filen.');
    });
  }, [klar]);

  const tilbake = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const loggInn = async () => {
    if (!lenke) return;
    settVentendeÅpning(lenke);
    if (api.loggedIn) await api.logout();
    router.replace({ pathname: '/login', params: lenke.server ? { server: lenke.server } : {} });
  };

  let innhold: React.ReactNode;
  let knapper: React.ReactNode = <Knapp variant="flate" tittel="Tilbake" onPress={tilbake} style={{ height: 44 }} />;
  if (!lenke) {
    innhold = <T size={14.5} color={colors.dim}>Lenken mangler filen. Åpne filen på nytt fra Skjold Drive.</T>;
  } else if (!riktigType) {
    innhold = <T size={14.5} color={colors.dim}>{VARIANT.navn} åpner {endelserTekst(VARIANT)}. Åpne filen fra Skjold Drive på nytt, så finner den riktig app.</T>;
  } else if (!innlogget) {
    innhold = (
      <T size={14.5} color={colors.dim}>
        Logg inn på Skjold Drive{lenke.server ? ` (${visServer(lenke.server)})` : ''} med samme konto som i Drive-appen. Filen åpnes når du er inne.
      </T>
    );
    knapper = (
      <>
        {knapper}
        <Knapp tittel="Logg inn" onPress={() => void loggInn()} style={{ height: 44 }} />
      </>
    );
  } else if (!sammeDrive && !prøvLikevel) {
    innhold = (
      <T size={14.5} color={colors.dim}>
        Filen ligger på {visServer(lenke.server)}, men {VARIANT.navn} er logget inn på {visServer(api.serverUrl)}. Logg inn på serveren til filen, eller prøv likevel hvis det er samme Drive med en annen adresse.
      </T>
    );
    knapper = (
      <>
        <Knapp variant="flate" tittel="Prøv likevel" onPress={() => setPrøvLikevel(true)} style={{ height: 44 }} />
        <Knapp tittel="Logg inn" onPress={() => void loggInn()} style={{ height: 44 }} />
      </>
    );
  } else if (feil) {
    innhold = <Feil tekst={feil} />;
  } else {
    return <View style={{ flex: 1, backgroundColor: colors.bg }}><Laster tekst={`Åpner ${lenke.navn || 'filen'} …`} /></View>;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: inn.top }}>
      <View style={{ flex: 1, padding: 20, paddingTop: 26, gap: 16, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
        <T size={26} weight="bold" style={{ letterSpacing: -0.6 }}>Åpne i {VARIANT.navn}</T>
        {lenke?.navn ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }}>
            <FilIkon navn={lenke.navn} size={46} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={16} weight="semibold" numberOfLines={2}>{lenke.navn}</T>
              <T size={12.5} color={colors.dim}>Fra Skjold Drive</T>
            </View>
          </View>
        ) : null}
        {innhold}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, padding: 18, paddingBottom: inn.bottom + 14, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card }}>
        {knapper}
      </View>
    </View>
  );
}
