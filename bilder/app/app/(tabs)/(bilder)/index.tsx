import { useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBackupStatus } from '../../../src/backup/engine';
import { statusTekst } from '../../../src/backup/nett';
import { createAlbum } from '../../../src/actions';
import { Glass } from '../../../src/components/Glass';
import { Icon, type IconName } from '../../../src/components/Icon';
import { MeAvatar } from '../../../src/components/SkjoldRing';
import { Notifications } from '../../../src/components/TopBar';
import { useIpadOppsett, useSidebarLayout } from '../../../src/components/layout';
import { RutenettMeny } from '../../../src/components/RutenettMeny';
import { GlassKapsel, KapselKnapp, KNAPP } from '../../../src/components/visning/Kontroller';
import { Memories, memoriesHeight } from '../../../src/components/Memories';
import { PhotoGrid } from '../../../src/components/PhotoGrid';
import { defaultActions, SelectionBar } from '../../../src/components/SelectionBar';
import { Empty, ErrorView, IconButton, Loading, T } from '../../../src/components/ui';
import { useRutenettvalg, zoomGrid } from '../../../src/grid';
import { count } from '../../../src/format';
import { useApiVersion, useIsWide } from '../../../src/hooks';
import { select, useSelection } from '../../../src/store';
import { colors } from '../../../src/theme';
import { useTimeline } from '../../../src/timeline';

const HEAD_H = 60;
/** iPad: stor tittel («Bibliotek») og antallet under. */
const HEAD_BRED = 92;

/**
 * Bilder-fanen: pillen med backup-status, +, varsler og profilbildet øverst, så minnekortene, og tidslinjen
 * med måned og dag som overskrifter (avkrysning per dag) i et tett rutenett med knipe-zoom.
 * Web og Android på brede skjermer: «Bilder» som tittel, og zoom og «Velg» i raden øverst.
 * iPad: stor tittel «Bibliotek» med antallet, og en glasskapsel som ligger fast øverst til høyre med «Velg»
 * og «⋯» (menyen for rutenettet: datoer, utvalgte bilder, dag/uke/måned og størrelse). Rutenettet går kant til kant,
 * med datopillen og årsskrubberen over bildene (PhotoGrid).
 */
export default function Photos() {
  const t = useTimeline();
  const insets = useSafeAreaInsets(); // på iOS: fanens trygge område (TabStack)
  const sidebar = useSidebarLayout();
  const wide = useIsWide();
  const ipad = useIpadOppsett();
  const [bell, setBell] = useState(false);
  const [plus, setPlus] = useState(false);
  const [meny, setMeny] = useState(false);
  const valg = useRutenettvalg();
  const sel = useSelection();
  useApiVersion();
  const topPad = sidebar ? 6 : insets.top;
  const headH = ipad ? HEAD_BRED : HEAD_H;
  const topH = topPad + headH + memoriesHeight(wide);
  const antall = t.buckets.reduce((n, b) => n + b.count, 0);

  const top = (
    <View style={{ zIndex: 5 }}>
      <View style={[s.head, { paddingTop: topPad, height: topPad + headH }, ipad && s.headBred]}>
        {wide && !ipad ? <T weight="bold" size={26} style={{ letterSpacing: -0.5, marginRight: 12 }}>Bilder</T> : null}
        {ipad ? (
          <View style={{ flexShrink: 1, marginRight: 12 }}>
            <T weight="extrabold" size={34} style={{ letterSpacing: -0.8 }} accessibilityRole="header" numberOfLines={1}>Bibliotek</T>
            <T size={14} weight="semibold" color={colors.dim}>{t.buckets.length ? `${count(antall)} ${antall === 1 ? 'objekt' : 'objekter'}` : ' '}</T>
          </View>
        ) : null}
        {Platform.OS === 'web' && wide ? null : <BackupPill />}
        <View style={{ flex: 1 }} />
        {wide && !ipad ? (
          <>
            <IconButton icon="zoomOut" label="Mindre bilder" onPress={() => zoomGrid('out')} />
            <IconButton icon="zoomIn" label="Større bilder" onPress={() => zoomGrid('in')} />
            <IconButton icon="select" label="Velg bilder" onPress={() => select.start()} />
          </>
        ) : null}
        {/* +, varsler og profil: på telefon og iPad (der står Velg og «⋯» i glasskapselen til høyre, fast over
            rutenettet). Web og Android på brede skjermer har dem i toppstripa. */}
        {!wide || ipad ? (
          // Vanlig rad (ikke GlassContainer): menyene under knappene skal ikke klippes av glasset.
          <View style={[s.buttons, ipad && { marginRight: 116 }]}>
            <View>
              <RoundButton icon="plus" label="Legg til" onPress={() => { setPlus(!plus); setBell(false); }} />
              {plus ? <PlusMenu close={() => setPlus(false)} /> : null}
            </View>
            <Notifications glass open={bell} setOpen={(v) => { setBell(v); setPlus(false); }} />
            <Pressable onPress={() => router.navigate('/innstillinger' as never)} style={s.avatar} accessibilityRole="button" accessibilityLabel="Konto og innstillinger">
              <MeAvatar size={42} />
            </Pressable>
          </View>
        ) : null}
      </View>
      <Memories />
    </View>
  );

  if (t.loading) return <View style={{ flex: 1 }}>{top}<Loading /></View>;
  if (t.error && !t.buckets.length) return <View style={{ flex: 1 }}>{top}<ErrorView message={t.error} /></View>;

  return (
    <View style={{ flex: 1 }}>
      <PhotoGrid
        buckets={t.buckets}
        loadBucket={t.loadBucket}
        top={top}
        topHeight={topH}
        valg={ipad ? valg : undefined}
        emptyView={
          <Empty icon="photos" title="Ingen bilder ennå" text="Slå på backup fra telefonen, legg til et bibliotek på serveren, eller hent bildene fra Immich under Administrasjon." />
        }
      />
      {ipad && !sel.active ? (
        <View style={[s.flyt, { top: topPad + (headH - KNAPP) / 2 - 8 }]} pointerEvents="box-none">
          <GlassKapsel>
            <KapselKnapp icon="select" label="Velg bilder" onPress={() => select.start()} />
            <KapselKnapp icon="more" label="Valg for rutenettet" onPress={() => setMeny(true)} aktiv={meny} />
          </GlassKapsel>
        </View>
      ) : null}
      {meny ? <RutenettMeny topp={topPad + headH - 8} hoyre={12} onLukk={() => setMeny(false)} /> : null}
      <SelectionBar actions={defaultActions(t.lookup)} />
    </View>
  );
}

