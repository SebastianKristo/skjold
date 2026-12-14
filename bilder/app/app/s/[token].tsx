import { createElement, useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Modal, Platform, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../src/api';
import { Wordmark } from '../../src/components/Brand';
import { Icon } from '../../src/components/Icon';
import { Pressable } from '../../src/components/Trykk';
import { Button, Loading, T } from '../../src/components/ui';
import {
  antallTekst, deltAdresse, filAdresse, kolonner, lesDelt, rensNokkel, tolkFeil, utloperTekst,
  type DeltBilde, type DeltFeil, type DeltInnhold,
} from '../../src/deltLenkeLogikk';
import { colors, fonts, radius, space } from '../../src/theme';

/**
 * Delt lenke (/s/<nøkkel>): det noen har delt med deg fra Skjold Bilder, uten innlogging.
 * Lenken kommer fra «Del med en person» og «Del lenke», også på e-post (Skjold Post eller egen SMTP).
 * Henter innholdet fra serverens offentlige API (GET /api/shared/<nøkkel>), ber om passord når lenken har det,
 * og viser bildene i et rutenett med visning og nedlasting (når eieren har tillatt det).
 */

/** Serveren lenken gjelder: samme adresse som siden på web, ellers serveren appen er koblet til. */
function serverBase(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin;
  return api.base;
}

type Tilstand = { slag: 'laster' } | { slag: 'feil'; feil: DeltFeil } | { slag: 'ok'; innhold: DeltInnhold };

export default function DeltSide() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const nokkel = rensNokkel(token);
  const base = serverBase();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [tilstand, setTilstand] = useState<Tilstand>({ slag: 'laster' });
  const [passord, setPassord] = useState('');
  const [sender, setSender] = useState(false);
  const [apen, setApen] = useState<number | null>(null);

  const hent = useCallback(async (pw?: string) => {
    if (!nokkel) { setTilstand({ slag: 'feil', feil: tolkFeil(404, null) }); return; }
    if (!base) { setTilstand({ slag: 'feil', feil: { slag: 'annet', melding: 'Åpne lenken i nettleseren for å se det som er delt.' } }); return; }
    try {
      const r = await fetch(deltAdresse(base, nokkel, pw), { headers: { accept: 'application/json' } });
      const j = await r.json().catch(() => null);
      if (!r.ok) { setTilstand({ slag: 'feil', feil: tolkFeil(r.status, j) }); return; }
      setTilstand({ slag: 'ok', innhold: lesDelt(j) });
    } catch {
      setTilstand({ slag: 'feil', feil: tolkFeil(0, null) });
    }
  }, [base, nokkel]);

  useEffect(() => { void hent(); }, [hent]);

  // Fanetittelen på web.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.title = tilstand.slag === 'ok' ? `${tilstand.innhold.tittel} – Skjold Bilder` : 'Delt med deg – Skjold Bilder';
  }, [tilstand]);

  const sendPassord = async () => {
    if (!passord.trim() || sender) return;
    setSender(true);
    await hent(passord);
    setSender(false);
  };

  const bredde = Math.min(width, 1200);
  const kol = kolonner(bredde - space.md * 2);
  const rute = Math.floor((bredde - space.md * 2 - (kol - 1) * 4) / kol);

  const innhold = tilstand.slag === 'ok' ? tilstand.innhold : null;
  const fil = useMemo(() => (id: string, f: 'thumb' | 'preview' | 'video' | 'original') =>
    filAdresse(base, nokkel ?? '', id, f, innhold?.access ?? ''), [base, nokkel, innhold?.access]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Delt med deg' }} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xl, alignItems: 'center' }}>
        <View style={{ width: bredde, paddingHorizontal: space.md }}>
          <View style={st.topp}>
            <Wordmark size={18} />
          </View>

          {tilstand.slag === 'laster' ? <View style={{ paddingVertical: 80 }}><Loading label="Henter det som er delt …" /></View> : null}

          {tilstand.slag === 'feil' && tilstand.feil.slag === 'passord' ? (
            <View style={st.kort}>
              <View style={st.ikonRing}><Icon name="lock" size={24} color={colors.gold} /></View>
              <T size={22} weight="bold">Lenken har passord</T>
              <T color={colors.dim} style={{ lineHeight: 21 }}>Skriv inn passordet du fikk av den som delte lenken.</T>
              <View style={[st.felt, tilstand.feil.melding !== 'Lenken er beskyttet med passord' && { borderColor: colors.danger }]}>
                <Icon name="key" size={18} color={colors.dim} />
                <TextInput
                  value={passord}
                  onChangeText={setPassord}
                  onSubmitEditing={() => void sendPassord()}
                  placeholder="Passord"
                  placeholderTextColor={colors.faint}
                  secureTextEntry
                  autoFocus
                  autoCapitalize="none"
                  autoComplete="off"
                  style={st.input}
                  accessibilityLabel="Passord"
                />
              </View>
              {tilstand.feil.melding !== 'Lenken er beskyttet med passord' ? (
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  <Icon name="info" size={15} color={colors.danger} />
                  <T size={13} color={colors.danger}>{tilstand.feil.melding}</T>
                </View>
              ) : null}
              <Button title="Åpne" icon="unlock" onPress={() => void sendPassord()} loading={sender} disabled={!passord.trim()} />
            </View>
          ) : null}

          {tilstand.slag === 'feil' && tilstand.feil.slag !== 'passord' ? (
            <View style={st.kort}>
              <View style={st.ikonRing}><Icon name={tilstand.feil.slag === 'utlopt' ? 'clock' : 'link'} size={24} color={colors.gold} /></View>
              <T size={22} weight="bold">{tilstand.feil.slag === 'utlopt' ? 'Lenken er utløpt' : tilstand.feil.slag === 'borte' ? 'Finner ikke lenken' : 'Noe gikk galt'}</T>
              <T color={colors.dim} style={{ lineHeight: 21 }}>{tilstand.feil.melding}</T>
              {tilstand.feil.slag === 'nett' || tilstand.feil.slag === 'annet' ? <Button title="Prøv igjen" variant="secondary" onPress={() => { setTilstand({ slag: 'laster' }); void hent(); }} /> : null}
            </View>
          ) : null}

          {innhold ? (
            <>
              <View style={{ gap: 6, marginBottom: space.lg }}>
                <T mono size={11} color={colors.gold} style={{ letterSpacing: 1.6, textTransform: 'uppercase' }}>Delt med deg</T>
                <T size={28} weight="bold" style={{ lineHeight: 34 }}>{innhold.tittel}</T>
                <T size={14} color={colors.dim}>
                  {[innhold.eier ? `Fra ${innhold.eier}` : '', antallTekst(innhold.bilder) === innhold.tittel ? '' : antallTekst(innhold.bilder)].filter(Boolean).join(' · ')}
                </T>
                {innhold.beskrivelse ? <T color={colors.text} style={{ lineHeight: 22, marginTop: 6 }}>{innhold.beskrivelse}</T> : null}
                {innhold.utloper ? <T size={13} color={colors.dim}>{utloperTekst(innhold.utloper)}</T> : null}
              </View>
              {innhold.bilder.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                  {innhold.bilder.map((b, i) => (
                    <Pressable key={b.id} onPress={() => setApen(i)} accessibilityRole="imagebutton" accessibilityLabel={b.navn || `Bilde ${i + 1}`}
                      style={{ width: rute, height: rute, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.card }}>
                      <Image source={{ uri: fil(b.id, 'thumb') }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} recyclingKey={b.id} />
                      {b.type === 'video' ? <View style={st.videoMerke}><Icon name="play" size={14} color="#fff" fill="#fff" /></View> : null}
                    </Pressable>
                  ))}
                </View>
              ) : (
                <View style={st.kort}><T color={colors.dim}>Det er ingen bilder her nå.</T></View>
              )}
              <T size={12} color={colors.faint} style={{ marginTop: space.xl, textAlign: 'center' }}>
                Delt med Skjold Bilder. Du trenger ingen konto for å se bildene.
              </T>
            </>
          ) : null}
        </View>
      </ScrollView>

      {innhold && apen !== null && innhold.bilder[apen] ? (
        <Visning
          bilder={innhold.bilder}
          indeks={apen}
          nedlasting={innhold.nedlasting}
          fil={fil}
          onBytt={setApen}
          onLukk={() => setApen(null)}
        />
      ) : null}
    </View>
  );
}

