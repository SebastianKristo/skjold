import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { api } from '../../../../src/api';
import {
  currentChoice, immichSettings, immichTable, importAll, offlineStatus, rescanOffline, saveImmichDb, saveLinks, userProgress,
  type ImmichTable, type ImmichUserRow, type LinkChoice, type OfflineStatus, type UserImportProgress,
} from '../../../../src/adminImmich';
import { choose, prompt } from '../../../../src/components/Dialog';
import { OfflineBanner, UserProgressList } from '../../../../src/components/ImmichAdmin';
import { ImportTilBruker } from '../../../../src/components/ImportTilBruker';
import { UserAvatar } from '../../../../src/components/SkjoldRing';
import { Icon } from '../../../../src/components/Icon';
import { Button, Card, Field, Header, Kicker, Page, Progress, T } from '../../../../src/components/ui';
import { count } from '../../../../src/format';
import { useInterval } from '../../../../src/hooks';
import { toast } from '../../../../src/store';
import { colors, radius } from '../../../../src/theme';
import type { ImmichOptions, ImmichProgress } from '../../../../src/types';

const PARTS: { key: keyof Omit<ImmichOptions, 'mode'>; label: string; sub: string }[] = [
  { key: 'albums', label: 'Album', sub: 'Albumene med bildene i' },
  { key: 'people', label: 'Personer', sub: 'Navn og ansiktsbokser' },
  { key: 'favorites', label: 'Favoritter', sub: 'Hjertene dine' },
  { key: 'tags', label: 'Stikkord', sub: 'Stikkordene fra Immich' },
  { key: 'archived', label: 'Arkiv', sub: 'Det du har arkivert' },
];

const PHASES: Record<string, string> = {
  assets: 'Bilder og videoer', albums: 'Album', people: 'Personer', faces: 'Ansikter', favorites: 'Favoritter', tags: 'Stikkord', archived: 'Arkiv', done: 'Ferdig',
};
/** Tallene fra importen, på norsk. */
const TELL: Record<string, string> = {
  imported: 'importert', linked: 'lenket', copied: 'kopiert', existing: 'fantes fra før', skipped: 'hoppet over', failed: 'feilet',
  albums: 'album', people: 'personer', faces: 'ansikter',
};

