import { reduserBevegelse } from '../bevegelse';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Share, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import Svg, { Path, Rect } from 'react-native-svg';
import { api, ApiError } from '../api';
import type { Entry } from '../core/types';
import { getJson, setJson } from '../storage';
import { toast } from '../store';
import { colors, currentScheme, fonts, radius, themed } from '../theme';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { Button, T } from './ui';

// Låste mapper i appen: lås opp (passord, Face ID / Touch ID / fingeravtrykk), lås en mappe, ny låst mappe,
// endre passord, fjern lås og «Lås nå». Selve krypteringen skjer på serveren (drive/docs/KONTRAKT.md, «Låste mapper»).
// Face ID: passordet til mappen lagres i nøkkelringen (expo-secure-store med requireAuthentication), aldri i klartekst.

type Mappe = { id: string; name: string; path?: string };
type Req =
  | { slag: 'opp'; mappe: Mappe; ferdig: (ok: boolean) => void }
  | { slag: 'laas'; mappe?: Entry; dir?: string; ferdig: (ok: boolean) => void }
  | { slag: 'passord'; mappe: Mappe; ferdig: (ok: boolean) => void }
  | { slag: 'fjern'; mappe: Mappe; ferdig: (ok: boolean) => void };

let naa: Req | null = null;
const lyttere = new Set<() => void>();
const sett = (r: Req | null) => { naa = r; lyttere.forEach((l) => l()); };
type UtenFerdig<R> = R extends Req ? Omit<R, 'ferdig'> : never;
const vis = (r: UtenFerdig<Req>) => new Promise<boolean>((ferdig) => sett({ ...r, ferdig } as Req));

/** Lås opp en låst mappe. Gir true når den er åpen. */
export const låsOpp = (mappe: Mappe) => vis({ slag: 'opp', mappe });
/** Lås en mappe som finnes, eller lag en ny låst mappe i `dir`. */
export const låsMappe = (mappe: Entry) => vis({ slag: 'laas', mappe });
export const nyLåstMappe = (dir: string) => vis({ slag: 'laas', dir });
export const endrePassord = (mappe: Mappe) => vis({ slag: 'passord', mappe });
export const fjernLås = (mappe: Mappe) => vis({ slag: 'fjern', mappe });

/** «Lås nå»: glemmer nøkkelen på serveren, på alle enheter. */
export async function låsNå(mappe: Mappe) {
  try {
    await api.client.laasNaa(mappe.id);
    toast(`«${mappe.name}» er låst`);
    api.changed();
  } catch (e) { toast((e as Error).message); }
}

/** Serveren svarte 423: mappen (eller mappen den ligger i) er låst. */
export function låstMappeFra(e: unknown): Mappe | null {
  if (!(e instanceof ApiError) || e.status !== 423) return null;
  const l = (e.body as { laast?: { id?: string; name?: string; path?: string } } | undefined)?.laast;
  return l?.id ? { id: String(l.id), name: String(l.name ?? 'Låst mappe'), path: l.path } : null;
}

// ---------- Face ID / Touch ID / fingeravtrykk ----------

const BIO_LISTE = 'drive.laast.bio';
const nøkkel = (id: string) => `drive.laast.${(api.user?.id ?? 'x').replace(/[^a-z0-9_.-]/gi, '_')}.${id.replace(/[^a-z0-9_.-]/gi, '_')}`;
export const bioNavn = Platform.OS === 'ios' ? (Platform.isPad ? 'Touch ID eller Face ID' : 'Face ID') : 'fingeravtrykk';

function bioKan(): boolean {
  if (Platform.OS === 'web') return false;
  try { return SecureStore.canUseBiometricAuthentication(); } catch { return false; }
}
async function bioHar(id: string): Promise<boolean> {
  if (!bioKan()) return false;
  return (await getJson<string[]>(BIO_LISTE, [])).includes(nøkkel(id));
}
async function bioLagre(id: string, passord: string) {
  try {
    await SecureStore.setItemAsync(nøkkel(id), passord, {
      requireAuthentication: true,
      authenticationPrompt: 'Bekreft for å huske passordet til mappen',
      keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
    });
    const l = await getJson<string[]>(BIO_LISTE, []);
    if (!l.includes(nøkkel(id))) await setJson(BIO_LISTE, [...l, nøkkel(id)]);
  } catch { toast(`Fikk ikke slått på ${bioNavn}`); }
}
async function bioHent(id: string, navn: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(nøkkel(id), { requireAuthentication: true, authenticationPrompt: `Lås opp «${navn}»` });
  } catch { return null; }
}
export async function bioGlem(id: string) {
  await SecureStore.deleteItemAsync(nøkkel(id)).catch(() => undefined);
  const l = await getJson<string[]>(BIO_LISTE, []);
  await setJson(BIO_LISTE, l.filter((x) => x !== nøkkel(id)));
}

