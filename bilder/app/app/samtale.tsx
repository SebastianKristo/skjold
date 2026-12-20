import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from 'expo-router';
import { api } from '../src/api';
import { useInterval, useQuery } from '../src/hooks';
import { useFarger } from '../src/Palett';
import { useTimeline } from '../src/timeline';
import { select, toast, useSelection } from '../src/store';
import { GlassKnapp } from '../src/components/visning/Kontroller';
import { Pressable } from '../src/components/Trykk';
import { AssetImage } from '../src/components/Thumb';
import { PhotoGrid } from '../src/components/PhotoGrid';
import { Icon } from '../src/components/Icon';
import { Button, Loading, T } from '../src/components/ui';
import { choose } from '../src/components/Dialog';
import type { Melding } from '../src/oppdateringer';

function Velg({ send, opptatt }: { send: (ids: string[]) => void; opptatt: boolean }) {
  const t = useTimeline({ alleBilder: true });
  const sel = useSelection();
  useEffect(() => {
    select.start();
    return () => select.clear();
  }, []);
  return (
    <>
      {t.loading ? <Loading /> : <PhotoGrid buckets={t.buckets} lastVindu={t.lastVindu} />}
      <Button
        title={sel.ids.size > 100 ? 'Velg opptil 100 bilder' : 'Send valgte bilder (' + sel.ids.size + ')'}
        disabled={!sel.ids.size || sel.ids.size > 100 || opptatt}
        onPress={() => send([...sel.ids])}
      />
    </>
  );
}

