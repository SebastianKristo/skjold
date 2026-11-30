import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../../../../src/api';
import { cloudMembers, createUser, immichTable, linkUser, userProgress, usersWithLinks, type CloudMember, type ImmichUserRow } from '../../../../src/adminImmich';
import { choose } from '../../../../src/components/Dialog';
import { harEkteEpost, sendLenkeTilBruker } from '../../../../src/glemt';
import { UserProgressList } from '../../../../src/components/ImmichAdmin';
import { Button, Card, ErrorView, Field, Header, Kicker, Loading, Page, Row, T } from '../../../../src/components/ui';
import { count } from '../../../../src/format';
import { useInterval, useQuery } from '../../../../src/hooks';
import { UserAvatar } from '../../../../src/components/SkjoldRing';
import { toast } from '../../../../src/store';
import { colors } from '../../../../src/theme';

/**
 * Brukerne på serveren. Nye brukere kan lages koblet til en Skjold Cloud-konto (de logger inn med «Logg inn med
 * Skjold») og/eller en Immich-bruker (bildene, albumene og personene importeres inn i brukeren). Det samme kan
 * kobles på brukere som finnes. Koblingen til Immich er den samme som i Immich-import.
 */
export default function Users() {
  const q = useQuery(async () => {
    const [users, links] = await Promise.all([api.users(), usersWithLinks().catch(() => [])]);
    return users.map((u) => ({ ...u, links: links.find((l) => l.id === u.id) }));
  }, []);
  const members = useQuery(() => cloudMembers().catch(() => ({ paired: false, members: [] as CloudMember[] })), []);
  const immich = useQuery(() => immichTable().then((t) => t.users).catch(() => [] as ImmichUserRow[]), []);
  const prog = useQuery(() => userProgress().catch(() => ({ users: [], partners: 0, sharedAlbums: 0, notes: [] })), []);
  const running = (prog.data?.users ?? []).some((u) => u.state === 'running' || u.state === 'waiting');
  useInterval(() => prog.reload(), running ? 2000 : null);

  const freeMembers = (members.data?.members ?? []).filter((m) => !m.linked);
  const freeImmich = (immich.data ?? []).filter((u) => !u.userId && u.readable);

  const pickMember = async (title: string): Promise<CloudMember | null> => {
    if (!freeMembers.length) { toast(members.data?.paired ? 'Alle medlemmene i Skjold Cloud har allerede en bruker.' : 'Serveren er ikke koblet til Skjold Cloud.'); return null; }
    const v = await choose(title, freeMembers.map((m) => ({ value: m.sub, label: m.name || m.email || m.sub, subtitle: m.email ?? undefined, icon: 'cloud' as const })));
    return freeMembers.find((m) => m.sub === v) ?? null;
  };
  const pickImmich = async (title: string): Promise<ImmichUserRow | null> => {
    if (!freeImmich.length) { toast(immich.data?.length ? 'Alle Immich-brukerne er koblet.' : 'Immich er ikke satt opp (Administrasjon → Immich-import).'); return null; }
    const v = await choose(title, freeImmich.map((u) => ({
      value: u.immichId, label: u.name || u.email, icon: 'import' as const,
      subtitle: [u.email, u.assetCount != null ? `${count(u.assetCount)} bilder og videoer` : null].filter(Boolean).join(' · '),
    })), 'Bildene, albumene og personene til Immich-brukeren importeres inn i brukeren.');
    return freeImmich.find((u) => u.immichId === v) ?? null;
  };
  const reloadAll = () => { q.reload(); members.reload(); immich.reload(); prog.reload(); };

  const edit = async (u: { id: string; name: string; email: string; role: string; links?: { immich: { name: string; email: string } | null; skjold: boolean } }) => {
    const what = await choose(u.name || u.email, [
      { value: 'role', label: 'Rolle', icon: 'server', subtitle: u.role === 'admin' ? 'Administrator' : 'Vanlig bruker' },
      { value: 'immich', label: u.links?.immich ? 'Bytt Immich-bruker' : 'Koble Immich-bruker', icon: 'import', subtitle: u.links?.immich ? `Nå: ${u.links.immich.name || u.links.immich.email}` : 'Importer bildene fra en bruker i Immich' },
      ...(u.links?.immich ? [{ value: 'unimmich', label: 'Fjern Immich-koblingen', icon: 'close' as const, subtitle: 'Bildene som er importert, blir værende' }] : []),
      ...(!u.links?.skjold ? [{ value: 'skjold', label: 'Koble Skjold Cloud-konto', icon: 'cloud' as const, subtitle: 'Brukeren logger inn med «Logg inn med Skjold»' }] : []),
      ...(harEkteEpost(u.email) ? [{ value: 'tilbakestill', label: 'Send lenke for nytt passord', icon: 'mail' as const, subtitle: `E-post til ${u.email} (via Skjold Cloud)` }] : []),
    ]);
    try {
      if (what === 'role') {
        if (u.id === api.user?.id) { toast('Du kan ikke endre din egen rolle.'); return; }
        const role = await choose(u.name || u.email, [
          { value: 'admin', label: 'Administrator', icon: 'server', subtitle: 'Kan se jobber, biblioteker, brukere og importere' },
          { value: 'user', label: 'Vanlig bruker', icon: 'person' },
        ]);
        if (role) await api.updateUser(u.id, { role });
      } else if (what === 'immich') {
        const im = await pickImmich(`Immich-bruker for ${u.name || u.email}`);
        if (!im) return;
        const r = await linkUser(u.id, { immichId: im.immichId });
        toast(r.immich_import === 'queued' ? 'Importen starter når den som går nå, er ferdig' : 'Importen er startet');
      } else if (what === 'unimmich') {
        await linkUser(u.id, { immichId: null });
      } else if (what === 'tilbakestill') {
        const r = await sendLenkeTilBruker(u.id);
        toast(r.sent ? `Lenke for nytt passord er sendt til ${u.email}` : `E-posten ble ikke sendt (${r.reason ?? 'ukjent grunn'})`);
        return;
      } else if (what === 'skjold') {
        const m = await pickMember(`Skjold Cloud-konto for ${u.name || u.email}`);
        if (!m) return;
        await linkUser(u.id, { skjoldSub: m.sub });
        toast('Koblet til Skjold-kontoen');
      }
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

  return (
    <View style={{ flex: 1 }}>
      <Header back title="Brukere" right={<Button title="Ny bruker" icon="plus" small variant="secondary" onPress={() => setOpen((x) => !x)} />} />
      <Page maxWidth={760}>
        {open ? (
          <Card style={{ padding: 16, gap: 12, marginBottom: 18 }}>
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
              <>
                <Field label="E-post" icon="mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
                <Field label="Passord (valgfritt)" icon="lock" value={password} onChangeText={setPassword} secureTextEntry />
              </>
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
          <Card>
            {(q.data ?? []).map((u, i) => (
              <Row
                key={u.id}
                left={<UserAvatar size={34} name={u.name} email={u.email} uri={u.avatarUrl} ring={u.skjold} background={colors.card} />}
                title={u.name || u.email}
                subtitle={[u.email, u.skjold ? 'Skjold-konto' : 'passord', u.links?.immich ? `Immich: ${u.links.immich.name || u.links.immich.email}` : null].filter(Boolean).join('  ·  ')}
                onPress={() => edit(u)}
                last={i === (q.data?.length ?? 0) - 1}
                right={<T size={12} mono color={u.role === 'admin' ? colors.accent : colors.dim}>{u.role === 'admin' ? 'ADMIN' : 'BRUKER'}</T>}
              />
            ))}
          </Card>
        )}
        <T size={12.5} color={colors.dim} style={{ marginTop: 14, marginHorizontal: 4, lineHeight: 19 }}>
          Medlemmer du deler serveren med i Skjold Cloud, blir brukere av seg selv. Med «Ny bruker» kan du også koble en bruker til en
          Immich-bruker, så bildene, albumene og personene hentes inn.
        </T>
      </Page>
    </View>
  );
}
