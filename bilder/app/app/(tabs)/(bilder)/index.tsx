import Animated, { interpolateColor, useAnimatedStyle } from 'react-native-reanimated';
import { BackupPanel, harPanel, useBackupPanel } from '../../../src/components/BackupPanel';
import { useFarger } from '../../../src/Palett';
import { useState } from 'react';
import { ipadTopp } from '../../../src/sidepanelLogikk';
import { useWindowDimensions, ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBackupStatus } from '../../../src/backup/engine';
import { statusTekst } from '../../../src/backup/nett';
import { createAlbum } from '../../../src/actions';
import { GlassTrykk } from '../../../src/components/Glass';
import { Icon, type IconName } from '../../../src/components/Icon';
import { MeAvatar } from '../../../src/components/SkjoldRing';
import { Notifications } from '../../../src/components/TopBar';
import { useIpadOppsett, useSidebarLayout } from '../../../src/components/layout';
import { RutenettMeny } from '../../../src/components/RutenettMeny';
import { antallTekst, STANDARD } from '../../../src/bibliotekFilterLogikk';
import { Ark } from '../../../src/components/Ark';
import { Feilgrense } from '../../../src/components/Feilgrense';
import { plussGrupper, type PlussId } from '../../../src/plussValg';
import { GlassKapsel, KapselKnapp, kapselBredde } from '../../../src/components/visning/Kontroller';
import { Memories, memoriesHeight } from '../../../src/components/Memories';
import { PhotoGrid } from '../../../src/components/PhotoGrid';
import { defaultActions, SelectionBar } from '../../../src/components/SelectionBar';
import { Empty, ErrorView, IconButton, Loading, T } from '../../../src/components/ui';
import { useBildetoppen, useRutenettvalg } from '../../../src/grid';
import { count } from '../../../src/format';
import { useApiVersion, useIsWide } from '../../../src/hooks';
import { select, useVelgModus } from '../../../src/store';
import { colors, oppsett, space } from '../../../src/theme';
import { useTimeline } from '../../../src/timeline';
import { useToppfelt, useToppfeltAktiv } from '../../../src/toppfelt';

const HEAD_H = 60;
/** iPad: stor tittel («Bibliotek») og antallet under. */
const HEAD_BRED = 88;
/** iPad med toppfeltet (som Filer-appen): bare backup-pillen står over minnene; tittelen og knappene er i toppfeltet. */
const HEAD_TOPPFELT = 52;
/** Knappene i toppfeltet (runde knapper, profilbildet og kapselen med Velg og «⋯») er like høye. */
const KNAPP_H = oppsett.toppKnapp;
/** Kapselen med Velg og «⋯» på iPad: bredden, så knappene ved siden av holder av plass til den. */
const KAPSEL_B = kapselBredde(2);

/**
 * Bilder-fanen: pillen med backup-status, +, varsler og profilbildet øverst, så minnekortene, og tidslinjen
 * med måned og dag som overskrifter (avkrysning per dag) i et tett rutenett med knipe-zoom.
 * Web og Android på brede skjermer: «Bilder» som tittel, og «Velg» i raden øverst.
 * iPad: stor tittel «Bibliotek» med antallet, og en glasskapsel som ligger fast øverst til høyre med «Velg»
 * og «⋯» (menyen for rutenettet: datoer, utvalgte bilder, dag/uke/måned og størrelse). Rutenettet har samme marg som tittelen,
 * med datopillen og årsskrubberen over bildene (PhotoGrid).
 * Tidslinjen viser alltid alle bildene, nyeste først. Filter og sortering («Skjermbilder», «Eldste først») ligger i Søk,
 * under søkefeltet (FilterBrikker). «Filtrer og sorter» i «⋯»-menyen åpner arket der.
 */