export default function Samtale() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const f = useFarger();
  const kant = useSafeAreaInsets();
  const aktiv = useIsFocused();
  const [tekst, skriv] = useState('');
  const [velg, settVelg] = useState(false);
  const [bilder, bareBilder] = useState(false);
  const [opptatt, vent] = useState(false);
  const [eldre, settEldre] = useState<Melding[]>([]);
  const [slutt, settSlutt] = useState(false);
  const liste = useRef<FlatList<Melding>>(null);
  const q = useQuery(() => api.samtale(id), [id], aktiv);
  useInterval(q.reload, aktiv && !velg && !q.loading ? 5000 : null);
  const navn = q.data?.navn || 'Samtale';
  const siste = q.data?.meldinger ?? [];
  const nr = siste[0]?.id;
  useEffect(() => {
    if (aktiv && nr) api.lest(id, nr).catch(() => {});
  }, [id, nr, aktiv]);
  const alle = [...siste, ...eldre.filter((m) => !siste.some((n) => n.id === m.id))];
  const mer = async () => {
    if (opptatt) return;
    vent(true);
    try {
      const side = await api.samtale(id, alle[alle.length - 1].id);
      settEldre([...eldre, ...side.meldinger]);
      settSlutt(side.meldinger.length < 50);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      vent(false);
    }
  };
  const send = async (ids: string[] = [], hjerte = false) => {
    if (opptatt) return;
    vent(true);
    try {
      await api.sendMelding(id, hjerte ? '❤️' : tekst.trim(), ids);
      if (!hjerte) skriv('');
      settVelg(false);
      bareBilder(false);
      q.reload();
      liste.current?.scrollToOffset({ offset: 0 });
    } catch (e) {
      toast((e as Error).message);
    } finally {
      vent(false);
    }
  };
  const lagre = async (m: Melding) => {
    try {
      await api.lagreMelding(m.id);
      settEldre((a) => a.map((b) => (b.id === m.id ? { ...b, lagret: b.bilder } : b)));
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const trekk = async (m: Melding) => {
    if (
      !m.egen ||
      m.album_id ||
      (await choose('Trekk tilbake meldingen?', [{ label: 'Trekk tilbake', value: 'ja' }])) !== 'ja'
    )
      return;
    try {
      await api.trekkTilbake(m.id);
      settEldre((a) => a.filter((b) => b.id !== m.id));
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const meny = async () => {
    const valgt = await choose(
      navn,
      [
        { label: 'Oppdater', value: 'ny' },
        { label: 'Velg bilder', value: 'bilder' },
      ],
      'Lagrede bilder vises i tidslinjen så lenge de er delt. Hold inne en egen chatmelding for å trekke den tilbake.',
    );
    if (valgt === 'ny') {
      settEldre([]);
      settSlutt(false);
      q.reload();
    }
    if (valgt === 'bilder') settVelg(true);
  };
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{
        flex: 1,
        backgroundColor: f.bg,
        paddingTop: kant.top,
        paddingHorizontal: Math.max(16, kant.left, kant.right),
      }}
    >
      <View style={[s.rad, { paddingBottom: 10 }]}>
        <GlassKnapp
          icon="back"
          symbol="chevron.left"
          label="Tilbake"
          style={s.knapp}
          onPress={() => (velg ? settVelg(false) : router.back())}
        />
        <T weight="bold" size={17} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>
          {navn}
        </T>
        <GlassKnapp
          icon="photos"
          symbol="photo.on.rectangle"
          label={bilder ? 'Vis alle meldinger' : 'Vis bilder'}
          color={bilder ? f.accent : f.text}
          style={s.knapp}
          onPress={() => {
            settVelg(false);
            bareBilder(!bilder);
          }}
        />
        <GlassKnapp icon="more" symbol="ellipsis" label="Flere valg" style={s.knapp} onPress={meny} />
      </View>
      {velg ? (
        <View style={{ flex: 1, paddingBottom: kant.bottom + 8 }}>
          <Velg send={send} opptatt={opptatt} />
        </View>
      ) : (
        <>
          {q.error && (
            <Pressable onPress={q.reload}>
              <T color={f.accent}>Kunne ikke hente samtalen. Prøv igjen</T>
            </Pressable>
          )}
          <FlatList
            ref={liste}
            inverted
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
            data={bilder ? alle.filter((m) => m.bilder.length) : alle}
            keyExtractor={(m) => m.id}
            ListEmptyComponent={
              !q.data && q.loading ? <Loading /> : <T color={f.dim}>{bilder ? 'Ingen bilder her ennå' : 'Start samtalen'}</T>
            }
            ListFooterComponent={
              !slutt && siste.length === 50 ? (
                <Button title="Vis eldre meldinger" onPress={mer} disabled={opptatt} />
              ) : undefined
            }
            renderItem={({ item: m }) => {
              const lagret = m.bilder.every((b) => m.lagret.includes(b));
              const avsender = m.egen ? 'Du' : navn;
              return (
                <View style={[s.rad, { alignItems: 'flex-start', marginVertical: 12 }]}>
                  <View style={[s.avatar, { backgroundColor: m.egen ? f.card : f.accentSoft }]}>
                    <T weight="bold">{avsender[0]}</T>
                  </View>
                  <Pressable onLongPress={() => trekk(m)} style={{ flex: 1, gap: 6 }}>
                    <T size={13} color={f.dim} weight="semibold">
                      {avsender} ·{' '}
                      {new Date(m.tid).toLocaleString('nb-NO', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </T>
                    {!!m.tekst && <T size={16}>{m.tekst}</T>}
                    {!m.tekst && !m.bilder.length && <T color={f.dim}>Ingen tilgjengelige bilder</T>}
                    {!!m.bilder.length && (
                      <View style={s.rutenett}>
                        {m.bilder.slice(0, m.album_id ? 4 : 100).map((b, i) => (
                          <Pressable
                            key={b}
                            accessibilityLabel="Vis bilde"
                            style={{ width: i === 0 && m.bilder.length % 2 ? '100%' : '50%', aspectRatio: 1, padding: 1 }}
                            onLongPress={() => trekk(m)}
                            onPress={() => router.push(('/bilde/' + b) as never)}
                          >
                            <AssetImage id={b} kind={m.bilder.length > 4 ? 'thumb' : 'preview'} />
                          </Pressable>
                        ))}
                      </View>
                    )}
                    {m.album_id && !!m.bilder.length && (
                      <Pressable onPress={() => router.push(('/album/' + m.album_id) as never)}>
                        <T color={f.accentLight}>Åpne album · {m.bilder.length} delt</T>
                      </Pressable>
                    )}
                    {!m.egen && !!m.bilder.length && (
                      <Pressable disabled={lagret} onPress={() => lagre(m)} style={[s.rad, { minHeight: 44 }]}>
                        <Icon name={lagret ? 'check' : 'cloud'} size={20} color={lagret ? f.dim : f.accentLight} />
                        <T weight="semibold" color={lagret ? f.dim : f.accentLight}>
                          {lagret ? 'Lagret i mine bilder' : 'Lagre i mine bilder'}
                        </T>
                      </Pressable>
                    )}
                  </Pressable>
                </View>
              );
            }}
          />
          <View
            style={[
              s.rad,
              {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderColor: f.lineStrong,
                paddingTop: 10,
                paddingBottom: kant.bottom + 8,
              },
            ]}
          >
            <TextInput
              value={tekst}
              onChangeText={skriv}
              editable={!opptatt}
              placeholder="Skriv en melding"
              placeholderTextColor={f.dim}
              maxLength={2000}
              multiline
              style={{ color: f.text, fontSize: 16, flex: 1, maxHeight: 110, minHeight: 44 }}
            />
            <GlassKnapp
              icon="plus"
              symbol="photo.badge.plus"
              style={s.knapp}
              label="Velg bilder"
              onPress={() => settVelg(true)}
            />
            <GlassKnapp
              icon={tekst.trim() ? 'upload' : 'heart'}
              symbol={tekst.trim() ? 'arrow.up' : 'heart'}
              style={s.knapp}
              label={tekst.trim() ? 'Send' : 'Send hjerte'}
              disabled={opptatt}
              onPress={() => send([], !tekst.trim())}
            />
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  rad: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  knapp: { width: 44, height: 44 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rutenett: { flexDirection: 'row', flexWrap: 'wrap', borderRadius: 16, overflow: 'hidden' },
});
