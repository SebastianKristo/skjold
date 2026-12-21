import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { sendFiler, shareAlbum, shareLink, shareUrl } from '../actions';
import { api } from '../api';
import {
  epostFeil, filtrerForslag, finnBruker, hjelpTekst, hvaDeles, resultat, utlopDato, UTLOP,
  type DelSvar, type EpostOppsett, type Forslag, type Rolle,
} from '../delPerson';
import { toast } from '../store';
import { colors, fonts } from '../theme';
import { Ark } from './Ark';
import { Icon, type IconName } from './Icon';
import { UserAvatar } from './SkjoldRing';
import { Pressable } from './Trykk';
import { Button, Kicker, T, Toggle } from './ui';

// «Del»-arket: øverst «Del med en person» med e-post. Er adressen en bruker på serveren, deles bildene i et album med
// personen («Kan se» eller «Kan legge til»). Ellers lages en delt lenke (valgfritt utløp og passord) som sendes på
// e-post når serveren kan, og vises med «Kopier» og «Del via …» når den ikke kan. Under står delingen som fantes fra før:
// selve filene (AirPlay, AirDrop, Meldinger …) og «Del lenke». Serveren: bilder/server/src/routes/delMedPerson.ts.
//
// Arket åpnes med `apneDelArk` (fra «Del» i visningen, i flervalget og i albumet). Verten ligger i rotoppsettet, og
// bildevisningen har sin egen `lokal` vert som tegner arket som et lag (iOS viser ikke en <Modal> over en modal skjerm).

export interface DelValg {
  ids: string[];
  albumId?: string;
  albumNavn?: string;
}

let valgt: (DelValg & { nr: number }) | null = null;
let teller = 0;
const lyttere = new Set<() => void>();
const varsle = () => lyttere.forEach((l) => l());
const abonner = (l: () => void) => { lyttere.add(l); return () => { lyttere.delete(l); }; };
const hentValg = () => valgt;

/** Åpne «Del»-arket for bildene (eller albumet). */
export function apneDelArk(v: DelValg) {
  valgt = { ...v, ids: [...v.ids], nr: ++teller };
  varsle();
}
const lukkValg = () => { valgt = null; varsle(); };

// De lokale vertene som er montert. Den siste viser arket; uten lokale verter viser roten det.
let lokale: number[] = [];
let nesteId = 1;
const lokLyttere = new Set<() => void>();
const lokAbonner = (l: () => void) => { lokLyttere.add(l); return () => { lokLyttere.delete(l); }; };
const lokHent = () => lokale;

/** Verten for arket. `lokal`: inne i en modal skjerm, tegnes som et lag uten <Modal>. */
export function DelArkVert({ lokal = false }: { lokal?: boolean }) {
  const id = useRef(0);
  if (lokal && !id.current) id.current = nesteId++;
  useEffect(() => {
    if (!lokal) return;
    const min = id.current;
    lokale = [...lokale, min];
    lokLyttere.forEach((l) => l());
    return () => { lokale = lokale.filter((x) => x !== min); lokLyttere.forEach((l) => l()); };
  }, [lokal]);
  const liste = useSyncExternalStore(lokAbonner, lokHent, lokHent);
  const min = lokal ? liste[liste.length - 1] === id.current : liste.length === 0;
  const v = useSyncExternalStore(abonner, hentValg, hentValg);
  // Valget holdes mens arket glir ut, så innholdet ikke forsvinner under animasjonen.
  const [vist, setVist] = useState<(DelValg & { nr: number }) | null>(v);
  if (v && v !== vist) setVist(v);
  if (!min) return null;
  return (
    <Ark apen={Boolean(v)} onLukk={() => { lukkValg(); setVist(null); }} etikett="Del" lag={lokal}>
      {(lukk) => (vist ? <DelInnhold key={vist.nr} valg={vist} lukk={lukk} /> : null)}
    </Ark>
  );
}

type Utlop = (typeof UTLOP)[number]['verdi'];

