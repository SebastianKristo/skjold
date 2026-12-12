import { useState } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Pressable } from '../Trykk';
import { Icon } from '../Icon';
import { api } from '../../api';
import { endreBruker, hentBrukere } from '../../admin';
import { brukerKilde, byteTekst, filtrerBrukere, lagringTekst, parseGrense, type AdminBruker } from '../../adminLogikk';
import { cloudMembers, createUser, immichTable, linkUser, userProgress, type CloudMember, type ImmichUserRow } from '../../adminImmich';
import { count } from '../../format';
import { harEkteEpost, sendLenkeTilBruker } from '../../glemt';
import { useInterval, useQuery } from '../../hooks';
import { toast } from '../../store';
import { colors, fonts, radius } from '../../theme';
import { choose, confirm, prompt } from '../Dialog';
import { UserProgressList } from '../ImmichAdmin';
import { UserAvatar } from '../SkjoldRing';
import { Button, Card, ErrorView, Field, IconButton, Kicker, Loading, Row, T } from '../ui';
import { Maaler, Pille, Seksjon } from './deler';

/**
 * Brukerne på serveren, som en tabell: navn og e-post, rolle, lagring, kilde og «⋯» med alt som kan endres.
 * Nye brukere kan kobles til en Skjold Cloud-konto (de logger inn med «Logg inn med Skjold») og/eller en Immich-bruker
 * (bildene, albumene og personene importeres inn i brukeren). Det samme kan kobles på brukere som finnes.
 */
