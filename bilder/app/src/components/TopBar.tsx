import { useFarger } from '../Palett';
import { useRef, useState, type ComponentRef } from 'react';
import { Modal, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { api } from '../api';
import { useQuery } from '../hooks';
import { openSearch } from '../search';
import { velgOgLastOpp } from '../backup/webOpplasting';
import { colors, fonts, oppsett, space } from '../theme';
import { AppvelgerKnapp, type AppvelgerSvar } from './Appvelger';
import { GlassTrykk } from './Glass';
import { Icon } from './Icon';
import { Wordmark } from './Brand';
import { MeAvatar } from './SkjoldRing';
import { T } from './ui';

// Linja øverst på web og nettbrett: et bredt søkefelt som åpner søkepanelet, «Last opp», varsler og avataren.

export const TOPBAR_H = 60;

/** Appvelgeren («Skjold-tjenestene»): listen fra serveren (GET /api/apps). */
export const hentApper = () => api.req<AppvelgerSvar>('/api/apps');
export const SKRIFT = { regular: fonts.regular, medium: fonts.medium, semibold: fonts.semibold };

export function TopBar({ sidemeny = false }: { sidemeny?: boolean }) {
  const [bell, setBell] = useState(false);
  return (
    <View style={[s.bar, sidemeny && { height: 64, paddingLeft: 24, paddingRight: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.faint }]}>
      {sidemeny ? <Wordmark size={20} /> : (
        <Pressable
          onPress={() => openSearch()}
          style={(st) => [s.search, (st as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }]}
          accessibilityRole="search"
          accessibilityLabel="Søk i bildene dine"
        >
          <Icon name="search" size={18} color={colors.dim} />
          <T size={14} color={colors.faint} style={{ flex: 1 }} numberOfLines={1}>Søk i bildene dine</T>
          <Icon name="sliders" size={18} color={colors.dim} />
        </Pressable>
      )}
      <View style={{ flex: 1 }} />
      {!sidemeny && Platform.OS === 'web' ? (
        <Pressable onPress={() => void velgOgLastOpp()} style={(st) => [s.upload, (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card3 }]} accessibilityRole="button">
          <Icon name="upload" size={18} color={colors.accent} />
          <T size={13.5} weight="medium">Last opp</T>
        </Pressable>
      ) : null}
      <Notifications open={bell} setOpen={setBell} />
      <AppvelgerKnapp hent={hentApper} skrift={SKRIFT} størrelse={oppsett.stripeKnapp} />
      <Pressable onPress={() => router.navigate('/innstillinger' as never)} accessibilityRole="button" accessibilityLabel="Innstillinger og konto" style={{ marginLeft: space.xs }}>
        <MeAvatar size={oppsett.stripeKnapp} background={colors.bgDeep} />
      </Pressable>
    </View>
  );
}

type Note = { icon: 'activity' | 'star' | 'info'; text: string; href?: string; warn?: boolean };

/** Enkle varsler: minner i dag, og for administratorer jobbkøen (feilede og ventende jobber). */
export function Notifications({ open, setOpen, glass = false }: { open: boolean; setOpen: (v: boolean) => void; glass?: boolean }) {
  const colors = useFarger();
  const mem = useQuery(() => api.memories(), []);
  const jobs = useQuery(() => api.jobs(), [], api.isAdmin);
  const notes: Note[] = [];
  const memCount = mem.data?.length ?? 0;
  if (memCount) notes.push({ icon: 'star', text: memCount === 1 ? 'Du har ett minne i dag' : `Du har ${memCount} minner i dag`, href: '/' });
  if (api.isAdmin && jobs.data) {
    const sum = (k: string) => jobs.data!.reduce((n, j) => n + (j.counts[k] ?? 0), 0);
    const failed = sum('failed');
    const pending = sum('pending') + sum('running');
    if (failed) notes.push({ icon: 'activity', text: failed === 1 ? 'Én jobb feilet' : `${failed} jobber feilet`, href: '/admin/jobber', warn: true });
    if (pending) notes.push({ icon: 'activity', text: `${pending} jobber i køen`, href: '/admin/jobber' });
  }
  const dot = notes.some((n) => n.warn);
  // Lista vises i et gjennomsiktig lag over hele skjermen: trykk hvor som helst utenfor lukker den (også på telefon).
  const knapp = useRef<ComponentRef<typeof View>>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const { width: vw } = useWindowDimensions();
  const trykk = () => {
    if (open) { setOpen(false); return; }
    const vis = (x: number, y: number, w: number, h: number) => { setPos({ top: y + h + 8, right: Math.max(8, vw - (x + w)) }); setOpen(true); };
    if (knapp.current?.measureInWindow) knapp.current.measureInWindow(vis); else vis(vw - 60, 0, 44, 44);
    mem.reload(); if (api.isAdmin) jobs.reload();
  };
  const etikett = `Varsler${notes.length ? `, ${notes.length}` : ''}`;
  const ikon = (
    <>
      <Icon name="bell" size={glass ? 21 : 20} color={open ? colors.accent : colors.text} />
      {notes.length ? <View style={[s.dot, glass && s.dotGlass, { backgroundColor: dot ? colors.danger : colors.accent }]} /> : null}
    </>
  );
  return (
    <View ref={knapp} collapsable={false}>
      {/* Glasset ligger bare rundt knappen, så lista under ikke klippes. */}
      {glass ? (
        <GlassTrykk onPress={trykk} style={s.bellGlass} innhold={s.bellInne} accessibilityRole="button" accessibilityLabel={etikett}>{ikon}</GlassTrykk>
      ) : (
        <Pressable onPress={trykk} style={s.bell} accessibilityRole="button" accessibilityLabel={etikett}>{ikon}</Pressable>
      )}
      <Modal visible={open && !!pos} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Lukk varslene" />
        <View style={[s.pop, pos && { top: pos.top, right: pos.right }, { maxWidth: vw - 16 }]}>
          <T size={12} mono color={colors.faint} style={{ paddingHorizontal: 12, paddingTop: 4, paddingBottom: 6 }}>VARSLER</T>
          {notes.length ? notes.map((n) => (
            <Pressable key={n.text} onPress={() => { setOpen(false); if (n.href) router.navigate(n.href as never); }} style={(st) => [s.note, (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card3 }]}>
              <Icon name={n.icon} size={17} color={n.warn ? colors.danger : colors.accent} />
              <T size={13.5} style={{ flex: 1 }}>{n.text}</T>
            </Pressable>
          )) : <T size={13.5} color={colors.dim} style={{ padding: 12 }}>Ingen nye varsler.</T>}
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  // Søkefeltet, «Last opp», varsler, appvelgeren og profilbildet er like høye (oppsett.stripeKnapp) og står på én linje.
  // Høyre kant følger kortet med innholdet under (marginRight i sidemenyoppsettet).
  bar: { height: TOPBAR_H, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingRight: space.sm, zIndex: 10 },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: oppsett.stripeKnapp, width: '100%', maxWidth: 620, flexShrink: 1, paddingHorizontal: space.md, borderRadius: oppsett.stripeKnapp / 2, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  upload: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: oppsett.stripeKnapp, paddingHorizontal: space.md, borderRadius: oppsett.stripeKnapp / 2, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  bell: { width: oppsett.stripeKnapp, height: oppsett.stripeKnapp, borderRadius: oppsett.stripeKnapp / 2, alignItems: 'center', justifyContent: 'center' },
  // Glassknappen står i toppfeltet ved siden av + og profilbildet: samme høyde som dem.
  bellGlass: { width: oppsett.toppKnapp, height: oppsett.toppKnapp },
  bellInne: { alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 9, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, borderWidth: 1.5, borderColor: colors.bgDeep },
  dotGlass: { top: 11, right: 12, borderColor: 'transparent' },
  pop: {
    position: 'absolute', top: 46, right: 0, width: 280, padding: 6, borderRadius: 14, backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.lineStrong,
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  note: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10 },
});