/** Hent et eksisterende Immich-bibliotek, med det som allerede er sortert der. */
export default function ImmichImport() {
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [opts, setOpts] = useState<ImmichOptions>({ albums: true, people: true, favorites: true, tags: true, archived: true, mode: 'link' });
  const [test, setTest] = useState<Awaited<ReturnType<typeof api.immichTest>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<ImmichProgress | null>(null);

  const [table, setTable] = useState<ImmichTable | null>(null);
  const [tableErr, setTableErr] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, LinkChoice>>({});
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [dbUrl, setDbUrl] = useState('');
  const [users, setUsers] = useState<UserImportProgress[]>([]);
  const [extra, setExtra] = useState<{ partners: number; sharedAlbums: number; notes: string[] } | null>(null);
  const [offline, setOffline] = useState<OfflineStatus | null>(null);
  const [rescanning, setRescanning] = useState(false);

  const poll = async () => {
    await api.immichProgress().then(setProg).catch(() => undefined);
    await userProgress().then((r) => { setUsers(r.users); setExtra(r); }).catch(() => undefined);
    await offlineStatus().then(setOffline).catch(() => undefined);
  };
  const loadTable = async () => {
    try {
      const t = await immichTable();
      setTable(t);
      setTableErr(null);
      setChoices(Object.fromEntries(t.users.map((u) => [u.immichId, currentChoice(u)])));
    } catch (e) { setTableErr((e as Error).message); }
  };
  useEffect(() => {
    void poll();
    void immichSettings().then((st) => { if (st.configured) void loadTable(); }).catch(() => undefined);
  }, []);
  useInterval(poll, prog?.status === 'running' || offline?.rescan.state === 'running' ? 1500 : null);

  const saveDb = async () => {
    setBusy(true);
    try { const r = await saveImmichDb(dbUrl.trim()); toast(`Koblet til Immich sin database${r.users != null ? `: ${r.users} brukere` : ''}`); await loadTable(); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const label = (u: ImmichUserRow, c: LinkChoice | undefined) => {
    if (!c || c.kind === 'none') return 'Velg bruker';
    if (c.kind === 'skip') return 'Hopp over';
    if (c.kind === 'cloud') { const m = table?.cloudMembers.find((x) => x.sub === c.sub); return `Ny: ${m?.name || m?.email || 'fra Skjold Cloud'}`; }
    const b = table?.bilderUsers.find((x) => x.id === c.userId);
    return b ? b.name || b.email : 'Bruker';
  };
  const pick = async (u: ImmichUserRow) => {
    if (!table) return;
    const v = await choose(`Hvem skal bildene til ${u.name || u.email} høre til?`, [
      ...table.bilderUsers.map((b) => ({ value: `user:${b.id}`, label: b.name || b.email, subtitle: b.email, icon: 'person' as const })),
      ...table.cloudMembers.map((m) => ({ value: `cloud:${m.sub}`, label: `Ny bruker: ${m.name || m.email}`, subtitle: `Fra Skjold Cloud · logger inn med Skjold${m.email ? ` · ${m.email}` : ''}`, icon: 'cloud' as const })),
      { value: 'skip', label: 'Hopp over', icon: 'close' as const, subtitle: 'Bildene til denne Immich-brukeren importeres ikke' },
    ]);
    if (!v) return;
    const c: LinkChoice = v === 'skip' ? { kind: 'skip' } : v.startsWith('user:') ? { kind: 'user', userId: v.slice(5) } : { kind: 'cloud', sub: v.slice(6) };
    setChoices((x) => ({ ...x, [u.immichId]: c }));
  };
  const askKey = async (u: ImmichUserRow) => {
    const k = await prompt(`API-nøkkel for ${u.name || u.email}`, { text: 'Immich gir bare ut bildene til brukeren som eier nøkkelen. Lag en nøkkel i Immich innlogget som denne brukeren, eller koble til Immich sin database.', placeholder: 'API-nøkkel' });
    if (k?.trim()) setKeys((x) => ({ ...x, [u.immichId]: k.trim() }));
  };
  const rescan = async () => {
    setRescanning(true);
    try { await rescanOffline(); await poll(); } catch (e) { toast((e as Error).message); } finally { setRescanning(false); }
  };

  const check = async () => {
    setBusy(true);
    setTest(null);
    try { setTest(await api.immichTest(url.trim(), key.trim())); void loadTable(); } catch (e) { setTest({ ok: false, message: (e as Error).message }); } finally { setBusy(false); }
  };
  const multi = Boolean(table?.users.length);
  const chosen = table ? table.users.filter((u) => { const c = choices[u.immichId]; return c && (c.kind === 'user' || c.kind === 'cloud'); }).length : 0;
  const start = async () => {
    setBusy(true);
    try {
      if (multi && table) {
        // Lagre koblingene (lager nye brukere fra Skjold Cloud), og importer alle de valgte.
        await saveLinks(table.users.map((u) => ({ immichId: u.immichId, choice: choices[u.immichId] ?? { kind: 'none' }, ...(keys[u.immichId] ? { apiKey: keys[u.immichId] } : {}) })));
        await importAll(opts);
        await loadTable();
      } else await api.immichImport(url.trim(), key.trim(), opts);
      toast('Importen er startet');
      await poll();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };

  const running = prog?.status === 'running';
  // Immich teller ikke alltid arkiverte og skjulte bilder i totalen, så «ferdig» kan bli større enn «totalt».
  const total = prog?.total ? Math.max(prog.total, prog.done ?? 0) : 0;
  const frac = total ? Math.min(1, (prog?.done ?? 0) / total) : 0;
  const c = prog?.counts ?? {};
  const inn = (c.imported ?? 0) + (c.linked ?? 0) + (c.copied ?? 0) + (c.existing ?? 0);
  const ingenting = prog?.status === 'done' && (c.failed ?? 0) > 0 && inn === 0;
  const feil = prog?.status === 'error' || ingenting;
  const medFeil = prog?.status === 'done' && !ingenting && (c.failed ?? 0) > 0;

  return (
    <View style={{ flex: 1 }}>
      <Header back title="Hent fra Immich" />
      <Page maxWidth={760}>
        <OfflineBanner status={offline} onRescan={rescan} busy={rescanning} />
        {prog && prog.status !== 'idle' ? (
          <Card style={{ padding: 16, gap: 10, marginBottom: 18 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name={feil || medFeil ? 'info' : prog.status === 'done' ? 'check' : 'import'} size={20} color={feil ? colors.danger : medFeil ? colors.accent : prog.status === 'done' ? colors.ok : colors.accent} />
              <T weight="semibold" size={15.5} style={{ flex: 1 }}>
                {running ? `Importerer: ${PHASES[prog.phase ?? ''] ?? prog.phase ?? '…'}` : ingenting ? 'Ingen bilder ble importert' : feil ? 'Importen stoppet' : medFeil ? 'Importen er ferdig, men noen feilet' : prog.status === 'done' ? 'Importen er ferdig' : prog.status}
              </T>
              {total ? <T size={12.5} mono color={colors.dim}>{count(prog.done ?? 0)} / {count(total)}</T> : null}
            </View>
            {running || total ? <Progress value={frac} /> : null}
            {prog.counts ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
                {Object.entries(prog.counts).map(([k, v]) => <T key={k} size={12.5} mono color={colors.dim}>{count(v)} {TELL[k] ?? (PHASES[k] ?? k).toLowerCase()}</T>)}
              </View>
            ) : null}
            {prog.error ? <T size={13} color={colors.danger}>{prog.error}</T> : null}
            {extra?.partners ? (
              <T size={12.5} color={colors.dim}>
                {extra.partners} partnerdelinger i Immich er ikke tatt med: Bilder har ikke partnerdeling ennå. Del et album med brukeren i stedet.
              </T>
            ) : null}
            {extra?.notes.map((n) => <T key={n} size={12.5} color={colors.dim}>{n}</T>)}
            {ingenting && opts.mode === 'link' ? (
              <T size={13} color={colors.dim}>
                Filene ble ikke funnet. Velg mappen Immich lagrer bildene i (den Immich har som /data, «UPLOAD_LOCATION») som
                «Immich-biblioteket» på skjold-bilder-containeren og start importen på nytt. Eller velg «Kopier via API-et», så lastes filene ned fra Immich.
              </T>
            ) : null}
          </Card>
        ) : null}

        <Card style={{ padding: 16, gap: 14 }}>
          <Field label="Adressen til Immich" icon="globe" value={url} onChangeText={setUrl} placeholder="http://192.168.1.20:2283" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          <Field label="API-nøkkel" icon="lock" value={key} onChangeText={setKey} placeholder="Fra Immich: Konto → API-nøkler" autoCapitalize="none" autoCorrect={false} secureTextEntry />
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button title="Test tilkoblingen" variant="secondary" small onPress={check} loading={busy && !test} disabled={!url.trim() || !key.trim()} />
            {test ? (
              <T size={13} color={test.ok ? colors.ok : colors.danger} style={{ flex: 1 }}>
                {test.ok ? `Koblet til${test.version ? ` Immich ${test.version}` : ''}: ${[test.assets != null ? `${count(test.assets)} bilder` : null, test.albums != null ? `${count(test.albums)} album` : null, test.people != null ? `${count(test.people)} personer` : null].filter(Boolean).join(', ')}` : test.message || 'Fikk ikke kontakt.'}
              </T>
            ) : null}
          </View>
        </Card>

        {users.length > 1 || (users.length === 1 && multi) ? <View style={{ marginTop: 18 }}><UserProgressList users={users} /></View> : null}

        <Kicker style={s.kicker}>Immich sin database (valgfritt)</Kicker>
        <Card style={{ padding: 16, gap: 12 }}>
          <T size={12.5} color={colors.dim} style={{ lineHeight: 18 }}>
            Med databasen leses alle Immich-brukerne og bildene deres uten API-nøkler. Bare lesing. Adressen finner du i Immich sin
            docker-compose (DB_USERNAME, DB_PASSWORD, DB_DATABASE_NAME).
          </T>
          <Field label="Databaseadresse" icon="server" value={dbUrl} onChangeText={setDbUrl} placeholder="postgres://postgres:passord@192.168.1.20:5432/immich" autoCapitalize="none" autoCorrect={false} secureTextEntry />
          <Button title="Koble til databasen" variant="secondary" small onPress={saveDb} disabled={!dbUrl.trim() || busy} style={{ alignSelf: 'flex-start' }} />
        </Card>

        {table || tableErr ? <Kicker style={s.kicker}>Brukerne i Immich</Kicker> : null}
        {tableErr ? <T size={13} color={colors.danger}>{tableErr}</T> : null}
        {table ? (
          <Card>
            {table.users.map((u, i) => {
              const c = choices[u.immichId];
              const needsKey = !u.readable && !keys[u.immichId];
              return (
                <View key={u.immichId} style={[s.userRow, i < table.users.length - 1 && s.line]}>
                  <UserAvatar size={36} name={u.name} email={u.email} uri={u.avatarUrl} background={colors.card} />
                  <View style={{ flex: 1, minWidth: 140 }}>
                    <T size={15} numberOfLines={1}>{u.name || u.email}{u.isAdmin ? '  ·  admin' : ''}</T>
                    <T size={12} color={colors.dim} numberOfLines={1}>
                      {[u.email, u.assetCount != null ? `${count(u.assetCount)} bilder og videoer` : null, c?.kind === 'user' && u.suggestion?.reason === 'email' && !u.userId ? 'samme e-post' : null].filter(Boolean).join('  ·  ')}
                    </T>
                  </View>
                  {needsKey ? <Button title="Legg inn API-nøkkel" small variant="ghost" onPress={() => askKey(u)} /> : null}
                  <Button title={label(u, c)} small variant={c?.kind === 'user' || c?.kind === 'cloud' ? 'secondary' : 'ghost'} icon={c?.kind === 'skip' ? 'close' : 'person'} onPress={() => pick(u)} />
                </View>
              );
            })}
          </Card>
        ) : null}

        <Kicker style={s.kicker}>Ta med</Kicker>
        <Card>
          {PARTS.map((p, i) => {
            const on = opts[p.key];
            return (
              <Pressable key={p.key} onPress={() => setOpts((o) => ({ ...o, [p.key]: !on }))} style={[s.opt, i < PARTS.length - 1 && s.line]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                <View style={[s.box, on && s.boxOn]}>{on ? <Icon name="check" size={14} color={colors.bgDeep} strokeWidth={2.6} /> : null}</View>
                <View style={{ flex: 1 }}>
                  <T size={15}>{p.label}</T>
                  <T size={12} color={colors.dim}>{p.sub}</T>
                </View>
              </Pressable>
            );
          })}
        </Card>

        <Kicker style={s.kicker}>Filene</Kicker>
        <View style={{ gap: 10 }}>
          {([
            ['link', 'Lenk til de samme filene', 'Raskest. Immichs bibliotek må være montert skrivebeskyttet i Skjold Bilder-serveren.'],
            ['copy', 'Kopier via API-et', 'Laster ned hver fil fra Immich. Tar lengre tid og trenger plass.'],
          ] as const).map(([m, title, sub]) => (
            <Pressable key={m} onPress={() => setOpts((o) => ({ ...o, mode: m }))} style={[s.mode, opts.mode === m && s.modeOn]} accessibilityRole="radio" accessibilityState={{ checked: opts.mode === m }}>
              <View style={[s.radio, opts.mode === m && s.radioOn]} />
              <View style={{ flex: 1 }}>
                <T size={15} weight="medium">{title}</T>
                <T size={12.5} color={colors.dim} style={{ marginTop: 2 }}>{sub}</T>
              </View>
            </Pressable>
          ))}
        </View>

        <Button
          title={running ? 'Importen går …' : multi ? `Importer ${chosen} ${chosen === 1 ? 'bruker' : 'brukere'}` : 'Start importen'}
          icon="import" onPress={start} loading={busy && Boolean(test || multi)}
          disabled={running || (multi ? chosen === 0 : !url.trim() || !key.trim())}
          style={{ marginTop: 20, alignSelf: 'flex-start' }}
        />
        <T size={12} color={colors.dim} style={{ marginTop: 10, lineHeight: 18 }}>
          Hver Immich-bruker får sine egne bilder, album, favoritter, arkiv, personer og stikkord. Delte album blir delte mellom de samme
          brukerne. Miniatyrene fra Immich brukes, så bildene og videoene vises med en gang. Ansikter fra Immich gjenbrukes; mangler noe
          (f.eks. smart søk), lages det etterpå. Du kan importere flere ganger: det som finnes, hoppes over, og nye bilder kommer med.
        </T>

        {table ? (
          <>
            <Kicker style={s.kicker}>Til en annen bruker: album eller avlukket mappe</Kicker>
            <T size={12.5} color={colors.dim} style={{ lineHeight: 18, marginBottom: 10 }}>
              Hent bildene til én Immich-bruker inn hos en annen bruker, f.eks. Runes bilder i en egen mappe hos deg. Bildene i en
              avlukket mappe vises bare inne i mappa (Bibliotek → Mapper), ikke i tidslinjen, søk, minner, personer eller kart.
            </T>
            <ImportTilBruker table={table} opts={opts} running={running} onStarted={() => void poll()} />
          </>
        ) : null}
      </Page>
    </View>
  );
}

const s = StyleSheet.create({
  kicker: { marginTop: 24, marginBottom: 10, marginLeft: 4 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 11 },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  mode: { flexDirection: 'row', gap: 14, padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  modeOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  userRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.lineStrong, marginTop: 2 },
  radioOn: { borderColor: colors.accent, borderWidth: 6 },
});
