import { ProfilKnapp } from '../../../src/components/ProfilMeny';
import { RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { newFolder, openEntry, remember, scanDocument } from '../../../src/actions';
import { api } from '../../../src/api';
import { FolderArt } from '../../../src/components/Art';
import { showActions } from '../../../src/components/EntrySheet';
import { FileIcon } from '../../../src/components/FileIcon';
import { GlassIconButton } from '../../../src/components/Glass';
import { Icon, type IconName } from '../../../src/components/Icon';
import { RoundAction } from '../../../src/components/Sheet';
import { MeAvatar } from '../../../src/components/SkjoldRing';
import { StorageCard, usedShare } from '../../../src/components/Storage';
import { useBottomInset, useNativeTabs, useSidebarLayout, useSidepanelPlass } from '../../../src/components/layout';
import { useToppfelt, useToppfeltAktiv } from '../../../src/toppfelt';
import { AddButton } from '../../../src/components/Shell';
import { ErrorView, IconButton, Loading, T } from '../../../src/components/ui';
import { CATEGORIES, folderColor, sumTypes } from '../../../src/core/color';
import { formatBytes, formatDate, greeting } from '../../../src/core/format';
import type { HomeData } from '../../../src/core/types';
import { useApiVersion, useQuery } from '../../../src/hooks';
import { toast } from '../../../src/store';
import { material, colors, radius, tint } from '../../../src/theme';
import { enqueue, pickFiles, takePhoto } from '../../../src/uploads';

const REASON: Record<HomeData['files'][number]['reason'], string> = { opened: 'Du åpnet', edited: 'Endret', uploaded: 'Lastet opp', shared: 'Delt med deg' };
const CAT_ICON: Record<string, IconName> = { document: 'doc', image: 'image', video: 'video', audio: 'music' };

function SectionHead({ title, icon, action, onAction }: { title: string; icon?: IconName; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 28, marginBottom: 12 }}>
      {icon ? <Icon name={icon} size={18} color={colors.dim} /> : null}
      <T size={18} weight="semibold" style={{ flex: 1, letterSpacing: -0.3 }}>{title}</T>
      {action ? <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button"><T size={13} weight="semibold" color={colors.accentText}>{action}</T></Pressable> : null}
    </View>
  );
}