export default function Photos() {
  const t = useTimeline();
  const toppTrykk = useBildetoppen();
  const insets = useSafeAreaInsets(); // på iOS: fanens trygge område (TabStack)
  const sidebar = useSidebarLayout();
  const wide = useIsWide();
  const ipad = useIpadOppsett();
  const [plus, setPlus] = useState(false);
  const [meny, setMeny] = useState(false);
  const valg = useRutenettvalg();
  const velger = useVelgModus();
  useApiVersion();
  // iPad: «Bibliotek», antallet, Velg, «⋯», varsler og profilbildet står i toppfeltet til skallet.
  const toppfelt = useToppfeltAktiv();
  const { width } = useWindowDimensions();
  const topPad = toppfelt ? ipadTopp(width, false).hoyde : sidebar ? space.sm : insets.top;
  // På web står ikke backup-pillen der, og da trengs nesten ingen rad.
  const headH = toppfelt ? (Platform.OS === 'web' ? space.sm : HEAD_TOPPFELT) : ipad ? HEAD_BRED : HEAD_H;
  const panel = useBackupPanel(velger);
  const { andel } = panel;
  const bakgrunn = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(andel.value, [0, 1], [colors.bg, colors.card2]),
  }));
  const rund = useAnimatedStyle(() => ({ borderTopLeftRadius: 28 * andel.value, borderTopRightRadius: 28 * andel.value, paddingTop: 16 * andel.value }));
  const topH = topPad + headH + memoriesHeight(wide) + (panel.aapen ? panel.hoyde : 0);
  const antall = t.buckets.reduce((n, b) => n + b.count, 0);
  const antallLinje = antallTekst(antall, STANDARD, count);
  useToppfelt(toppfelt ? {
    tittel: 'Bibliotek',
    undertittel: t.buckets.length ? antallLinje : undefined,
    velg: { aktiv: velger, onPress: () => (velger ? select.clear() : select.start()) },
    ikoner: [{ icon: 'rutenettValg', label: 'Valg for rutenettet', onPress: () => setMeny(true), aktiv: meny }],
    fri: (
      <View style={s.buttons}>
        <Notifications glass onOpen={() => setPlus(false)} />
        <Pressable onPress={() => router.navigate('/innstillinger' as never)} accessibilityRole="button" accessibilityLabel="Konto og innstillinger">
          <MeAvatar size={KNAPP_H} />
              {panel.laster ? <View pointerEvents="none" style={s.opplasting}><Icon name="upload" size={13} color="#162641" /></View> : null}
        </Pressable>
      </View>
    ),
  } : null);

  const top = (
    <Animated.View style={[{ zIndex: 5 }, bakgrunn]}>
      <View style={[s.head, { paddingTop: topPad, height: topPad + headH }, ipad && s.headBred]}>
        {wide && !ipad ? <T weight="bold" size={26} style={{ letterSpacing: -0.5, marginRight: 12 }}>Bilder</T> : null}
        {ipad && !toppfelt ? (
          <View style={{ flexShrink: 1, marginRight: 12 }}>
            <T weight="extrabold" size={34} style={{ letterSpacing: -0.8 }} accessibilityRole="header" numberOfLines={1}>Bibliotek</T>
            <T size={14} weight="semibold" color={colors.dim}>{t.buckets.length ? antallLinje : ' '}</T>
          </View>
        ) : null}
        {!harPanel && wide ? null : <BackupPill aapen={panel.aapen} bytt={() => panel.bytt(!panel.aapen)} />}
        <View style={{ flex: 1 }} />
        {wide && !ipad ? (
          <IconButton icon="select" label="Velg bilder" onPress={() => select.start()} />
        ) : null}
        {/* +, varsler og profil: på telefon og iPad (der står Velg og «⋯» i glasskapselen til høyre, fast over
            rutenettet). Web og Android på brede skjermer har dem i toppstripa. */}
        {(!wide || ipad) && !toppfelt ? (
          // Vanlig rad (ikke GlassContainer): menyene under knappene skal ikke klippes av glasset.
          <View style={[s.buttons, ipad && { marginRight: KAPSEL_B + space.sm }]}>
            <RoundButton icon="plus" label="Legg til" onPress={() => setPlus(true)} />
            <Notifications glass onOpen={() => setPlus(false)} />
            <Pressable onPress={() => router.navigate('/innstillinger' as never)} accessibilityRole="button" accessibilityLabel="Konto og innstillinger">
              <MeAvatar size={KNAPP_H} />
              {panel.laster ? <View pointerEvents="none" style={s.opplasting}><Icon name="upload" size={13} color="#162641" /></View> : null}
            </Pressable>
          </View>
        ) : null}
      </View>
      {/* Minnene kommer fra serveren. Går noe galt der, skjules de, og tidslinjen virker. */}
      {harPanel ? <BackupPanel andel={andel} aapen={panel.aapen} marg={ipad ? oppsett.marg : oppsett.margSmal} /> : null}
      <Animated.View style={[{ backgroundColor: colors.bg, height: memoriesHeight(wide) }, rund]}>
        <Feilgrense navn="Minner" stille><Memories /></Feilgrense>
      </Animated.View>
    </Animated.View>
  );

  const ark = (
    <>
      <PlussArk apen={plus} onLukk={() => setPlus(false)} />
    </>
  );
  if (t.loading) return <View style={{ flex: 1 }}>{top}<Loading />{ark}</View>;
  if (t.error && !t.buckets.length) return <View style={{ flex: 1 }}>{top}<ErrorView message={t.error} />{ark}</View>;

  return (
    <View style={{ flex: 1 }}>
      <PhotoGrid
        toppTrykk={toppTrykk}
        panel={harPanel ? panel : undefined}
        buckets={t.buckets}
        lastVindu={t.lastVindu}
        top={top}
        topHeight={topH}
        valg={ipad ? valg : undefined}
        emptyView={<Empty icon="photos" title="Ingen bilder ennå" text="Slå på backup fra telefonen, legg til et bibliotek på serveren, eller hent bildene fra Immich under Administrasjon." />}
      />
      {ipad && !velger && !toppfelt ? (
        // Samme senterlinje og høyde som de runde knappene i raden (som står midt i toppfeltet).
        <View style={[s.flyt, { top: topPad + (headH - KNAPP_H) / 2 }]} pointerEvents="box-none">
          <GlassKapsel hoyde={KNAPP_H}>
            <KapselKnapp hoyde={KNAPP_H} icon="select" label="Velg bilder" onPress={() => select.start()} />
            <KapselKnapp hoyde={KNAPP_H} icon="more" label="Valg for rutenettet" onPress={() => setMeny(true)} aktiv={meny} />
          </GlassKapsel>
        </View>
      ) : null}
      {meny ? <RutenettMeny topp={toppfelt ? topPad + space.xs : topPad + (headH + KNAPP_H) / 2 + space.sm} hoyre={oppsett.marg} onLukk={() => setMeny(false)} onFiltre={() => { setMeny(false); router.navigate({ pathname: '/utforsk', params: { filtre: '1' } } as never); }} /> : null}
      <SelectionBar actions={defaultActions(t.lookup)} />
      {ark}
    </View>
  );
}

