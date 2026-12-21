import { memo, useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { ActivityIndicator, Animated, BackHandler, Platform, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Pressable } from '../Trykk';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  FORBEDRE, FULLT_UTSNITT, JUSTERINGER, NULL_GEOMETRI, NULL_JUSTERING, NY_REDIGERING, STILER, erEndret, forholdTall, medStil, orientert,
  roterVenstre, speilvend, utsnittForForhold, type Forhold, type Geometri, type JusteringNavn, type Redigering as R, type Utsnitt,
} from '../../redigering/justering';
import { bildeStorrelse, lokalKilde } from '../../redigering/kilde';
import { toast } from '../../store';
import { angre, endre, gjenta, type Historikk } from '../../redigering/historikk';
import { AutoKort, Rund, ValgPanel } from './AndroidPanel';
import { colors, uttrykk as u } from '../../theme';
import type { Asset, AssetDetail } from '../../types';
import { choose, confirm, dialogApen } from '../Dialog';
import { Glass, hasLiquidGlass } from '../Glass';
import { Icon, type IconName } from '../Icon';
import { Kicker, T } from '../ui';
import { TekstKapsel } from '../visning/Kontroller';
import { Beskjaering } from './Beskjaering';
import { Forhandsvisning } from './Forhandsvisning';
import { dunk, Hjul } from './Hjul';
import { lagreRedigert } from './lagre';

// Redigeringen: Stiler, Juster, Beskjær og Verktøy, med Avbryt og Ferdig øverst.
// Hold fingeren på bildet for å se originalen. Ferdig er nedtonet til noe er endret.
//
// Ytelse: bildet tegnes fra forhåndsvisningen (høyst 1440 punkter), ikke originalen. Hjulet og rammen i Beskjær
// sender mange verdier i sekundet; de samles og tegnes høyst én gang per bilde (useSamlet). Mens du drar, slås
// skarpheten av i forhåndsvisningen (den er det dyreste filteret), og den kommer tilbake når du slipper.
// Delene er memoisert, så bare det som er endret, tegnes på nytt. Lagringen bruker originalen i full størrelse.

import { androidOppsett as android } from '../layout';
type Fane = 'auto' | 'stiler' | 'juster' | 'beskjaer' | 'verktoy';

const FANER: { id: Fane; tittel: string; icon: IconName }[] = [
  { id: 'stiler', tittel: 'Stiler', icon: 'styles' },
  { id: 'juster', tittel: 'Juster', icon: 'sliders' },
  { id: 'beskjaer', tittel: 'Beskjær', icon: 'crop' },
  { id: 'verktoy', tittel: 'Verktøy', icon: 'tools' },
];

const IKON: Record<JusteringNavn, IconName> = {
  eksponering: 'exposure', lys: 'sun', kontrast: 'contrast', hoylys: 'highlights', skygger: 'shadows',
  metning: 'saturation', varme: 'warmth', skarphet: 'sharp', vignett: 'vignette',
};

const FORHOLD: { id: Forhold; tittel: string }[] = [
  { id: 'original', tittel: 'Original' }, { id: 'fri', tittel: 'Fri' }, { id: '1:1', tittel: 'Kvadrat' },
  { id: '16:9', tittel: '16:9' }, { id: '4:3', tittel: '4:3' }, { id: '3:2', tittel: '3:2' },
  { id: '9:16', tittel: '9:16' }, { id: '3:4', tittel: '3:4' },
];

const androidForhold: Forhold[] = ['fri', 'original', '1:1', '5:4', '4:3', '3:2', '16:9', '4:5', '3:4', '2:3', '9:16'];
const androidFaner: [Fane, string][] = [['auto', 'Auto'], ['beskjaer', 'Beskjær'], ['juster', 'Juster'], ['verktoy', 'Handlinger'], ['stiler', 'Filtre']];
const forholdNavn = (f: Forhold) => android && f === 'fri' ? 'Fritt' : FORHOLD.find((x) => x.id === f)?.tittel ?? f;
const medFortegn = (v: number) => (v > 0 ? `+${v}` : `${v}`);

