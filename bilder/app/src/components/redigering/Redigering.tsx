import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  FORBEDRE, JUSTERINGER, NULL_GEOMETRI, NULL_JUSTERING, NY_REDIGERING, STILER, erEndret, forholdTall, medStil, orientert,
  roterVenstre, speilvend, utsnittForForhold, type Forhold, type JusteringNavn, type Redigering as R,
} from '../../redigering/justering';
import { bildeStorrelse, lokalKilde } from '../../redigering/kilde';
import { toast } from '../../store';
import { colors } from '../../theme';
import type { Asset, AssetDetail } from '../../types';
import { choose, confirm } from '../Dialog';
import { Glass } from '../Glass';
import { Icon, type IconName } from '../Icon';
import { Kicker, T } from '../ui';
import { GlassKnapp, TekstKapsel } from '../visning/Kontroller';
import { Beskjaering } from './Beskjaering';
import { Forhandsvisning } from './Forhandsvisning';
import { dunk, Hjul } from './Hjul';
import { lagreRedigert } from './lagre';

// Redigeringen: Stiler, Juster, Beskjær og Verktøy, med Avbryt og Ferdig øverst.
// Hold fingeren på bildet for å se originalen. Ferdig er nedtonet til noe er endret.

type Fane = 'stiler' | 'juster' | 'beskjaer' | 'verktoy';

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

const forholdNavn = (f: Forhold) => FORHOLD.find((x) => x.id === f)?.tittel ?? f;