function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <GlassTrykk onPress={onPress} style={s.round} innhold={s.roundInner} accessibilityRole="button" accessibilityLabel={label}>
      <Icon name={icon} size={21} color={colors.text} />
    </GlassTrykk>
  );
}

/**
 * «+»: arket som glir opp fra bunnen. «Lag nytt» (album) og «Hent bilder» (backup eller opplasting, og velg bilder).
 * Arket lukker seg helt før handlingen kjøres, så dialogen for nytt album kan vises.
 */
function PlussArk({ apen, onLukk }: { apen: boolean; onLukk: () => void }) {
  const colors = useFarger();
  const kjor: Record<PlussId, () => void> = {
    album: () => void createAlbum(),
    backup: () => router.navigate('/backup' as never),
    velg: () => select.start(),
  };
  return (
    <Ark apen={apen} onLukk={onLukk} etikett="Legg til">
      {(lukk) => plussGrupper(Platform.OS === 'web').map((g, i) => (
        <View key={g.tittel} style={[s.gruppe, i > 0 && s.skille]} accessibilityRole="menu">
          <T mono size={11.5} color={colors.dim} style={s.gruppeTittel} accessibilityRole="header">{g.tittel.toUpperCase()}</T>
          {g.valg.map((v) => (
            <Pressable key={v.id} onPress={() => lukk(kjor[v.id])} accessibilityRole="menuitem" accessibilityLabel={v.tittel} accessibilityHint={v.undertekst}
              style={(st) => [s.rad, (st.pressed || (st as { hovered?: boolean }).hovered) && s.radTrykket]}>
              <View style={[s.radIkon, { backgroundColor: colors.accentSoft }]}><Icon name={v.icon} size={20} color={colors.accent} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={15.5} weight="medium" numberOfLines={1}>{v.tittel}</T>
                <T size={12.5} color={colors.dim} numberOfLines={1}>{v.undertekst}</T>
              </View>
            </Pressable>
          ))}
        </View>
      ))}
    </Ark>
  );
}

