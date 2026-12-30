import { lagStil, useFarger } from '../../../src/tema';
import { prov } from '../../../src/prov';
import { bumpLibrary } from '../../../src/libraryVersion';
import { go } from '../../../src/nav';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, TextInput, View, type GestureResponderEvent } from 'react-native';
import { Image } from 'expo-image';
import { api } from '../../../src/api';
import { player, usePlayerValue } from '../../../src/player';
import { artistPath } from '../../../src/podcast';
import { alleFerdige, ferdigTekst, kanPrøveIgjen, MAPPE_HJELP, manglerIBiblioteket, skanneTekst, sporFor, venterPaSkanning } from '../../../src/nedlastingerSpill';
import { Pressable } from '../../../src/components/Trykk';
import { Lenke } from '../../../src/components/ArtistAlbum';
import { Icon } from '../../../src/components/Icon';
import { menuProps } from '../../../src/components/media';
import { markNotificationsSeen } from '../../../src/notifications';
import { useQuery } from '../../../src/hooks';
import { Screen } from '../../../src/components/Screen';
import { Button, Card, Cover, Empty, Loading, T } from '../../../src/components/ui';
import { fonts, radius } from '../../../src/theme';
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
  const s = useStil();
  const colors = useFarger();
  const q = useQuery(() => api.yubal(), []);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (q.data?.jobs) markNotificationsSeen(q.data.jobs);
  }, [q.data]);

  const [ventende, setVentende] = useState('');
  const synlig = q.data?.jobs.some(j => j.id === ventende);
  useEffect(() => {
    if (!ventende) return;
    if (synlig) { setVentende(''); return; }
    const frist = setTimeout(() => {
      setVentende('');
      setMsg('Yubal tok imot jobben, men den vises ikke i køen ennå. Oppdater siden for å sjekke.');
    }, 45000);
    return () => clearTimeout(frist);
  }, [ventende, synlig]);

  const klare = q.data?.jobs.filter(j => j.library?.state === 'ready' && j.library.kind === 'playlist').map(j => j.id).join(',');
  useEffect(() => { if (klare) bumpLibrary(); }, [klare]);

  // Oppdater mens noe lastes ned.
  const active = Boolean(ventende) || q.data?.jobs.some((j) => !['completed', 'failed', 'cancelled'].includes(j.status));
  useEffect(() => {
    if (!active || q.loading) return;
    const t = setTimeout(q.reload, 3000);
    return () => clearTimeout(t);
  }, [active, q.loading, q.reload]);

  // Ferdig, men ikke skannet inn i biblioteket ennå: se etter igjen litt senere.
  const skanner = Boolean(q.data && venterPaSkanning(q.data.jobs));
  useEffect(() => {
    if (!skanner || active || q.loading) return;
    const t = setTimeout(q.reload, 8000);
    return () => clearTimeout(t);
  }, [skanner, active, q.loading, q.reload]);

  const ferdige = q.data ? alleFerdige(q.data.jobs) : [];
  const mangler = q.data ? manglerIBiblioteket(q.data.jobs) : 0;

  // «Skann biblioteket på nytt»: serveren ber Navidrome skanne og glemmer gamle oppslag. Vi ser etter igjen noen ganger
  // mens skanningen går. Finnes noe fortsatt ikke etterpå, vises hjelpeteksten om musikkmappa.
  const [skann, setSkann] = useState<{ busy: boolean; msg: string; gjort: boolean }>({ busy: false, msg: '', gjort: false });
  const skannPåNytt = async () => {
    setSkann({ busy: true, msg: '', gjort: false });
    try {
      const r = await api.yubalRescan();
      setSkann({ busy: false, msg: skanneTekst(r.state), gjort: true });
      for (const ms of [4000, 12000, 30000, 60000]) setTimeout(q.reload, ms);
      q.reload();
    } catch (e) {
      setSkann({ busy: false, msg: (e as Error).message, gjort: false });
    }
  };

  const prøvIgjen = async (j: YubalJob) => {
    if (busy || ventende) return;
    setBusy(true);
    setMsg('');
    try {
      const { title, artist, kind } = j.content_info ?? {};
      const { id } = await api.yubalFetch(j.url, { title, artist, kind });
      if (!id) throw new Error('Yubal bekreftet ingen ny jobb.');
      setVentende(id);
      q.reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (subscribe: boolean) => {
    if (busy || !url.trim()) return;
    setBusy(true);
    setMsg('');
    try {
      if (subscribe) {
        const r = await api.yubalSubscribe(url.trim());
        if (!r.jobId) throw new Error('Serveren bekreftet ingen nedlasting. Bruk «Hent» og sjekk serverversjonen.');
        setVentende(r.jobId);
        setMsg(r.finnes ? 'Listen er allerede i køen. Automatisk synk er aktiv.' : 'Første synk er i køen. Yubal synker videre etter tidsplanen.');
      } else {
        const r = await api.yubalFetch(url.trim());
        if (!r.id) throw new Error('Ingen jobb ble bekreftet. Prøv igjen.');
        setVentende(r.id);
        setMsg('Lagt i køen.');
      }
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
      {q.error ? <Button title="Prøv å hente køen igjen" onPress={q.reload} variant="secondary" /> : null}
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
            <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'}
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
              <Button title="Hent" icon="download" onPress={() => submit(false)} disabled={!url.trim() || busy} loading={busy} />
              <Button title="Synk nå og hver natt" variant="ghost" onPress={() => submit(true)} disabled={!url.trim() || busy} />
            </View>
            {msg ? <T size={13} color={colors.textDim}>{msg}</T> : null}
            <T size={12} color={colors.textFaint}>Tips: Søk etter noe du ikke har, så får du «Hent»-knapper direkte i søkeresultatene.</T>
          </Card>

          {q.data.warning ? (
            <Card style={[s.melding, { borderColor: colors.danger }]}>
              <T weight="bold">Yubal lagrer kanskje et annet sted</T>
              <T size={13} color={colors.textDim}>{q.data.warning}</T>
            </Card>
          ) : null}
          {mangler ? (
            <Card style={s.melding}>
              <T weight="bold">{mangler > 1 ? `${mangler} nedlastinger finnes ikke i biblioteket` : 'Én nedlasting finnes ikke i biblioteket'}</T>
              <T size={13} color={colors.textDim}>
                Yubal rapporterer at filer er lastet ned eller allerede finnes. {MAPPE_HJELP} Kontroller også titler og artistnavn.
              </T>
              <Button title="Skann biblioteket på nytt" icon="refresh" variant="secondary" onPress={skannPåNytt} loading={skann.busy} style={{ alignSelf: 'flex-start', height: 36 }} />
              {skann.msg ? <T size={13} color={colors.textDim}>{skann.msg}</T> : null}
              {skann.gjort ? <T size={13} color={colors.text}>For spillelister må også M3U-filen være synlig for Navidrome.</T> : null}
            </Card>
          ) : null}

          <View style={s.koTopp}>
            <T weight="extrabold" size={20} style={{ flex: 1 }}>Kø</T>
            {ferdige.length ? (
              <Button title={ferdige.length > 1 ? 'Spill alle ferdige' : 'Spill'} icon="play" variant="secondary" onPress={() => player.playList(ferdige, 0)} style={{ height: 36 }} />
            ) : null}
          </View>
          {ventende && !synlig ? <T color={colors.textDim} style={{ paddingHorizontal: 16 }}>Venter på at jobben skal vises …</T> : null}
          {!ventende && q.data.online && !q.data.jobs.length ? <T color={colors.textDim} style={{ paddingHorizontal: 16 }}>Ingenting i køen.</T> : null}
          {q.data.jobs.map((j) => <JobbRad key={j.id} j={j} retry={kanPrøveIgjen(j, q.data!.jobs) ? () => prøvIgjen(j) : undefined} disabled={busy || Boolean(ventende)} onCancel={() => prov(api.yubalCancel(j.id).then(q.reload))} onRescan={skannPåNytt} skanner={skann.busy} />)}
        </>
      ) : null}
    </Screen>
  );
}

