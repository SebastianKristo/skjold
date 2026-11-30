import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { api } from '../../src/api';
import { FileBrowser } from '../../src/components/FileBrowser';
import { Chip, Field } from '../../src/components/ui';
import { useDebounced } from '../../src/hooks';

const TYPES = [
  { value: '', label: 'Alt' },
  { value: 'folder', label: 'Mapper' },
  { value: 'image', label: 'Bilder' },
  { value: 'video', label: 'Video' },
  { value: 'audio', label: 'Lyd' },
  { value: 'application/pdf', label: 'PDF' },
  { value: 'text', label: 'Tekst' },
];

/** Søk på navn i hele Drive (GET /api/search?q=&type=). */
export default function Search() {
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const dq = useDebounced(q.trim(), 250);
  return (
    <FileBrowser
      title="Søk"
      load={() => (dq ? api.client.search(dq, type || undefined) : Promise.resolve([]))}
      deps={[dq, type]}
      showPath
      empty={dq ? { icon: 'search', title: 'Fant ingenting', text: `Ingen filer eller mapper heter noe med «${dq}».` } : { icon: 'search', title: 'Søk i Drive', text: 'Skriv et navn, eller en del av et navn.' }}
      top={
        <View style={{ paddingHorizontal: 16, gap: 10, paddingBottom: 6 }}>
          <Field icon="search" value={q} onChangeText={setQ} placeholder="Søk etter filer og mapper" autoFocus autoCapitalize="none" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" accessibilityLabel="Søk" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {TYPES.map((t) => <Chip key={t.value} label={t.label} active={type === t.value} onPress={() => setType(t.value)} />)}
          </ScrollView>
        </View>
      }
    />
  );
}