// ---------- Tegningene ----------

/** Merket øverst i arkene: et gyllent skjold med nøkkelhull. */
export function LaasEmblem({ size = 56 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 56 56" accessibilityIgnoresInvertColors>
      <Rect x="2" y="2" width="52" height="52" rx="16" fill="#d9a441" fillOpacity={0.14} stroke="#d9a441" strokeOpacity={0.45} />
      <Path d="M28 11l13 4.5v9.5c0 9-5.6 15.6-13 19-7.4-3.4-13-10-13-19v-9.5z" fill="#d9a441" />
      <Path d="M28 22.5a3.6 3.6 0 0 0-1.8 6.7l-1.2 6.3h6l-1.2-6.3a3.6 3.6 0 0 0-1.8-6.7z" fill="#0b0b0c" />
    </Svg>
  );
}

// ---------- Feltet ----------

/** Passordfelt med ikon foran. Rød ramme og rød feillinje med ⓘ når noe er galt. */
function Felt({ ikon = 'lock', verdi, sett: settVerdi, plass, feil, auto, skjult = true, onSubmit, etikett }: {
  ikon?: IconName; verdi: string; sett: (v: string) => void; plass: string; feil?: string | null; auto?: boolean; skjult?: boolean; onSubmit?: () => void; etikett: string;
}) {
  const s = S();
  const [fokus, setFokus] = useState(false);
  const [vis, setVis] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <View style={[s.felt, fokus && s.feltFokus, feil ? s.feltFeil : null]}>
        <Icon name={ikon} size={18} color={feil ? colors.danger : fokus ? '#d9a441' : colors.dim} />
        <TextInput
          value={verdi}
          onChangeText={settVerdi}
          placeholder={plass}
          placeholderTextColor={colors.faint}
          secureTextEntry={skjult && !vis}
          autoCapitalize={ikon === 'key' ? 'characters' : 'none'}
          autoCorrect={false}
          autoComplete="off"
          textContentType={skjult ? 'password' : 'none'}
          autoFocus={auto}
          keyboardAppearance={currentScheme()}
          returnKeyType="done"
          onSubmitEditing={onSubmit}
          onFocus={() => setFokus(true)}
          onBlur={() => setFokus(false)}
          style={[s.input, ikon === 'key' && { fontFamily: fonts.mono, letterSpacing: 0.5 }]}
          accessibilityLabel={etikett}
          accessibilityHint={feil ?? undefined}
        />
        {skjult ? (
          <Pressable onPress={() => setVis((v) => !v)} hitSlop={8} accessibilityRole="button" accessibilityLabel={vis ? 'Skjul passordet' : 'Vis passordet'}>
            <Icon name={vis ? 'eyeOff' : 'eye'} size={18} color={colors.dim} />
          </Pressable>
        ) : null}
      </View>
      {feil ? (
        <View style={s.feillinje} accessibilityLiveRegion="assertive">
          <Icon name="info" size={15} color={colors.danger} />
          <T size={12.5} color={colors.danger} style={{ flex: 1 }}>{feil}</T>
        </View>
      ) : null}
    </View>
  );
}

function Avkrysning({ på, sett: settPå, tekst }: { på: boolean; sett: (v: boolean) => void; tekst: string }) {
  return (
    <Pressable onPress={() => settPå(!på)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }} accessibilityRole="checkbox" accessibilityState={{ checked: på }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.6, borderColor: på ? '#d9a441' : colors.lineStrong, backgroundColor: på ? '#d9a441' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {på ? <Icon name="check" size={14} color="#0b0b0c" strokeWidth={3} /> : null}
      </View>
      <T size={13.5} style={{ flex: 1 }}>{tekst}</T>
    </Pressable>
  );
}