/** Én rad i køen. Ferdige nedlastinger som finnes i biblioteket kan trykkes på og spilles. */
function JobbRad({ j, onCancel, onRescan, skanner, retry, disabled }: { j: YubalJob; retry?: () => void; disabled: boolean; onCancel: () => void; onRescan: () => void; skanner: boolean }) {
  const s = useStil();
  const colors = useFarger();
  const info = j.content_info;
  const pct = Math.round(j.progress);
  const running = !['completed', 'failed', 'cancelled'].includes(j.status);
  const spor = sporFor(j);
  const spilles = usePlayerValue((st) => {
    const id = st.queue[st.index]?.id;
    return Boolean(id && spor.some((t) => t.id === id));
  });
  const [over, setOver] = useState(false);
  const status = j.status === 'completed' ? ferdigTekst(j) : STATUS[j.status];
  const tittel = info?.title ?? spor[0]?.title ?? j.url;

  // Funnet i biblioteket: omslaget derfra (riktig album, og virker uten nett til YouTube). Ellers bildet fra Yubal.
  const omslag = (
    <View style={[s.thumb, { backgroundColor: colors.surface3 }]}>
      {spor[0]?.coverId ? <Cover coverId={spor[0].coverId} seed={spor[0].albumId ?? spor[0].id} size={52} rounded={8} />
        : info?.thumbnail_url ? <Image source={{ uri: info.thumbnail_url }} style={s.thumb} /> : null}
      {spor.length && (over || spilles) ? (
        <View style={s.thumbLag} pointerEvents="none">
          <Icon name={spilles && !over ? 'bars' : 'play'} size={20} color="#FAFAFA" />
        </View>
      ) : null}
    </View>
  );

  if (!spor.length) {
    return (
      <View style={s.job}>
        {omslag}
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <T weight="semibold" numberOfLines={1} color={j.library && j.library.state !== 'ready' ? colors.textDim : colors.text}>{tittel}</T>
          <T size={12} color={colors.textDim} numberOfLines={1}>
            {info?.artist ? `${info.artist} · ` : ''}
            {status}
            {running && pct ? ` · ${pct} %` : ''}
          </T>
          {running ? (
            <View style={s.track}>
              <View style={[s.fill, { width: `${Math.max(4, pct)}%` }]} />
            </View>
          ) : null}
        </View>
        {retry ? <Button title="Prøv igjen" icon="refresh" variant="ghost" disabled={disabled} onPress={retry} style={{ height: 36 }} /> : null}
        {running ? <Button title="Avbryt" variant="ghost" onPress={onCancel} style={{ height: 34 }} /> : null}
        {j.status === 'completed' && j.library?.state === 'missing' ? (
          <Button title="Skann på nytt" icon="refresh" variant="ghost" onPress={onRescan} loading={skanner} style={{ height: 34 }} />
        ) : null}
      </View>
    );
  }

  // Funnet i biblioteket: trykk spiller (sangen, eller hele albumet fra start). Artist og album er egne lenker.
  const første = spor[0];
  const artist = artistPath(første);
  const albumId = j.library?.state === 'ready' ? j.library.albumId ?? første.albumId : første.albumId;
  const album = albumId ? `/album/${encodeURIComponent(albumId)}` : null;
  // Spilleliste: navnet går til spillelista i biblioteket.
  const liste = j.library?.state === 'ready' && j.library.kind === 'playlist' && j.library.playlistId ? `/playlist/${encodeURIComponent(j.library.playlistId)}` : null;
  const til = (sti: string) => (e: GestureResponderEvent) => { (e as unknown as { stopPropagation?: () => void })?.stopPropagation?.(); go(sti); };
  const enSang = j.library?.state === 'ready' && j.library.kind ? j.library.kind === 'song' : spor.length === 1;
  return (
    <Pressable
      onPress={() => player.playList(spor, 0)}
      {...(enSang ? menuProps(første) : null)}
      onHoverIn={() => setOver(true)}
      onHoverOut={() => setOver(false)}
      accessibilityRole="button"
      accessibilityLabel={enSang ? `Spill ${første.title}` : liste ? `Spill spillelista ${tittel}` : `Spill albumet ${tittel}`}
      style={({ pressed }) => [s.job, (over || pressed) && { backgroundColor: colors.surface2 }, Platform.OS === 'web' && ({ cursor: 'pointer' } as object)]}
    >
      {omslag}
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <T weight="semibold" numberOfLines={1} color={spilles ? colors.accent : colors.text}>{enSang ? første.title : tittel}</T>
        {liste ? (
          <T size={12} color={colors.textDim} numberOfLines={1}>
            <Lenke onPress={til(liste)} etikett={`${tittel}, gå til spillelista`}>Spilleliste</Lenke>
            {' · '}
            {spilles ? 'Spilles nå' : status}
          </T>
        ) : (
        <T size={12} color={colors.textDim} numberOfLines={1}>
          <Lenke onPress={artist ? til(artist) : undefined} etikett={artist ? `${første.artist}, gå til artisten` : undefined}>{første.artist}</Lenke>
          {første.album ? <>{' · '}<Lenke onPress={album ? til(album) : undefined} etikett={album ? `${første.album}, gå til albumet` : undefined}>{første.album}</Lenke></> : null}
          {' · '}
          {spilles ? 'Spilles nå' : status}
        </T>
        )}
      </View>
    </Pressable>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  input: { height: 48, borderRadius: radius.md, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 15, borderWidth: 1, borderColor: colors.line },
  job: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  thumb: { width: 52, height: 52, borderRadius: 8, overflow: 'hidden' },
  thumbLag: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 8 },
  melding: { marginHorizontal: 16, marginTop: 12, padding: 16, gap: 10, borderWidth: 1, borderColor: colors.line },
  koTopp: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 24, paddingBottom: 8 },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.surface3 },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
}));