/** Høyden på kontrollene over fanelinja. Fast, så bildet ikke hopper når du bytter fane. */
const PANEL = 150;
/** Luft rundt bildet. Lik i alle faner (plass til håndtakene i Beskjær), så bildet står stille når du bytter. */
const LUFT = 22;
/** Minste tid mellom to tegninger mens du drar. Telefonene tegner SVG-filteret på prosessoren. */
const MIN_MS = Platform.OS === 'web' ? 0 : 32;

/** Samle mange oppdateringer (hjul, ramme) til høyst én per bilde. */
function useSamlet<S>(sett: Dispatch<SetStateAction<S>>) {
  const ko = useRef<((x: S) => S)[]>([]);
  const ramme = useRef<number | null>(null);
  const sist = useRef(0);
  useEffect(() => () => { if (ramme.current != null) cancelAnimationFrame(ramme.current); }, []);
  return useCallback((f: (x: S) => S) => {
    ko.current.push(f);
    if (ramme.current != null) return;
    const kjor = () => {
      if (Date.now() - sist.current < MIN_MS) { ramme.current = requestAnimationFrame(kjor); return; }
      ramme.current = null;
      sist.current = Date.now();
      const fs = ko.current;
      ko.current = [];
      sett((x) => fs.reduce((a, g) => g(a), x));
    };
    ramme.current = requestAnimationFrame(kjor);
  }, [sett]);
}

type Kilde = { href: string; w: number; h: number };

