import { ScrollView } from 'react-native';
import { MaterialHandling } from '../../../src/components/MaterialHandling';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { BackupPanel, harPanel, useBackupPanel } from '../../../src/components/BackupPanel';
import { useFarger } from '../../../src/Palett';
import { useFold, useSidepanelPlass } from '../../../src/components/layout';
import { AlbumPanel } from '../../../src/components/AlbumPanel';
import { useState, useEffect } from 'react';
import { ipadTopp } from '../../../src/ipadTopp';
import { useWindowDimensions, Platform, StyleSheet, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createAlbum } from '../../../src/actions';
import { GlassTrykk } from '../../../src/components/Glass';
import { Icon, type IconName } from '../../../src/components/Icon';
import { Wordmark } from '../../../src/components/Brand';
import { BackupProfil, WebProfil } from '../../../src/components/BackupProfil';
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
/** iPad med toppfeltet (som Filer-appen): plass til lukkeknappen når backup er åpen. */
const HEAD_TOPPFELT = 52;
/** Knappene i toppfeltet (runde knapper, profilbildet og kapselen med Velg og «⋯») er like høye. */
const KNAPP_H = oppsett.toppKnapp;
/** Kapselen med Velg og «⋯» på iPad: bredden, så knappene ved siden av holder av plass til den. */
const KAPSEL_B = kapselBredde(2);

/**
 * Bilder-fanen: +, varsler og profilbildet med backupstatus øverst, så minnekortene, og tidslinjen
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
  const fold = useFold();
  const [album, visAlbum] = useState(false);
  const { width } = useWindowDimensions();
  const plass = width - useSidepanelPlass();
  const kanDele = fold && velger && plass >= 540;
  const delt = kanDele && album;
  const panelBredde = Math.min(320, Math.round(plass * 0.46));
  useEffect(() => { if (!kanDele) visAlbum(false); }, [kanDele]);
  useApiVersion();
  // På iPad viser skallet ordmerket og knappene. Antallet følger tidslinjen.
  const toppfelt = useToppfeltAktiv();
  // Reserver plass til +, varsler og profil, også på smale Fold-skjermer.
  const visMerke = harPanel && !wide && !ipad && !sidebar && !toppfelt;
  const merkeBredde = width - 2 * oppsett.margSmal - 3 * KNAPP_H - 4 * space.sm;
  const topPad = toppfelt ? ipadTopp(width).hoyde : sidebar ? space.sm : insets.top;
  const panel = useBackupPanel(velger, toppTrykk);
  const headH = toppfelt ? (panel.aapen ? HEAD_TOPPFELT : space.sm) : ipad ? HEAD_BRED : HEAD_H;
  const { andel } = panel;
  const bakgrunn = { backgroundColor: panel.aapen && !sidebar ? colors.card2 : colors.bg };
  const rund = useAnimatedStyle(() => ({ borderTopLeftRadius: 28 * andel.value, borderTopRightRadius: 28 * andel.value, paddingTop: 16 * andel.value }));
  const telleHoyde = ipad && t.buckets.length ? 28 : 0;
  const topH = topPad + headH + telleHoyde + memoriesHeight(wide) + (panel.aapen ? panel.hoyde : 0);
  const antall = t.buckets.reduce((n, b) => n + b.count, 0);
  const antallLinje = antallTekst(antall, STANDARD, count);
  const profil = harPanel ? <BackupProfil size={KNAPP_H} onBackup={toppfelt ? undefined : () => panel.bytt(!panel.aapen)} /> : (
    <Pressable onPress={() => router.navigate('/innstillinger' as never)} accessibilityRole="button" accessibilityLabel="Konto og innstillinger">
      <WebProfil size={KNAPP_H} />
    </Pressable>
  );
  useToppfelt(toppfelt ? {
    tittel: 'Skjold Bilder',
    velg: velger ? { aktiv: true, onPress: () => select.clear() } : undefined,
    ikoner: [{ icon: 'rutenettValg', label: 'Valg for rutenettet', onPress: () => setMeny(true), aktiv: meny }],
    fri: (
      <View style={s.buttons}>
        <Notifications glass onOpen={() => setPlus(false)} />
        {profil}
      </View>
    ),
  } : null);

  const top = (
    <Animated.View style={[{ zIndex: 5 }, bakgrunn]}>
      <View style={[s.head, { paddingTop: topPad, height: topPad + headH }, ipad && s.headBred]}>
        {wide && !ipad ? <T weight="bold" size={26} style={{ letterSpacing: -0.5, marginRight: 12 }}>Bilder</T> : null}
        {ipad && !toppfelt ? (
          <View style={{ flexShrink: 1, marginRight: 12 }}>
            <Wordmark size={23} />
          </View>
        ) : null}
        {visMerke ? (
          <Pressable disabled={!panel.aapen} onPress={() => panel.bytt(false)}
            accessibilityRole={panel.aapen ? 'button' : 'header'}
            accessibilityLabel={panel.aapen ? 'Skjold Bilder, lukk backup' : 'Skjold Bilder'}
            style={{ maxWidth: merkeBredde, flexShrink: 1, minHeight: KNAPP_H, justifyContent: 'center' }}>
            <Wordmark size={Math.min(21, Math.max(12, merkeBredde / 9.4))} />
          </Pressable>
        ) : panel.aapen ? <RoundButton icon="chevronUp" label="Lukk backup" onPress={() => panel.bytt(false)} /> : null}
        {!harPanel && !wide ? <RoundButton icon="upload" label="Last opp bilder" onPress={() => router.navigate('/backup' as never)} /> : null}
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
            {profil}
          </View>
        ) : null}
      </View>
      {/* Minnene kommer fra serveren. Går noe galt der, skjules de, og tidslinjen virker. */}
      {harPanel ? <BackupPanel andel={andel} aapen={panel.aapen} marg={ipad ? oppsett.marg : oppsett.margSmal} /> : null}
      <Animated.View style={[{ backgroundColor: colors.bg, height: memoriesHeight(wide) }, rund]}>
        <Feilgrense navn="Minner" stille><Memories /></Feilgrense>
      </Animated.View>
      {telleHoyde > 0 && (
        <View style={{ height: telleHoyde, paddingHorizontal: oppsett.marg, alignItems: 'flex-end', justifyContent: 'center', backgroundColor: colors.bg }}>
          <T size={14} weight="semibold" color={colors.dim} numberOfLines={1} adjustsFontSizeToFit>{antallLinje}</T>
        </View>
      )}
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
      <View style={{ flex: 1, marginRight: delt ? panelBredde + 20 : 0 }}>
      <PhotoGrid
        kolonner={delt ? 3 : undefined}
        toppTrykk={toppTrykk}
        panel={harPanel ? panel : undefined}
        buckets={t.buckets}
        lastVindu={t.lastVindu}
        top={delt ? <View style={{ height: 74 }} /> : top}
        topHeight={delt ? 74 : topH}
        showMonths={!delt}
        valg={ipad ? valg : undefined}
        emptyView={<Empty icon="photos" title="Ingen bilder ennå" text="Slå på backup fra telefonen, legg til et bibliotek på serveren, eller hent bildene fra Immich under Administrasjon." />}
      />
      </View>
      {delt && <AlbumPanel bredde={panelBredde} lukk={() => visAlbum(false)} />}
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
      <SelectionBar albumApent={delt} lukkAlbum={() => visAlbum(false)} hentAlle={t.hentAlle}
        actions={defaultActions(t.lookup).map(a => kanDele && a.icon === 'album' ? { ...a, run: () => visAlbum(!delt) } : a)} />
      {ark}
    </View>
  );
}

