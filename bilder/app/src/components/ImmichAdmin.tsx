import { View } from 'react-native';
import { Button, Card, Progress, T } from './ui';
import { Icon } from './Icon';
import { count } from '../format';
import { colors } from '../theme';
import type { OfflineStatus, UserImportProgress } from '../adminImmich';
import { destLabel } from '../avlukketLogikk';

/** Felles for Immich-import og Brukere: fremdriften per bruker, og filer som ikke finnes. */

const TELL: Record<string, string> = {
  imported: 'importert', linked: 'lenket', copied: 'kopiert', existing: 'fantes fra før', skipped: 'hoppet over', failed: 'feilet',
  missing: 'mangler', people: 'personer', faces: 'ansikter', thumbs: 'miniatyrer fra Immich', relocated: 'funnet igjen',
  moved: 'flyttet til mappa', kept: 'lå i biblioteket (hoppet over)',
};
const STATE: Record<string, string> = { waiting: 'Venter', running: 'Importerer', done: 'Ferdig', failed: 'Stoppet' };

export function UserProgressList({ users }: { users: UserImportProgress[] }) {
  if (!users.length) return null;
  return (
    <Card style={{ padding: 16, gap: 14 }}>
      {users.map((u) => {
        const frac = u.total ? Math.min(1, u.done / Math.max(u.total, u.done)) : u.state === 'done' ? 1 : 0;
        const color = u.state === 'failed' ? colors.danger : u.state === 'done' ? colors.ok : colors.accent;
        return (
          <View key={u.immichId} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name={u.state === 'done' ? 'check' : u.state === 'failed' ? 'info' : 'import'} size={16} color={color} />
              <T weight="medium" size={14.5} style={{ flex: 1 }} numberOfLines={1}>{u.name || u.email}{u.dest ? `  →  ${destLabel(u.dest)}` : ''}</T>
              <T size={12} mono color={colors.dim}>
                {STATE[u.state] ?? u.state}{u.state === 'running' && u.phase ? `: ${u.phase}` : ''}{u.total ? `  ${count(u.done)} / ${count(u.total)}` : ''}
              </T>
            </View>
            {u.state !== 'waiting' ? <Progress value={frac} /> : null}
            {Object.keys(u.counts).length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                {Object.entries(u.counts).map(([k, v]) => <T key={k} size={12} mono color={k === 'failed' || k === 'missing' ? colors.danger : colors.dim}>{count(v)} {TELL[k] ?? k}</T>)}
              </View>
            ) : null}
            {u.error ? <T size={12.5} color={colors.danger}>{u.error}</T> : null}
          </View>
        );
      })}
    </Card>
  );
}

/** «N filer finnes ikke – sjekk monteringen av Immich-mappa», med eksempler og «Søk etter filene igjen». */
export function OfflineBanner({ status, onRescan, busy }: { status: OfflineStatus | null | undefined; onRescan: () => void; busy?: boolean }) {
  if (!status || (!status.count && status.rescan.state !== 'running')) return null;
  const running = status.rescan.state === 'running';
  return (
    <Card style={{ padding: 16, gap: 10, marginBottom: 18, borderColor: colors.danger }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icon name="info" size={20} color={colors.danger} />
        <T weight="semibold" size={15.5} style={{ flex: 1 }}>
          {count(status.count)} {status.count === 1 ? 'fil finnes' : 'filer finnes'} ikke – sjekk monteringen av Immich-mappa
        </T>
      </View>
      {status.examples.slice(0, 3).map((e) => (
        <T key={e.id} size={12} mono color={colors.dim} numberOfLines={2}>{e.original_path}{e.immich_path && e.immich_path !== e.original_path ? `  (i Immich: ${e.immich_path})` : ''}</T>
      ))}
      <T size={12.5} color={colors.dim} style={{ lineHeight: 18 }}>
        Mappene serveren ser etter: {status.roots.map((r) => `${r.path}${r.exists ? '' : ' (finnes ikke)'}`).join(', ')}. Velg mappen Immich
        lagrer bildene i (UPLOAD_LOCATION) som «Immich-biblioteket», og eksterne biblioteker som /external.
      </T>
      {running ? (
        <View style={{ gap: 6 }}>
          <Progress value={status.rescan.total ? status.rescan.checked / status.rescan.total : 0} />
          <T size={12} mono color={colors.dim}>{count(status.rescan.checked)} / {count(status.rescan.total)} sjekket, {count(status.rescan.found)} funnet</T>
        </View>
      ) : null}
      {status.rescan.state === 'done' && !running ? (
        <T size={12.5} color={colors.dim}>Sist: {count(status.rescan.found)} funnet, {count(status.rescan.missing)} mangler fortsatt.</T>
      ) : null}
      <Button title="Søk etter filene igjen" icon="refresh" small variant="secondary" onPress={onRescan} loading={busy || running} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}
