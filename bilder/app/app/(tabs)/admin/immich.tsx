import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { api } from '../../../src/api';
import { Icon } from '../../../src/components/Icon';
import { Button, Card, Field, Header, Kicker, Page, Progress, T } from '../../../src/components/ui';
import { count } from '../../../src/format';
import { useInterval } from '../../../src/hooks';
import { toast } from '../../../src/store';
import { colors, radius } from '../../../src/theme';
import type { ImmichOptions, ImmichProgress } from '../../../src/types';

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

  const poll = () => api.immichProgress().then(setProg).catch(() => undefined);
  useEffect(() => { void poll(); }, []);
  useInterval(poll, prog?.status === 'running' ? 1500 : null);

  const check = async () => {
    setBusy(true);
    setTest(null);
    try { setTest(await api.immichTest(url.trim(), key.trim())); } catch (e) { setTest({ ok: false, message: (e as Error).message }); } finally { setBusy(false); }
  };
  const start = async () => {
    setBusy(true);
    try { await api.immichImport(url.trim(), key.trim(), opts); toast('Importen er startet'); await poll(); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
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

        <Button title={running ? 'Importen går …' : 'Start importen'} icon="import" onPress={start} loading={busy && Boolean(test)} disabled={running || !url.trim() || !key.trim()} style={{ marginTop: 20, alignSelf: 'flex-start' }} />
        <T size={12} color={colors.dim} style={{ marginTop: 10, lineHeight: 18 }}>
          Ansikter fra Immich gjenbrukes. Mangler noe (f.eks. smart søk), lages det av Skjold Bilder etterpå. Du kan importere flere ganger; det som finnes, hoppes over.
        </T>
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
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.lineStrong, marginTop: 2 },
  radioOn: { borderColor: colors.accent, borderWidth: 6 },
});
