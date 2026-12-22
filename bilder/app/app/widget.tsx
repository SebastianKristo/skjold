import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Header, Row, T } from '../src/components/ui';
import { Toggle } from '../src/components/MaterialValg';
import { api } from '../src/api';
import { useQuery } from '../src/hooks';
import { choose, selection } from '../src/widgets';
import { emptyChoice, type Choice } from '../src/widgetData';
import { colors } from '../src/theme';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function WidgetOptions() {
  const [choice, set] = useState<Choice>(emptyChoice);
  const [ready, enable] = useState(false);
  const albums = useQuery(() => api.albums(), []);
  useEffect(() => {
    void selection().then((v) => {
      set(v);
      enable(true);
    });
  }, []);
  function change(value: Choice) {
    if (!ready) return;
    set(value);
    void choose(value);
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header title="Hjemmeskjerm" back />
      <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
        <T>
          Legg til Bilder i widgetvelgeren. Velg inntil tre album. Minner tar én av plassene. Bildene kan sees uten å åpne appen.
          Backup viser bare status.
        </T>
        <Row
          icon="sparkle"
          title="Vis minner"
          subtitle="Vis også bilder utenfor valgte album"
          right={
            <Toggle
              label="Vis minner"
              value={choice.memories}
              onChange={(memories) => change({ memories, albums: choice.albums.slice(0, memories ? 2 : 3) })}
            />
          }
        />
        <T>Mine album</T>
        {albums.data
          ?.filter((a) => !a.shared && !a.isPrivate && (!a.role || a.role === 'owner'))
          .map((a) => {
            const selected = choice.albums.includes(a.id);
            const full = choice.albums.length >= (choice.memories ? 2 : 3);
            return (
              <View key={a.id}>
                <Row
                  icon="photos"
                  title={a.name}
                  right={
                    full && !selected ? (
                      <T>Fullt</T>
                    ) : (
                      <Toggle
                        label={a.name}
                        value={selected}
                        onChange={(v) =>
                          change({ ...choice, albums: v ? [...choice.albums, a.id] : choice.albums.filter((i) => i !== a.id) })
                        }
                      />
                    )
                  }
                />
              </View>
            );
          })}
        {albums.error && <T>Kunne ikke hente album. Sjekk forbindelsen.</T>}
        <Row icon="eye" title="Skjul alle bilder" onPress={() => change(emptyChoice)} />
      </ScrollView>
    </SafeAreaView>
  );
}
