import { useFilvalg, type Filvalg } from '../../../src/components/Filvalg';
import { DeltIOS } from '../../../src/components/DeltIOS';
import { router, useLocalSearchParams } from 'expo-router';
import { Platform, RefreshControl, SectionList, Share as RNShare, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import * as Clipboard from 'expo-clipboard';
import { openEntry, remember } from '../../../src/actions';
import { api } from '../../../src/api';
import { choose, confirm } from '../../../src/components/Dialog';
import { showActions } from '../../../src/components/EntrySheet';
import { FileIcon, FolderGlyph } from '../../../src/components/FileIcon';
import { Icon } from '../../../src/components/Icon';
import { UserAvatar } from '../../../src/components/SkjoldRing';
import { useBottomInset } from '../../../src/components/layout';
import { Empty, ErrorView, Header, IconButton, Loading, T } from '../../../src/components/ui';
import { formatBytes, formatDate, groupByTime } from '../../../src/core/format';
import type { Entry, MyShare } from '../../../src/core/types';
import { useIsWide, useQuery } from '../../../src/hooks';
import { toast } from '../../../src/store';
import { material, colors, radius } from '../../../src/theme';

type Tab = 'meg' | 'lenker';

/** Delt: det andre har delt med meg (gruppert etter når), og lenkene og delingene jeg har laget. */
export default function Shared() {
  const wide = useIsWide();
  const { vis } = useLocalSearchParams<{ vis?: Tab }>();
  const tab = vis === 'lenker' ? 'lenker' : 'meg';
  if (Platform.OS === 'ios') return <DeltIOS utgående={tab === 'lenker'} meny={act} />;
  return (
    <View style={{ flex: 1 }}>
      <Header title="Delt" back={false} />
      <View style={{ flexDirection: 'row', marginHorizontal: 16, marginBottom: 12, padding: 3, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, maxWidth: wide ? 420 : undefined }}>
        {([['meg', 'Delt med meg'], ['lenker', 'Delt av meg']] as [Tab, string][]).map(([k, l]) => (
          <Pressable key={k} onPress={() => router.setParams({ vis: k })} style={{ flex: 1, minHeight: material ? 48 : 44, borderRadius: material ? 26 : 18, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === k ? (material ? colors.accentSoft : colors.card3) : 'transparent' }} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}>
            <T size={13.5} weight={tab === k ? 'semibold' : 'medium'} color={tab === k ? colors.text : colors.dim}>{l}</T>
          </Pressable>
        ))}
      </View>
      {tab === 'meg' ? <WithMe /> : <MyLinks />}
    </View>
  );
}

function WithMe() {
  const valg = useFilvalg();
  const bottom = useBottomInset();
  const q = useQuery(async () => { const r = await api.client.sharedWithMe(); remember(r); return r; }, []);
  if (q.error && !q.data) return <ErrorView message={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading />;
  const groups = groupByTime([...q.data].sort((a, b) => (b.shared_at ?? b.mtime) - (a.shared_at ?? a.mtime)), (e) => e.shared_at ?? e.mtime);
  return (
    <View style={{ flex: 1 }}><SectionList<Entry>
      sections={groups.map(g => ({ title: g.title, data: g.items }))}
      keyExtractor={item => item.id}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingBottom: bottom + (valg.active ? 96 : 40) }}
      refreshControl={<RefreshControl refreshing={q.loading} onRefresh={q.reload} tintColor={colors.accent} />}
      ListEmptyComponent={<Empty icon="users" title="Ingen har delt noe med deg" text="Når andre på serveren deler filer eller mapper med deg, ser du dem her." />}
      renderSectionHeader={({ section }) => (
        <T size={11} mono color={colors.dim} style={{ letterSpacing: 1.4, marginBottom: 8 }}>{section.title.toUpperCase()}</T>
      )}
      renderItem={({ item, index, section }) => (
        <View style={{ backgroundColor: colors.card, overflow: 'hidden',
          ...(index === 0 && { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl }),
          ...(index === section.data.length - 1 && { borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl, marginBottom: 18 }),
        }}>
          <SharedRow valg={valg} e={item} last={index === section.data.length - 1} />
        </View>
      )}
    />{valg.bar}</View>
  );
}

function SharedRow({ valg, e, last }: { valg: Filvalg; e: Entry; last: boolean }) {
  return (
    <Pressable {...valg.handlers(e)} accessibilityRole="button" accessibilityLabel={e.name}
      style={(p) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingRight: 4, minHeight: 68, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line }, valg.style(e), p.pressed && { backgroundColor: colors.card2 }]}>
      <View>
        <FileIcon entry={e} size={42} />
        <View style={{ position: 'absolute', right: -6, bottom: -4 }}>
          <UserAvatar size={22} name={e.owner?.name} uri={e.owner?.avatar_url ? (e.owner.avatar_url.startsWith('/') ? api.serverUrl + e.owner.avatar_url : e.owner.avatar_url) : null} ring={e.owner?.ring} background={colors.card} />
        </View>
      </View>
      <View style={{ flex: 1, minWidth: 0, marginLeft: 4 }}>
        <T size={14.5} weight="medium" numberOfLines={1}>{e.name}</T>
        <T size={12} color={colors.dim} numberOfLines={1} style={{ marginTop: 2 }}>
          {e.owner?.name ?? 'Noen'} · {e.role === 'editor' ? 'kan endre' : 'kan se'}{e.type === 'file' ? ` · ${formatBytes(e.size)}` : ''}{e.shared_at ? ` · ${formatDate(e.shared_at)}` : ''}
        </T>
      </View>
      <IconButton icon="more" label={`Mer for ${e.name}`} size={20} color={colors.dim} onPress={() => showActions(e)} />
    </Pressable>
  );
}

