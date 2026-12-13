import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Linking, Modal, Platform, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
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
 * Samme komponent ligger i Skjold Bilder og Skjold Musikk. Hold dem like.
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
  stack: require('../../assets/apper/stack.png'),
  backup: require('../../assets/apper/backup.png'),
  lab: require('../../assets/apper/lab.png'),
  kalender: require('../../assets/apper/kalender.png'),
  cloud: require('../../assets/apper/cloud.png'),
  konto: require('../../assets/apper/konto.png'),
};

/** Standardlisten, brukt før svaret kommer og når serveren ikke svarer. */
const STANDARD: AppvelgerApp[] = [
  ['musikk', 'Musikk'], ['media', 'Media'], ['bilder', 'Bilder'], ['drive', 'Drive'], ['kontor', 'Kontor'], ['skriv', 'Skriv'],
  ['notat', 'Notat'], ['glimt', 'Glimt'], ['stack', 'Stack'], ['backup', 'Backup'], ['lab', 'Lab'], ['kalender', 'Kalender'], ['cloud', 'Cloud'], ['konto', 'Konto'],
].map(([id, name]) => ({ id: id!, name: name!, url: null }));

const C = {
  kort: '#141415', kort2: '#1b1b1d', kort3: '#232325', linje: '#2a2a2d', tekst: '#f2f2ee', dempet: '#8b8b86', her: 'rgba(240,196,106,0.16)',
};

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

/** Panelet: «Skjold-tjenestene», rutenettet med tre kolonner og en linje nederst når serveren ikke er koblet. */
export function AppRutenett({ svar, feil, onValgt, skrift = {}, ramme = true }: {
  svar: AppvelgerSvar | null; feil?: boolean; onValgt?: (a: AppvelgerApp) => void; skrift?: Skrifter; ramme?: boolean;
}) {
  const apps = svar?.apps?.length ? svar.apps : STANDARD;
  const installert = useInstallerte();
  const undertekst = svar?.cloud_url ? 'Åpnes gjennom Skjold Cloud' : svar ? 'Standardlisten' : feil ? 'Fikk ikke hentet listen' : 'Henter …';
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
      <View style={s.rutenett}>
        {apps.map((a) => {
          const av = !a.url && !installert[a.id];
          return (
            <Pressable
              key={a.id}
              disabled={av}
              onPress={() => { onValgt?.(a); void åpneApp(a); }}
              accessibilityRole="link"
              accessibilityLabel={a.her ? `${a.name}, du er her` : a.name}
              accessibilityState={{ disabled: av, selected: Boolean(a.her) }}
              style={(st) => [s.flis, a.her && s.her, !av && !a.her && (st.pressed || (st as { hovered?: boolean }).hovered) && s.flisHover, av && s.av]}
            >
              <Image source={LOGO[a.id] ?? LOGO.konto!} style={s.logo} />
              <Text numberOfLines={1} style={[s.navn, { fontFamily: skrift.medium }]}>{a.name}</Text>
            </Pressable>
          );
        })}
      </View>
      {svar && !svar.cloud_url ? (
        <Text style={[s.fot, { fontFamily: skrift.regular }]}>Koble serveren til Skjold Cloud for å åpne de andre tjenestene herfra.</Text>
      ) : null}
    </View>
  );
}

/** Rutenettikonet (3 × 3 prikker). */
export function RutenettIkon({ size = 22, color = C.tekst }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M6 6h.01M12 6h.01M18 6h.01M6 12h.01M12 12h.01M18 12h.01M6 18h.01M12 18h.01M18 18h.01" stroke={color} strokeWidth={2.6} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/**
 * Rutenettknappen med panelet under seg. Esc (web), klikk utenfor og tilbake-knappen (Android) lukker.
 */
export function AppvelgerKnapp({ hent, skrift, farge = C.tekst, størrelse = 40 }: {
  hent: () => Promise<AppvelgerSvar>; skrift?: Skrifter; farge?: string; størrelse?: number;
}) {
  const [åpen, setÅpen] = useState(false);
  const [pos, setPos] = useState({ top: 64, right: 12 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- typene til ref på Pressable skiller mellom RN-versjoner
  const ref = useRef<any>(null);
  const { width } = useWindowDimensions();
  const { svar, feil } = useApper(hent, åpen);
  const åpne = () => {
    const v = ref.current;
    if (v?.measureInWindow) {
      v.measureInWindow((x: number, y: number, w: number, h: number) => {
        setPos({ top: y + h + 8, right: Math.max(8, width - (x + w)) });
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
      <Modal visible={åpen} transparent animationType="fade" onRequestClose={() => setÅpen(false)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setÅpen(false)} accessibilityLabel="Lukk" />
        <View style={[s.plassering, { top: pos.top, right: Math.min(pos.right, Math.max(12, width - bredde - 12)), width: bredde }]}>
          <AppRutenett svar={svar} feil={feil} skrift={skrift} onValgt={() => setÅpen(false)} />
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  plassering: { position: 'absolute' },
  panel: {
    padding: 10, borderRadius: 26, backgroundColor: C.kort, borderWidth: 1, borderColor: C.linje,
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 25, shadowOffset: { width: 0, height: 18 }, elevation: 12,
  },
  topp: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 18, backgroundColor: C.kort2, marginBottom: 8 },
  tittel: { color: C.tekst, fontSize: 14.5, fontWeight: '600' },
  under: { color: C.dempet, fontSize: 12, marginTop: 1 },
  rutenett: { flexDirection: 'row', flexWrap: 'wrap', padding: 6, borderRadius: 18, backgroundColor: C.kort2 },
  flis: { width: '33.333%', alignItems: 'center', gap: 8, paddingTop: 14, paddingBottom: 12, paddingHorizontal: 4, borderRadius: 14 },
  flisHover: { backgroundColor: C.kort3 },
  her: { backgroundColor: C.her },
  av: { opacity: 0.5 },
  logo: { width: 44, height: 44, borderRadius: 12 },
  navn: { color: C.tekst, fontSize: 13, fontWeight: '500' },
  fot: { color: C.dempet, fontSize: 12.5, lineHeight: 19, marginHorizontal: 8, marginTop: 10, marginBottom: 4 },
});