export function Redigering({ asset, detail, onLukk, onLagret }: {
  asset: Asset; detail: AssetDetail | null; onLukk: () => void; onLagret: (nyId: string, modus: 'kopi' | 'erstatt') => void;
}) {
  const insets = useSafeAreaInsets();
  const [kilde, setKilde] = useState<{ href: string; w: number; h: number } | null>(null);
  const [feil, setFeil] = useState<string | null>(null);
  const [r, setR] = useState<R>(NY_REDIGERING);
  const [fane, setFane] = useState<Fane>('juster');
  const [valgt, setValgt] = useState<JusteringNavn>('eksponering');
  const [visForhold, setVisForhold] = useState(false);
  const [original, setOriginal] = useState(false);
  const [lagrer, setLagrer] = useState(false);
  const [flate, setFlate] = useState({ w: 0, h: 0 });

  // Forhåndsvisningen tegnes fra mellomstørrelsen (rask). Filen som lagres, tegnes fra originalen.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const href = await lokalKilde(asset.id, 'preview');
        const d = await bildeStorrelse(href).catch(() => ({ w: asset.width ?? 1600, h: asset.height ?? 1200 }));
        if (alive) setKilde({ href, w: d.w, h: d.h });
      } catch (e) { if (alive) setFeil((e as Error).message); }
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
    const u = beskjaer ? { w: 1, h: 1 } : g.utsnitt;
    const iw = o.w * u.w;
    const ih = o.h * u.h;
    const pad = beskjaer ? 28 : 8;
    const k = Math.min((flate.w - pad * 2) / iw, (flate.h - pad * 2) / ih);
    return { w: Math.max(1, Math.round(iw * k)), h: Math.max(1, Math.round(ih * k)), o };
  }, [kilde, flate, g.kvart, g.utsnitt, beskjaer]);

  const settJustering = (navn: JusteringNavn, v: number) => setR((x) => ({ ...x, justering: { ...x.justering, [navn]: v } }));
  const settGeo = (f: (geo: R['geometri']) => R['geometri']) => setR((x) => ({ ...x, geometri: f(x.geometri) }));

  const velgForhold = (f: Forhold) => {
    if (!kilde) return;
    settGeo((geo) => {
      const o = orientert(kilde.w, kilde.h, geo.kvart);
      const ratio = forholdTall(f, o.w / o.h);
      return { ...geo, forhold: f, utsnitt: f === 'fri' ? geo.utsnitt : utsnittForForhold(ratio, o.w, o.h) };
    });
    dunk();
  };

  const avbryt = async () => {
    if (endret && !(await confirm('Forkaste endringene?', 'Bildet blir som det var.', { ok: 'Forkast', cancel: 'Fortsett å redigere', danger: true }))) return;
    onLukk();
  };

  const ferdig = async () => {
    if (!endret || lagrer) return;
    const valg = await choose('Lagre det redigerte bildet', [
      { value: 'kopi', label: 'Lagre som kopi', icon: 'duplicate', subtitle: 'Originalen blir som den er' },
      { value: 'erstatt', label: 'Erstatt originalen', icon: 'restore', subtitle: 'Originalen legges i papirkurven i 30 dager' },
    ]);
    if (valg !== 'kopi' && valg !== 'erstatt') return;
    setLagrer(true);
    try {
      const id = await lagreRedigert(asset, detail, r, valg);
      toast(valg === 'kopi' ? 'Lagret som kopi' : 'Bildet er erstattet');
      onLagret(id, valg);
    } catch (e) {
      toast((e as Error).message || 'Kunne ikke lagre bildet.');
      setLagrer(false);
    }
  };

  const onFlate = (e: LayoutChangeEvent) => setFlate({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  const o = tegnet?.o;
  const ratio = o ? forholdTall(r.geometri.forhold, o.w / o.h) : null;
  const info = JUSTERINGER.find((j) => j.navn === valgt)!;

  return (
    <View style={[StyleSheet.absoluteFill, s.rot]}>
      <StatusBar style="light" />
      {/* Øverst: Avbryt og Ferdig, og verktøyene for beskjæring. */}
      <View style={[s.topp, { paddingTop: insets.top + 6 }]}>
        <TekstKapsel tekst="Avbryt" onPress={avbryt} />
        <View style={s.toppMidt}>
          {fane === 'beskjaer' ? (
            <>
              <Pressable onPress={() => setVisForhold((v) => !v)} accessibilityRole="button" accessibilityLabel={`Sideforhold: ${forholdNavn(r.geometri.forhold)}`}>
                <Glass interactive style={{ height: 36 }}>
                  <View style={s.forholdKnapp}>
                    <T size={13.5} weight="semibold" color="#fff">{forholdNavn(r.geometri.forhold)}</T>
                    <Icon name="chevronDown" size={15} color="#fff" strokeWidth={2.2} />
                  </View>
                </Glass>
              </Pressable>
            </>
          ) : null}
        </View>
        <TekstKapsel tekst={lagrer ? 'Lagrer …' : 'Ferdig'} onPress={ferdig} fremhevet disabled={!endret || lagrer} />
      </View>
      {fane === 'beskjaer' ? (
        <View style={s.toppVerktoy}>
          <GlassKnapp icon="flip" label="Speilvend" size={19} onPress={() => { settGeo(speilvend); dunk(); }} style={s.liten} />
          <GlassKnapp icon="rotate" label="Roter 90°" size={19} onPress={() => { settGeo(roterVenstre); dunk(); }} style={s.liten} />
        </View>
      ) : null}

      {/* Bildet. */}
      <Pressable style={s.flate} onLayout={onFlate} onLongPress={() => setOriginal(true)} onPressOut={() => setOriginal(false)} delayLongPress={220}
        accessibilityLabel="Hold for å se originalen" disabled={beskjaer}>
        {feil ? <T color={colors.dim}>{feil}</T> : !kilde || !tegnet ? <ActivityIndicator color={colors.accent} /> : (
          <View style={{ width: tegnet.w, height: tegnet.h }}>
            <Forhandsvisning href={kilde.href} w={kilde.w} h={kilde.h} redigering={vis} bredde={tegnet.w} hoyde={tegnet.h} hele={beskjaer} />
            {beskjaer ? (
              <Beskjaering utsnitt={r.geometri.utsnitt} bredde={tegnet.w} hoyde={tegnet.h} ratio={ratio} bildeW={tegnet.o.w} bildeH={tegnet.o.h}
                onChange={(u) => settGeo((geo) => ({ ...geo, utsnitt: u }))} />
            ) : null}
          </View>
        )}
        {original ? <View style={s.originalMerke}><Kicker color="#fff">Original</Kicker></View> : null}
      </Pressable>

      {/* Kontrollene for fanen som er valgt. */}
      <View style={s.panel}>
        {fane === 'stiler' && kilde ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.stiler}>
            {STILER.map((st, i) => {
              const aktiv = (r.stil ?? 'original') === st.id;
              return (
                <Pressable key={st.id} onPress={() => { setR((x) => ({ ...x, stil: st.id === 'original' ? null : st.id, justering: medStil(st.id) })); dunk(); }}
                  accessibilityRole="button" accessibilityLabel={`Stil: ${st.navn}`} accessibilityState={{ selected: aktiv }} style={s.stil}>
                  <View style={[s.stilBilde, aktiv && s.stilAktiv]}>
                    <Forhandsvisning href={kilde.href} w={kilde.w} h={kilde.h} bredde={68} hoyde={68} fyll utenSkarphet
                      redigering={{ ...r, stil: st.id, justering: medStil(st.id) }} />
                    {i === 1 || i === 2 ? <View style={s.forslag}><Icon name="sparkle" size={11} color={colors.gold} /></View> : null}
                  </View>
                  <T size={11.5} weight={aktiv ? 'semibold' : 'regular'} color={aktiv ? colors.accent : 'rgba(242,242,238,0.8)'} numberOfLines={1}>{st.navn}</T>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {fane === 'juster' ? (
          <View>
            <View style={s.verdiRad}>
              <Kicker color="rgba(242,242,238,0.7)">{info.tittel}</Kicker>
              <T size={13} mono color={r.justering[valgt] ? colors.gold : 'rgba(242,242,238,0.7)'}>{r.justering[valgt] > 0 ? `+${r.justering[valgt]}` : r.justering[valgt]}</T>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.justeringer}>
              {JUSTERINGER.map((j) => {
                const v = r.justering[j.navn];
                const aktiv = j.navn === valgt;
                return (
                  <Pressable key={j.navn} onPress={() => { setValgt(j.navn); dunk(); }} accessibilityRole="button" accessibilityLabel={j.tittel} accessibilityState={{ selected: aktiv }}
                    style={[s.justering, aktiv && s.justeringAktiv, v !== 0 && !aktiv && { borderColor: colors.gold }]}>
                    <Icon name={IKON[j.navn]} size={20} color={aktiv ? colors.bgDeep : v !== 0 ? colors.gold : '#fff'} />
                  </Pressable>
                );
              })}
            </ScrollView>
            <Hjul label={`Hjul for ${info.tittel.toLowerCase()}`} verdi={r.justering[valgt]} min={info.min} max={100} onChange={(v) => settJustering(valgt, v)} />
          </View>
        ) : null}

        {fane === 'beskjaer' ? (
          visForhold ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.forholdRad}>
              {FORHOLD.map((f) => {
                const aktiv = r.geometri.forhold === f.id;
                return (
                  <Pressable key={f.id} onPress={() => velgForhold(f.id)} accessibilityRole="button" accessibilityState={{ selected: aktiv }}
                    style={[s.chip, aktiv && s.chipAktiv]}>
                    <T size={13} weight="semibold" color={aktiv ? colors.bgDeep : '#fff'}>{f.tittel}</T>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <View>
              <View style={s.verdiRad}>
                <Pressable onPress={() => { settGeo(() => ({ ...NULL_GEOMETRI, kvart: r.geometri.kvart, speil: r.geometri.speil, utsnitt: { x: 0, y: 0, w: 1, h: 1 } })); dunk(true); }}
                  accessibilityRole="button" accessibilityLabel="Auto: tilbakestill rammen og vinkelen"
                  style={[s.auto, r.geometri.vinkel === 0 && r.geometri.utsnitt.w === 1 && r.geometri.utsnitt.h === 1 && s.autoPa]}>
                  <T size={11} weight="bold" color={colors.gold} style={{ letterSpacing: 1.2 }}>AUTO</T>
                </Pressable>
                <Kicker color="rgba(242,242,238,0.7)">Rett opp</Kicker>
                <T size={13} mono color={r.geometri.vinkel ? colors.gold : 'rgba(242,242,238,0.7)'}>{`${r.geometri.vinkel > 0 ? '+' : ''}${r.geometri.vinkel}°`}</T>
              </View>
              <Hjul label="Hjul for vinkel" verdi={r.geometri.vinkel} min={-45} max={45} onChange={(v) => settGeo((geo) => ({ ...geo, vinkel: v }))} />
            </View>
          )
        ) : null}

        {fane === 'verktoy' ? (
          <View style={s.verktoy}>
            <Verktoy icon="wand" tittel="Forbedre automatisk" onPress={() => { setR((x) => ({ ...x, stil: 'forbedre', justering: { ...NULL_JUSTERING, ...FORBEDRE } })); dunk(true); }} />
            <Verktoy icon="rotate" tittel="Roter 90°" onPress={() => { settGeo(roterVenstre); dunk(); }} />
            <Verktoy icon="flip" tittel="Speilvend" onPress={() => { settGeo(speilvend); dunk(); }} />
            <Verktoy icon="restore" tittel="Tilbakestill" onPress={() => { setR(NY_REDIGERING); dunk(true); }} disabled={!endret} />
          </View>
        ) : null}
      </View>

      {/* Fanelinja nederst. */}
      <View style={[s.faner, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Glass interactive strong style={{ height: 58 }}>
          <View style={s.fanerRad}>
            {FANER.map((f) => {
              const aktiv = fane === f.id;
              return (
                <Pressable key={f.id} onPress={() => { setFane(f.id); setVisForhold(false); }} accessibilityRole="tab" accessibilityState={{ selected: aktiv }}
                  accessibilityLabel={f.tittel} style={[s.fane, aktiv && s.faneAktiv]}>
                  <Icon name={f.icon} size={20} color={aktiv ? colors.accent : '#fff'} />
                  <T size={10.5} weight={aktiv ? 'semibold' : 'medium'} color={aktiv ? colors.accent : 'rgba(242,242,238,0.85)'}>{f.tittel}</T>
                </Pressable>
              );
            })}
          </View>
        </Glass>
      </View>
    </View>
  );
}

function Verktoy({ icon, tittel, onPress, disabled }: { icon: IconName; tittel: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={tittel} style={(st) => [s.verktoyKnapp, st.pressed && { opacity: 0.7 }, disabled && { opacity: 0.35 }]}>
      <Glass interactive style={s.verktoyIkon}><View style={s.verktoyIkonInner}><Icon name={icon} size={22} color="#fff" /></View></Glass>
      <T size={11.5} color="rgba(242,242,238,0.85)" style={{ textAlign: 'center' }} numberOfLines={2}>{tittel}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  rot: { backgroundColor: '#000', zIndex: 20 },
  topp: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10 },
  toppMidt: { flex: 1, alignItems: 'center' },
  toppVerktoy: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, paddingHorizontal: 14, paddingTop: 10 },
  liten: { transform: [{ scale: 0.86 }] },
  forholdKnapp: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, paddingHorizontal: 14 },
  flate: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  originalMerke: { position: 'absolute', top: 12, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  panel: { minHeight: 132, justifyContent: 'center', paddingTop: 6 },
  stiler: { paddingHorizontal: 14, gap: 10, alignItems: 'flex-start' },
  stil: { width: 72, alignItems: 'center', gap: 6 },
  stilBilde: { width: 72, height: 72, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  stilAktiv: { borderColor: colors.accent },
  forslag: { position: 'absolute', top: 4, right: 4, width: 18, height: 18, borderRadius: 9, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  verdiRad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 26 },
  justeringer: { paddingHorizontal: 14, gap: 10, paddingVertical: 8, minWidth: '100%', justifyContent: 'center' } as never,
  justering: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.22)' },
  justeringAktiv: { backgroundColor: '#fff', borderColor: '#fff' },
  forholdRad: { paddingHorizontal: 14, gap: 8, alignItems: 'center', minWidth: '100%', justifyContent: 'center' } as never,
  chip: { height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' },
  chipAktiv: { backgroundColor: '#fff', borderColor: '#fff' },
  auto: { height: 24, paddingHorizontal: 9, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(240,196,106,0.5)', justifyContent: 'center', marginRight: 6 },
  autoPa: { backgroundColor: 'rgba(240,196,106,0.16)' },
  verktoy: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingHorizontal: 14 },
  verktoyKnapp: { width: 82, alignItems: 'center', gap: 7 },
  verktoyIkon: { width: 54, height: 54 },
  verktoyIkonInner: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  faner: { paddingHorizontal: 14, paddingTop: 8 },
  fanerRad: { flexDirection: 'row', alignItems: 'center', height: 58, paddingHorizontal: 4 },
  fane: { flex: 1, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', gap: 2 },
  faneAktiv: { backgroundColor: 'rgba(255,255,255,0.10)' },
});