function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  if (Platform.OS === 'android' && icon === 'plus') return <MaterialHandling ikon="add" label={label} onPress={onPress} størrelse={KNAPP_H} />;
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
      {(lukk) => Platform.OS === 'android' ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}>
          <T size={27} weight="semibold" style={{ marginBottom: 16 }}>Legg til</T>
          <View style={{ gap: 3, borderRadius: 24, overflow: 'hidden' }}>
            {plussGrupper(false).flatMap(g => g.valg).map(v => (
              <Pressable key={v.id} accessibilityRole="button" onPress={() => lukk(kjor[v.id])}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 5, padding: 16, backgroundColor: '#363337' }}>
                <Icon name={v.icon} color="#ffc0af" size={22} />
                <View style={{ flex: 1, gap: 3 }}>
                  <T weight="semibold" size={14}>{v.id === 'album' ? 'Nytt album' : v.tittel}</T>
                  <T size={12} color="#cdc5c4">{v.undertekst}</T>
                </View>
                <Icon name="chevronRight" size={18} color="#cdc5c4" />
              </Pressable>
            ))}
          </View>
        </ScrollView>
      ) : plussGrupper(Platform.OS === 'web').map((g, i) => (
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

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: oppsett.margSmal, gap: space.sm, zIndex: 10 },
  // iPad: tittelen, minnene, overskriftene og rutenettet har samme marg (oppsett.marg), også kapselen til høyre.
  headBred: { paddingHorizontal: oppsett.marg },
  flyt: { position: 'absolute', right: oppsett.marg, zIndex: 20 },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  round: { width: KNAPP_H, height: KNAPP_H, alignItems: 'center', justifyContent: 'center' },
  roundInner: { width: KNAPP_H, height: KNAPP_H, alignItems: 'center', justifyContent: 'center' },
  gruppe: { paddingHorizontal: 8, paddingBottom: 6 },
  skille: { marginTop: 4, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.14)' },
  gruppeTittel: { letterSpacing: 1.2, paddingHorizontal: 12, marginBottom: 4 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
  radTrykket: { backgroundColor: 'rgba(255,255,255,0.08)' },
  radIkon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
});