export function Brukere({ bred, style, onEndret }: { bred: boolean; style?: StyleProp<ViewStyle>; onEndret?: () => void }) {
  const q = useQuery(() => hentBrukere(), []);
  const members = useQuery(() => cloudMembers().catch(() => ({ paired: false, members: [] as CloudMember[] })), []);
  const immich = useQuery(() => immichTable().then((t) => t.users).catch(() => [] as ImmichUserRow[]), []);
  const prog = useQuery(() => userProgress().catch(() => ({ users: [], partners: 0, sharedAlbums: 0, notes: [] })), []);
  const running = (prog.data?.users ?? []).some((u) => u.state === 'running' || u.state === 'waiting');
  useInterval(() => prog.reload(), running ? 2000 : null);
  const [sok, setSok] = useState('');

  const freeMembers = (members.data?.members ?? []).filter((m) => !m.linked);
  const freeImmich = (immich.data ?? []).filter((u) => !u.userId && u.readable);

  const pickMember = async (title: string): Promise<CloudMember | null> => {
    if (!freeMembers.length) { toast(members.data?.paired ? 'Alle medlemmene i Skjold Cloud har allerede en bruker.' : 'Serveren er ikke koblet til Skjold Cloud.'); return null; }
    const v = await choose(title, freeMembers.map((m) => ({ value: m.sub, label: m.name || m.email || m.sub, subtitle: m.email ?? undefined, icon: 'cloud' as const })));
    return freeMembers.find((m) => m.sub === v) ?? null;
  };
  const pickImmich = async (title: string): Promise<ImmichUserRow | null> => {
    if (!freeImmich.length) { toast(immich.data?.length ? 'Alle Immich-brukerne er koblet.' : 'Immich er ikke satt opp (Administrasjon → Import).'); return null; }
    const v = await choose(title, freeImmich.map((u) => ({
      value: u.immichId, label: u.name || u.email, icon: 'import' as const,
      subtitle: [u.email, u.assetCount != null ? `${count(u.assetCount)} bilder og videoer` : null].filter(Boolean).join(' · '),
    })), 'Bildene, albumene og personene til Immich-brukeren importeres inn i brukeren.');
    return freeImmich.find((u) => u.immichId === v) ?? null;
  };
  const reloadAll = () => { q.reload(); members.reload(); immich.reload(); prog.reload(); onEndret?.(); };

  /** «⋯»: rolle, grense, passord, koblinger og sperring. */
  const meny = async (u: AdminBruker) => {
    const meg = u.id === api.user?.id;
    const navn = u.name || u.email;
    const what = await choose(navn, [
      ...(!meg ? [{ value: 'role', label: u.role === 'admin' ? 'Gjør til vanlig bruker' : 'Gjør til administrator', icon: 'server' as const, subtitle: u.role === 'admin' ? 'Mister tilgangen til Administrasjon' : 'Kan se jobber, biblioteker, brukere og importere' }] : []),
      { value: 'grense', label: 'Lagringsgrense', icon: 'backup', subtitle: u.quota ? `Nå: ${byteTekst(u.quota)}` : 'Ingen grense nå' },
      { value: 'passord', label: u.hasPassword ? 'Nytt passord' : 'Lag passord', icon: 'lock', subtitle: u.skjold ? 'I tillegg til «Logg inn med Skjold»' : 'Brukeren logger inn med e-post og passord' },
      ...(u.twoFactor ? [{ value: 'tofaktor', label: 'Slå av tofaktor', icon: 'qr' as const, subtitle: 'Hvis brukeren har mistet telefonen og reservekodene' }] : []),
      ...(harEkteEpost(u.email) ? [{ value: 'tilbakestill', label: 'Send lenke for nytt passord', icon: 'mail' as const, subtitle: `E-post til ${u.email} (via Skjold Cloud)` }] : []),
      { value: 'immich', label: u.immich ? 'Bytt Immich-bruker' : 'Koble Immich-bruker', icon: 'import', subtitle: u.immich ? `Nå: ${u.immich.name || u.immich.email}` : 'Importer bildene fra en bruker i Immich' },
      ...(u.immich ? [{ value: 'unimmich', label: 'Fjern Immich-koblingen', icon: 'close' as const, subtitle: 'Bildene som er importert, blir værende' }] : []),
      ...(!u.skjold ? [{ value: 'skjold', label: 'Koble Skjold Cloud-konto', icon: 'cloud' as const, subtitle: 'Brukeren logger inn med «Logg inn med Skjold»' }] : []),
      ...(!meg ? [{ value: 'sperr', label: u.disabled ? 'Opphev sperren' : 'Sperr brukeren', icon: u.disabled ? 'check' as const : 'personOff' as const, subtitle: u.disabled ? 'Brukeren kan logge inn igjen' : 'Logges ut overalt. Bildene blir værende.' }] : []),
    ]);
    try {
      if (what === 'role') {
        await endreBruker(u.id, { role: u.role === 'admin' ? 'user' : 'admin' });
        toast(u.role === 'admin' ? `${navn} er nå vanlig bruker` : `${navn} er nå administrator`);
      } else if (what === 'grense') {
        const t = await prompt(`Lagringsgrense for ${navn}`, { text: 'Skriv for eksempel «50 GB» eller «1 TB». Tomt betyr ingen grense.', initial: u.quota ? byteTekst(u.quota) : '', placeholder: 'Ingen grense' });
        if (t === null) return;
        const g = parseGrense(t);
        if (g === undefined) { toast('Skriv grensen som for eksempel «50 GB».'); return; }
        await endreBruker(u.id, { quota_bytes: g });
        toast(g ? `Grensen er ${byteTekst(g)}` : 'Ingen grense');
      } else if (what === 'passord') {
        const pw = await prompt(`Nytt passord for ${navn}`, { text: 'Minst 8 tegn. Gi passordet til brukeren selv.', secure: true, placeholder: 'Passord' });
        if (!pw) return;
        await endreBruker(u.id, { password: pw });
        toast('Passordet er lagret');
      } else if (what === 'tilbakestill') {
        const r = await sendLenkeTilBruker(u.id);
        toast(r.sent ? `Lenke for nytt passord er sendt til ${u.email}` : `E-posten ble ikke sendt (${r.reason ?? 'ukjent grunn'})`);
        return;
      } else if (what === 'immich') {
        const im = await pickImmich(`Immich-bruker for ${navn}`);
        if (!im) return;
        const r = await linkUser(u.id, { immichId: im.immichId });
        toast(r.immich_import === 'queued' ? 'Importen starter når den som går nå, er ferdig' : 'Importen er startet');
      } else if (what === 'unimmich') {
        await linkUser(u.id, { immichId: null });
      } else if (what === 'skjold') {
        const m = await pickMember(`Skjold Cloud-konto for ${navn}`);
        if (!m) return;
        await linkUser(u.id, { skjoldSub: m.sub });
        toast('Koblet til Skjold-kontoen');
      } else if (what === 'tofaktor') {
        if (!(await confirm(`Slå av tofaktor for ${navn}?`, 'Da holder det med passordet for å logge inn. Brukeren kan slå den på igjen selv.', { ok: 'Slå av', danger: true }))) return;
        await endreBruker(u.id, { two_factor: false });
        toast('Tofaktor er slått av');
      } else if (what === 'sperr') {
        if (!u.disabled && !(await confirm(`Sperre ${navn}?`, 'Brukeren logges ut på alle enheter og kan ikke logge inn. Bildene blir liggende, og du kan oppheve sperren.', { ok: 'Sperr', danger: true }))) return;
        await endreBruker(u.id, { is_disabled: !u.disabled });
        toast(u.disabled ? 'Sperren er opphevet' : `${navn} er sperret`);
      } else return;
      reloadAll();
    } catch (e) { toast((e as Error).message); }
  };

  // ---------- ny bruker ----------
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [member, setMember] = useState<CloudMember | null>(null);
  const [im, setIm] = useState<ImmichUserRow | null>(null);
  const [busy, setBusy] = useState(false);
  const reset = () => { setEmail(''); setName(''); setPassword(''); setMember(null); setIm(null); setOpen(false); };
  const create = async () => {
    setBusy(true);
    try {
      const r = await createUser({ email: member ? undefined : email.trim(), name: name.trim() || undefined, password: member ? undefined : password || undefined, skjoldSub: member?.sub, immichId: im?.immichId });
      toast(im ? (r.immich_import === 'queued' ? 'Brukeren er laget. Importen starter når den som går nå, er ferdig.' : 'Brukeren er laget, og importen er startet') : 'Brukeren er laget');
      reset();
      reloadAll();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };

  const list = filtrerBrukere(q.data ?? [], sok);
  const n = q.data?.length ?? 0;

  const sokefelt = (
    <View style={[s.sok, !bred && { width: '100%' }]}>
      <Icon name="search" size={16} color={colors.dim} />
      <TextInput value={sok} onChangeText={setSok} placeholder="Søk etter bruker" placeholderTextColor={colors.faint} autoCapitalize="none" autoCorrect={false}
        accessibilityLabel="Søk etter bruker" keyboardAppearance="dark" style={s.sokInput} />
    </View>
  );

  return (
    <Seksjon
      tittel="Brukere"
      antall={q.data ? n : null}
      style={style}
      hjelp="Medlemmer du deler serveren med i Skjold Cloud, blir brukere av seg selv. Med «Ny bruker» kan du også koble en bruker til en Immich-bruker, så bildene, albumene og personene hentes inn. En sperret bruker logges ut overalt, men bildene blir liggende. Trykk på en bruker eller «⋯» for rolle, grense, passord og sperring."
      handling={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {bred ? sokefelt : null}
          <Button title="Ny bruker" icon="plus" small onPress={() => setOpen((x) => !x)} />
        </View>
      }
      under={!bred ? sokefelt : undefined}
    >
      {open ? (
        <Card style={{ padding: 16, gap: 12, marginBottom: 18, borderColor: colors.accentDeep, backgroundColor: colors.bgDeep }}>
          <T weight="semibold" size={15.5}>Ny bruker</T>
          <Kicker>Skjold Cloud-konto</Kicker>
          {member ? (
            <Row
              left={<UserAvatar size={32} name={member.name} email={member.email} uri={member.picture} ring background={colors.card} />}
              title={member.name || member.email || member.sub}
              subtitle={`${member.email ?? ''}  ·  logger inn med Skjold`}
              right={<Button title="Fjern" small variant="ghost" onPress={() => setMember(null)} />}
              last
            />
          ) : (
            <Button title="Velg fra Skjold Cloud" icon="cloud" small variant="ghost" onPress={async () => { const m = await pickMember('Skjold Cloud-konto'); if (m) setMember(m); }} style={{ alignSelf: 'flex-start' }} />
          )}
          {!member ? (
            <View style={{ flexDirection: bred ? 'row' : 'column', gap: 12 }}>
              <View style={{ flex: bred ? 1 : undefined }}><Field label="E-post" icon="mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" /></View>
              <View style={{ flex: bred ? 1 : undefined }}><Field label="Passord (valgfritt)" icon="lock" value={password} onChangeText={setPassword} secureTextEntry /></View>
            </View>
          ) : null}
          <Field label="Navn" icon="person" value={name} onChangeText={setName} placeholder={member?.name ?? ''} />
          <Kicker>Immich-bruker</Kicker>
          {im ? (
            <Row
              left={<UserAvatar size={32} name={im.name} email={im.email} uri={im.avatarUrl} background={colors.card} />}
              title={im.name || im.email}
              subtitle={[im.email, im.assetCount != null ? `${count(im.assetCount)} bilder og videoer importeres` : null].filter(Boolean).join('  ·  ')}
              right={<Button title="Fjern" small variant="ghost" onPress={() => setIm(null)} />}
              last
            />
          ) : (
            <Button title="Velg fra Immich" icon="import" small variant="ghost" onPress={async () => { const u = await pickImmich('Immich-bruker'); if (u) setIm(u); }} style={{ alignSelf: 'flex-start' }} />
          )}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Lag brukeren" icon="check" onPress={create} loading={busy} disabled={!member && !email.trim()} />
            <Button title="Avbryt" variant="ghost" onPress={reset} />
          </View>
        </Card>
      ) : null}

      {running ? <View style={{ marginBottom: 18 }}><UserProgressList users={prog.data?.users ?? []} /></View> : null}

      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : (
        <View>
          {bred ? (
            <View style={[s.rad, s.hode]}>
              <Kicker style={{ flex: 2 }}>Navn</Kicker>
              <Kicker style={{ width: 78 }}>Rolle</Kicker>
              <Kicker style={{ flex: 1.3 }}>Lagring</Kicker>
              <Kicker style={{ width: 92 }}>Kilde</Kicker>
              <View style={{ width: 42 }} />
            </View>
          ) : null}
          {list.map((u, i) => <BrukerRad key={u.id} u={u} bred={bred} last={i === list.length - 1} onMeny={() => void meny(u)} />)}
          {!list.length ? <T size={14} color={colors.dim} style={{ padding: 18 }}>Ingen brukere passer «{sok}».</T> : null}
        </View>
      )}
    </Seksjon>
  );
}

