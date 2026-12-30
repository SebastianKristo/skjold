import { reduserBevegelse } from '../bevegelse';
import { colors, themed } from '../theme';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Image, Linking, Modal, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { Pressable } from './Trykk';
import Svg, { Path } from 'react-native-svg';
import { SKJOLD_APP_LENKER, skjoldAppAdresser } from '../skjoldApper';

/**
 * Appvelgeren («Skjold-tjenestene»): rutenettknappen øverst til høyre og panelet med tjenestene.
 *
 * Listen kommer fra serveren (GET /api/apps): {cloud_url, apps: [{id, name, color, url|null, her?}]}. Lenkene går
 * rett til hver tjeneste (adressene i Skjold Cloud). En flis uten adresse er nedtonet, og tjenesten man står i er
 * markert. Web åpner lenken i samme fane. Appene åpner den installerte Skjold-appen (skjemaene i src/skjoldApper.ts,
 * laget av scripts/appvelger/lag-appvelger.mjs), og nettsiden når appen ikke er installert. En flis uten adresse
 * kan likevel trykkes når appen er installert.
 *
 * Øverst står «Favoritter» i et eget, varmt panel. Blyanten slår på redigering: trykk for å fjerne eller legge til, og
 * flytt med pilene. Uten eget valg er favorittene de seks første tjenestene som kan åpnes. Valget lagres på enheten
 * (Keychain/Keystore, localStorage på web) under samme nøkkel som i web-velgeren (scripts/appvelger/).
 *
 * Samme komponent ligger i Skjold Bilder, Skjold Drive og Skjold Musikk. Hold dem like.
 */

export interface AppvelgerApp {
  id: string;
  name: string;
  description?: string;
  color?: string;
  url: string | null;
  her?: boolean;
}
export interface AppvelgerSvar {
  cloud_url: string | null;
  apps: AppvelgerApp[];
}

const LOGO: Record<string, ImageSourcePropType> = {
  musikk: require('../../assets/apper/musikk.png'),
  media: require('../../assets/apper/media.png'),
  bilder: require('../../assets/apper/bilder.png'),
  drive: require('../../assets/apper/drive.png'),
  kontor: require('../../assets/apper/kontor.png'),
  skriv: require('../../assets/apper/skriv.png'),
  notat: require('../../assets/apper/notat.png'),
  glimt: require('../../assets/apper/glimt.png'),
  torden: require('../../assets/apper/torden.png'),
  stack: require('../../assets/apper/stack.png'),
  backup: require('../../assets/apper/backup.png'),
  lab: require('../../assets/apper/lab.png'),
  kalender: require('../../assets/apper/kalender.png'),
  huske: require('../../assets/apper/huske.png'),
  cloud: require('../../assets/apper/cloud.png'),
  konto: require('../../assets/apper/konto.png'),
};

// Logoene i assets/apper/ kopieres fra scripts/appvelger/logo/ av lag-appvelger.mjs. Ikke endre dem her.

/** Standardlisten, brukt før svaret kommer og når serveren ikke svarer. */
const STANDARD: AppvelgerApp[] = [
  ['musikk', 'Musikk'], ['media', 'Media'], ['bilder', 'Bilder'], ['drive', 'Drive'], ['kontor', 'Kontor'], ['skriv', 'Skriv'],
  ['notat', 'Notat'], ['glimt', 'Glimt'], ['torden', 'Torden'], ['stack', 'Stack'], ['backup', 'Backup'], ['lab', 'Lab'], ['kalender', 'Kalender'],
  ['huske', 'Huske'], ['cloud', 'Cloud'], ['konto', 'Konto'],
].map(([id, name]) => ({ id: id!, name: name!, url: null }));

const palette = themed(() => ({
  kort: colors.card, kort2: colors.card2, kort3: colors.card3, linje: colors.line,
  tekst: colors.text, dempet: colors.dim, her: colors.accentSoft,
  fav: colors.accentSoft, favLinje: colors.accentLine, favTittel: colors.accentText,
  favHover: colors.card2, gull: colors.accent, rod: colors.danger,
}));