/** Ett bilde i full størrelse, med forrige/neste, nedlasting og video. */
function Visning({ bilder, indeks, nedlasting, fil, onBytt, onLukk }: {
  bilder: DeltBilde[]; indeks: number; nedlasting: boolean;
  fil: (id: string, f: 'thumb' | 'preview' | 'video' | 'original') => string;
  onBytt: (i: number) => void; onLukk: () => void;
}) {
  const insets = useSafeAreaInsets();
  const b = bilder[indeks];
  const forrige = indeks > 0 ? () => onBytt(indeks - 1) : undefined;
  const neste = indeks < bilder.length - 1 ? () => onBytt(indeks + 1) : undefined;

  // Piltastene og Escape på web.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const tast = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onLukk();
      else if (e.key === 'ArrowLeft') forrige?.();
      else if (e.key === 'ArrowRight') neste?.();
    };
    window.addEventListener('keydown', tast);
    return () => window.removeEventListener('keydown', tast);
  });

  const lastNed = () => {
    const url = fil(b.id, 'original');
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      // Serveren sender filen som vedlegg med originalnavnet, så nettleseren laster den ned i stedet for å åpne den.
      const a = document.createElement('a');
      a.href = url;
      a.download = b.navn || '';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    void Linking.openURL(url);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onLukk}>
      <View style={{ flex: 1, backgroundColor: 'rgba(7,7,8,0.97)' }}>
        <View style={[st.visningTopp, { paddingTop: insets.top + 10 }]}>
          <Rund ikon="close" label="Lukk" onPress={onLukk} />
          <T size={13} mono color={colors.dim} numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{`${indeks + 1} av ${bilder.length}`}</T>
          {nedlasting ? <Rund ikon="download" label="Last ned" onPress={lastNed} /> : <View style={{ width: 44 }} />}
        </View>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          {b.type === 'video' && Platform.OS === 'web' ? (
            // react-native-web tegner vanlige HTML-elementer, så en <video> virker her.
            <VideoWeb key={b.id} src={fil(b.id, 'video')} poster={fil(b.id, 'preview')} />
          ) : (
            <Image source={{ uri: fil(b.id, 'preview') }} placeholder={{ uri: fil(b.id, 'thumb') }} style={{ flex: 1 }} contentFit="contain" transition={120} recyclingKey={b.id} />
          )}
          {b.type === 'video' && Platform.OS !== 'web' ? (
            <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="box-none">
              <Rund ikon="play" label="Spill av" onPress={() => void Linking.openURL(fil(b.id, 'video'))} stor />
            </View>
          ) : null}
          {forrige ? <View style={[st.pil, { left: 12 }]}><Rund ikon="back" label="Forrige" onPress={forrige} /></View> : null}
          {neste ? <View style={[st.pil, { right: 12 }]}><Rund ikon="forward" label="Neste" onPress={neste} /></View> : null}
        </View>
        <View style={{ paddingBottom: insets.bottom + 16, paddingHorizontal: 16, alignItems: 'center', gap: 10 }}>
          {b.navn ? <T size={13} color={colors.dim} numberOfLines={1}>{b.navn}</T> : null}
          {nedlasting ? <Button title="Last ned" icon="download" variant="secondary" small onPress={lastNed} /> : null}
        </View>
      </View>
    </Modal>
  );
}

