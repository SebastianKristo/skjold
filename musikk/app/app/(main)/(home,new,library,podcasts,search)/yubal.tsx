import { go } from '../../../src/nav';
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { api } from '../../../src/api';
import { markNotificationsSeen } from '../../../src/notifications';
import { useQuery } from '../../../src/hooks';
import { Screen } from '../../../src/components/Screen';
import { Button, Card, Empty, Loading, T } from '../../../src/components/ui';
import { colors, fonts, radius } from '../../../src/theme';
import type { YubalJob } from '../../../src/types';

const STATUS: Record<YubalJob['status'], string> = {
  pending: 'Venter',
  fetching_info: 'Henter info',
  downloading: 'Laster ned',
  importing: 'Tagger og legger inn',
  completed: 'Ferdig · ligger i biblioteket',
  failed: 'Feilet',
  cancelled: 'Avbrutt',
};

export default function Yubal() {
  const q = useQuery(() => api.yubal(), []);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (q.data?.jobs) markNotificationsSeen(q.data.jobs);
  }, [q.data]);

  // Oppdater mens noe lastes ned.
  const active = q.data?.jobs.some((j) => !['completed', 'failed', 'cancelled'].includes(j.status));
  useEffect(() => {
    if (!active) return;
    const t = setInterval(q.reload, 3000);
    return () => clearInterval(t);
  }, [active, q.reload]);

  const submit = async (subscribe: boolean) => {
    setBusy(true);
    setMsg('');
    try {
      if (subscribe) await api.yubalSubscribe(url.trim());
      else await api.yubalFetch(url.trim());
      setMsg(subscribe ? 'Spillelisten synkes nå hver natt.' : 'Lagt i køen.');
      setUrl('');
      q.reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Nedlastinger" back onRefresh={q.reload} refreshing={false}>
      {q.loading && !q.data ? <Loading /> : null}
      {q.data && !q.data.configured ? (
        <Empty title="Yubal er ikke satt opp">
          <T color={colors.textDim} style={{ textAlign: 'center' }}>Legg inn adressen til Yubal under Kilder og innstillinger.</T>
          <Button title="Åpne innstillinger" variant="secondary" onPress={() => go('/settings')} />
        </Empty>
      ) : null}
      {q.data?.configured ? (
        <>
          {!q.data.online ? <T color={colors.danger} style={{ paddingHorizontal: 16 }}>Får ikke kontakt med Yubal akkurat nå.</T> : null}
          <Card style={{ marginHorizontal: 16, marginTop: 8, padding: 16, gap: 12 }}>
            <T weight="bold">Lim inn en lenke fra YouTube Music</T>
            <TextInput keyboardAppearance="dark"
              value={url}
              onChangeText={setUrl}
              placeholder="https://music.youtube.com/playlist?list=…"
              placeholderTextColor={colors.textFaint}
              autoCapitalize="none"
              autoCorrect={false}
              style={s.input}
              accessibilityLabel="Lenke fra YouTube Music"
            />
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <Button title="Hent" icon="download" onPress={() => submit(false)} disabled={!url.trim()} loading={busy} />
              <Button title="Synk spilleliste hver natt" variant="ghost" onPress={() => submit(true)} disabled={!url.trim() || busy} />
            </View>
            {msg ? <T size={13} color={colors.textDim}>{msg}</T> : null}
            <T size={12} color={colors.textFaint}>Tips: Søk etter noe du ikke har, så får du «Hent»-knapper direkte i søkeresultatene.</T>
          </Card>

          <T weight="extrabold" size={20} style={{ paddingHorizontal: 16, paddingTop: 24, paddingBottom: 8 }}>Kø</T>
          {!q.data.jobs.length ? <T color={colors.textDim} style={{ paddingHorizontal: 16 }}>Ingenting i køen.</T> : null}
          {q.data.jobs.map((j) => {
            const info = j.content_info;
            const pct = Math.round(j.progress);
            const running = !['completed', 'failed', 'cancelled'].includes(j.status);
            return (
              <View key={j.id} style={s.job}>
                {info?.thumbnail_url ? <Image source={{ uri: info.thumbnail_url }} style={s.thumb} /> : <View style={[s.thumb, { backgroundColor: colors.surface3 }]} />}
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <T weight="semibold" numberOfLines={1}>{info?.title ?? j.url}</T>
                  <T size={12} color={colors.textDim} numberOfLines={1}>
                    {info?.artist ? `${info.artist} · ` : ''}
                    {STATUS[j.status]}
                    {running && pct ? ` · ${pct} %` : ''}
                  </T>
                  {running ? (
                    <View style={s.track}>
                      <View style={[s.fill, { width: `${Math.max(4, pct)}%` }]} />
                    </View>
                  ) : null}
                </View>
                {running ? <Button title="Avbryt" variant="ghost" onPress={() => api.yubalCancel(j.id).then(q.reload)} style={{ height: 34 }} /> : null}
              </View>
            );
          })}
        </>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  input: { height: 48, borderRadius: radius.md, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 15, borderWidth: 1, borderColor: colors.line },
  job: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  thumb: { width: 52, height: 52, borderRadius: 8 },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.surface3 },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
});