export function Redigering({ asset, detail, onLukk, onLagret }: {
  asset: Asset; detail: AssetDetail | null; onLukk: () => void; onLagret: (nyId: string, modus: 'kopi' | 'erstatt') => void;
}) {
  const insets = useSafeAreaInsets();
  const [kilde, setKilde] = useState<Kilde | null>(null);
  const [mini, setMini] = useState<string | null>(null);
  const [feil, setFeil] = useState<string | null>(null);
  const [historikk, settHistorikk] = useState<Historikk>({ foer: [], naa: NY_REDIGERING, etter: [] });
  const r = historikk.naa;
  const drag = useRef(0);
  const setR = useCallback((handling: SetStateAction<R>) => {
    settHistorikk(h => {
      const ny = typeof handling === 'function' ? handling(h.naa) : handling;
      return android ? endre(h, ny) : { ...h, naa: ny };
    });
  }, []);
  const [sok, visSok] = useState(false);
  const [fane, setFane] = useState<Fane>(android ? 'auto' : 'juster');
  const [valgt, setValgt] = useState<JusteringNavn>('eksponering');
  const [visForhold, setVisForhold] = useState(false);
  const [original, setOriginal] = useState(false);
  const [lagrer, setLagrer] = useState(false);
  const [drar, setDrar] = useState(false);
  const [flate, setFlate] = useState({ w: 0, h: 0 });
  const settDrag = useCallback((handling: SetStateAction<R>) => {
    const nr = drag.current;
    if (!android) return setR(handling);
    settHistorikk(h => endre(h, typeof handling === 'function' ? handling(h.naa) : handling, nr));
  }, [setR]);
  const planlegg = useSamlet(settDrag);

  // Forhåndsvisningen tegnes fra mellomstørrelsen (rask). Stilene fra miniatyren. Filen som lagres, fra originalen.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const href = await lokalKilde(asset.id, 'preview');
        const d = await bildeStorrelse(href).catch(() => ({ w: asset.width ?? 1600, h: asset.height ?? 1200 }));
        if (alive) setKilde({ href, w: d.w, h: d.h });
      } catch (e) { if (alive) setFeil((e as Error).message || 'Kunne ikke hente bildet.'); }
      try {
        const m = await lokalKilde(asset.id, 'thumb');
        if (alive) setMini(m);
      } catch { /* stilene bruker forhåndsvisningen */ }
    })();
    return () => { alive = false; };
  }, [asset.id, asset.width, asset.height]);

  const endret = erEndret(r);
  const vis: R = original ? NY_REDIGERING : r;
  const g = vis.geometri;
  const beskjaer = fane === 'beskjaer' && !original;

  // Plassen til bildet, og størrelsen det tegnes i.
  const tegnet = useMemo(() => {
    if (!kilde || !flate.w) return null;
    const o = orientert(kilde.w, kilde.h, g.kvart);
    const u = beskjaer ? FULLT_UTSNITT : g.utsnitt;
    const iw = o.w * u.w;
    const ih = o.h * u.h;
    const k = Math.min((flate.w - LUFT * 2) / iw, (flate.h - LUFT * 2) / ih);
    return { w: Math.max(1, Math.round(iw * k)), h: Math.max(1, Math.round(ih * k)), o };
  }, [kilde, flate, g.kvart, g.utsnitt, beskjaer]);

  // ---------- Handlinger (stabile, så de memoiserte delene ikke tegnes på nytt) ----------

  const ref = useRef({ r, endret, lagrer, valgt, kilde });
  ref.current = { r, endret, lagrer, valgt, kilde };

  const settGeo = useCallback((f: (geo: Geometri) => Geometri) => setR((x) => ({ ...x, geometri: f(x.geometri) })), []);
  const startDrag = useCallback(() => { drag.current++; setDrar(true); }, []);
  const sluttDrag = useCallback(() => setDrar(false), []);

  const onJustering = useCallback((v: number) => {
    const navn = ref.current.valgt;
    planlegg((x) => (x.justering[navn] === v ? x : { ...x, justering: { ...x.justering, [navn]: v } }));
  }, [planlegg]);
  const onVinkel = useCallback((v: number) => planlegg((x) => (x.geometri.vinkel === v ? x : { ...x, geometri: { ...x.geometri, vinkel: v } })), [planlegg]);
  const onUtsnitt = useCallback((u: Utsnitt) => planlegg((x) => ({ ...x, geometri: { ...x.geometri, utsnitt: u } })), [planlegg]);

  const velgStil = useCallback((id: string) => {
    setR((x) => ({ ...x, stil: id === 'original' ? null : id, justering: medStil(id) }));
    dunk();
  }, []);

  const velgForhold = useCallback((f: Forhold) => {
    const k = ref.current.kilde;
    if (!k) return;
    settGeo((geo) => {
      const o = orientert(k.w, k.h, geo.kvart);
      const ratio = forholdTall(f, o.w / o.h);
      return { ...geo, forhold: f, utsnitt: f === 'fri' ? geo.utsnitt : utsnittForForhold(ratio, o.w, o.h) };
    });
    setVisForhold(false);
    dunk();
  }, [settGeo]);

  const roter = useCallback(() => { settGeo(roterVenstre); dunk(); }, [settGeo]);
  const speil = useCallback(() => { settGeo(speilvend); dunk(); }, [settGeo]);
  const rettOpp = useCallback(() => {
    settGeo((geo) => ({ ...NULL_GEOMETRI, kvart: geo.kvart, speil: geo.speil }));
    dunk(true);
  }, [settGeo]);
  const forbedre = useCallback(() => {
    // Trykk igjen for å slå av.
    setR((x) => (x.stil === 'forbedre' ? { ...x, stil: null, justering: NULL_JUSTERING } : { ...x, stil: 'forbedre', justering: { ...NULL_JUSTERING, ...FORBEDRE } }));
    dunk(true);
  }, []);
  const tilbakestill = useCallback(() => { setR(NY_REDIGERING); setVisForhold(false); dunk(true); }, []);

  const avbryt = useCallback(async () => {
    if (ref.current.lagrer) return;
    if (ref.current.endret) {
      dunk();
      const ok = await confirm('Forkast endringene?', 'Det du har endret i bildet, blir borte.', { ok: 'Forkast', cancel: 'Fortsett å redigere', danger: true });
      if (!ok) return;
    }
    onLukk();
  }, [onLukk]);

  const ferdig = useCallback(async (kopi = false) => {
    const { endret: e, lagrer: l, r: naa } = ref.current;
    if (!e || l) return;
    dunk();
    const valg = kopi ? 'kopi' : await choose('Lagre det redigerte bildet', [
      { value: 'kopi', label: 'Lagre som kopi', icon: 'duplicate', subtitle: 'Originalen blir som den er' },
      { value: 'erstatt', label: 'Erstatt originalen', icon: 'restore', subtitle: 'Originalen legges i papirkurven i 30 dager' },
    ]);
    if (valg !== 'kopi' && valg !== 'erstatt') return;
    setLagrer(true);
    try {
      const id = await lagreRedigert(asset, detail, naa, valg);
      dunk(true);
      toast(valg === 'kopi' ? 'Lagret som kopi' : 'Bildet er erstattet');
      onLagret(id, valg);
    } catch (err) {
      toast((err as Error).message || 'Kunne ikke lagre bildet.');
      setLagrer(false);
    }
  }, [asset, detail, onLagret]);

  // Tilbakeknappen på Android og Esc på web er det samme som Avbryt. En åpen dialog tar dem først.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { void avbryt(); return true; });
    if (Platform.OS !== 'web' || typeof window === 'undefined') return () => sub.remove();
    const tast = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || dialogApen()) return;
      e.preventDefault();
      e.stopPropagation();
      void avbryt();
    };
    window.addEventListener('keydown', tast, true);
    return () => { sub.remove(); window.removeEventListener('keydown', tast, true); };
  }, [avbryt]);

  const byttFane = (f: Fane) => {
    if (f === fane) return;
    setFane(f);
    setVisForhold(false);
    setOriginal(false);
    dunk();
  };

  const onFlate = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setFlate((x) => (x.w === width && x.h === height ? x : { w: width, h: height }));
  };
  const o = tegnet?.o;
  const ratio = o ? forholdTall(r.geometri.forhold, o.w / o.h) : null;
  const info = JUSTERINGER.find((j) => j.navn === valgt)!;
  const verdi = r.justering[valgt];

  return (
    <View style={[StyleSheet.absoluteFill, s.rot, android && { backgroundColor: u.lerret }]}>
      <StatusBar style="light" hidden={false} />
      {/* Øverst: Avbryt og Ferdig. Høyden er fast. */}
      {android ? <View style={[s.topp, { paddingTop: insets.top + 6, paddingHorizontal: 8, gap: 4 }]}>
        <Rund ikon="close" navn="Avbryt" handling={avbryt} />
        <View style={{ flex: 1 }}>{original && <T color={u.tekst} size={11}>Original</T>}</View>
        <Rund ikon="undo" navn="Angre" handling={() => settHistorikk(angre)} av={!historikk.foer.length} />
        <Rund ikon="undo" navn="Gjør om" speil handling={() => settHistorikk(gjenta)} av={!historikk.etter.length} />
        <Pressable accessibilityRole="button" disabled={!endret || lagrer} onPress={() => void ferdig(true)}
          style={{ backgroundColor: u.korall, minHeight: 44, borderRadius: 28, paddingHorizontal: 13, justifyContent: 'center', flexShrink: 1 }}>
          <T color={u.paKorall} size={14} weight="semibold" numberOfLines={1} adjustsFontSizeToFit>Lagre kopi</T>
        </Pressable>
        <Rund ikon="more" navn="Flere lagringsvalg" av={!endret || lagrer} handling={() => void ferdig()} />
      </View> : (
      <View style={[s.topp, { paddingTop: insets.top + 6 }]}>
        <TekstKapsel tekst="Avbryt" onPress={() => void avbryt()} disabled={lagrer} />
        <View style={s.toppMidt} pointerEvents="none">
          {original ? <Kicker color="#fff">Original</Kicker> : null}
        </View>
        <TekstKapsel tekst={lagrer ? 'Lagrer …' : 'Ferdig'} onPress={() => void ferdig()} fremhevet disabled={!endret || lagrer} />
      </View>

      )}
      {android && beskjaer && <View style={{ flexDirection: 'row', paddingHorizontal: 16, gap: 7, marginTop: 6 }}>
        <Rund ikon="restore" navn="Nullstill utsnitt" handling={rettOpp} />
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Sideforhold" onPress={() => setVisForhold(true)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 24, backgroundColor: u.panel, paddingHorizontal: 14 }}>
          <Icon name="crop" color={u.tekst} size={21} />
          <T color={u.tekst} size={14}>{forholdNavn(r.geometri.forhold)}</T>
          <Icon name="chevronDown" color={u.tekst} size={18} />
        </Pressable>
        <Rund ikon="flip" navn="Speilvend" handling={speil} />
        <Rund ikon="rotate" navn="Roter" handling={roter} />
      </View>}
      {android && visForhold && <ValgPanel tittel="Sideforhold" lukk={() => setVisForhold(false)}
        valg={androidForhold.map(f => ({ navn: forholdNavn(f), valgt: f === r.geometri.forhold, velg: () => velgForhold(f) }))} />}
      {android && sok && <ValgPanel sok tittel="Verktøy" lukk={() => visSok(false)} valg={[
        ...androidFaner.map(([id, navn]) => ({ navn, velg: () => { byttFane(id); visSok(false); } })),
        ...JUSTERINGER.map(j => ({ navn: j.tittel, velg: () => { setValgt(j.navn); byttFane('juster'); visSok(false); } })),
        { navn: 'Sideforhold', velg: () => { byttFane('beskjaer'); visSok(false); setVisForhold(true); } },
        ...STILER.map(x => ({ navn: x.navn, velg: () => { byttFane('stiler'); velgStil(x.id); visSok(false); } })),
      ]} />}
      {/* Bildet. Hold for å se originalen (ikke i Beskjær, der du drar i rammen). */}
      <Pressable style={s.flate} onLayout={onFlate} onLongPress={() => { setOriginal(true); dunk(); }} onPressOut={() => setOriginal(false)} delayLongPress={220}
        accessibilityLabel="Hold for å se originalen" disabled={beskjaer || lagrer}>
        {feil ? <T color={colors.dim} style={{ textAlign: 'center', paddingHorizontal: 24 }}>{feil}</T> : !kilde || !tegnet ? <ActivityIndicator color={colors.accent} /> : (
          <View style={{ width: tegnet.w, height: tegnet.h }}>
            <Forhandsvisning href={kilde.href} w={kilde.w} h={kilde.h} redigering={vis} bredde={tegnet.w} hoyde={tegnet.h} hele={beskjaer} utenSkarphet={drar} />
            {beskjaer ? (
              <Beskjaering utsnitt={r.geometri.utsnitt} bredde={tegnet.w} hoyde={tegnet.h} ratio={ratio} bildeW={tegnet.o.w} bildeH={tegnet.o.h}
                onChange={onUtsnitt} onStart={startDrag} onSlutt={sluttDrag} />
            ) : null}
          </View>
        )}
      </Pressable>

      {/* Kontrollene for fanen som er valgt. Tones inn når du bytter fane. */}
      <View style={s.panel}>
        <Inn key={fane}>
          {fane === 'auto' && kilde && <AutoKort href={mini ?? kilde.href} w={kilde.w} h={kilde.h} geometri={r.geometri} aktiv={r.stil} velg={velgStil} />}
          {fane === 'stiler' ? (
            kilde ? <Stiler href={mini ?? kilde.href} w={kilde.w} h={kilde.h} geometri={r.geometri} aktiv={r.stil ?? 'original'} onVelg={velgStil} /> : null
          ) : null}

          {fane === 'juster' ? (
            <View>
              <View style={s.verdiRad}>
                <Kicker color="rgba(242,242,238,0.7)">{info.tittel}</Kicker>
                <T size={13} mono color={verdi ? colors.gold : 'rgba(242,242,238,0.7)'} style={s.tall}>{medFortegn(verdi)}</T>
              </View>
              <Justeringer verdier={r.justering} valgt={valgt} onVelg={(n) => { if (n !== valgt) { setValgt(n); dunk(); } }} />
              <Hjul label={`Hjul for ${info.tittel.toLowerCase()}`} verdi={verdi} min={info.min} max={100} onChange={onJustering} onStart={startDrag} onSlutt={sluttDrag} />
            </View>
          ) : null}

          {fane === 'beskjaer' ? (
            <View>
              <View style={s.verdiRad}>
                <Kicker color="rgba(242,242,238,0.7)">Rett opp</Kicker>
                <T size={13} mono color={r.geometri.vinkel ? colors.gold : 'rgba(242,242,238,0.7)'} style={s.tall}>{`${medFortegn(r.geometri.vinkel)}°`}</T>
              </View>
              <Hjul label="Hjul for vinkel" verdi={r.geometri.vinkel} min={-45} max={45} onChange={onVinkel} onStart={startDrag} onSlutt={sluttDrag} />
              {android ? null : visForhold ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.forholdRad}>
                  {FORHOLD.map((f) => {
                    const aktiv = r.geometri.forhold === f.id;
                    return (
                      <Pressable key={f.id} onPress={() => velgForhold(f.id)} accessibilityRole="button" accessibilityState={{ selected: aktiv }} hitSlop={4}
                        style={({ pressed }) => [s.chip, aktiv && s.chipAktiv, pressed && s.trykket]}>
                        <T size={13} weight="semibold" color={aktiv ? colors.bgDeep : '#fff'}>{f.tittel}</T>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : (
                <View style={s.beskjaerRad}>
                  <RundKnapp icon="flip" label="Speilvend" onPress={speil} aktiv={r.geometri.speil} />
                  <RundKnapp icon="rotate" label="Roter 90°" onPress={roter} />
                  <Pressable onPress={() => { setVisForhold(true); dunk(); }} accessibilityRole="button" accessibilityLabel={`Sideforhold: ${forholdNavn(r.geometri.forhold)}`} hitSlop={4}
                    style={({ pressed }) => [s.chip, s.forholdKnapp, pressed && s.trykket]}>
                    <Icon name="crop" size={15} color="#fff" />
                    <T size={13} weight="semibold" color="#fff">{forholdNavn(r.geometri.forhold)}</T>
                    <Icon name="chevronDown" size={14} color="#fff" strokeWidth={2.2} />
                  </Pressable>
                  <Pressable onPress={rettOpp} accessibilityRole="button" accessibilityLabel="Tilbakestill rammen og vinkelen" hitSlop={4}
                    disabled={r.geometri.vinkel === 0 && erFullt(r.geometri.utsnitt)}
                    style={({ pressed }) => [s.chip, s.auto, pressed && s.trykket, r.geometri.vinkel === 0 && erFullt(r.geometri.utsnitt) && { opacity: 0.4 }]}>
                    <T size={12} weight="semibold" color={colors.gold}>Nullstill</T>
                  </Pressable>
                </View>
              )}
            </View>
          ) : null}

          {fane === 'verktoy' ? (
            <View style={s.verktoy}>
              <Verktoy icon="wand" tittel="Forbedre automatisk" onPress={forbedre} aktiv={r.stil === 'forbedre'} />
              <Verktoy icon="rotate" tittel="Roter 90°" onPress={roter} />
              <Verktoy icon="flip" tittel="Speilvend" onPress={speil} aktiv={r.geometri.speil} />
              <Verktoy icon="restore" tittel="Tilbakestill" onPress={tilbakestill} disabled={!endret} />
            </View>
          ) : null}
        </Inn>
      </View>

      {/* Fanelinja nederst. */}
      {android ? <View style={{ paddingBottom: Math.max(insets.bottom, 12), paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1, borderRadius: 36, backgroundColor: u.panel }}
          contentContainerStyle={{ flexGrow: 1, padding: 6 }}>
          {androidFaner.map(([id, navn]) => <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: fane === id }}
            onPress={() => byttFane(id)} style={{ minHeight: 46, paddingHorizontal: 14, flexGrow: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: fane === id ? u.korall : 'transparent', borderRadius: 28 }}>
            <T color={fane === id ? u.paKorall : u.tekst} size={14} weight="semibold">{navn}</T>
          </Pressable>)}
        </ScrollView>
        <Rund ikon="search" navn="Søk i verktøy" handling={() => visSok(true)} />
      </View> : <View style={[s.faner, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {/* Interaktivt glass på iOS 26: fanelinja svarer på trykk som systemets. */}
        <Glass strong interactive style={{ height: 58 }}>
          <View style={s.fanerRad}>
            {FANER.map((f) => {
              const aktiv = fane === f.id;
              return (
                <Pressable key={f.id} onPress={() => byttFane(f.id)} accessibilityRole="tab" accessibilityState={{ selected: aktiv }} trykk={!hasLiquidGlass}
                  accessibilityLabel={f.tittel} style={({ pressed }) => [s.fane, aktiv && s.faneAktiv, pressed && !aktiv && !hasLiquidGlass && s.trykket]}>
                  <Icon name={f.icon} size={20} color={aktiv ? colors.accent : '#fff'} />
                  <T size={10.5} weight={aktiv ? 'semibold' : 'medium'} color={aktiv ? colors.accent : 'rgba(242,242,238,0.85)'}>{f.tittel}</T>
                </Pressable>
              );
            })}
          </View>
        </Glass>
      </View>}

      {/* Mens bildet lagres: ingen trykk går gjennom. */}
      {lagrer ? (
        <View style={[StyleSheet.absoluteFill, s.lagrer]}>
          <View style={s.lagrerKort}>
            <ActivityIndicator color={colors.accent} />
            <T size={14} weight="medium" color="#fff">Lagrer bildet …</T>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const erFullt = (u: Utsnitt) => u.x === 0 && u.y === 0 && u.w === 1 && u.h === 1;

/** Tones inn (og glir litt opp) når fanen byttes. */
function Inn({ children }: { children: ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [v]);
  return (
    <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

/** Stilene som små bilder. Tegnes bare på nytt når beskjæringen eller valget endres, ikke når du justerer. */
const Stiler = memo(function Stiler({ href, w, h, geometri, aktiv, onVelg }: {
  href: string; w: number; h: number; geometri: Geometri; aktiv: string; onVelg: (id: string) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.stiler}>
      {STILER.map((st, i) => (
        <StilKort key={st.id} id={st.id} navn={st.navn} forslag={i === 1 || i === 2} href={href} w={w} h={h} geometri={geometri} aktiv={aktiv === st.id} onVelg={onVelg} />
      ))}
    </ScrollView>
  );
});

const StilKort = memo(function StilKort({ id, navn, forslag, href, w, h, geometri, aktiv, onVelg }: {
  id: string; navn: string; forslag: boolean; href: string; w: number; h: number; geometri: Geometri; aktiv: boolean; onVelg: (id: string) => void;
}) {
  const redigering = useMemo<R>(() => ({ geometri, stil: id, justering: medStil(id) }), [geometri, id]);
  return (
    <Pressable onPress={() => onVelg(id)} accessibilityRole="button" accessibilityLabel={`Stil: ${navn}`} accessibilityState={{ selected: aktiv }}
      style={({ pressed }) => [s.stil, pressed && s.trykket]}>
      <View style={[s.stilBilde, aktiv && s.stilAktiv]}>
        <Forhandsvisning href={href} w={w} h={h} bredde={68} hoyde={68} fyll utenSkarphet redigering={redigering} />
        {forslag ? <View style={s.forslag}><Icon name="sparkle" size={11} color={colors.gold} /></View> : null}
      </View>
      <T size={11.5} weight={aktiv ? 'semibold' : 'regular'} color={aktiv ? colors.accent : 'rgba(242,242,238,0.8)'} numberOfLines={1}>{navn}</T>
    </Pressable>
  );
});

/** Ikonene i Juster: hvit når valgt, gull ring når verdien er endret. */
const Justeringer = memo(function Justeringer({ verdier, valgt, onVelg }: { verdier: R['justering']; valgt: JusteringNavn; onVelg: (n: JusteringNavn) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.justeringer}>
      {JUSTERINGER.map((j) => {
        const v = verdier[j.navn];
        const aktiv = j.navn === valgt;
        return (
          <Pressable key={j.navn} onPress={() => onVelg(j.navn)} accessibilityRole="button" accessibilityLabel={j.tittel} accessibilityState={{ selected: aktiv }} hitSlop={3}
            style={({ pressed }) => [s.justering, aktiv && s.justeringAktiv, v !== 0 && !aktiv && { borderColor: colors.gold }, pressed && s.trykket]}>
            <Icon name={IKON[j.navn]} size={20} color={aktiv ? colors.bgDeep : v !== 0 ? colors.gold : '#fff'} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}, (a, b) => a.valgt === b.valgt && a.onVelg === b.onVelg && JUSTERINGER.every((j) => (a.verdier[j.navn] !== 0) === (b.verdier[j.navn] !== 0)));

function RundKnapp({ icon, label, onPress, aktiv }: { icon: IconName; label: string; onPress: () => void; aktiv?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: aktiv }} hitSlop={6}
      style={({ pressed }) => [s.rund, aktiv && s.rundAktiv, pressed && s.trykket]}>
      <Icon name={icon} size={19} color={aktiv ? colors.gold : '#fff'} />
    </Pressable>
  );
}

function Verktoy({ icon, tittel, onPress, disabled, aktiv }: { icon: IconName; tittel: string; onPress: () => void; disabled?: boolean; aktiv?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={tittel} accessibilityState={{ disabled, selected: aktiv }}
      style={({ pressed }) => [s.verktoyKnapp, pressed && s.trykket, disabled && { opacity: 0.35 }]}>
      <View style={[s.verktoyIkon, aktiv && s.rundAktiv]}><Icon name={icon} size={22} color={aktiv ? colors.gold : '#fff'} /></View>
      <T size={11.5} color={aktiv ? colors.gold : 'rgba(242,242,238,0.85)'} style={{ textAlign: 'center' }} numberOfLines={2}>{tittel}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  rot: { backgroundColor: colors.bg, zIndex: 20, elevation: 20 },
  topp: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10, paddingBottom: 4 },
  toppMidt: { flex: 1, alignItems: 'center' },
  flate: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  panel: { height: PANEL, justifyContent: 'center' },
  stiler: { paddingHorizontal: 14, gap: 10, alignItems: 'flex-start' },
  stil: { width: 72, alignItems: 'center', gap: 6 },
  stilBilde: { width: 72, height: 72, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  stilAktiv: { borderColor: colors.accent },
  forslag: { position: 'absolute', top: 4, right: 4, width: 18, height: 18, borderRadius: 9, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  verdiRad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 24 },
  tall: { minWidth: 36, textAlign: 'left' },
  justeringer: { paddingHorizontal: 14, gap: 10, paddingVertical: 8, minWidth: '100%', justifyContent: 'center' } as never,
  justering: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.22)' },
  justeringAktiv: { backgroundColor: '#fff', borderColor: '#fff' },
  beskjaerRad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 52, paddingHorizontal: 14 },
  forholdRad: { paddingHorizontal: 14, gap: 8, alignItems: 'center', height: 52, minWidth: '100%', justifyContent: 'center' } as never,
  chip: { height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' },
  chipAktiv: { backgroundColor: '#fff', borderColor: '#fff' },
  forholdKnapp: { flexDirection: 'row', gap: 6 },
  auto: { borderColor: 'rgba(240,196,106,0.5)' },
  rund: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  rundAktiv: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  trykket: { opacity: 0.6, transform: [{ scale: 0.96 }] },
  verktoy: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingHorizontal: 14 },
  verktoyKnapp: { width: 82, alignItems: 'center', gap: 7 },
  verktoyIkon: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  faner: { paddingHorizontal: 14, paddingTop: 6 },
  fanerRad: { flexDirection: 'row', alignItems: 'center', height: 58, paddingHorizontal: 4 },
  fane: { flex: 1, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', gap: 2 },
  faneAktiv: { backgroundColor: 'rgba(224,112,90,0.16)' },
  lagrer: { backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', zIndex: 5 },
  lagrerKort: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 14, borderRadius: 999, backgroundColor: colors.card3, borderWidth: 1, borderColor: colors.lineStrong },
});
