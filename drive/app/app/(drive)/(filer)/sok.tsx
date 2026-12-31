import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { useSidebarLayout } from '../../../src/components/layout';
import { FileBrowser } from '../../../src/components/FileBrowser';
import { Chip, Field } from '../../../src/components/ui';
import { useDebounced } from '../../../src/hooks';

const TYPES = [
  { value: '', label: 'Alt' },
  { value: 'folder', label: 'Mapper' },
  { value: 'document', label: 'Dokumenter' },
  { value: 'pdf', label: 'PDF' },
  { value: 'image', label: 'Bilder' },
  { value: 'video', label: 'Video' },
  { value: 'audio', label: 'Lyd' },
  { value: 'archive', label: 'Arkiv' },
];

/** Søk i hele Drive (GET /api/search). Kategoriene på Hjem åpner søket med en type (`/sok?type=image`). */
export default function Search() {
  const p = useLocalSearchParams<{ type?: string; title?: string }>();
  const wide = useSidebarLayout(); // sidepanelet eller sidestolpen vises (bred iPad, nettbrett og web)
  const [q, setQ] = useState('');
  const [type, setType] = useState(p.type ? String(p.type) : '');
  const dq = useDebounced(q.trim(), 250);
  const active = Boolean(dq || type);
  const title = !dq && type && p.title && type === p.type ? String(p.title) : 'Søk';
  return (
    <FileBrowser
      title={title}
      back={!wide || Boolean(p.type)}
      load={() => (active ? api.client.search(dq, type || undefined, { source: 'all' }) : Promise.resolve([]))}
      deps={[q.trim(), type]}
      enabled={q.trim() === dq}
      showPath
      filters={false}
      empty={active ? { icon: 'search', title: 'Fant ingenting', text: dq ? `Ingen filer eller mapper heter noe med «${dq}».` : 'Ingen filer av denne typen ennå.' } : { icon: 'search', title: 'Søk i Drive', text: 'Skriv et navn, eller en del av et navn. Velg en type for å se alt av den typen.' }}
      top={
        <View style={{ paddingHorizontal: 16, gap: 10, paddingBottom: 8 }}>
          <Field icon="search" value={q} onChangeText={setQ} placeholder="Søk etter filer og mapper" autoFocus={!p.type} autoCapitalize="none" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" accessibilityLabel="Søk" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {TYPES.map((t) => <Chip key={t.value} label={t.label} active={type === t.value} onPress={() => setType(t.value)} />)}
          </ScrollView>
        </View>
      }
    />
  );
}