// ---------- favorittene ----------

/** Samme nøkkel som web-velgeren (localStorage). SecureStore tåler ikke «ø» i nøkler, derfor ASCII her. */
const FAVORITT_NOKKEL = 'skjold-appvelger-favoritter';
const ANTALL_STANDARD = 6;

async function lesFavoritter(): Promise<string[] | null> {
  try {
    const r = Platform.OS === 'web' ? globalThis.localStorage?.getItem(FAVORITT_NOKKEL) ?? null : await SecureStore.getItemAsync(FAVORITT_NOKKEL);
    const v: unknown = JSON.parse(r || 'null');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

async function lagreFavoritter(liste: string[] | null) {
  try {
    const v = liste ? JSON.stringify(liste) : null;
    if (Platform.OS === 'web') {
      if (v) globalThis.localStorage?.setItem(FAVORITT_NOKKEL, v);
      else globalThis.localStorage?.removeItem(FAVORITT_NOKKEL);
    } else if (v) await SecureStore.setItemAsync(FAVORITT_NOKKEL, v);
    else await SecureStore.deleteItemAsync(FAVORITT_NOKKEL);
  } catch { /* valget gjelder til appen lukkes */ }
}

/** Favorittene i valgt rekkefølge (standard: de seks første som kan åpnes), og resten i vanlig rekkefølge. */
export function delFavoritter(apps: AppvelgerApp[], valgte: string[] | null, kanÅpnes: (a: AppvelgerApp) => boolean = (a) => Boolean(a.url || a.her)) {
  const kan = apps.filter(kanÅpnes);
  const ider = valgte ?? [...kan, ...apps.filter((a) => !kan.includes(a))].slice(0, ANTALL_STANDARD).map((a) => a.id);
  const favoritter = ider.map((id) => apps.find((a) => a.id === id)).filter((a): a is AppvelgerApp => Boolean(a));
  return { favoritter, resten: apps.filter((a) => !favoritter.includes(a)) };
}

/** Favorittene på enheten: null til de er lest, og null når brukeren ikke har valgt selv. */
function useFavoritter() {
  const [valgte, setValgte] = useState<string[] | null>(null);
  useEffect(() => {
    let ferdig = false;
    void lesFavoritter().then((v) => { if (!ferdig) setValgte(v); });
    return () => { ferdig = true; };
  }, []);
  const endre = useCallback((liste: string[] | null, melding: string) => {
    setValgte(liste);
    void lagreFavoritter(liste);
    AccessibilityInfo.announceForAccessibility?.(melding);
  }, []);
  return { valgte, endre };
}

export interface Skrifter {
  regular?: string;
  medium?: string;
  semibold?: string;
}

/** Første adresse som åpner Skjold-appen for tjenesten (Linking.canOpenURL), eller null (ikke installert, eller web). */
async function installertAdresse(id: string): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  for (const url of skjoldAppAdresser(id)) {
    try {
      if (await Linking.canOpenURL(url)) return url;
    } catch { /* prøv neste */ }
  }
  return null;
}

/** Åpner en tjeneste: samme fane på web. I appene: Skjold-appen hvis den er installert, ellers nettsiden. */
export async function åpneApp(a: AppvelgerApp) {
  if (a.her) return;
  if (Platform.OS === 'web') {
    if (a.url && typeof window !== 'undefined') window.location.assign(a.url);
    return;
  }
  const app = await installertAdresse(a.id);
  if (app) {
    try {
      await Linking.openURL(app);
      return;
    } catch { /* nettsiden under */ }
  }
  if (a.url) await Linking.openURL(a.url).catch(() => undefined);
}

/** Hvilke av Skjold-appene som er installert på enheten (sjekkes når panelet vises). Tomt på web. */
export function useInstallerte() {
  const [ja, setJa] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let ferdig = false;
    void Promise.all(Object.keys(SKJOLD_APP_LENKER).map(async (id) => [id, Boolean(await installertAdresse(id))] as const))
      .then((l) => { if (!ferdig) setJa(Object.fromEntries(l)); });
    return () => { ferdig = true; };
  }, []);
  return ja;
}

