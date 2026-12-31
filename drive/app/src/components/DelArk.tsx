import { useEffect, useState } from 'react';
import { Platform, Share as RNShare, TextInput, View } from 'react-native';
import { api } from '../api';
import { shareLink } from '../actions';
import { kanÅpnes } from '../kontor';
import { toast } from '../store';
import { colors, currentScheme, fonts, radius } from '../theme';
import type { Entry, EpostSvar, Invitasjon } from '../core/types';

import { FileIcon } from './FileIcon';
import { openSheet, SheetGroup, SheetHead, SheetLabel, SheetRow } from './Sheet';
import { Pressable } from './Trykk';
import { Button, T } from './ui';

type Rolle = 'viewer' | 'commenter' | 'editor';
const ROLLE: Record<Rolle, string> = { viewer: 'Se', commenter: 'Kommentere', editor: 'Redigere' };
const STATUS: Record<Invitasjon['status'], string> = { invitert: 'Invitert', apnet: 'Åpnet', utlopt: 'Utløpt' };
const DAGER = [7, 30, 90, 365];

const siden = (ms: number) => {
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 2) return 'nå nettopp';
  if (min < 60) return `for ${min} min siden`;
  if (min < 48 * 60) return `for ${Math.round(min / 60)} t siden`;
  return new Date(ms).toLocaleDateString('nb-NO');
};

/** «Del»-arket: inviter med e-post (rettighet, melding, utløp), «Delt med» og del lenke. Se docs/epost.md. */
export function åpneDelArk(e: Entry) {
  openSheet((close) => <DelArk entry={e} close={close} />);
}