/** Den gylne kapselknappen. */
function Gull({ tittel, onPress, laster, av, ikon }: { tittel: string; onPress: () => void; laster?: boolean; av?: boolean; ikon?: IconName }) {
  const s = S();
  return (
    <Pressable onPress={onPress} disabled={av || laster} accessibilityRole="button" accessibilityLabel={tittel} accessibilityState={{ disabled: Boolean(av || laster) }}
      style={(p) => [s.gull, (av || laster) && { opacity: 0.45 }, p.pressed && { opacity: 0.8 }]}>
      {ikon ? <Icon name={ikon} size={18} color="#0b0b0c" /> : null}
      <T weight="semibold" size={15} color="#0b0b0c">{laster ? 'Vent litt …' : tittel}</T>
    </Pressable>
  );
}

const feilFra = (e: unknown, standard: string) => (e instanceof Error && e.message ? e.message : standard);
const erFeilPassord = (e: unknown) => e instanceof ApiError && e.status === 403 && Boolean((e.body as { feil?: string } | undefined)?.feil);

// ---------- Arkene ----------

function LaasOpp({ mappe, ferdig }: { mappe: Mappe; ferdig: (ok: boolean) => void }) {
  const [modus, setModus] = useState<'passord' | 'nokkel'>('passord');
  const [passord, setPassord] = useState('');
  const [gjen, setGjen] = useState('');
  const [nytt, setNytt] = useState('');
  const [feil, setFeil] = useState<{ felt: 'passord' | 'nokkel' | 'nytt'; tekst: string } | null>(null);
  const [laster, setLaster] = useState(false);
  const [bio, setBio] = useState(false);
  const [husk, setHusk] = useState(true);
  const prøvd = useRef(false);
  const kan = bioKan();

  const åpne = async (pw: string, fraBio = false) => {
    setLaster(true); setFeil(null);
    try {
      await api.client.laasOpp(mappe.id, { passord: pw });
      if (!fraBio && kan && husk && !bio) await bioLagre(mappe.id, pw);
      api.changed();
      ferdig(true);
    } catch (e) {
      if (fraBio && erFeilPassord(e)) {
        // Passordet er endret et annet sted: glem det lagrede.
        await bioGlem(mappe.id); setBio(false);
        setFeil({ felt: 'passord', tekst: 'Passordet er endret. Skriv inn det nye.' });
      } else setFeil({ felt: 'passord', tekst: erFeilPassord(e) ? 'Feil passord. Prøv igjen.' : feilFra(e, 'Fikk ikke kontakt med serveren') });
    } finally { setLaster(false); }
  };
  const medBio = async () => {
    const pw = await bioHent(mappe.id, mappe.name);
    if (pw) await åpne(pw, true);
  };
  useEffect(() => {
    void bioHar(mappe.id).then((har) => {
      setBio(har);
      if (har && !prøvd.current) { prøvd.current = true; void medBio(); }
    });
  }, [mappe.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const medNøkkel = async () => {
    if (nytt.length < 8) { setFeil({ felt: 'nytt', tekst: 'Det nye passordet må ha minst 8 tegn' }); return; }
    setLaster(true); setFeil(null);
    try {
      await api.client.laasPassord(mappe.id, { gjenopprettingsnokkel: gjen, nytt_passord: nytt });
      await api.client.laasOpp(mappe.id, { passord: nytt });
      await bioGlem(mappe.id);
      if (kan && husk) await bioLagre(mappe.id, nytt);
      toast('Nytt passord er satt');
      api.changed();
      ferdig(true);
    } catch (e) {
      setFeil({ felt: 'nokkel', tekst: erFeilPassord(e) ? 'Feil gjenopprettingsnøkkel' : feilFra(e, 'Noe gikk galt') });
    } finally { setLaster(false); }
  };

  return (
    <View style={{ gap: 14 }}>
      <Topp tittel={modus === 'passord' ? `Lås opp «${mappe.name}»` : 'Bruk gjenopprettingsnøkkelen'}
        tekst={modus === 'passord' ? 'Mappen er låst med et eget passord. Innholdet er kryptert på serveren.' : 'Skriv inn nøkkelen du fikk da mappen ble låst, og velg et nytt passord.'} />
      {modus === 'passord' ? (
        <>
          <Felt etikett="Passordet til mappen" verdi={passord} sett={(v) => { setPassord(v); setFeil(null); }} plass="Passordet til mappen" feil={feil?.tekst} auto={!bio} onSubmit={() => passord && void åpne(passord)} />
          {kan && !bio ? <Avkrysning på={husk} sett={setHusk} tekst={`Bruk ${bioNavn} neste gang`} /> : null}
          <Gull tittel="Lås opp" ikon="unlock" onPress={() => void åpne(passord)} laster={laster} av={!passord} />
          {bio ? (
            <Button title={`Lås opp med ${bioNavn}`} variant="ghost" icon="fingerprint" onPress={() => void medBio()} />
          ) : null}
          <Pressable onPress={() => { setModus('nokkel'); setFeil(null); }} accessibilityRole="button" style={{ alignSelf: 'center', paddingVertical: 4 }}>
            <T size={13} color={colors.dim}>Glemt passordet? <T size={13} weight="semibold" color="#d9a441">Bruk gjenopprettingsnøkkelen</T></T>
          </Pressable>
        </>
      ) : (
        <>
          <Felt ikon="key" etikett="Gjenopprettingsnøkkel" verdi={gjen} sett={(v) => { setGjen(v); setFeil(null); }} plass="XXXX-XXXX-…" skjult={false} feil={feil?.felt === 'nokkel' ? feil.tekst : null} auto />
          <Felt etikett="Nytt passord" verdi={nytt} sett={(v) => { setNytt(v); setFeil(null); }} plass="Nytt passord (minst 8 tegn)" feil={feil?.felt === 'nytt' ? feil.tekst : null} />
          {kan ? <Avkrysning på={husk} sett={setHusk} tekst={`Bruk ${bioNavn} neste gang`} /> : null}
          <Gull tittel="Sett nytt passord og lås opp" onPress={() => void medNøkkel()} laster={laster} av={!gjen || !nytt} />
          <Button title="Tilbake" variant="ghost" onPress={() => { setModus('passord'); setFeil(null); }} />
        </>
      )}
    </View>
  );
}

function Nokkelvisning({ nokkel, navn, ferdig }: { nokkel: string; navn: string; ferdig: () => void }) {
  const s = S();
  const [tatt, setTatt] = useState(false);
  const kopier = async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Clipboard = require('expo-clipboard') as typeof import('expo-clipboard');
      await Clipboard.setStringAsync(nokkel);
      toast('Nøkkelen er kopiert'); setTatt(true);
    } catch { toast('Fikk ikke kopiert'); }
  };
  const lagre = async () => {
    const tekst = `Skjold Drive: gjenopprettingsnøkkel for den låste mappen «${navn}»\n\n${nokkel}\n\nTa vare på denne. Uten passordet eller nøkkelen kan ingen åpne innholdet, heller ikke administratoren.\n`;
    try { await Share.share({ message: tekst, title: 'Gjenopprettingsnøkkel' }); setTatt(true); } catch { /* avbrutt */ }
  };
  return (
    <View style={{ gap: 14 }}>
      <Topp tittel="Gjenopprettingsnøkkelen" tekst="Den vises bare nå. Bruk den hvis du glemmer passordet. Lagre den et trygt sted, for eksempel i en passordbehandler." />
      <View style={s.nokkel} accessibilityLabel={`Gjenopprettingsnøkkel ${nokkel}`}>
        <T mono size={15} weight="monoMedium" style={{ textAlign: 'center', lineHeight: 24, letterSpacing: 0.6 }} selectable>{nokkel}</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Kopier" icon="copy" variant="secondary" style={{ flex: 1 }} onPress={() => void kopier()} />
        <Button title={Platform.OS === 'web' ? 'Del' : 'Lagre eller del'} icon="share" variant="secondary" style={{ flex: 1 }} onPress={() => void lagre()} />
      </View>
      <Gull tittel="Jeg har tatt vare på nøkkelen" onPress={ferdig} av={!tatt} />
    </View>
  );
}