/** Hjem: hilsen, lagring, hurtigknapper, kategorier, festet, foreslåtte mapper og nylige filer (GET /api/home). */
export default function Home() {
  useApiVersion();
  const insets = useSafeAreaInsets();
  const sidebar = useSidebarLayout();
  const nativeTabs = useNativeTabs();
  const plass = useSidepanelPlass();
  const bottom = useBottomInset();
  // iPad: «Hjem» står i toppfeltet, og søk er den runde knappen der.
  const toppfelt = useToppfeltAktiv();
  useToppfelt(toppfelt ? { tittel: 'Hjem' } : null);
  const { width } = useWindowDimensions();
  const q = useQuery(async () => { const h = await api.client.home(); remember([...h.folders, ...h.files, ...h.pins]); return h; }, []);
  const u = api.user;
  const first = (u?.name || u?.username || '').split(' ')[0];
  const d = q.data;
  const inner = width - plass;
  const wideTop = inner >= 820;
  const run = (fn: () => Promise<unknown>) => () => { fn().catch((x: Error) => toast(x.message)); };

  const quick: { icon: IconName; label: string; color: string; on: () => void }[] = [
    { icon: 'upload', label: 'Last opp', color: '#e0705a', on: run(async () => enqueue('/', await pickFiles())) },
    { icon: 'folderPlus', label: 'Ny mappe', color: '#f0c46a', on: run(() => newFolder('/')) },
    { icon: 'scan', label: 'Skann', color: '#7a8cff', on: run(() => scanDocument('/')) },
    { icon: 'camera', label: 'Ta bilde', color: '#5fb3a1', on: run(async () => enqueue('/', await takePhoto())) },
  ];

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: toppfelt ? 4 : sidebar ? 22 : insets.top + 10 }}>
      <ProfilKnapp><MeAvatar size={52} background={colors.bg} /></ProfilKnapp>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={material ? 26 : 22} weight="semibold" numberOfLines={1} style={{ letterSpacing: -0.5 }}>Hei, {first}</T>
        <T size={12.5} color={colors.dim} numberOfLines={1}>
          {d ? `Lagring brukt: ${Math.round(usedShare(d.storage) * 100)} %` : `${greeting()}!`}
        </T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {toppfelt ? null : <GlassIconButton icon="search" label="Søk" onPress={() => router.navigate('/sok')} />}
        <GlassIconButton icon="bell" label="Aktivitet" onPress={() => router.navigate('/aktivitet')} />
        {/* iPhone: + står her (og i Filer), siden systemets fanelinje bare er for navigasjon. Bred iPad har «Ny» i sidepanelet. */}
        {nativeTabs ? <AddButton /> : null}
      </View>
    </View>
  );

  if (!d) {
    return (
      <View style={{ flex: 1, paddingHorizontal: 16 }}>
        {header}
        {q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : <Loading />}
      </View>
    );
  }

  const catW = wideTop ? (inner - 32 - 16 - 12) / 2 / 2 - 6 : (Math.min(inner, 920) - 32 - 12) / 2;
  const categories = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, flex: wideTop ? 1 : undefined }}>
      {CATEGORIES.map((c) => {
        const v = sumTypes(d.storage.by_type, c.types);
        return (
          <Pressable key={c.key} onPress={() => router.push({ pathname: '/sok', params: { type: c.search, title: c.name } })} accessibilityRole="button" accessibilityLabel={`${c.name}: ${v.count} filer, ${formatBytes(v.bytes)}`}
            style={(p) => [{ width: wideTop ? '48%' : catW, flexGrow: 1, borderRadius: radius.xl, padding: 14, gap: 10, backgroundColor: tint(c.color), borderWidth: material ? 0 : 1, borderColor: tint(c.color, 0.3) }, p.pressed && { opacity: 0.8 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ width: 40, height: 40, borderRadius: material ? 20 : 13, backgroundColor: c.color, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={CAT_ICON[c.key]} size={21} color="#ffffff" strokeWidth={2} />
              </View>
              <Icon name="arrowRight" size={18} color={c.color} />
            </View>
            <View>
              <T size={15} weight="semibold">{c.name}</T>
              <T size={12} color={colors.dim} style={{ marginTop: 2 }}>{v.count} {v.count === 1 ? 'fil' : 'filer'} · <T size={12} mono color={colors.dim}>{formatBytes(v.bytes)}</T></T>
            </View>
          </Pressable>
        );
      })}
    </View>
  );

  const folderW = wideTop ? 168 : 148;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: bottom + 40 }} refreshControl={<RefreshControl refreshing={q.loading && Boolean(q.data)} onRefresh={q.reload} tintColor={colors.accent} />}>
      <View style={{ paddingHorizontal: 16, width: '100%', maxWidth: 1180 }}>
        {header}

        <View style={{ marginTop: 20, flexDirection: wideTop ? 'row' : 'column', gap: wideTop ? 16 : 0 }}>
          <View style={{ flex: wideTop ? 1 : undefined }}><StorageCard s={d.storage} /></View>
          {wideTop ? categories : null}
        </View>

        <View style={{ flexDirection: 'row', justifyContent: wideTop ? 'flex-start' : 'space-between', gap: wideTop ? 24 : 0, marginTop: 22, paddingHorizontal: wideTop ? 0 : 2 }}>
          {quick.map((x) => <RoundAction key={x.label} icon={x.icon} label={x.label} color={x.color} onPress={x.on} size={material ? Math.max(36, Math.min(58, (inner - 36) / 4 - 22)) : 58} />)}
        </View>

        {!wideTop ? (
          <>
            <SectionHead title="Kategorier" />
            {categories}
          </>
        ) : null}

        {d.pins.length ? (
          <>
            <SectionHead title="Festet" icon="pushpin" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }} style={{ marginHorizontal: -16 }}>
              <View style={{ width: 6 }} />
              {d.pins.map((e) => (
                <Pressable key={e.id} onPress={() => openEntry(e)} onLongPress={() => showActions(e)} accessibilityRole="button" accessibilityLabel={e.name}
                  style={(p) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingLeft: 8, paddingRight: 16, borderRadius: 26, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, maxWidth: 240 }, p.pressed && { opacity: 0.8 }]}>
                  <FileIcon entry={e} size={34} rounded={10} />
                  <T size={14} weight="medium" numberOfLines={1} style={{ flexShrink: 1 }}>{e.name}</T>
                </Pressable>
              ))}
              <View style={{ width: 6 }} />
            </ScrollView>
          </>
        ) : null}

        {d.folders.length ? (
          <>
            <SectionHead title="Foreslåtte mapper" action="Alle filer" onAction={() => router.navigate('/filer')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }} style={{ marginHorizontal: -16 }}>
              <View style={{ width: 4 }} />
              {d.folders.map((f) => {
                const c = folderColor(f);
                return (
                  <Pressable key={f.id} onPress={() => openEntry(f)} onLongPress={() => showActions(f)} accessibilityRole="button" accessibilityLabel={f.name}
                    style={(p) => [{ width: folderW, padding: 12, paddingTop: 16, borderRadius: radius.xl, backgroundColor: tint(c, colors.tint * 0.75), borderWidth: 1, borderColor: tint(c, 0.26) }, p.pressed && { opacity: 0.8 }]}>
                    <View style={{ alignItems: 'center' }}><FolderArt color={c} size={folderW - 34} /></View>
                    <T size={14} weight="semibold" numberOfLines={1} style={{ marginTop: 10 }}>{f.name}</T>
                    <T size={11.5} color={colors.dim} numberOfLines={1}>{f.item_count} {f.item_count === 1 ? 'element' : 'elementer'} · {formatDate(f.last_activity)}</T>
                  </Pressable>
                );
              })}
              <View style={{ width: 4 }} />
            </ScrollView>
          </>
        ) : null}

        <SectionHead title="Nylige filer" action="Se alle" onAction={() => router.navigate('/nylige')} />
        {d.files.length ? (
          <View style={{ borderRadius: radius.xl, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' }}>
            {d.files.slice(0, wideTop ? 10 : 8).map((e, i, a) => (
              <Pressable key={e.id} onPress={() => openEntry(e)} onLongPress={() => showActions(e)} accessibilityRole="button" accessibilityLabel={e.name}
                style={(p) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingRight: 4, minHeight: 64, borderBottomWidth: i === a.length - 1 ? 0 : 1, borderBottomColor: colors.line }, p.pressed && { backgroundColor: colors.card2 }]}>
                <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: colors.card2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                  <FileIcon entry={e} size={e.has_thumb ? 44 : 34} rounded={12} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={14.5} weight="medium" numberOfLines={1}>{e.name}</T>
                  <T size={12} color={colors.dim} numberOfLines={1} style={{ marginTop: 2 }}>
                    {formatBytes(e.size)} · {e.reason === 'shared' && e.owner?.name ? `${e.owner.name} delte` : REASON[e.reason]} {formatDate(e.reason_at)}
                  </T>
                </View>
                <IconButton icon="more" label={`Mer for ${e.name}`} size={20} color={colors.dim} onPress={() => showActions(e)} />
              </Pressable>
            ))}
          </View>
        ) : (
          <T size={13.5} color={colors.dim}>Filer du åpner, laster opp eller får delt, kommer her.</T>
        )}
      </View>
    </ScrollView>
  );
}
