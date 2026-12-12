import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { File } from 'expo-file-system';
import { api } from '../src/api';
import { FilRad, Kort } from '../src/komponenter';
import { lastOpp, mappe as hentMappe, status, åpne } from '../src/kontor';
import { HvorLagresValg, useHvorLagres } from '../src/hvorLagres';
import { useHent } from '../src/hooks';
import { navnForInnkommende, STANDARD_MAPPE, visSti } from '../src/logikk/innkommende';
import { settVentende } from '../src/ventende';
import { Feil, FilIkon, harGlass, Ikon, Knapp, Laster, T } from '../src/ui';
import { colors } from '../src/theme';
import { VARIANT } from '../src/variant';
import { endelserTekst, hvaTekst } from '../src/logikk/variant';

/** Navn og MIME-type fra filen selv (Android gir ofte content://…/42 uten navn i adressen). */
function lesFil(uri: string): { navn?: string; mime?: string } {
  try {
    const f = new File(uri);
    return { navn: f.name || undefined, mime: f.type || undefined };
  } catch {
    return {};
  }
}

/**
 * En fil fra en annen app («Åpne i Skjold Dokument» osv. i Filer, e-post eller delingsarket) eller fra «Åpne en fil fra
 * telefonen». Den lastes opp til mappa «Skjold Kontor» i Drive (eller en mappe du velger) og åpnes. Eller, med «Bare på
 * denne enheten»: den lastes opp midlertidig, og når du lukker, lagrer du den tilbake på enheten (Filer, iCloud, en
 * mappe), og den slettes på serveren. Motoren trenger serveren for å redigere, så uten nett går det ikke.
 */
export default function Mottatt() {
  const p = useLocalSearchParams<{ fil?: string; navn?: string; mime?: string }>();
  const inn = useSafeAreaInsets();
  const uri = p.fil ?? '';
  const [info] = useState(() => (uri ? lesFil(uri) : {}));
  const navn = uri ? navnForInnkommende(uri, p.mime || info.mime, p.navn || info.navn, VARIANT.slag) : null;
  const [mappe, setMappe] = useState(STANDARD_MAPPE);
  const [velger, setVelger] = useState<string | null>(null);
  const [feil, setFeil] = useState('');
  const [opptatt, setOpptatt] = useState(false);
  const k = useHent(async () => (api.loggedIn ? status() : null));
  const [hvor, setHvor] = useHvorLagres();
  const midlertidig = Boolean(k.data?.lagring) && hvor === 'enhet';
  const liste = useHent(async () => (velger ? (await hentMappe(velger)).filter((e) => e.type === 'folder') : []), [velger]);

  useEffect(() => {
    // Logget ut: husk filen til du har logget inn.
    if (!api.loggedIn && uri) settVentende({ uri, navn: p.navn });
  }, [uri]);

  const lukk = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const kjør = async () => {
    if (!navn) return;
    setFeil('');
    setOpptatt(true);
    try {
      const e = await lastOpp(uri, navn, mappe, { midlertidig });
      lukk();
      await åpne(e, { midlertidig });
    } catch (x) {
      setFeil((x as Error).message);
    } finally {
      setOpptatt(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: harGlass ? 'transparent' : colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 26, gap: 16, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
        <T size={26} weight="bold" style={{ letterSpacing: -0.6 }}>Åpne i {VARIANT.navn}</T>
        {!uri || !navn ? (
          <T size={14.5} color={colors.dim}>{VARIANT.navn} åpner {hvaTekst(VARIANT)} ({endelserTekst(VARIANT)}). Denne filen kjenner appen ikke igjen.</T>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }}>
              <FilIkon navn={navn} size={46} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={16} weight="semibold" numberOfLines={2}>{navn}</T>
                <T size={12.5} color={colors.dim}>{midlertidig ? 'Redigeres og lagres tilbake på enheten' : 'Lastes opp til Drive og åpnes'}</T>
              </View>
            </View>
            {!api.loggedIn ? (
              <>
                <T size={14.5} color={colors.dim}>Logg inn på Skjold Drive først. Filen venter så lenge.</T>
                <Knapp variant="kapsel" tittel="Logg inn" onPress={() => router.replace('/velkommen')} />
              </>
            ) : (
              <>
                {k.data?.lagring ? <HvorLagresValg verdi={hvor} onEndre={setHvor} /> : null}
                {midlertidig ? null : <>
                <View style={{ gap: 6 }}>
                  <T size={11.5} mono color={colors.dim} style={{ letterSpacing: 1.2 }}>MAPPE I DRIVE</T>
                  <Pressable onPress={() => setVelger(velger === null ? '/' : null)} accessibilityRole="button" accessibilityLabel="Velg mappe"
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: velger !== null ? colors.accent : colors.line }}>
                    <Ikon navn="mappe" size={19} color={colors.accent} />
                    <T size={14.5} style={{ flex: 1 }} numberOfLines={1}>{visSti(mappe)}</T>
                    <T size={13} weight="semibold" color={colors.accent}>{velger !== null ? 'Ferdig' : 'Endre'}</T>
                  </Pressable>
                </View>
                {velger !== null ? (
                  <Kort>
                    <FilRad navn={velger === '/' ? 'Min Drive' : velger.slice(velger.lastIndexOf('/') + 1)} under="Legg den her" høyre={mappe === velger ? '✓' : undefined}
                      onPress={() => { setMappe(velger); setVelger(null); }} />
                    {velger !== '/' ? <FilRad navn="Opp en mappe" mappe onPress={() => setVelger(velger.slice(0, velger.lastIndexOf('/')) || '/')} /> : null}
                    {liste.laster && !liste.data ? <View style={{ height: 80 }}><Laster /></View> : null}
                    {(liste.data ?? []).map((e, i, a) => <FilRad key={e.id} navn={e.name} mappe sist={i === a.length - 1} onPress={() => setVelger(e.path)} />)}
                  </Kort>
                ) : null}
                </>}
                <T size={12.5} color={colors.dim} style={{ lineHeight: 18 }}>
                  Redigeringen skjer i Skjold Kontor på serveren din, så du trenger nett. Uten nett kan du ikke redigere filen.
                </T>
                <Feil tekst={feil} />
              </>
            )}
          </>
        )}
      </ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, padding: 18, paddingBottom: inn.bottom + 14, ...(harGlass ? null : { borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card }) }}>
        <Knapp variant="flate" tittel="Avbryt" onPress={lukk} style={{ height: 44 }} />
        {api.loggedIn && navn ? <Knapp tittel={midlertidig ? 'Åpne' : 'Last opp og åpne'} laster={opptatt} onPress={() => void kjør()} style={{ height: 44 }} /> : null}
      </View>
    </View>
  );
}