function LaasMappe({ mappe, dir, ferdig }: { mappe?: Entry; dir?: string; ferdig: (ok: boolean) => void }) {
  const [navn, setNavn] = useState('Låst mappe');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [forstår, setForstår] = useState(false);
  const [husk, setHusk] = useState(true);
  const [feil, setFeil] = useState<{ felt: 'navn' | 'p1' | 'p2'; tekst: string } | null>(null);
  const [laster, setLaster] = useState(false);
  const [nøkkelen, setNøkkelen] = useState<{ nokkel: string; navn: string } | null>(null);
  const kan = bioKan();

  const lag = async () => {
    if (!mappe && !navn.trim()) return setFeil({ felt: 'navn', tekst: 'Gi mappen et navn' });
    if (p1.length < 8) return setFeil({ felt: 'p1', tekst: 'Passordet må ha minst 8 tegn' });
    if (p1 !== p2) return setFeil({ felt: 'p2', tekst: 'Passordene er ikke like' });
    setLaster(true); setFeil(null);
    try {
      const body = mappe ? { id: mappe.id, passord: p1 } : { path: `${dir === '/' ? '' : dir ?? ''}/${navn.trim()}`, passord: p1 };
      const r = await api.client.laas(body);
      if (kan && husk) await bioLagre(r.mappe.id, p1);
      api.changed();
      setNøkkelen({ nokkel: r.gjenopprettingsnokkel, navn: r.mappe.name || navn.trim() });
    } catch (e) {
      setFeil({ felt: 'p1', tekst: feilFra(e, 'Fikk ikke låst mappen') });
    } finally { setLaster(false); }
  };

  if (nøkkelen) return <Nokkelvisning nokkel={nøkkelen.nokkel} navn={nøkkelen.navn} ferdig={() => ferdig(true)} />;
  return (
    <View style={{ gap: 12 }}>
      <Topp tittel={mappe ? `Lås «${mappe.name}»` : 'Ny låst mappe'} tekst="Velg et eget passord. Det er ikke det samme som passordet til kontoen." />
      {!mappe ? <Felt ikon="folder" etikett="Navn på mappen" verdi={navn} sett={(v) => { setNavn(v); setFeil(null); }} plass="Navn på mappen" skjult={false} feil={feil?.felt === 'navn' ? feil.tekst : null} /> : null}
      <Felt etikett="Passord" verdi={p1} sett={(v) => { setP1(v); setFeil(null); }} plass="Passord (minst 8 tegn)" feil={feil?.felt === 'p1' ? feil.tekst : null} auto={Boolean(mappe)} />
      <Felt etikett="Gjenta passordet" verdi={p2} sett={(v) => { setP2(v); setFeil(null); }} plass="Gjenta passordet" feil={feil?.felt === 'p2' ? feil.tekst : null} />
      <Advarsel />
      <Avkrysning på={forstår} sett={setForstår} tekst="Jeg forstår at ingen kan åpne mappen uten passordet eller gjenopprettingsnøkkelen" />
      {kan ? <Avkrysning på={husk} sett={setHusk} tekst={`Lås opp med ${bioNavn} på denne enheten`} /> : null}
      <Gull tittel={mappe ? 'Lås mappen' : 'Lag låst mappe'} ikon="lock" onPress={() => void lag()} laster={laster} av={!forstår || !p1 || !p2} />
    </View>
  );
}

