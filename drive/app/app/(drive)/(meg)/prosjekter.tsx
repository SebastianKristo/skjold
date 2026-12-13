import { RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router } from 'expo-router';
import { newProject } from '../../../src/actions';
import { api } from '../../../src/api';
import { FileIcon } from '../../../src/components/FileIcon';
import { Icon } from '../../../src/components/Icon';
import { useBottomInset, useSidebarLayout, useSidepanelPlass } from '../../../src/components/layout';
import { Button, Empty, ErrorView, Header, Loading, T } from '../../../src/components/ui';
import { formatBytes, formatDate } from '../../../src/core/format';
import type { Project } from '../../../src/core/types';
import { useQuery } from '../../../src/hooks';
import { colors, radius, tint } from '../../../src/theme';

/** Prosjekter: samlinger av filer og mapper fra hvor som helst, uten å flytte dem (v1.2). */
export default function Projects() {
  const sidebar = useSidebarLayout();
  const plass = useSidepanelPlass();
  const bottom = useBottomInset();
  const { width } = useWindowDimensions();
  const q = useQuery(() => api.client.projects(), []);
  const add = async () => { const p = await newProject(); if (p) router.push({ pathname: '/prosjekt', params: { id: p.id } }); };
  const inner = width - plass - 32;
  const cols = Math.max(1, Math.floor(inner / 300));
  const w = (inner - (cols - 1) * 12) / cols;
  return (
    <View style={{ flex: 1 }}>
      <Header title="Prosjekter" back={!sidebar} right={<Button title="Nytt" icon="plus" small onPress={() => void add()} />} />
      {q.error && !q.data ? <ErrorView message={q.error} onRetry={q.reload} /> : !q.data ? <Loading /> : !q.data.length ? (
        <Empty icon="project" title="Ingen prosjekter ennå" text="Samle filer og mapper fra hvor som helst i et prosjekt, uten å flytte dem. Bra for en reise, en oppussing eller en rapport.">
          <Button title="Lag et prosjekt" icon="plus" onPress={() => void add()} />
        </Empty>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: bottom + 40, flexDirection: 'row', flexWrap: 'wrap', gap: 12 }} refreshControl={<RefreshControl refreshing={q.loading} onRefresh={q.reload} tintColor={colors.accent} />}>
          {q.data.map((p) => <ProjectCard key={p.id} p={p} width={w} />)}
        </ScrollView>
      )}
    </View>
  );
}

function ProjectCard({ p, width }: { p: Project; width: number }) {
  const c = p.color ?? '#e0705a';
  return (
    <Pressable onPress={() => router.push({ pathname: '/prosjekt', params: { id: p.id } })} accessibilityRole="button" accessibilityLabel={p.name}
      style={(x) => [{ width, borderRadius: radius.xl, padding: 16, gap: 12, backgroundColor: tint(c), borderWidth: 1, borderColor: tint(c, 0.32) }, x.pressed && { opacity: 0.85 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: c, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="project" size={22} color="#ffffff" strokeWidth={2} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={16} weight="semibold" numberOfLines={1}>{p.name}</T>
          <T size={12} color={colors.dim} numberOfLines={1}>{p.file_count} {p.file_count === 1 ? 'element' : 'elementer'} · {formatBytes(p.size)} · {formatDate(p.updated_at)}</T>
        </View>
      </View>
      {p.description ? <T size={13} color={colors.dim} numberOfLines={2}>{p.description}</T> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {p.preview.slice(0, 4).map((e) => (
          <View key={e.id} style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <FileIcon entry={e} size={e.has_thumb ? 48 : 34} rounded={12} />
          </View>
        ))}
        {!p.preview.length ? <T size={12.5} color={colors.dim}>Tomt. Legg til fra ⋯ på en fil eller mappe.</T> : null}
      </View>
    </Pressable>
  );
}