function VideoWeb({ src, poster }: { src: string; poster: string }) {
  // Bare på web (se over). createElement unngår at TypeScript for React Native klager på HTML-taggen.
  return createElement('video', {
    src, poster, controls: true, autoPlay: true, playsInline: true,
    style: { width: '100%', height: '100%', objectFit: 'contain', background: 'transparent' },
  });
}

function Rund({ ikon, label, onPress, stor }: { ikon: 'close' | 'download' | 'back' | 'forward' | 'play'; label: string; onPress: () => void; stor?: boolean }) {
  const d = stor ? 64 : 44;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={(s) => [{ width: d, height: d, borderRadius: d / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(27,27,29,0.85)', borderWidth: 1, borderColor: colors.lineStrong }, s.pressed && { opacity: 0.6 }]}>
      <Icon name={ikon} size={stor ? 28 : 20} color={colors.text} fill={ikon === 'play' ? colors.text : undefined} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  topp: { flexDirection: 'row', alignItems: 'center', marginBottom: space.xl },
  kort: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: radius.xl, padding: space.lg, gap: 12, maxWidth: 480 },
  ikonRing: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldSoft, marginBottom: 4 },
  felt: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingHorizontal: 14, backgroundColor: colors.card2 },
  input: { flex: 1, paddingVertical: 12, color: colors.text, fontFamily: fonts.regular, fontSize: 16 },
  videoMerke: { position: 'absolute', right: 6, bottom: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(7,7,8,0.6)', alignItems: 'center', justifyContent: 'center' },
  visningTopp: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 10 },
  pil: { position: 'absolute', top: '50%', marginTop: -22 },
});