function Advarsel() {
  const s = S();
  return (
    <View style={s.advarsel}>
      <Icon name="info" size={18} color="#d9a441" />
      <View style={{ flex: 1, gap: 4 }}>
        <T size={13} weight="semibold">Glemmer du passordet, er innholdet borte</T>
        <T size={12.5} color={colors.dim} style={{ lineHeight: 18 }}>
          Filene krypteres på serveren. Du får en gjenopprettingsnøkkel som vises bare én gang. Mens mappen er låst, vises den ikke i søk, Nylige, miniatyrer, deling, WebDAV, synk eller Kontor.
        </T>
      </View>
    </View>
  );
}

function EndrePassordArk({ mappe, ferdig }: { mappe: Mappe; ferdig: (ok: boolean) => void }) {
  const [gammelt, setGammelt] = useState('');
  const [nytt, setNytt] = useState('');
  const [feil, setFeil] = useState<{ felt: 'gammelt' | 'nytt'; tekst: string } | null>(null);
  const [laster, setLaster] = useState(false);
  const lagre = async () => {
    if (nytt.length < 8) return setFeil({ felt: 'nytt', tekst: 'Det nye passordet må ha minst 8 tegn' });
    setLaster(true); setFeil(null);
    try {
      await api.client.laasPassord(mappe.id, { passord: gammelt, nytt_passord: nytt });
      if (await bioHar(mappe.id)) { await bioGlem(mappe.id); await bioLagre(mappe.id, nytt); }
      toast('Passordet er endret');
      ferdig(true);
    } catch (e) {
      setFeil(erFeilPassord(e) ? { felt: 'gammelt', tekst: 'Feil passord' } : { felt: 'nytt', tekst: feilFra(e, 'Noe gikk galt') });
    } finally { setLaster(false); }
  };
  return (
    <View style={{ gap: 12 }}>
      <Topp tittel="Endre passord" tekst={`For den låste mappen «${mappe.name}». Gjenopprettingsnøkkelen virker fortsatt.`} />
      <Felt etikett="Nåværende passord" verdi={gammelt} sett={(v) => { setGammelt(v); setFeil(null); }} plass="Nåværende passord" feil={feil?.felt === 'gammelt' ? feil.tekst : null} auto />
      <Felt etikett="Nytt passord" verdi={nytt} sett={(v) => { setNytt(v); setFeil(null); }} plass="Nytt passord (minst 8 tegn)" feil={feil?.felt === 'nytt' ? feil.tekst : null} />
      <Gull tittel="Lagre nytt passord" onPress={() => void lagre()} laster={laster} av={!gammelt || !nytt} />
    </View>
  );
}