function DelInnhold({ valg, lukk }: { valg: DelValg; lukk: (etter?: () => void) => void }) {
  const { height } = useWindowDimensions();
  const album = Boolean(valg.albumId);
  const [forslag, setForslag] = useState<Forslag[]>([]);
  const [oppsett, setOppsett] = useState<EpostOppsett | undefined>(undefined);
  const [epost, setEpost] = useState('');
  const [fokus, setFokus] = useState(false);
  const [feil, setFeil] = useState<string | null>(null);
  const [rolle, setRolle] = useState<Rolle>('viewer');
  const [utlop, setUtlop] = useState<Utlop>(0);
  const [passord, setPassord] = useState('');
  const [nedlasting, setNedlasting] = useState(true);
  const [melding, setMelding] = useState('');
  const [sender, setSender] = useState(false);
  const [svar, setSvar] = useState<{ svar: DelSvar; til: string } | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    let av = false;
    api.delingForslag()
      .then((r) => { if (!av) { setForslag(r.forslag); setOppsett(r.epost); } })
      .catch(() => { if (!av) setOppsett(null); });
    return () => { av = true; };
  }, []);

  const til = epost.trim().toLowerCase();
  const gyldig = !epostFeil(til, api.user?.email);
  const bruker = gyldig ? finnBruker(forslag, til) : undefined;
  const liste = useMemo(() => (fokus || epost ? filtrerForslag(forslag, epost, 4) : []), [forslag, epost, fokus]);

  const velg = (f: Forslag) => { setEpost(f.email); setFeil(null); setSvar(null); input.current?.blur(); };

  const del = async () => {
    const f = epostFeil(til, api.user?.email);
    if (f) { setFeil(f); return; }
    if (!bruker && passord && passord.length < 4) { setFeil(null); toast('Passordet må ha minst 4 tegn'); return; }
    setFeil(null); setSender(true); setSvar(null);
    try {
      const r = await api.delMedPerson({
        email: til,
        ...(valg.albumId ? { album_id: valg.albumId } : { asset_ids: valg.ids }),
        rolle,
        melding: melding.trim() || undefined,
        ...(bruker ? {} : { expires_at: utlopDato(utlop), password: passord || undefined, allow_download: nedlasting }),
      });
      setSvar({ svar: r, til });
      if (r.type === 'bruker' || r.email.sent) { setEpost(''); setMelding(''); setPassord(''); }
      void api.delingForslag().then((x) => setForslag(x.forslag)).catch(() => undefined);
    } catch (e) {
      setFeil((e as Error).message);
    } finally { setSender(false); }
  };

  const kopier = async (url: string) => {
    try {
      if (Platform.OS === 'web') await (globalThis.navigator as Navigator).clipboard.writeText(url);
      else await Clipboard.setStringAsync(url);
      toast('Lenken er kopiert');
    } catch { toast(url); }
  };

  const hva = hvaDeles(valg.ids.length, valg.albumNavn);
  const knappTekst = !gyldig ? 'Del' : bruker ? `Del med ${bruker.navn || bruker.email}` : oppsett ? 'Send lenke' : 'Lag lenke';
  const res = svar ? resultat(svar.svar, svar.til) : null;
  const lenke = svar?.svar.type === 'lenke' ? svar.svar.url : null;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={{ maxHeight: height * 0.86 }} contentContainerStyle={s.innhold} keyboardShouldPersistTaps="handled">
        <View style={s.topp}>
          {album ? (
            <View style={[s.miniatyr, s.albumIkon]}><Icon name="album" size={22} color={colors.gold} /></View>
          ) : (
            <View style={{ width: 44 + Math.min(valg.ids.length - 1, 2) * 10, height: 48 }}>
              {valg.ids.slice(0, 3).reverse().map((id, i, a) => (
                <Image key={id} source={api.source(api.fileUrl(id, 'thumb'))} contentFit="cover"
                  style={[s.miniatyr, { position: 'absolute', left: (a.length - 1 - i) * 10, top: (a.length - 1 - i) * 2, transform: [{ rotate: `${(a.length - 1 - i) * 4}deg` }] }]} />
              ))}
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={20} weight="semibold" accessibilityRole="header">Del</T>
            <T size={13} color={colors.dim} numberOfLines={1}>{hva}</T>
          </View>
        </View>

        {/* Del med en person: den tydelige raden øverst. */}
        <View style={[s.person, android && { backgroundColor: 'transparent', borderWidth: 0, padding: 0 }]}>
          <View style={s.personTopp}>
            {!android && <View style={s.personIkon}><Icon name="person" size={18} color={colors.bgDeep} /></View>}
            <View style={{ flex: 1 }}>
              <T size={16} weight="semibold">Del med en person</T>
              <T size={12.5} color={colors.dim}>{android ? 'Mottakeren trenger ikke en Skjold-konto.' : 'Med konto her eller uten'}</T>
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Kicker color={feil ? colors.danger : colors.dim}>E-post</Kicker>
            <View style={[s.felt, fokus && s.feltPa, feil ? s.feltFeil : null]}>
              <Icon name="mail" size={18} color={feil ? colors.danger : fokus ? colors.gold : colors.dim} />
              <TextInput
                ref={input}
                value={epost}
                onChangeText={(v) => { setEpost(v); setFeil(null); setSvar(null); }}
                onFocus={() => setFokus(true)}
                onBlur={() => setTimeout(() => setFokus(false), 150)}
                placeholder="navn@eksempel.no"
                placeholderTextColor={colors.faint}
                keyboardAppearance="dark"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                inputMode="email"
                returnKeyType="send"
                onSubmitEditing={() => void del()}
                accessibilityLabel="E-post til den du vil dele med"
                style={s.input}
              />
              {epost ? (
                <Pressable onPress={() => { setEpost(''); setFeil(null); input.current?.focus(); }} hitSlop={8} accessibilityRole="button" accessibilityLabel="Tøm feltet">
                  <Icon name="close" size={16} color={colors.dim} />
                </Pressable>
              ) : null}
            </View>
            {feil ? (
              <View style={s.feil} accessibilityLiveRegion="polite"><Icon name="info" size={14} color={colors.danger} /><T size={12.5} color={colors.danger} style={{ flex: 1 }}>{feil}</T></View>
            ) : null}
          </View>

          {liste.length ? (
            <View style={s.forslag} accessibilityLabel="Forslag">
              {liste.map((f, i) => (
                <Pressable key={f.email} onPress={() => velg(f)} accessibilityRole="button" accessibilityLabel={`${f.navn || f.email}, ${f.email}`}
                  style={(p) => [s.forslagRad, i > 0 && s.forslagLinje, ((p as { hovered?: boolean }).hovered || p.pressed) && { backgroundColor: colors.card3 }]}>
                  <UserAvatar size={32} name={f.navn} email={f.email} uri={f.avatarUrl} ring={Boolean(f.skjold)} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={14} weight="medium" numberOfLines={1}>{f.navn || f.email}</T>
                    {f.navn ? <T mono size={11.5} color={colors.dim} numberOfLines={1}>{f.email}</T> : null}
                  </View>
                  <Merke tekst={f.bruker ? 'Konto her' : 'Tidligere'} gull={f.bruker} />
                </Pressable>
              ))}
            </View>
          ) : null}

          {gyldig && oppsett !== undefined ? (
            <View style={s.hjelp}>
              <Icon name={bruker ? 'people' : 'link'} size={15} color={colors.gold} />
              <T size={12.5} color={colors.text} style={{ flex: 1, lineHeight: 18 }}>{hjelpTekst(bruker, oppsett, album)}</T>
            </View>
          ) : null}

          {bruker ? (
            <View style={{ gap: 8 }}>
              <Kicker>Tilgang</Kicker>
              <View style={s.valg}>
                <Valg tekst="Kan se" ikon="eye" aktiv={rolle === 'viewer'} onPress={() => setRolle('viewer')} />
                <Valg tekst="Kan legge til" ikon="plus" aktiv={rolle === 'editor'} onPress={() => setRolle('editor')} />
              </View>
            </View>
          ) : gyldig ? (
            <>
              <View style={{ gap: 8 }}>
                <Kicker>Lenken utløper</Kicker>
                <View style={s.valg}>
                  {UTLOP.map((u) => <Valg key={u.verdi} tekst={u.tekst} aktiv={utlop === u.verdi} onPress={() => setUtlop(u.verdi)} />)}
                </View>
              </View>
              <View style={{ gap: 6 }}>
                <Kicker>Passord (valgfritt)</Kicker>
                <View style={s.felt}>
                  <Icon name="lock" size={18} color={colors.dim} />
                  <TextInput value={passord} onChangeText={setPassord} placeholder="Ingen passord" placeholderTextColor={colors.faint} keyboardAppearance="dark"
                    secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="newPassword" accessibilityLabel="Passord for lenken" style={s.input} />
                </View>
                {passord ? <T size={12} color={colors.dim}>Passordet står ikke i e-posten. Gi det til personen selv.</T> : null}
              </View>
              <View style={s.bryter}>
                <T size={14} weight="medium" style={{ flex: 1 }}>Kan laste ned originalene</T>
                <Toggle value={nedlasting} onChange={setNedlasting} label="Kan laste ned originalene" />
              </View>
            </>
          ) : null}

          {gyldig ? (
            <View style={{ gap: 6 }}>
              <Kicker>Melding (valgfri)</Kicker>
              <TextInput value={melding} onChangeText={setMelding} placeholder="Her er bildene fra turen!" placeholderTextColor={colors.faint} keyboardAppearance="dark"
                multiline maxLength={500} accessibilityLabel="Melding" style={[s.felt, s.melding]} />
            </View>
          ) : null}

          <Pressable onPress={() => void del()} disabled={sender || !til} accessibilityRole="button" accessibilityLabel={knappTekst}
            style={(p) => [s.knapp, android && { backgroundColor: til ? '#ffb4a3' : '#625e61' }, (sender || (!til && !android)) && { opacity: 0.45 }, p.pressed && { opacity: 0.8 }]}>
            {sender ? <ActivityIndicator color={colors.bgDeep} /> : <Icon name={bruker ? 'people' : 'mail'} size={18} color={android && !til ? '#f3e9e9' : colors.bgDeep} />}
            <T weight="semibold" size={15} color={android && !til ? '#f3e9e9' : colors.bgDeep}>{knappTekst}</T>
          </Pressable>

          {res ? (
            <View style={[s.svar, res.visLenke && s.svarLenke]} accessibilityLiveRegion="polite">
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                <Icon name={res.visLenke ? 'info' : 'check'} size={16} color={res.visLenke ? colors.gold : colors.ok} />
                <T size={13.5} color={colors.text} style={{ flex: 1, lineHeight: 19 }}>{res.tekst}</T>
              </View>
              {lenke && res.visLenke ? (
                <>
                  <T mono size={11.5} color={colors.dim} numberOfLines={2} selectable>{lenke}</T>
                  <View style={s.valg}>
                    <Button small variant="secondary" icon="copy" title="Kopier" onPress={() => void kopier(lenke)} />
                    <Button small variant="secondary" icon="share" title="Del via …" onPress={() => void shareUrl(lenke, hva)} />
                  </View>
                </>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* Det som fantes fra før: selve filene og en lenke. */}
        {!android && <View style={s.skille}><View style={s.strek} /><Kicker>Eller</Kicker><View style={s.strek} /></View>}
        <View style={[s.liste, android && { gap: 3, borderRadius: 24, backgroundColor: 'transparent' }]}>
          {album ? null : (
            <Rad ikon="share" tittel={android ? 'Del via Android' : valg.ids.length > 1 ? 'Send bildene …' : 'Send bildet …'}
              tekst={android ? 'Quick Share, Meldinger og andre apper' : Platform.OS === 'web' ? 'Del filene, eller last dem ned' : 'AirPlay, AirDrop, Meldinger, Arkiver bilde …'}
              onPress={() => lukk(() => void sendFiler(valg.ids))} />
          )}
          <Rad ikon="link" tittel="Del lenke" tekst="Hvem som helst med lenken kan se"
            onPress={() => lukk(() => void (valg.albumId ? shareAlbum(valg.albumId, valg.albumNavn ?? 'Album') : shareLink(valg.ids)))} siste />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Merke({ tekst, gull }: { tekst: string; gull?: boolean }) {
  return (
    <View style={[s.merke, gull && s.merkeGull]}>
      <T size={10} color={gull ? colors.gold : colors.dim} style={{ fontFamily: fonts.monoMedium, letterSpacing: 0.6, textTransform: 'uppercase' }}>{tekst}</T>
    </View>
  );
}

function Valg({ tekst, ikon, aktiv, onPress }: { tekst: string; ikon?: IconName; aktiv: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: aktiv }} accessibilityLabel={tekst} style={[s.chip, aktiv && s.chipPa]}>
      {ikon ? <Icon name={ikon} size={15} color={aktiv ? colors.bgDeep : colors.dim} /> : null}
      <T size={13} weight="medium" color={aktiv ? colors.bgDeep : colors.text}>{tekst}</T>
    </Pressable>
  );
}

function Rad({ ikon, tittel, tekst, onPress, siste }: { ikon: IconName; tittel: string; tekst: string; onPress: () => void; siste?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={tittel}
      style={(p) => [s.rad, android ? { backgroundColor: '#363337', borderRadius: 5 } : !siste && s.radLinje, ((p as { hovered?: boolean }).hovered || p.pressed) && { backgroundColor: colors.card3 }]}>
      <View style={[s.radIkon, android && { backgroundColor: 'transparent' }]}><Icon name={ikon} size={android ? 22 : 18} color={android ? '#ffc0af' : colors.text} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={15} weight="medium">{tittel}</T>
        <T size={12} color={colors.dim} numberOfLines={1}>{tekst}</T>
      </View>
      <Icon name="forward" size={16} color={colors.faint} />
    </Pressable>
  );
}

const GULL = '#D9A441';

const s = StyleSheet.create({
  innhold: { paddingHorizontal: 18, paddingBottom: 12, gap: 14 },
  topp: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  miniatyr: { width: 44, height: 44, borderRadius: 10, borderWidth: 2, borderColor: colors.bg, backgroundColor: colors.card3 },
  albumIkon: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldSoft, borderColor: 'transparent' },
  person: { gap: 14, padding: 16, borderRadius: 20, backgroundColor: 'rgba(20,20,21,0.86)', borderWidth: 1, borderColor: 'rgba(217,164,65,0.45)' },
  personTopp: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  personIkon: { width: 34, height: 34, borderRadius: 17, backgroundColor: GULL, alignItems: 'center', justifyContent: 'center' },
  felt: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.lineStrong },
  feltPa: { borderColor: GULL },
  feltFeil: { borderColor: colors.danger },
  input: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, paddingVertical: 12, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
  melding: { minHeight: 72, paddingVertical: 12, color: colors.text, fontFamily: fonts.regular, fontSize: 14.5, textAlignVertical: 'top', ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
  feil: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  forslag: { borderRadius: 14, backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', marginTop: -4 },
  forslagRad: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9 },
  forslagLinje: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  merke: { paddingHorizontal: 7, height: 20, borderRadius: 10, justifyContent: 'center', borderWidth: 1, borderColor: colors.lineStrong },
  merkeGull: { borderColor: 'rgba(240,196,106,0.5)', backgroundColor: colors.goldSoft },
  hjelp: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.goldSoft },
  valg: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.lineStrong },
  chipPa: { backgroundColor: colors.gold, borderColor: colors.gold },
  bryter: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  knapp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: 25, backgroundColor: GULL },
  svar: { gap: 10, padding: 14, borderRadius: 14, backgroundColor: 'rgba(127,201,143,0.10)' },
  svarLenke: { backgroundColor: colors.goldSoft },
  skille: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  strek: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong },
  liste: { borderRadius: 16, backgroundColor: 'rgba(27,27,29,0.8)', overflow: 'hidden' },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  radLinje: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  radIkon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.07)' },
});

const android = Platform.OS === 'android';