/** Pillen øverst: «Laster opp bilder …», «Synk satt på pause», «Alt er tatt vare på» eller «Backup er av». */
function BackupPill({ aapen, bytt }: { aapen: boolean; bytt: () => void }) {
  const colors = useFarger();
  const b = useBackupStatus();
  let icon: IconName | 'spin' = 'backup';
  let text: string;
  let color: string = colors.text;
  if (!harPanel) { icon = 'upload'; text = 'Last opp bilder'; }
  else if (!b.enabled) { icon = 'cloud'; text = 'Backup er av'; color = colors.dim; }
  else if (b.state === 'running' || b.state === 'checking') { icon = 'spin'; text = statusTekst(b); }
  else if (b.state === 'waiting') { icon = 'pauseCircle'; text = statusTekst(b); color = colors.gold; }
  else if (b.state === 'error') { icon = 'info'; text = 'Backup feilet'; color = colors.danger; }
  else if (b.remaining) { icon = 'backup'; text = statusTekst(b); if (b.deferred >= b.remaining) color = colors.gold; }
  else { icon = 'check'; text = 'Alt er tatt vare på'; color = colors.ok; }
  if (aapen) return <GlassTrykk onPress={bytt} accessibilityRole="button" accessibilityLabel="Lukk backup" style={s.round} innhold={s.roundInner}>
    <Icon name="chevronUp" size={20} color={colors.text} />
  </GlassTrykk>;
  return (
    <GlassTrykk onPress={harPanel ? bytt : () => router.navigate('/backup' as never)} style={s.pill} innhold={s.pillInner} accessibilityRole="button" accessibilityLabel={`${text}. Åpne backup`}>
      {icon === 'spin' ? <ActivityIndicator size="small" color={colors.accent} style={{ transform: [{ scale: 0.8 }] }} /> : <Icon name={icon} size={16} color={color} />}
      <T size={12.5} weight="medium" numberOfLines={1} color={colors.text}>{text}</T>
    </GlassTrykk>
  );
}

const s = StyleSheet.create({
  opplasting: { position: 'absolute', right: 0, bottom: 0, padding: 2, backgroundColor: '#a8c7fa', borderRadius: 10, borderWidth: 1, borderColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: oppsett.margSmal, gap: space.sm, zIndex: 10 },
  // iPad: tittelen, minnene, overskriftene og rutenettet har samme marg (oppsett.marg), også kapselen til høyre.
  headBred: { paddingHorizontal: oppsett.marg },
  flyt: { position: 'absolute', right: oppsett.marg, zIndex: 20 },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  round: { width: KNAPP_H, height: KNAPP_H, alignItems: 'center', justifyContent: 'center' },
  roundInner: { width: KNAPP_H, height: KNAPP_H, alignItems: 'center', justifyContent: 'center' },
  pill: { height: 36, flexShrink: 1 },
  pillInner: { height: 36, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 11, paddingRight: 14 },
  gruppe: { paddingHorizontal: 8, paddingBottom: 6 },
  skille: { marginTop: 4, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.14)' },
  gruppeTittel: { letterSpacing: 1.2, paddingHorizontal: 12, marginBottom: 4 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
  radTrykket: { backgroundColor: 'rgba(255,255,255,0.08)' },
  radIkon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
});