function FjernLaasArk({ mappe, ferdig }: { mappe: Mappe; ferdig: (ok: boolean) => void }) {
  const [passord, setPassord] = useState('');
  const [feil, setFeil] = useState<string | null>(null);
  const [laster, setLaster] = useState(false);
  const fjern = async () => {
    setLaster(true); setFeil(null);
    try {
      await api.client.fjernLaas(mappe.id, passord);
      await bioGlem(mappe.id);
      toast(`«${mappe.name}» er ikke låst lenger`);
      api.changed();
      ferdig(true);
    } catch (e) { setFeil(erFeilPassord(e) ? 'Feil passord' : feilFra(e, 'Noe gikk galt')); } finally { setLaster(false); }
  };
  return (
    <View style={{ gap: 12 }}>
      <Topp tittel="Fjern låsen" tekst="Filene dekrypteres og blir vanlige filer igjen. De vises i søk, Nylige og synk som før." />
      <Felt etikett="Passordet til mappen" verdi={passord} sett={(v) => { setPassord(v); setFeil(null); }} plass="Passordet til mappen" feil={feil} auto onSubmit={() => passord && void fjern()} />
      <Button title="Fjern låsen" variant="danger" onPress={() => void fjern()} loading={laster} disabled={!passord} />
    </View>
  );
}

function Topp({ tittel, tekst }: { tittel: string; tekst: string }) {
  return (
    <View style={{ gap: 10, alignItems: 'flex-start' }}>
      <LaasEmblem size={52} />
      <T weight="bold" size={21} style={{ letterSpacing: -0.3 }}>{tittel}</T>
      <T size={13.5} color={colors.dim} style={{ lineHeight: 19 }}>{tekst}</T>
    </View>
  );
}

/** Arket for låste mapper. Ligger én gang i roten (app/_layout.tsx), som DialogHost. */
export function LaastHost() {
  const s = S();
  const req = useSyncExternalStore((l) => { lyttere.add(l); return () => { lyttere.delete(l); }; }, () => naa);
  const { width } = useWindowDimensions();
  const bred = width >= 700;
  if (!req) return null;
  const lukk = (ok: boolean) => { sett(null); req.ferdig(ok); };
  let innhold;
  if (req.slag === 'opp') innhold = <LaasOpp mappe={req.mappe} ferdig={lukk} />;
  else if (req.slag === 'laas') innhold = <LaasMappe mappe={req.mappe} dir={req.dir} ferdig={lukk} />;
  else if (req.slag === 'passord') innhold = <EndrePassordArk mappe={req.mappe} ferdig={lukk} />;
  else innhold = <FjernLaasArk mappe={req.mappe} ferdig={lukk} />;
  return (
    <Modal transparent visible animationType={reduserBevegelse() ? 'none' : bred ? 'fade' : 'slide'} onRequestClose={() => lukk(false)} supportedOrientations={['portrait', 'landscape']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.bakgrunn, bred ? s.midt : s.bunn]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => lukk(false)} accessibilityLabel="Lukk" />
        <View style={[s.ark, bred ? s.arkBred : s.arkSmal]} accessibilityViewIsModal>
          {!bred ? <View style={s.håndtak} /> : null}
          <Pressable onPress={() => lukk(false)} style={s.lukk} hitSlop={8} accessibilityRole="button" accessibilityLabel="Lukk">
            <Icon name="close" size={18} color={colors.dim} />
          </Pressable>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 22, paddingTop: bred ? 24 : 12, paddingBottom: bred ? 24 : 34 }}>
            {innhold}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** I stedet for lista når mappen er låst (serveren svarte 423). */