function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Glass style={s.round} interactive>
      <Pressable onPress={onPress} style={s.roundInner} accessibilityRole="button" accessibilityLabel={label}>
        <Icon name={icon} size={21} color={colors.text} />
      </Pressable>
    </Glass>
  );
}

/** «+»: nytt album, eller last opp / backup. */
function PlusMenu({ close }: { close: () => void }) {
  const items: { icon: IconName; label: string; run: () => void }[] = [
    { icon: 'album', label: 'Nytt album', run: () => void createAlbum() },
    { icon: Platform.OS === 'web' ? 'upload' : 'backup', label: Platform.OS === 'web' ? 'Last opp bilder' : 'Backup fra telefonen', run: () => router.navigate('/backup' as never) },
    { icon: 'select', label: 'Velg bilder', run: () => select.start() },
  ];
  return (
    <View style={s.menu}>
      {items.map((it) => (
        <Pressable key={it.label} onPress={() => { close(); it.run(); }} style={(st) => [s.menuItem, (st.pressed || (st as { hovered?: boolean }).hovered) && { backgroundColor: colors.card3 }]} accessibilityRole="menuitem">
          <Icon name={it.icon} size={18} color={colors.accent} />
          <T size={14}>{it.label}</T>
        </Pressable>
      ))}
    </View>
  );
}

/** Pillen øverst: «Laster opp bilder …», «Synk satt på pause», «Alt er tatt vare på» eller «Backup er av». */
export function BackupPill() {
  const b = useBackupStatus();
  let icon: IconName | 'spin' = 'backup';
  let text: string;
  let color: string = colors.text;
  if (Platform.OS === 'web') { icon = 'upload'; text = 'Last opp bilder'; }
  else if (!b.enabled) { icon = 'cloud'; text = 'Backup er av'; color = colors.dim; }
  else if (b.state === 'running' || b.state === 'checking') { icon = 'spin'; text = statusTekst(b); }
  else if (b.state === 'waiting') { icon = 'pauseCircle'; text = statusTekst(b); color = colors.gold; }
  else if (b.state === 'error') { icon = 'info'; text = 'Backup feilet'; color = colors.danger; }
  else if (b.remaining) { icon = 'backup'; text = statusTekst(b); if (b.deferred >= b.remaining) color = colors.gold; }
  else { icon = 'check'; text = 'Alt er tatt vare på'; color = colors.ok; }
  return (
    <Glass style={s.pill} interactive>
      <Pressable onPress={() => router.navigate('/backup' as never)} style={s.pillInner} accessibilityRole="button" accessibilityLabel={`${text}. Åpne backup`}>
        {icon === 'spin' ? <ActivityIndicator size="small" color={colors.accent} style={{ transform: [{ scale: 0.8 }] }} /> : <Icon name={icon} size={16} color={color} />}
        <T size={12.5} weight="medium" numberOfLines={1} color={colors.text}>{text}</T>
      </Pressable>
    </Glass>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 8, zIndex: 10 },
  headBred: { paddingHorizontal: 24 },
  flyt: { position: 'absolute', right: 12, zIndex: 20 },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { marginLeft: 2 },
  round: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  roundInner: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  pill: { height: 36, flexShrink: 1 },
  pillInner: { height: 36, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 11, paddingRight: 14 },
  menu: {
    position: 'absolute', top: 48, right: 0, width: 230, padding: 6, borderRadius: 16, backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.lineStrong, zIndex: 30,
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 10 },
});
