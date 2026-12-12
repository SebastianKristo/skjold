import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { shareUrl } from '../actions';
import { api } from '../api';
import { epostMelding, gyldigEpost, statusTekst, VARIGHETER, type Invitasjon } from '../invitasjon';
import { toast } from '../store';
import { colors } from '../theme';
import { Ark } from './Ark';
import { Icon } from './Icon';
import { Pressable } from './Trykk';
import { Button, Field, Kicker, T, Toggle } from './ui';

// «Del med e-post» for et album: mottakeren får en invitasjon og trenger ingen konto. Hun skriver navnet sitt og ser
// albumet (og kan legge til bilder hvis eieren vil). Under skjemaet står «Delt med», med status, «Send på nytt» og
// «Fjern tilgang». Uten e-postoppsett på serveren får eieren lenken og sender den selv. Se docs/epost.md.

type Rolle = 'viewer' | 'contributor';

export function InviterArk({ apen, onLukk, albumId, albumNavn }: { apen: boolean; onLukk: () => void; albumId: string; albumNavn: string }) {
  const { height } = useWindowDimensions();
  const [epost, setEpost] = useState('');
  const [rolle, setRolle] = useState<Rolle>('viewer');
  const [nedlasting, setNedlasting] = useState(true);
  const [melding, setMelding] = useState('');
  const [dager, setDager] = useState<number>(30);
  const [sender, setSender] = useState(false);
  const [feil, setFeil] = useState<string | null>(null);
  const [svar, setSvar] = useState<{ tekst: string; url: string | null } | null>(null);
  const [liste, setListe] = useState<Invitasjon[] | null>(null);
  const [fjerner, setFjerner] = useState<string | null>(null);
  const [opptatt, setOpptatt] = useState<string | null>(null);

  const last = () => api.invitasjoner(albumId).then(setListe).catch(() => setListe([]));
  useEffect(() => {
    if (!apen) return;
    setEpost(''); setMelding(''); setFeil(null); setSvar(null); setFjerner(null); setListe(null);
    void last();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apen, albumId]);

  const send = async () => {
    const til = epost.trim().toLowerCase();
    if (!gyldigEpost(til)) { setFeil('Skriv en gyldig e-postadresse'); return; }
    setFeil(null); setSender(true);
    try {
      const r = await api.inviter(albumId, { email: til, role: rolle, allow_download: nedlasting, message: melding.trim() || undefined, dager });
      const m = epostMelding(r.email, til);
      setSvar({ tekst: m.tekst, url: m.lenke ? r.url : null });
      setEpost(''); setMelding('');
      void last();
    } catch (e) { setFeil((e as Error).message); } finally { setSender(false); }
  };

  const sendIgjen = async (i: Invitasjon) => {
    setOpptatt(i.id);
    try {
      const r = await api.sendInvitasjonIgjen(i.id);
      const m = epostMelding(r.email, i.email);
      if (m.lenke) setSvar({ tekst: m.tekst, url: r.url }); else toast(m.tekst);
      void last();
    } catch (e) { toast((e as Error).message); } finally { setOpptatt(null); }
  };

  const fjern = async (i: Invitasjon) => {
    setOpptatt(i.id);
    try { await api.fjernInvitasjon(i.id); setFjerner(null); toast(`${i.navn || i.email} har ikke lenger tilgang`); void last(); }
    catch (e) { toast((e as Error).message); } finally { setOpptatt(null); }
  };

  return (
    <Ark apen={apen} onLukk={onLukk} etikett="Del med e-post">
      {() => (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView style={{ maxHeight: height * 0.82 }} contentContainerStyle={s.innhold} keyboardShouldPersistTaps="handled">
            <View>
              <T size={20} weight="semibold" accessibilityRole="header">Del med e-post</T>
              <T size={13} color={colors.dim} numberOfLines={1} style={{ marginTop: 2 }}>«{albumNavn}» · mottakeren trenger ingen konto</T>
            </View>

            <Field
              icon="mail"
              placeholder="navn@eksempel.no"
              value={epost}
              onChangeText={(v) => { setEpost(v); setFeil(null); }}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="send"
              onSubmitEditing={() => void send()}
              accessibilityLabel="E-postadresse"
              style={feil ? { borderColor: colors.danger } : undefined}
            />
            {feil ? (
              <View style={s.feil}><Icon name="info" size={14} color={colors.danger} /><T size={12.5} color={colors.danger}>{feil}</T></View>
            ) : null}

            <View style={{ gap: 8 }}>
              <Kicker>Tilgang</Kicker>
              <View style={s.valg}>
                <Valg tekst="Kan se" ikon="eye" aktiv={rolle === 'viewer'} onPress={() => setRolle('viewer')} />
                <Valg tekst="Kan legge til" ikon="plus" aktiv={rolle === 'contributor'} onPress={() => setRolle('contributor')} />
              </View>
            </View>

            <View style={s.bryter}>
              <View style={{ flex: 1 }}>
                <T size={14.5} weight="medium">Kan laste ned originalene</T>
                <T size={12} color={colors.dim}>Uten dette ser gjesten bare bildene.</T>
              </View>
              <Toggle value={nedlasting} onChange={setNedlasting} label="Kan laste ned originalene" />
            </View>

            <Field label="Melding (valgfri)" placeholder="Her er bildene fra hytta!" value={melding} onChangeText={setMelding} multiline maxLength={500} accessibilityLabel="Melding" />

            <View style={{ gap: 8 }}>
              <Kicker>Lenken virker i</Kicker>
              <View style={s.valg}>
                {VARIGHETER.map((d) => (
                  <Valg key={d} tekst={d === 365 ? '1 år' : `${d} dager`} aktiv={dager === d} onPress={() => setDager(d)} />
                ))}
              </View>
            </View>

            <Button title="Send invitasjon" icon="mail" onPress={() => void send()} loading={sender} disabled={!epost.trim()} />

            {svar ? (
              <View style={s.svar} accessibilityLiveRegion="polite">
                <T size={13.5} color={svar.url ? colors.gold : colors.ok}>{svar.tekst}</T>
                {svar.url ? (
                  <>
                    <T mono size={11.5} color={colors.dim} numberOfLines={2} selectable>{svar.url}</T>
                    <Button small variant="secondary" icon="share" title="Del eller kopier lenken" onPress={() => void shareUrl(svar.url!, albumNavn)} />
                  </>
                ) : null}
              </View>
            ) : null}

            <View style={{ gap: 4 }}>
              <Kicker>Delt med</Kicker>
              {liste === null ? <ActivityIndicator color={colors.accent} style={{ marginVertical: 12 }} /> : null}
              {liste?.length === 0 ? <T size={13} color={colors.dim} style={{ paddingVertical: 8 }}>Ingen ennå.</T> : null}
              {liste?.map((i) => (
                <View key={i.id} style={s.rad}>
                  <View style={s.avatar}><T size={14} weight="semibold" color={colors.gold}>{(i.navn || i.email).slice(0, 1).toUpperCase()}</T></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={14.5} weight="medium" numberOfLines={1}>{i.navn || i.email}</T>
                    <T size={12} color={i.status === 'utlopt' ? colors.danger : colors.dim} numberOfLines={1}>
                      {i.navn ? `${i.email} · ` : ''}{statusTekst(i)}
                    </T>
                  </View>
                  {opptatt === i.id ? <ActivityIndicator color={colors.accent} /> : fjerner === i.id ? (
                    <View style={s.knapper}>
                      <Button small variant="danger" title="Fjern tilgang" onPress={() => void fjern(i)} />
                      <Button small variant="ghost" title="Avbryt" onPress={() => setFjerner(null)} />
                    </View>
                  ) : (
                    <View style={s.knapper}>
                      {i.status !== 'utlopt' ? (
                        <Pressable onPress={() => void sendIgjen(i)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Send på nytt til ${i.email}`} style={s.ikonKnapp}>
                          <Icon name="refresh" size={18} color={colors.text} />
                        </Pressable>
                      ) : null}
                      <Pressable onPress={() => setFjerner(i.id)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Fjern tilgangen til ${i.navn || i.email}`} style={s.ikonKnapp}>
                        <Icon name="close" size={18} color={colors.danger} />
                      </Pressable>
                    </View>
                  )}
                </View>
              ))}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </Ark>
  );
}

function Valg({ tekst, ikon, aktiv, onPress }: { tekst: string; ikon?: 'eye' | 'plus'; aktiv: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: aktiv }} accessibilityLabel={tekst} style={[s.chip, aktiv && s.chipPa]}>
      {ikon ? <Icon name={ikon} size={15} color={aktiv ? colors.bgDeep : colors.dim} /> : null}
      <T size={13} weight="medium" color={aktiv ? colors.bgDeep : colors.text}>{tekst}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  innhold: { paddingHorizontal: 20, paddingBottom: 12, gap: 16 },
  feil: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -8 },
  valg: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.lineStrong },
  chipPa: { backgroundColor: colors.gold, borderColor: colors.gold },
  bryter: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  svar: { gap: 8, padding: 14, borderRadius: 14, backgroundColor: colors.goldSoft },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  avatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldSoft },
  knapper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ikonKnapp: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
});
