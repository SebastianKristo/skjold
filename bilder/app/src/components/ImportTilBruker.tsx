import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import type { ImmichTable } from '../adminImmich';
import { destinations, forgetImport, importRules, runImport, startImport, type ImportRule } from '../avlukket';
import { destLabel, importBody, planProblem, type DestChoice } from '../avlukketLogikk';
import { choose, confirm, prompt } from './Dialog';
import { Icon, type IconName } from './Icon';
import { Button, Card, T, Toggle } from './ui';
import { toast } from '../store';
import { colors, radius } from '../theme';

/**
 * Admin: «Importer fra en Immich-bruker til en annen bruker». Fire steg: Immich-brukeren bildene hentes fra, hvem de skal
 * høre til, hvor (biblioteket, et album eller en avlukket mappe), og hva som skjer med bilder som finnes fra før.
 * Importen lagres, så den kan kjøres igjen: nye bilder fra Immich havner samme sted.
 */
export function ImportTilBruker({ table, opts, running, onStarted }: {
  table: ImmichTable;
  /** Valgene fra «Ta med» og «Filene» (personer, favoritter, stikkord, arkiv, lenke/kopi). */
  opts: object;
  running: boolean;
  onStarted: () => void;
}) {
  const [immichId, setImmichId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [dest, setDest] = useState<DestChoice | null>(null);
  const [destName, setDestName] = useState('');
  const [onDuplicate, setOnDuplicate] = useState<'move' | 'skip'>('skip');
  const [rules, setRules] = useState<ImportRule[]>([]);
  const [busy, setBusy] = useState(false);

  const loadRules = () => importRules().then(setRules).catch(() => undefined);
  useEffect(() => { void loadRules(); }, [running]);

  const iu = table.users.find((u) => u.immichId === immichId);
  const bu = table.bilderUsers.find((u) => u.id === userId);

  const pickImmich = async () => {
    const v = await choose('Hent bildene til', table.users.map((u) => ({ value: u.immichId, label: u.name || u.email, subtitle: u.email, icon: 'person' as const })));
    if (v) setImmichId(v);
  };
  const pickUser = async () => {
    const v = await choose('Hvem skal bildene høre til?', table.bilderUsers.map((u) => ({ value: u.id, label: u.name || u.email, subtitle: u.email, icon: 'person' as const })));
    if (v) { setUserId(v); setDest(null); setDestName(''); }
  };
  const pickDest = async () => {
    if (!userId) return;
    let d: Awaited<ReturnType<typeof destinations>> = { albums: [], folders: [] };
    try { d = await destinations(userId); } catch (e) { toast((e as Error).message); }
    const v = await choose(`Hvor skal bildene hos ${bu?.name || bu?.email || 'brukeren'}?`, [
      { value: 'folder:ny', label: 'Ny avlukket mappe …', icon: 'vault', subtitle: 'Vises bare inne i mappa, ikke i tidslinjen' },
      ...d.folders.map((f) => ({ value: `folder:${f.id}`, label: f.name, icon: 'vault' as const, subtitle: `Avlukket mappe${f.requireUnlock ? ' · låst' : ''}` })),
      { value: 'album:ny', label: 'Nytt album …', icon: 'album', subtitle: 'Bildene er også i tidslinjen' },
      ...d.albums.map((a) => ({ value: `album:${a.id}`, label: a.name, icon: 'album' as const, subtitle: 'Album' })),
      { value: 'library', label: 'Biblioteket', icon: 'photos', subtitle: 'Som en vanlig import' },
    ]);
    if (!v) return;
    if (v === 'library') { setDest({ kind: 'library' }); setDestName(''); return; }
    const [kind, id] = v.split(':') as ['album' | 'folder', string];
    if (id === 'ny') {
      const name = await prompt(kind === 'folder' ? 'Navn på mappa' : 'Navn på albumet', { placeholder: kind === 'folder' ? `F.eks. «${iu?.name ? `${iu.name.split(' ')[0]}s bilder` : 'Tronds bilder'}»` : 'F.eks. «Fra Trond»', ok: 'Velg' });
      if (!name) return;
      setDest(kind === 'folder' ? { kind, folderName: name, requireUnlock: false } : { kind, albumName: name });
      setDestName(name);
    } else {
      setDest(kind === 'folder' ? { kind, folderId: id } : { kind, albumId: id });
      setDestName((kind === 'folder' ? d.folders : d.albums).find((x) => x.id === id)?.name ?? '');
    }
  };

  const plan = { immichId: immichId ?? undefined, userId: userId ?? undefined, dest: dest ?? undefined, onDuplicate };
  const problem = planProblem(plan);
  const start = async () => {
    if (problem || !immichId || !userId || !dest) return;
    setBusy(true);
    try {
      await startImport(importBody({ immichId, userId, dest, onDuplicate }, opts as Record<string, unknown>));
      toast(`Importen til ${destLabel({ kind: dest.kind, name: destName })} er startet`);
      onStarted();
      await loadRules();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const again = async (r: ImportRule) => {
    try { await runImport(r.id); toast('Importen kjører igjen'); onStarted(); } catch (e) { toast((e as Error).message); }
  };
  const forget = async (r: ImportRule) => {
    if (!(await confirm('Glemme importen?', 'Bildene, albumet og mappa beholdes. Den kjøres bare ikke igjen.', { ok: 'Glem' }))) return;
    try { await forgetImport(r.id); await loadRules(); } catch (e) { toast((e as Error).message); }
  };

  const folder = dest?.kind === 'folder' ? dest : null;
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <Step n={1} icon="person" title="Hent bildene til" value={iu ? iu.name || iu.email : 'Velg Immich-bruker'} onPress={pickImmich} />
        <Step n={2} icon="person" title="Til brukeren" value={bu ? bu.name || bu.email : 'Velg bruker i Bilder'} onPress={pickUser} />
        <Step n={3} icon={dest?.kind === 'folder' ? 'vault' : dest?.kind === 'album' ? 'album' : 'photos'} title="Legg dem i"
          value={dest ? destLabel({ kind: dest.kind, name: destName }) : 'Velg album eller mappe'} onPress={pickDest} disabled={!userId} last={!folder} />
        {folder ? (
          <View style={[s.sub, s.line]}>
            {!folder.folderId ? (
              <Toggle label="Krev Face ID/PIN for å åpne" value={Boolean(folder.requireUnlock)} onChange={(v) => setDest({ ...folder, requireUnlock: v })} />
            ) : null}
            <T size={13.5} weight="medium">Finnes bildet i biblioteket til brukeren fra før?</T>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {([['move', 'Flytt til mappa'], ['skip', 'Hopp over']] as const).map(([v, label]) => (
                <Pressable key={v} onPress={() => setOnDuplicate(v)} style={[s.choice, onDuplicate === v && s.choiceOn]} accessibilityRole="radio" accessibilityState={{ checked: onDuplicate === v }}>
                  <T size={13.5}>{label}</T>
                </Pressable>
              ))}
            </View>
            <T size={12} color={colors.dim} style={{ lineHeight: 17 }}>
              Samme fil importeres aldri to ganger. Bilder brukeren selv har flyttet ut av mappa, flyttes ikke tilbake.
            </T>
          </View>
        ) : null}
      </Card>
      {problem && (immichId || userId) ? <T size={12.5} color={colors.dim}>{problem}</T> : null}
      <Button title={running ? 'En import går …' : 'Start importen'} icon="import" onPress={start} loading={busy} disabled={running || Boolean(problem)} style={{ alignSelf: 'flex-start' }} />
      <T size={12} color={colors.dim} style={{ lineHeight: 18 }}>
        Filene leses rett fra Immich-biblioteket (lenke-modus, skrivebeskyttet, også /external), uten å kopieres. Personene fra
        Immich blir med inn i mappa og blandes ikke med brukerens andre personer. Fremdriften vises øverst.
      </T>

      {rules.length ? (
        <Card>
          {rules.map((r, i) => (
            <View key={r.id} style={[s.rule, i < rules.length - 1 && s.line]}>
              <Icon name={r.kind === 'folder' ? 'vault' : r.kind === 'album' ? 'album' : 'photos'} size={18} color={colors.accent} />
              <View style={{ flex: 1, minWidth: 160 }}>
                <T size={14.5} numberOfLines={1}>{r.immichName} → {r.userName}</T>
                <T size={12} color={colors.dim} numberOfLines={1}>
                  {[destLabel({ kind: r.kind, name: r.destName }), r.kind === 'folder' ? (r.onDuplicate === 'move' ? 'flytter fra biblioteket' : 'hopper over det som finnes') : null,
                    r.lastRunAt ? `sist ${new Date(r.lastRunAt).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' })}` : null].filter(Boolean).join('  ·  ')}
                </T>
              </View>
              <Button title="Kjør igjen" icon="refresh" small variant="secondary" onPress={() => again(r)} disabled={running} />
              <Button title="Glem" small variant="ghost" onPress={() => forget(r)} />
            </View>
          ))}
        </Card>
      ) : null}
    </View>
  );
}

function Step({ n, icon, title, value, onPress, disabled, last }: { n: number; icon: IconName; title: string; value: string; onPress: () => void; disabled?: boolean; last?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={(st) => [s.step, !last && s.line, disabled && { opacity: 0.45 }, st.pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={`${n}. ${title}: ${value}`}>
      <View style={s.num}><T size={12} mono weight="semibold" color={colors.bgDeep}>{n}</T></View>
      <View style={{ flex: 1 }}>
        <T size={12} color={colors.dim}>{title}</T>
        <T size={15} weight="medium" numberOfLines={1}>{value}</T>
      </View>
      <Icon name={icon} size={18} color={colors.faint} />
      <Icon name="chevronRight" size={16} color={colors.faint} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  num: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  sub: { paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  choice: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  choiceOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  rule: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
});