export function LaastPanel({ mappe, onApen }: { mappe: Mappe; onApen: () => void }) {
  const åpnet = useRef(false);
  useEffect(() => {
    // Åpne arket med en gang første gang (Face ID prøves av seg selv hvis det er slått på).
    if (åpnet.current) return;
    åpnet.current = true;
    void låsOpp(mappe).then((ok) => { if (ok) onApen(); });
  }, [mappe.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 }}>
      <LaasEmblem size={72} />
      <T weight="bold" size={20} style={{ textAlign: 'center' }}>«{mappe.name}» er låst</T>
      <T size={14} color={colors.dim} style={{ textAlign: 'center', maxWidth: 340, lineHeight: 20 }}>Innholdet er kryptert. Skriv inn passordet til mappen for å se filene.</T>
      <View style={{ width: '100%', maxWidth: 320, marginTop: 6 }}>
        <Gull tittel="Lås opp" ikon="unlock" onPress={() => void låsOpp(mappe).then((ok) => { if (ok) onApen(); })} />
      </View>
    </View>
  );
}

/** Linja øverst i en låst mappe som er åpen: når den låses igjen, og «Lås nå». */
export function LaastLinje({ mappe }: { mappe: Mappe }) {
  const s = S();
  const [min, setMin] = useState<number | null>(null);
  useEffect(() => {
    let levende = true;
    const hent = () => api.client.laaste().then((l) => {
      const m = l.find((x) => x.id === mappe.id);
      if (levende) setMin(m?.utloper_at ? Math.max(1, Math.round((m.utloper_at - Date.now()) / 60000)) : null);
    }).catch(() => undefined);
    void hent();
    const t = setInterval(hent, 30000);
    return () => { levende = false; clearInterval(t); };
  }, [mappe.id]);
  return (
    <View style={s.linje} accessibilityRole="summary">
      <Icon name="unlock" size={16} color="#d9a441" />
      <T size={12.5} color={colors.dim} style={{ flex: 1 }}>{min ? `Låst opp. Låses igjen om ${min} min uten bruk.` : 'Låst opp.'}</T>
      <Pressable onPress={() => void låsNå(mappe)} style={s.linjeKnapp} accessibilityRole="button" accessibilityLabel="Lås nå">
        <Icon name="lock" size={14} color="#0b0b0c" />
        <T size={12.5} weight="semibold" color="#0b0b0c">Lås nå</T>
      </Pressable>
    </View>
  );
}

const S = themed(() => StyleSheet.create({
  bakgrunn: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  bunn: { justifyContent: 'flex-end' },
  midt: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  ark: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, maxHeight: '92%' },
  arkSmal: { borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, borderBottomWidth: 0 },
  arkBred: { width: '100%', maxWidth: 440, borderRadius: radius.xxl },
  håndtak: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: colors.lineStrong, marginTop: 8 },
  lukk: { position: 'absolute', right: 14, top: 14, zIndex: 2, width: 32, height: 32, borderRadius: 16, backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' },
  felt: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.bg, paddingHorizontal: 14 },
  feltFokus: { borderColor: '#d9a441' },
  feltFeil: { borderColor: colors.danger },
  input: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, height: '100%', outlineStyle: 'none' } as never,
  feillinje: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  gull: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: radius.pill, backgroundColor: '#d9a441' },
  nokkel: { borderRadius: radius.lg, borderWidth: 1, borderColor: 'rgba(217,164,65,0.5)', backgroundColor: 'rgba(217,164,65,0.08)', padding: 16 },
  advarsel: { flexDirection: 'row', gap: 10, borderRadius: radius.lg, backgroundColor: 'rgba(217,164,65,0.1)', borderWidth: 1, borderColor: 'rgba(217,164,65,0.35)', padding: 12 },
  linje: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 10, paddingLeft: 12, paddingRight: 6, height: 40, borderRadius: radius.pill, backgroundColor: 'rgba(217,164,65,0.1)', borderWidth: 1, borderColor: 'rgba(217,164,65,0.3)' },
  linjeKnapp: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 28, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#d9a441' },
}));