function Valg<V extends string | number>({ verdier, verdi, tekst, onVelg }: { verdier: V[]; verdi: V; tekst: (v: V) => string; onVelg: (v: V) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 18, flexWrap: 'wrap' }}>
      {verdier.map((v) => {
        const på = v === verdi;
        return (
          <Pressable key={String(v)} onPress={() => onVelg(v)} accessibilityRole="button" accessibilityState={{ selected: på }}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: på ? colors.accent : colors.line, backgroundColor: på ? `${colors.accent}22` : 'transparent' }}>
            <T size={13} weight="medium" color={på ? colors.accentText : colors.text}>{tekst(v)}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

function DelArk({ entry: e, close }: { entry: Entry; close: () => void }) {
  const kontor = kanÅpnes(e);
  const roller: Rolle[] = kontor ? ['viewer', 'commenter', 'editor'] : ['viewer', 'editor'];
  const [epost, setEpost] = useState('');
  const [rolle, setRolle] = useState<Rolle>('viewer');
  const [melding, setMelding] = useState('');
  const [dager, setDager] = useState(30);
  const [sender, setSender] = useState(false);
  const [liste, setListe] = useState<Invitasjon[]>([]);
  const [oppsett, setOppsett] = useState<string | null | undefined>(undefined);
  const [kopi, setKopi] = useState<string | null>(null);
  const gyldig = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(epost.trim());

  const last = () => void api.client.invitations(e.path).then(setListe).catch(() => undefined);
  useEffect(() => {
    last();
    void api.client.emailSetup().then(setOppsett);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const delLenken = async (url: string) => {
    if (Platform.OS === 'web') {
      await (navigator as Navigator).clipboard?.writeText(url).catch(() => undefined);
      toast('Lenken er kopiert');
    } else await RNShare.share(Platform.OS === 'ios' ? { url, title: e.name } : { message: url, title: e.name }).catch(() => undefined);
  };
  const etterSending = async (svar: { url: string; email: EpostSvar }, til: string) => {
    if (svar.email.sent) {
      toast(`Invitasjonen er sendt til ${til}`);
      setKopi(null);
    } else setKopi(svar.url);
  };

  const send = async () => {
    if (!gyldig) return toast('Skriv en gyldig e-postadresse');
    setSender(true);
    try {
      const til = epost.trim();
      const r = await api.client.shareEmail(e.path, { email: til, role: rolle, message: melding.trim() || undefined, dager });
      setEpost('');
      setMelding('');
      await etterSending(r, til);
      last();
      api.changed();
    } catch (x) {
      toast((x as Error).message);
    } finally {
      setSender(false);
    }
  };

  const [removing, setRemoving] = useState<Invitasjon | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const valg = async (i: Invitasjon) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api.client.removeInvitation(i.id);
      setListe(rows => rows.filter(row => row.id !== i.id));
      setRemoving(null);
      last();
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const igjen = async (i: Invitasjon) => {
    try {
      await etterSending(await api.client.resendInvitation(i.id), i.email);
      last();
    } catch (x) {
      toast((x as Error).message);
    }
  };

  if (removing) return (
    <View style={{ padding: 22, gap: 16 }}>
      <T size={21} weight="bold">Fjerne tilgang?</T>
      <T>{removing.navn || removing.email} mister tilgangen til «{e.name}». Lenken slutter å virke med en gang.</T>
      {error ? <T accessibilityRole="alert">{error}</T> : null}
      <Button title="Fjern tilgang" loading={busy} disabled={busy} variant="danger" onPress={() => void valg(removing)} />
      <Button title="Avbryt" disabled={busy} variant="secondary" onPress={() => setRemoving(null)} />
    </View>
  );

  return (
    <View>
      <SheetHead left={<FileIcon entry={e} size={40} />} title={`Del «${e.name}»`} subtitle="Mottakeren trenger ingen konto" onClose={close} />

      <SheetLabel>Inviter med e-post</SheetLabel>
      <View style={{ paddingHorizontal: 18, gap: 10 }}>
        <TextInput
          value={epost}
          onChangeText={setEpost}
          placeholder="navn@eksempel.no"
          placeholderTextColor={colors.faint}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardAppearance={currentScheme()}
          accessibilityLabel="E-postadresse"
          style={{ fontFamily: fonts.regular, fontSize: 16, color: colors.text, backgroundColor: colors.card2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 12 }}
        />
      </View>
      <SheetLabel>Rettighet</SheetLabel>
      <Valg verdier={roller} verdi={rolle} tekst={(r) => ROLLE[r]} onVelg={setRolle} />
      <SheetLabel>Melding (valgfritt)</SheetLabel>
      <View style={{ paddingHorizontal: 18 }}>
        <TextInput
          value={melding}
          onChangeText={setMelding}
          multiline
          maxLength={500}
          placeholder="Hei! Her er …"
          placeholderTextColor={colors.faint}
          keyboardAppearance={currentScheme()}
          style={{ fontFamily: fonts.regular, fontSize: 15, color: colors.text, backgroundColor: colors.card2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 10, minHeight: 64, textAlignVertical: 'top' }}
        />
      </View>
      <SheetLabel>Lenken virker i</SheetLabel>
      <Valg verdier={DAGER} verdi={dager} tekst={(d) => (d === 365 ? '1 år' : `${d} dager`)} onVelg={setDager} />
      <View style={{ paddingHorizontal: 18, paddingTop: 16, gap: 8 }}>
        <Button title={oppsett === null ? 'Lag invitasjon' : 'Send invitasjon'} icon="mail" onPress={() => void send()} disabled={!gyldig} loading={sender} />
        {oppsett === null ? <T size={12.5} color={colors.dim}>E-post er ikke satt opp på serveren. Du får lenken og kan sende den selv.</T> : null}
      </View>

      {kopi ? (
        <View style={{ margin: 18, marginBottom: 0, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, gap: 10 }}>
          <T size={14} weight="semibold">E-posten ble ikke sendt</T>
          <T size={12} mono color={colors.dim} numberOfLines={2}>{kopi}</T>
          <Button title="Kopier eller del lenken" icon="share" variant="secondary" small onPress={() => void delLenken(kopi)} />
        </View>
      ) : null}

      {liste.length ? (
        <>
          <SheetLabel>Delt med</SheetLabel>
          <SheetGroup>{liste.map((i) => (
            <SheetRow
              key={i.id}
              icon="person"
              title={i.navn ?? i.email}
              subtitle={[STATUS[i.status], ROLLE[i.rolle], i.sist_sett ? `sist sett ${siden(i.sist_sett)}` : i.navn ? i.email : null].filter(Boolean).join(' · ')}
              onPress={() => { setError(''); setRemoving(i); }}
              right={i.status !== 'utlopt' ? (
                <Pressable onPress={event => { event.stopPropagation(); void igjen(i); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Send på nytt til ${i.email}`}>
                  <T size={13} weight="medium" color={colors.accentText}>Send på nytt</T>
                </Pressable>
              ) : undefined}
            />
          ))}</SheetGroup>
        </>
      ) : null}

      <SheetLabel>Lenke</SheetLabel>
      <SheetRow icon="link" title="Del lenke" subtitle="Alle med lenken kan se" onPress={() => { close(); void shareLink(e); }} />
    </View>
  );
}
