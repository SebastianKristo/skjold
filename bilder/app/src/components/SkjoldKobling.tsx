import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Platform, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Haptics } from '../haptikk';
import { api } from '../api';
import { useQuery } from '../hooks';
import { delForklaring, delTekst, filterKandidater, kandidatMerke, kanVelges, kontoNavn } from '../personKobling';
import { toast } from '../store';
import { colors, radius } from '../theme';
import type { Kandidat, Person } from '../types';
import { SkjoldMark } from './Brand';
import { confirm } from './Dialog';
import { Icon } from './Icon';
import { UserAvatar } from './SkjoldRing';
import { Button, ErrorView, Field, IconButton, Loading, T, Toggle } from './ui';

// «Koble til Skjold-bruker» på personsiden: arket med kandidatene, og kortet når personen er koblet.

const native = Platform.OS === 'ios' || Platform.OS === 'android';
const haptikk = (f: () => Promise<void>) => { if (native) f().catch(() => undefined); };

/** Arket: søk og lista over Skjold-kontoer (medlemmer i Skjold Cloud og brukerne her). */
export function SkjoldKoblingArk({ person, onClose }: { person: Person; onClose: () => void }) {
  const q = useQuery(() => api.personCandidates(person.id), [person.id]);
  const [sok, setSok] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const list = useMemo(() => filterKandidater(q.data?.candidates ?? [], sok), [q.data, sok]);
  // iOS: systemets ark (får Liquid Glass selv på iOS 26). Ellers en boks midt på skjermen.
  const sheet = Platform.OS === 'ios';

  const velg = async (k: Kandidat) => {
    if (!kanVelges(k, person.id)) {
      haptikk(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
      toast(kandidatMerke(k, person.id) ?? 'Kontoen er koblet til en annen person');
      return;
    }
    haptikk(() => Haptics.selectionAsync());
    const key = k.sub ?? k.userId ?? '';
    setBusy(key);
    try {
      await api.linkPerson(person.id, k.sub ? { sub: k.sub } : { user_id: k.userId ?? '' });
      haptikk(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
      toast(k.isMe ? 'Koblet til deg' : `Koblet til ${kontoNavn(k)}`);
      onClose();
    } catch (e) {
      haptikk(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const body = (
    <View style={[sheet ? { flex: 1, paddingTop: 18, paddingBottom: insets.bottom } : s.box]}>
      <View style={s.head}>
        <View style={{ flex: 1 }}>
          <T weight="semibold" size={19}>Koble til Skjold-bruker</T>
          <T size={13.5} color={colors.dim} style={{ marginTop: 4 }}>
            Hvem er {person.name || 'denne personen'}? Velg kontoen i Skjold Cloud eller en bruker her.
          </T>
        </View>
        <IconButton icon="close" label="Lukk" onPress={onClose} />
      </View>
      <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
        <Field icon="search" placeholder="Søk etter navn eller e-post" value={sok} onChangeText={setSok} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
      </View>
      {q.data && !q.data.cloud ? (
        <T size={12.5} color={colors.faint} style={{ paddingHorizontal: 16, paddingTop: 8 }}>
          {q.data.cloudError ? `Fikk ikke hentet medlemmene fra Skjold Cloud: ${q.data.cloudError}` : 'Serveren er ikke koblet til Skjold Cloud. Viser brukerne her.'}
        </T>
      ) : null}
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : (
        <FlatList
          data={list}
          keyExtractor={(k) => k.sub ?? k.userId ?? k.email}
          style={sheet ? { flex: 1 } : { maxHeight: 440 }}
          contentContainerStyle={{ paddingHorizontal: 8, paddingVertical: 10 }}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<T size={14} color={colors.dim} style={{ textAlign: 'center', padding: 24 }}>{sok ? 'Ingen treff.' : 'Ingen kontoer å velge.'}</T>}
          renderItem={({ item: k }) => {
            const merke = kandidatMerke(k, person.id);
            const ok = kanVelges(k, person.id);
            const valgt = k.person?.id === person.id;
            return (
              <Pressable
                onPress={() => velg(k)}
                accessibilityRole="button"
                accessibilityLabel={`${kontoNavn(k)}${merke ? `, ${merke}` : ''}`}
                style={(st) => [s.row, st.pressed && { backgroundColor: colors.card3 }, !ok && { opacity: 0.5 }]}
              >
                {/* Skjold-ringen bare for kontoer i Skjold (med sub). */}
                <UserAvatar size={44} name={k.name} email={k.email} uri={k.picture} ring={Boolean(k.sub)} background={colors.card} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={15} weight="medium" numberOfLines={1}>{kontoNavn(k)}</T>
                  {k.email && k.name ? <T size={12.5} color={colors.dim} numberOfLines={1}>{k.email}</T> : null}
                  {merke ? (
                    <View style={[s.badge, (k.hasUser || k.isMe) && ok && { backgroundColor: colors.accentSoft }]}>
                      <T size={10.5} mono color={(k.hasUser || k.isMe) && ok ? colors.accent : colors.dim}>{merke}</T>
                    </View>
                  ) : null}
                </View>
                {busy === (k.sub ?? k.userId ?? '') ? <ActivityIndicator color={colors.accent} /> : valgt ? <Icon name="check" size={20} color={colors.accent} /> : null}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );

  if (sheet) {
    return (
      <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
        <View style={{ flex: 1, backgroundColor: colors.card }}>{body}</View>
      </Modal>
    );
  }
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Lukk" />
        {body}
      </View>
    </Modal>
  );
}

/** Kortet når personen er koblet: brikke med Skjold-bildet og navnet, deling, omslag og «Fjern kobling». */
export function SkjoldKoblingKort({ person }: { person: Person }) {
  const sk = person.skjold;
  const [busy, setBusy] = useState(false);
  if (!sk) return null;
  const navn = kontoNavn(sk);

  const sett = async (body: { share_photos?: boolean; use_avatar?: boolean }) => {
    haptikk(() => Haptics.selectionAsync());
    setBusy(true);
    try {
      await api.linkPerson(person.id, body);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const fjern = async () => {
    const tekst = person.sharePhotos ? `${navn} mister tilgangen til «Bilder av deg». Bildene dine slettes ikke.` : 'Personen og bildene beholdes.';
    if (!(await confirm('Fjerne koblingen?', tekst, { ok: 'Fjern kobling', danger: true }))) return;
    haptikk(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    await api.unlinkPerson(person.id).catch((e: Error) => toast(e.message));
  };

  return (
    <View style={s.card}>
      {/* Glass brukes bare i navigasjonslaget (se Glass.tsx), så brikken er en vanlig kapsel. */}
      <View style={s.chip}>
        <UserAvatar size={30} name={sk.name} email={sk.email} uri={sk.picture} ring={Boolean(sk.sub)} background={colors.card2} />
        <View style={{ flexShrink: 1 }}>
          <T size={13.5} weight="medium" numberOfLines={1}>{person.isMe ? `${navn} (deg)` : navn}</T>
          {sk.email ? <T size={11} mono color={colors.dim} numberOfLines={1}>{sk.email}</T> : null}
        </View>
        <SkjoldMark size={14} />
      </View>
      {!person.isMe ? (
        <View style={s.option}>
          <View style={{ flex: 1 }}>
            <T size={14.5} weight="medium">{delTekst(person)}</T>
            <T size={12.5} color={colors.dim} style={{ marginTop: 2 }}>{delForklaring(person)}</T>
          </View>
          <Toggle value={Boolean(person.sharePhotos)} label={delTekst(person)} onChange={(v) => sett({ share_photos: v })} />
        </View>
      ) : null}
      {sk.picture ? (
        <View style={s.option}>
          <T size={14.5} weight="medium" style={{ flex: 1 }}>Bruk Skjold-bildet som omslag</T>
          <Toggle value={Boolean(person.useAvatar)} label="Bruk Skjold-bildet som omslag" onChange={(v) => sett({ use_avatar: v })} />
        </View>
      ) : null}
      <Button title="Fjern kobling" icon="close" small variant="ghost" disabled={busy} onPress={fjern} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 560, backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, paddingTop: 18, zIndex: 2 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 9, borderRadius: radius.lg },
  badge: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.card3 },
  card: { marginHorizontal: 16, marginBottom: 10, padding: 12, gap: 10, borderRadius: radius.xl, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  chip: { backgroundColor: colors.card2, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong, flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start', paddingVertical: 5, paddingLeft: 5, paddingRight: 14, maxWidth: '100%' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