const act = async (x: MyShare) => {
  const url = api.client.shareUrl(x);
  const v = await choose(x.name, [
    ...(x.kind === 'link' ? [{ value: 'copy', label: 'Kopier lenken', icon: 'copy' as const }, { value: 'share', label: 'Del lenken', icon: 'share' as const }] : []),
    { value: 'open', label: x.type === 'folder' ? 'Åpne mappen' : 'Åpne filen', icon: 'open' as const },
    { value: 'stop', label: x.kind === 'link' ? 'Slett lenken' : `Slutt å dele med ${x.user_name ?? 'personen'}`, icon: 'trash' as const },
  ], x.kind === 'link' ? url : undefined);
  if (v === 'copy') { await Clipboard.setStringAsync(url); toast('Lenken er kopiert'); }
  if (v === 'share') {
    if (Platform.OS === 'web') { await Clipboard.setStringAsync(url); toast('Lenken er kopiert'); }
    else await RNShare.share(Platform.OS === 'ios' ? { url, title: x.name } : { message: url, title: x.name });
  }
  if (v === 'open') openEntry({ id: x.file_id, name: x.name, path: x.path, type: x.type, size: 0, mime: '', mtime: 0, etag: '', starred: false, shared: true, has_thumb: false });
  if (v === 'stop' && (await confirm(x.kind === 'link' ? 'Slette lenken?' : 'Slutte å dele?', x.kind === 'link' ? 'De som har lenken, kommer ikke inn lenger.' : undefined, { ok: x.kind === 'link' ? 'Slett lenken' : 'Slutt å dele', danger: true }))) {
    try { await api.client.deleteShare(x.id); api.changed(); toast('Delingen er stoppet'); } catch (err) { toast((err as Error).message); }
  }
};

function MyLinks() {
  const valg = useFilvalg();
  const bottom = useBottomInset();
  const q = useQuery(() => api.client.myShares(), []);
  if (q.error && !q.data) return <ErrorView message={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading />;
  const links = q.data.filter((x) => x.kind === 'link');
  const people = q.data.filter((x) => x.kind === 'user');

  const row = (x: MyShare, i: number, a: readonly MyShare[]) => {
    const exp = x.expires_at ? formatDate(typeof x.expires_at === 'string' ? Date.parse(x.expires_at) : x.expires_at) : null;
    const fake = { id: x.file_id, name: x.name, path: x.path, type: x.type, size: 0, mime: '', mtime: 0, etag: '', starred: false, shared: true, has_thumb: false } as Entry;
    return (
      <Pressable key={x.id} {...valg.handlers(fake)} accessibilityRole="button" accessibilityLabel={x.name}
        style={(p) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingRight: 12, minHeight: 64, borderBottomWidth: i === a.length - 1 ? 0 : 1, borderBottomColor: colors.line }, valg.style(fake), p.pressed && { backgroundColor: colors.card2 }]}>
        {x.type === 'folder' ? <FolderGlyph size={40} /> : <FileIcon entry={fake} size={40} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={14.5} weight="medium" numberOfLines={1}>{x.name}</T>
          <T size={12} color={colors.dim} numberOfLines={1} style={{ marginTop: 2 }}>
            {x.kind === 'link' ? `${x.role === 'editor' ? 'Kan endre' : 'Kan se'}${x.has_password ? ' · passord' : ''}${exp ? ` · utløper ${exp}` : ''}` : `${x.user_name ?? 'En annen'} · ${x.role === 'editor' ? 'kan endre' : 'kan se'}`}
          </T>
        </View>
        <IconButton icon="more" label={`Mer for ${x.name}`} onPress={() => void act(x)} />
        <Icon name={x.kind === 'link' ? 'link' : 'users'} size={18} color={x.kind === 'link' ? colors.accentText : colors.dim} />
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1 }}><SectionList<MyShare>
      sections={[{ title: 'LENKER', data: links }, { title: 'MED ANDRE', data: people }].filter(g => g.data.length)}
      keyExtractor={item => item.id}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingBottom: bottom + (valg.active ? 96 : 40) }}
      refreshControl={<RefreshControl refreshing={q.loading} onRefresh={q.reload} tintColor={colors.accent} />}
      ListEmptyComponent={<Empty icon="link" title="Du har ikke delt noe ennå" text="Trykk ⋯ på en fil eller mappe og velg «Del lenke». Lenkene du lager, og det du deler med andre, ser du her." />}
      renderSectionHeader={({ section }) => (
        <T size={11} mono color={colors.dim} style={{ letterSpacing: 1.4, marginBottom: 8 }}>{section.title.toUpperCase()}</T>
      )}
      renderItem={({ item, index, section }) => (
        <View style={{ backgroundColor: colors.card, overflow: 'hidden',
          ...(index === 0 && { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl }),
          ...(index === section.data.length - 1 && { borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl, marginBottom: 18 }),
        }}>
          {row(item, index, section.data)}
        </View>
      )}
    />{valg.bar}</View>
  );
}