function BrukerRad({ u, bred, last, onMeny }: { u: AdminBruker; bred: boolean; last: boolean; onMeny: () => void }) {
  const lag = lagringTekst(u.used, u.quota);
  // Kilden som pille (Skjold eller Lokal), med «+ Immich» under når bildene er hentet fra en Immich-bruker.
  const kilde = (
    <View style={{ gap: 3, alignItems: 'flex-start' }}>
      {u.disabled ? <Pille tekst="Sperret" tone="feil" mono /> : <Pille tekst={u.skjold ? 'Skjold' : 'Lokal'} tone={u.skjold ? 'gull' : 'av'} prikk={u.skjold} mono />}
      {u.immich ? <T size={10.5} mono color={colors.faint} accessibilityLabel={brukerKilde(u)}>+ Immich</T> : null}
    </View>
  );
  const rolle = <Pille tekst={u.role === 'admin' ? 'ADMIN' : 'BRUKER'} tone={u.role === 'admin' ? 'aktiv' : 'av'} mono />;
  const lagring = (
    <View style={{ gap: 5 }}>
      <T size={12} mono color={lag.full ? colors.danger : colors.text} numberOfLines={1}>{lag.tekst}</T>
      {lag.andel != null ? <Maaler andel={lag.andel} hoyde={4} tone={lag.full ? 'feil' : undefined} /> : null}
    </View>
  );
  const navn = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
      <View style={{ opacity: u.disabled ? 0.45 : 1 }}>
        <UserAvatar size={34} name={u.name} email={u.email} uri={u.avatarUrl} ring={u.skjold} background={colors.card} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T size={15} weight="medium" numberOfLines={1} color={u.disabled ? colors.dim : colors.text} style={{ flexShrink: 1 }}>{u.name || u.email}</T>
          {u.id === api.user?.id ? <T size={11} mono color={colors.faint}>DEG</T> : null}
        </View>
        <T size={12.5} color={colors.dim} numberOfLines={1}>{u.email}</T>
      </View>
    </View>
  );
  const meny = <IconButton icon="more" label={`Valg for ${u.name || u.email}`} onPress={onMeny} size={20} color={colors.dim} />;

  if (bred) {
    return (
      <Pressable onPress={onMeny} accessibilityRole="button" accessibilityLabel={u.name || u.email}
        style={(st) => [s.rad, !last && s.linje, (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card2 }]}>
        <View style={{ flex: 2, minWidth: 0 }}>{navn}</View>
        <View style={{ width: 78 }}>{rolle}</View>
        <View style={{ flex: 1.3, paddingRight: 12 }}>{lagring}</View>
        <View style={{ width: 92 }}>{kilde}</View>
        {meny}
      </Pressable>
    );
  }
  return (
    <Pressable onPress={onMeny} accessibilityRole="button" accessibilityLabel={u.name || u.email}
      style={(st) => [{ paddingVertical: 12, gap: 8 }, !last && s.linje, st.pressed && { backgroundColor: colors.card2 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {navn}
        {meny}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 48, paddingRight: 8 }}>
        {rolle}
        {kilde}
        <View style={{ flex: 1, minWidth: 90 }}>{lagring}</View>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  rad: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, paddingVertical: 10, gap: 8, minHeight: 60, borderRadius: radius.md },
  hode: { minHeight: 32, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.line, borderRadius: 0 },
  sok: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 36, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: colors.bgDeep, borderWidth: 1, borderColor: colors.line, width: 220 },
  sokInput: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.regular, fontSize: 13.5, outlineStyle: 'none' } as unknown as TextStyle,
  linje: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
});

