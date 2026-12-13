import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../src/api';
import { Pressable } from '../src/components/Trykk';
import { epostMelding, gyldigEpost, RETTIGHETER, statusTekst, VARIGHETER, varighetTekst, type EpostSvar, type Rettighet } from '../src/logikk/deling';
import { colors, themed } from '../src/theme';
import { Feil, Felt, harGlass, Ikon, Initialer, Knapp, T } from '../src/ui';

// «Del» fra dokumentet (Del-knappen og «…»): e-post, rettighet (se, kommentere, redigere), melding og varighet.
// Mottakeren trenger ingen konto: hun får en invitasjon fra Skjold-e-posten, skriver navnet sitt og åpner dokumentet
// i Skjold Kontor (med navnet sitt i dokumentet). Under står «Delt med» med status, «Send på nytt» og «Fjern tilgang».
// Uten e-postoppsett på serveren viser arket lenken, så eieren kan sende den selv. Se docs/epost.md.

interface Gjest {
  id: string;
  email: string;
  navn: string | null;
  rolle: Rettighet;
  status: 'invitert' | 'apnet' | 'utlopt';
  sist_sett: number | null;
}

export default function Del() {
  const p = useLocalSearchParams<{ id?: string; navn?: string }>();
  const id = String(p.id ?? '');
  const navn = String(p.navn ?? '');
  const inn = useSafeAreaInsets();
  const s = S();
  const [epost, setEpost] = useState('');
  const [rolle, setRolle] = useState<Rettighet>('viewer');
  const [melding, setMelding] = useState('');
  const [dager, setDager] = useState<number>(30);
  const [sender, setSender] = useState(false);
  const [feil, setFeil] = useState('');
  const [svar, setSvar] = useState<{ tekst: string; url: string | null } | null>(null);
  const [liste, setListe] = useState<Gjest[] | null>(null);
  const [fjerner, setFjerner] = useState<string | null>(null);
  const [opptatt, setOpptatt] = useState<string | null>(null);

  const last = () =>
    api.client.req<{ invitasjoner?: Gjest[] }>('/api/invitasjoner', { query: { id } })
      .then((r) => setListe(r.invitasjoner ?? []))
      .catch(() => setListe([]));
  useEffect(() => { if (id) void last(); }, [id]);

  const send = async () => {
    const til = epost.trim().toLowerCase();
    if (!gyldigEpost(til)) { setFeil('Skriv en gyldig e-postadresse'); return; }
    setFeil(''); setSender(true);
    try {
      const r = await api.client.req<{ url?: string; email?: EpostSvar; invitasjon?: unknown }>('/api/shares/email', {
        method: 'POST',
        body: { id, email: til, role: rolle, message: melding.trim() || undefined, dager },
      });
      const m = epostMelding(r.email, til, !r.invitasjon);
      setSvar({ tekst: m.tekst, url: m.lenke && r.url ? r.url : null });
      setEpost(''); setMelding('');
      void last();
    } catch (e) { setFeil((e as Error).message); } finally { setSender(false); }
  };

  const sendIgjen = async (g: Gjest) => {
    setOpptatt(g.id);
    try {
      const r = await api.client.req<{ url: string; email: EpostSvar }>(`/api/invitasjoner/${encodeURIComponent(g.id)}/send`, { method: 'POST', body: {} });
      const m = epostMelding(r.email, g.email, false);
      setSvar({ tekst: m.tekst, url: m.lenke ? r.url : null });
      void last();
    } catch (e) { setFeil((e as Error).message); } finally { setOpptatt(null); }
  };

  const fjern = async (g: Gjest) => {
    setOpptatt(g.id);
    try {
      await api.client.req(`/api/invitasjoner/${encodeURIComponent(g.id)}`, { method: 'DELETE' });
      setFjerner(null);
      setSvar({ tekst: `${g.navn || g.email} har ikke lenger tilgang.`, url: null });
      void last();
    } catch (e) { setFeil((e as Error).message); } finally { setOpptatt(null); }
  };

  const delLenke = (url: string) => void Share.share(Platform.OS === 'ios' ? { url } : { message: url }, { subject: navn }).catch(() => undefined);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: harGlass ? 'transparent' : colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[s.innhold, { paddingBottom: inn.bottom + 24 }]} keyboardShouldPersistTaps="handled">
        <View>
          <T size={22} weight="bold" accessibilityRole="header" style={{ letterSpacing: -0.4 }}>Del</T>
          <T size={13} color={colors.dim} numberOfLines={1} style={{ marginTop: 2 }}>«{navn}» · mottakeren trenger ingen konto</T>
        </View>

        <Felt
          ikon="person"
          placeholder="navn@eksempel.no"
          value={epost}
          onChangeText={(v) => { setEpost(v); setFeil(''); }}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={() => void send()}
          accessibilityLabel="E-postadresse"
        />
        <Feil tekst={feil} />

        <View style={s.kort} accessibilityRole="radiogroup">
          {RETTIGHETER.map((r, i) => (
            <Pressable key={r.id} onPress={() => setRolle(r.id)} accessibilityRole="radio" accessibilityState={{ checked: rolle === r.id }} accessibilityLabel={r.tittel}
              style={(st) => [s.valg, i > 0 && s.linje, st.pressed && { backgroundColor: colors.card3 }]}>
              <View style={{ flex: 1 }}>
                <T size={15} weight="medium">{r.tittel}</T>
                <T size={12.5} color={colors.dim}>{r.under}</T>
              </View>
              <View style={[s.radio, rolle === r.id && s.radioPa]}>{rolle === r.id ? <Ikon navn="sjekk" size={14} color={colors.onAccent} strek={2.4} /> : null}</View>
            </Pressable>
          ))}
        </View>

        <Felt etikett="Melding (valgfri)" placeholder="Kan du se over før fredag?" value={melding} onChangeText={setMelding} multiline maxLength={500} accessibilityLabel="Melding" />

        <View style={{ gap: 8 }}>
          <T size={11.5} mono color={colors.dim} style={{ letterSpacing: 1.2, textTransform: 'uppercase' }}>Lenken virker i</T>
          <View style={s.piller}>
            {VARIGHETER.map((d) => (
              <Pressable key={d} onPress={() => setDager(d)} accessibilityRole="radio" accessibilityState={{ checked: dager === d }} style={[s.pille, dager === d && s.pillePa]}>
                <T size={13} weight="medium" color={dager === d ? colors.onAccent : colors.text}>{varighetTekst(d)}</T>
              </Pressable>
            ))}
          </View>
        </View>

        <Knapp tittel="Send" onPress={() => void send()} laster={sender} disabled={!epost.trim()} />

        {svar ? (
          <View style={s.svar} accessibilityLiveRegion="polite">
            <T size={13.5} color={svar.url ? colors.accent : colors.text}>{svar.tekst}</T>
            {svar.url ? (
              <>
                <T mono size={11.5} color={colors.dim} numberOfLines={2} selectable>{svar.url}</T>
                <Knapp variant="flate" tittel="Del eller kopier lenken" onPress={() => delLenke(svar.url!)} />
              </>
            ) : null}
          </View>
        ) : null}

        <View style={{ gap: 6 }}>
          <T size={17} weight="semibold" accessibilityRole="header">Delt med</T>
          {liste === null ? <ActivityIndicator color={colors.accent} style={{ marginVertical: 12 }} /> : null}
          {liste?.length === 0 ? <T size={13} color={colors.dim}>Ingen gjester ennå.</T> : null}
          {liste?.length ? (
            <View style={s.kort}>
              {liste.map((g, i) => (
                <View key={g.id} style={[s.rad, i > 0 && s.linje]}>
                  <Initialer navn={g.navn || g.email} size={34} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={15} weight="medium" numberOfLines={1}>{g.navn || g.email}</T>
                    <T size={12} color={g.status === 'utlopt' ? colors.danger : colors.dim} numberOfLines={1}>{g.navn ? `${g.email} · ` : ''}{statusTekst(g)}</T>
                  </View>
                  {opptatt === g.id ? <ActivityIndicator color={colors.accent} /> : fjerner === g.id ? (
                    <View style={s.knapper}>
                      <Pressable onPress={() => void fjern(g)} accessibilityRole="button" style={[s.tekstKnapp, { backgroundColor: colors.danger }]}>
                        <T size={12.5} weight="semibold" color="#fff">Fjern tilgang</T>
                      </Pressable>
                      <Pressable onPress={() => setFjerner(null)} accessibilityRole="button" style={s.tekstKnapp}>
                        <T size={12.5} weight="medium">Avbryt</T>
                      </Pressable>
                    </View>
                  ) : (
                    <View style={s.knapper}>
                      {g.status !== 'utlopt' ? (
                        <Pressable onPress={() => void sendIgjen(g)} accessibilityRole="button" accessibilityLabel={`Send på nytt til ${g.email}`} style={s.tekstKnapp}>
                          <T size={12.5} weight="medium">Send igjen</T>
                        </Pressable>
                      ) : null}
                      <Pressable onPress={() => setFjerner(g.id)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Fjern tilgangen til ${g.navn || g.email}`} style={s.rundKnapp}>
                        <Ikon navn="lukk" size={16} color={colors.danger} />
                      </Pressable>
                    </View>
                  )}
                </View>
              ))}
            </View>
          ) : null}
        </View>

        <Pressable onPress={() => delLenke(`${api.serverUrl}/kontor/${encodeURIComponent(id)}`)} accessibilityRole="button" style={(st) => [s.kort, s.rad, st.pressed && { backgroundColor: colors.card3 }]}>
          <Ikon navn="delt" size={20} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <T size={15} weight="medium">Del lenken</T>
            <T size={12.5} color={colors.dim}>For dem som har konto på serveren</T>
          </View>
          <Ikon navn="pil" size={18} color={colors.faint} />
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const S = themed(() => StyleSheet.create({
  innhold: { padding: 20, gap: 16 },
  kort: { borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  valg: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  linje: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  radioPa: { backgroundColor: colors.accent, borderColor: colors.accent },
  piller: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pille: { paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  pillePa: { backgroundColor: colors.accent, borderColor: colors.accent },
  svar: { gap: 10, padding: 14, borderRadius: 16, backgroundColor: colors.card2 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, minHeight: 58 },
  knapper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tekstKnapp: { height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' },
  rundKnapp: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card3 },
}));