/**
 * Henter listen når komponenten vises (i forkant, så den er klar før panelet åpnes) og på nytt hver gang `aktiv`
 * blir sann. Svaret byttes bare når listen faktisk er endret, så panelet ikke tegnes om (det ga et lite hakk).
 */
export function useApper(hent: () => Promise<AppvelgerSvar>, aktiv = true) {
  const [svar, setSvar] = useState<AppvelgerSvar | null>(null);
  const [feil, setFeil] = useState(false);
  const sist = useRef('');
  const last = useCallback(() => {
    hent().then((s) => {
      const n = JSON.stringify(s);
      if (n !== sist.current) { sist.current = n; setSvar(s); }
      setFeil(false);
    }, () => { if (!sist.current) setFeil(true); });
  }, [hent]);
  useEffect(() => { last(); }, [last]);
  useEffect(() => {
    if (aktiv) last();
  }, [aktiv, last]);
  return { svar, feil, last };
}

/** Panelet: «Skjold-tjenestene», favorittene, rutenettet med resten og en linje nederst når serveren ikke er koblet. */
export function AppRutenett({ svar, feil, onValgt, skrift = {}, ramme = true }: {
  svar: AppvelgerSvar | null; feil?: boolean; onValgt?: (a: AppvelgerApp) => void; skrift?: Skrifter; ramme?: boolean;
}) {
  const s = styles();
  const C = palette();
  const lab = svar?.apps?.find(a => a.id === 'lab')?.url;
  const apps = svar?.apps?.length ? svar.apps : STANDARD;
  const installert = useInstallerte();
  const { valgte, endre } = useFavoritter();
  const [redigerer, setRedigerer] = useState(false);
  const { favoritter, resten } = delFavoritter(apps, valgte, (a) => Boolean(a.url || a.her || installert[a.id]));
  const ider = favoritter.map((a) => a.id);
  const undertekst = svar?.cloud_url ? 'Åpnes gjennom Skjold Cloud' : svar ? 'Standardlisten' : feil ? 'Fikk ikke hentet listen' : 'Henter …';

  /** En vanlig flis (åpner tjenesten) eller en redigeringsflis (fjern/legg til). */
  const flis = (a: AppvelgerApp, iFav: boolean) => {
    const av = !a.url && !installert[a.id];
    if (redigerer) {
      return (
        <Pressable
          onPress={() => (iFav
            ? endre(ider.filter((x) => x !== a.id), `${a.name} er fjernet fra favorittene.`)
            : endre([...ider, a.id], `${a.name} er lagt til i favorittene.`))}
          accessibilityRole="button"
          accessibilityLabel={iFav ? `Fjern ${a.name} fra favorittene` : `Legg ${a.name} til i favorittene`}
          style={(st) => [s.flisInni, iFav ? s.redigerFav : s.redigerResten, (st.pressed || (st as { hovered?: boolean }).hovered) && (iFav ? s.favHover : s.flisHover), av && s.avRediger]}
        >
          <View>
            <Image source={LOGO[a.id] ?? LOGO.konto!} style={s.logo} />
            <View style={[s.merke, iFav ? s.merkeFjern : s.merkeLegg]}>
              <Text style={[s.merkeTekst, !iFav && { color: colors.onAccent }]}>{iFav ? '−' : '+'}</Text>
            </View>
          </View>
          <Text numberOfLines={1} style={[s.navn, { fontFamily: skrift.medium }]}>{a.name}</Text>
        </Pressable>
      );
    }
    return (
      <Pressable
        disabled={av}
        onPress={() => { onValgt?.(a); void åpneApp(a); }}
        accessibilityRole="link"
        accessibilityLabel={a.her ? `${a.name}, du er her` : a.name}
        accessibilityState={{ disabled: av, selected: Boolean(a.her) }}
        style={(st) => [s.flisInni, a.her && s.her, !av && !a.her && (st.pressed || (st as { hovered?: boolean }).hovered) && (iFav ? s.favHover : s.flisHover), av && s.av]}
      >
        <Image source={LOGO[a.id] ?? LOGO.konto!} style={s.logo} />
        <Text numberOfLines={1} style={[s.navn, { fontFamily: skrift.medium }]}>{a.name}</Text>
      </Pressable>
    );
  };
  const flytt = (a: AppvelgerApp, fra: number, til: number) => {
    const ny = ider.filter((x) => x !== a.id);
    ny.splice(til, 0, a.id);
    endre(ny, `${a.name} er flyttet ${til < fra ? 'fram' : 'bak'}, plass ${til + 1} av ${ider.length}.`);
  };
  const pil = (a: AppvelgerApp, i: number, venstre: boolean) => {
    const til = venstre ? i - 1 : i + 1;
    const av = til < 0 || til >= ider.length;
    return (
      <Pressable
        disabled={av}
        onPress={() => flytt(a, i, til)}
        accessibilityRole="button"
        accessibilityLabel={`Flytt ${a.name} ${venstre ? 'fram' : 'bak'}`}
        accessibilityState={{ disabled: av }}
        hitSlop={6}
        style={[s.pil, av && { opacity: 0.3 }]}
      >
        <Svg width={14} height={14} viewBox="0 0 24 24">
          <Path d={venstre ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} stroke={C.favTittel} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      </Pressable>
    );
  };

  return (
    <View style={ramme ? s.panel : undefined}>
      <View style={s.topp}>
        <Svg width={16} height={16} viewBox="0 0 16 16">
          {/* Skjold-familien som en liten vifte. */}
          {['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'].map((c, i) => {
            const v = (g: number) => ((g - 126) * Math.PI) / 180;
            const [a, b] = [v(i * 72), v((i + 1) * 72)];
            return <Path key={c} d={`M8 8L${8 + 8 * Math.cos(a)} ${8 + 8 * Math.sin(a)}A8 8 0 0 1 ${8 + 8 * Math.cos(b)} ${8 + 8 * Math.sin(b)}Z`} fill={c} />;
          })}
        </Svg>
        <View style={{ flex: 1 }}>
          <Text style={[s.tittel, { fontFamily: skrift.semibold }]}>Skjold-tjenestene</Text>
          <Text style={[s.under, { fontFamily: skrift.regular }]}>{undertekst}</Text>
        </View>
      </View>
      <View style={s.fav}>
        <View style={s.favTopp}>
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" style={[s.favTittel, { fontFamily: skrift.semibold }]}>Favoritter</Text>
            {redigerer ? <Text style={[s.favHjelp, { fontFamily: skrift.regular }]}>Trykk for å fjerne eller legge til. Flytt med pilene.</Text> : null}
          </View>
          {redigerer && valgte ? (
            <Pressable onPress={() => endre(null, 'Standardfavorittene er tilbake.')} accessibilityRole="button" accessibilityLabel="Tilbake til standardfavorittene" hitSlop={6} style={s.lite}>
              <Text style={[s.liteTekst, { fontFamily: skrift.medium }]}>Standard</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => {
              setRedigerer(!redigerer);
              AccessibilityInfo.announceForAccessibility?.(redigerer ? 'Favorittene er lagret.' : 'Redigerer favorittene.');
            }}
            accessibilityRole="button"
            accessibilityLabel={redigerer ? 'Ferdig med å redigere favorittene' : 'Rediger favorittene'}
            accessibilityState={{ selected: redigerer }}
            style={[s.rund, redigerer && s.rundPå]}
          >
            <Svg width={16} height={16} viewBox="0 0 24 24">
              {redigerer
                ? <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={colors.onAccent} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                : <Path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4" stroke={C.favTittel} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
            </Svg>
          </Pressable>
        </View>
        {favoritter.length ? (
          <View style={s.favNett}>
            {favoritter.map((a, i) => (
              <View key={a.id} style={s.celle}>
                {flis(a, true)}
                {redigerer ? <View style={s.flyttRad}>{pil(a, i, true)}{pil(a, i, false)}</View> : null}
              </View>
            ))}
          </View>
        ) : (
          <Text style={[s.tom, { fontFamily: skrift.regular }]}>
            {redigerer ? 'Trykk på en tjeneste under for å legge den til.' : 'Ingen favoritter ennå. Trykk på blyanten for å velge.'}
          </Text>
        )}
      </View>
      {resten.length ? (
        <View style={s.resten}>
          <Text accessibilityRole="header" style={s.del}>{redigerer ? 'LEGG TIL' : 'FLERE TJENESTER'}</Text>
          <View style={s.rutenett}>
            {resten.map((a) => <View key={a.id} style={s.celle}>{flis(a, false)}</View>)}
          </View>
        </View>
      ) : null}
      {lab?.startsWith('https://') && (
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(new URL('/oppdater/drive', lab).href)}>
          <Text style={[s.fot, { fontFamily: skrift.regular }]}>Oppdater Drive-serveren i Skjoldlab</Text>
        </Pressable>
      )}
      {svar && !svar.cloud_url ? (
        <Text style={[s.fot, { fontFamily: skrift.regular }]}>Koble serveren til Skjold Cloud for å åpne de andre tjenestene herfra.</Text>
      ) : null}
    </View>
  );
}

/** Rutenettikonet (3 × 3 prikker). */
export function RutenettIkon({ size = 22, color = colors.text }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M6 6h.01M12 6h.01M18 6h.01M6 12h.01M12 12h.01M18 12h.01M6 18h.01M12 18h.01M18 18h.01" stroke={color} strokeWidth={2.6} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/**
 * Rutenettknappen med panelet under seg. Esc (web), klikk utenfor og tilbake-knappen (Android) lukker.
 */
export function AppvelgerKnapp({ hent, skrift, farge = colors.text, størrelse = 40 }: {
  hent: () => Promise<AppvelgerSvar>; skrift?: Skrifter; farge?: string; størrelse?: number;
}) {
  const s = styles();
  const [åpen, setÅpen] = useState(false);
  const [pos, setPos] = useState({ top: 64, right: 12 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- typene til ref på Pressable skiller mellom RN-versjoner
  const ref = useRef<any>(null);
  const { width, height } = useWindowDimensions();
  const { svar, feil } = useApper(hent, åpen);
  const åpne = () => {
    const v = ref.current;
    if (v?.measureInWindow) {
      v.measureInWindow((_x: number, y: number, _w: number, h: number) => {
        setPos({ top: y + h + 8, right: 12 });   // panelet står alltid ved høyre kant av skjermen
        setÅpen(true);
      });
    } else setÅpen(true);
  };
  useEffect(() => {
    if (!åpen || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setÅpen(false);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [åpen]);
  const bredde = Math.min(340, width - 24);
  return (
    <>
      <Pressable
        ref={ref}
        onPress={() => (åpen ? setÅpen(false) : åpne())}
        accessibilityRole="button"
        accessibilityLabel="Skjold-tjenestene"
        accessibilityState={{ expanded: åpen }}
        style={(st) => [{ width: størrelse, height: størrelse, borderRadius: størrelse / 2, alignItems: 'center', justifyContent: 'center' },
          (åpen || st.pressed || (st as { hovered?: boolean }).hovered) && { backgroundColor: 'rgba(127,127,127,0.16)' }]}
      >
        <RutenettIkon color={farge} />
      </Pressable>
      <Modal visible={åpen} transparent animationType={reduserBevegelse() ? 'none' : 'fade'} supportedOrientations={['portrait', 'landscape']} onRequestClose={() => setÅpen(false)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setÅpen(false)} accessibilityLabel="Lukk" />
        <View style={[s.plassering, { top: pos.top, right: 12, width: bredde, maxHeight: Math.max(240, height - pos.top - 12) }]}>
          <ScrollView style={s.rulle} contentContainerStyle={{ padding: 10 }} bounces={false}>
            <AppRutenett svar={svar} feil={feil} skrift={skrift} onValgt={() => setÅpen(false)} ramme={false} />
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = themed(() => {
  const C = palette();
  return StyleSheet.create({
  plassering: { position: 'absolute' },
  panel: {
    padding: 10, borderRadius: 26, backgroundColor: C.kort, borderWidth: 1, borderColor: C.linje,
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 25, shadowOffset: { width: 0, height: 18 }, elevation: 12,
  },
  rulle: {
    borderRadius: 26, backgroundColor: C.kort, borderWidth: 1, borderColor: C.linje, flexGrow: 0,
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 25, shadowOffset: { width: 0, height: 18 }, elevation: 12,
  },
  topp: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 18, backgroundColor: C.kort2, marginBottom: 8 },
  tittel: { color: C.tekst, fontSize: 14.5, fontWeight: '600' },
  under: { color: C.dempet, fontSize: 12, marginTop: 1 },
  rutenett: { flexDirection: 'row', flexWrap: 'wrap', padding: 6, paddingTop: 0 },
  celle: { width: '33.333%', alignItems: 'center' },
  flisInni: { width: '100%', alignItems: 'center', gap: 8, paddingTop: 14, paddingBottom: 12, paddingHorizontal: 4, borderRadius: 14 },
  flisHover: { backgroundColor: C.kort3 },
  her: { backgroundColor: C.her },
  av: { opacity: 0.5 },
  avRediger: { opacity: 0.75 },
  fav: { marginBottom: 8, padding: 6, borderRadius: 20, backgroundColor: C.fav, borderWidth: 1, borderColor: C.favLinje },
  favTopp: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 10, paddingRight: 4, paddingTop: 6, paddingBottom: 4 },
  favTittel: { color: C.favTittel, fontSize: 13.5, fontWeight: '600' },
  favHjelp: { color: C.dempet, fontSize: 11.5, marginTop: 2 },
  favNett: { flexDirection: 'row', flexWrap: 'wrap', padding: 2 },
  favHover: { backgroundColor: C.favHover },
  rund: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.favLinje, backgroundColor: C.favHover },
  rundPå: { backgroundColor: C.gull, borderColor: C.gull },
  lite: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  liteTekst: { color: C.dempet, fontSize: 12 },
  tom: { color: C.dempet, fontSize: 12.5, lineHeight: 19, marginHorizontal: 10, marginTop: 6, marginBottom: 10 },
  resten: { paddingTop: 8, borderRadius: 18, backgroundColor: C.kort2 },
  del: { color: C.dempet, fontSize: 11, letterSpacing: 0.9, marginHorizontal: 10, marginTop: 2, marginBottom: 6, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: "'IBM Plex Mono', ui-monospace, monospace" }) },
  redigerFav: { borderWidth: 1, borderColor: C.favLinje },
  redigerResten: { borderWidth: 1, borderColor: C.linje, borderStyle: 'dashed' },
  merke: { position: 'absolute', top: -6, right: -8, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.kort },
  merkeFjern: { backgroundColor: C.rod },
  merkeLegg: { backgroundColor: C.gull },
  merkeTekst: { color: '#fff', fontSize: 13, fontWeight: '700', lineHeight: 15 },
  flyttRad: { flexDirection: 'row', gap: 6, marginTop: 4, marginBottom: 6 },
  pil: { width: 26, height: 22, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.favLinje, backgroundColor: C.favHover },
  logo: { width: 44, height: 44, borderRadius: 12 },
  navn: { color: C.tekst, fontSize: 13, fontWeight: '500' },
  fot: { color: C.dempet, fontSize: 12.5, lineHeight: 19, marginHorizontal: 8, marginTop: 10, marginBottom: 4 },
});
});
