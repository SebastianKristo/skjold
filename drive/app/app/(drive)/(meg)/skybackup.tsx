import { useState } from 'react';
import { View } from 'react-native';
import { toast } from '../../../src/store';
import { api } from '../../../src/api';
import { choose, confirm } from '../../../src/components/Dialog';
import { Button, Card, ErrorView, Header, Loading, Page, Row, Section, T, Toggle } from '../../../src/components/ui';
import { useApiVersion, useInterval, useQuery } from '../../../src/hooks';
import { colors } from '../../../src/theme';

const sti = '/api/admin/skybackup';
const mål = { proton: 'Proton Drive', google: 'Google Drive', onedrive: 'OneDrive' };
type Mål = keyof typeof mål;
type Valg = { bruker: string; bilder: boolean; mapper: string[] };
type Plan = { mål: Mål; timer: number; aktiv: boolean; utvalg: Valg[] };
type Status = {
  plan: Plan; tjenester: Mål[]; kjører: boolean; automatikk: boolean;
  siste?: { tid: number; filer: number; feil?: string };
  brukere: { id: string; name: string; username: string }[];
};
const intervall: Record<number, string> = { 1: 'Hver time', 6: 'Hver 6. time', 12: 'Hver 12. time', 24: 'Daglig', 168: 'Ukentlig' };

function Brukervalg({ bruker, navn, valg, endre }: { bruker: string; navn: string; valg?: Valg; endre: (v?: Valg) => void }) {
  const velg = (på: boolean) => endre(på ? { bruker, bilder: true, mapper: [] } : undefined);
  const q = useQuery(() => api.client.req<{ id: string; path: string }[]>(sti + '/mapper/' + encodeURIComponent(bruker)), [bruker], !!valg);
  const ledige = q.data?.filter(m => m.id !== 'root' && !valg?.mapper.includes(m.id)) ?? [];
  return <Card style={{ marginBottom: 10 }}>
    <Row icon="person" title={navn} last={!valg} onPress={() => velg(!valg)}
      right={<Toggle label={'Ta med ' + navn} value={!!valg} onChange={velg} />} />
    {valg && <>
      <Row icon="image" title="Kun bilder" subtitle={valg.bilder ? 'Videoer og andre filer utelates' : 'Alle filtyper i utvalget'}
        right={<Toggle label={'Kun bilder for ' + navn} value={valg.bilder} onChange={bilder => endre({ ...valg, bilder })} />} />
      {valg.mapper.map(id => <Row key={id} icon="folder" title={id === 'root' ? 'Hele Min Drive' : q.data?.find(m => m.id === id)?.path ?? (q.loading ? 'Henter …' : 'Utilgjengelig mappe')}
        subtitle="Trykk for å ta ut av planen" right={<T color={colors.dim}>Fjern</T>} onPress={() => endre({ ...valg, mapper: valg.mapper.filter(m => m !== id) })} />)}
      {!valg.mapper.includes('root') && (!valg.mapper.length || ledige.length > 0 || q.error) && <Row icon="plus" title={q.error ? 'Prøv igjen' : q.loading ? 'Henter mapper …' : 'Velg mappe'} last subtitle={q.error ?? (!valg.mapper.length ? 'Velg minst én mappe. Undermapper følger med.' : 'Undermapper følger med')} onPress={async () => {
        if (q.error) return q.reload();
        if (q.loading) return;
        const liste = ledige.map(m => ({ label: m.path, value: m.id }));
        if (!valg.mapper.length) liste.push({ label: 'Hele Min Drive', value: 'root' });
        if (!liste.length) return;
        const id = await choose('Mapper for ' + navn, liste);
        if (id) endre({ ...valg, mapper: [...valg.mapper, id] });
      }} />}
    </>}
  </Card>;
}

export default function Skybackup() {
  useApiVersion();
  return <BackupPlan key={JSON.stringify([api.serverUrl, api.user?.id, api.isAdmin])} />;
}

function BackupPlan() {
  const q = useQuery(() => api.client.req<Status>(sti), [], api.isAdmin);
  const [utkast, sett] = useState<Plan>();
  const [venter, vent] = useState(false);
  const [feil, visFeil] = useState('');
  const d = q.data;
  useInterval(q.reload, !api.isAdmin || venter ? null : d?.kjører ? 3000 : 60000);
  const p = utkast ?? d?.plan;
  const send = async (handling: 'lagre' | 'start' | 'pause') => {
    if (!p || !d || venter || !api.isAdmin) return;
    const client = api.client;
    const owner = api.user?.id;
    vent(true);
    try {
    if (handling !== 'pause' && (handling === 'start' || p.aktiv) && !await confirm(
      handling === 'start' ? 'Kopiere nå?' : 'Aktivere automatisk backup?',
      'Valgte filer blir kryptert og sendt til ' + mål[p.mål] + '. Alle med arkivpassord og tilgang til arkivet kan gjenopprette dem.',
      { ok: handling === 'start' ? 'Kopier' : 'Aktiver' })) return;
      if (!api.isAdmin || api.client !== client || api.user?.id !== owner) return;
      visFeil('');
      await client.req(sti + (handling === 'lagre' ? '' : '/' + handling),
        handling === 'lagre' ? { method: 'PUT', body: p } : { method: 'POST', body: {} });
      if (handling === 'pause') sett(old => old && { ...old, aktiv: false });
      else sett(undefined);
      toast(handling === 'pause' ? 'Planen er satt på pause' : handling === 'start' ? 'Kopiering startet' : 'Planen er lagret');
      q.reload();
    } catch (e) { visFeil((e as Error).message); }
    finally { vent(false); }
  };
  const sist = d?.siste;
  const problem = !p || !d ? '' :
    !d.tjenester.includes(p.mål) ? 'Velg et tilgjengelig lagringssted.' :
    !p.utvalg.length ? 'Velg minst én bruker.' :
    p.utvalg.some(v => !d.brukere.some(u => u.id === v.bruker)) ? 'Fjern utilgjengelige brukere fra planen.' :
    p.utvalg.some(v => !v.mapper.length) ? 'Velg minst én mappe for hver bruker.' :
    p.aktiv && !d.automatikk ? 'Sett planen på pause for å bruke manuell backup.' : '';
  const opptatt = venter || q.loading || d?.kjører;
  return <View style={{ flex: 1 }}>
    <Header title="Skybackup" back />
    {!api.isAdmin ? <T>Bare for administratorer.</T> : !d || !p ? q.loading ? <Loading /> :
      <ErrorView message={q.error || 'Oppdater Drive-serveren for å bruke skybackup.'} onRetry={q.reload} /> :
      <Page maxWidth={700}>
        <Card style={{ backgroundColor: colors.accentSoft }}>
          <Row icon="lock" title="Kryptert sikkerhetskopi" subtitle="Låste mapper og papirkurven er utelatt. Når du sletter filer i Drive, beholdes eldre kopier." last />
        </Card>
        <Section title="Status" action="Oppdater" onAction={q.reload}>
          <Card>
            <Row icon="cloud" title={d.kjører ? 'Kopierer …' : d.plan.aktiv && (!d.automatikk || !d.tjenester.includes(d.plan.mål)) ? 'Planen kan ikke kjøres på denne serveren' : d.plan.aktiv ? 'Automatisk backup er på' : 'Automatisk backup er av'}
              subtitle={d.plan.utvalg.length ? mål[d.plan.mål] + ' · ' + intervall[d.plan.timer] : 'Ingen plan lagret'} last={!sist} />
            {sist && <Row icon={sist.feil ? 'info' : 'clock'} title={sist.feil || (sist.filer ? sist.filer + (sist.filer === 1 ? ' fil sikkerhetskopiert' : ' filer sikkerhetskopiert') : 'Ingen filer i utvalget')}
              subtitle={new Date(sist.tid).toLocaleString('nb-NO')} last />}
          </Card>
          {d.plan.aktiv && <Button title="Sett planen på pause" variant="secondary" disabled={venter || q.loading} onPress={() => send('pause')} style={{ marginTop: 10 }} />}
          {d.kjører && <T size={13} color={colors.dim}>En pågående jobb fullføres selv om planen settes på pause.</T>}
        </Section>
        {!!feil && !d.tjenester.length && <T color={colors.danger}>{feil}</T>}
        {q.error && <T color={colors.danger}>{q.error}</T>}
        {!d.tjenester.length ? <Section title="Koble til på serveren">
          <T>Sett opp Proton Drive, Google Drive eller OneDrive med rclone og Restic. Serveradministratoren finner oppskriften i drive/docs/SKYBACKUP.md.</T>
        </Section> : <View pointerEvents={venter ? 'none' : 'auto'} accessibilityElementsHidden={venter} importantForAccessibility={venter ? 'no-hide-descendants' : 'auto'}>
          <Section title="Lagringssted">
            <Card>
              {(Object.keys(mål) as Mål[]).map(m => {
                const klar = d.tjenester.includes(m);
                return <Row key={m} icon={p.mål === m && klar ? 'check' : 'cloud'} title={mål[m]}
                  subtitle={klar ? p.mål === m ? 'Valgt' : m === 'proton' ? 'Beta i rclone' : 'Tilgjengelig' : 'Må settes opp på serveren'}
                  onPress={klar ? () => sett({ ...p, mål: m }) : undefined} />;
              })}
              <Row icon="clock" title="Intervall" subtitle={intervall[p.timer]} onPress={async () => {
                const svar = await choose('Hvor ofte?', Object.entries(intervall).map(([value, label]) => ({ value, label })));
                if (svar) sett({ ...p, timer: Number(svar) });
              }} />
              {d.automatikk ? <Row icon="check" title="Automatisk backup" last right={<Toggle label="Automatisk backup" value={p.aktiv} onChange={aktiv => sett({ ...p, aktiv })} />} /> : <Row icon="info" title="Kun manuell backup" subtitle="Bakgrunnsjobber er slått av" last />}
            </Card>
          </Section>
          <Section title="Brukere og mapper">
            {!d.brukere.length && <T color={colors.dim}>Ingen tilgjengelige brukere.</T>}
            {d.brukere.map(u => <Brukervalg key={u.id} bruker={u.id} navn={u.name ? u.name + ' · ' + u.username : u.username}
              valg={p.utvalg.find(v => v.bruker === u.id)} endre={v => {
                const utvalg = p.utvalg.filter(x => x.bruker !== u.id);
                if (v) utvalg.push(v);
                sett({ ...p, utvalg });
              }} />)}
            {p.utvalg.filter(v => !d.brukere.some(u => u.id === v.bruker)).map(v =>
              <Button key={v.bruker} title="Fjern utilgjengelig bruker fra planen" variant="secondary" onPress={() => sett({ ...p, utvalg: p.utvalg.filter(x => x !== v) })} />)}
          </Section>
          <View style={{ gap: 12 }}>
            <Card style={{ padding: 16, gap: 6 }}>
              <T weight="semibold">{utkast ? 'Ulagrede endringer' : 'Gjeldende plan'}</T>
              <T color={colors.dim}>{mål[p.mål]} · {p.utvalg.length} {p.utvalg.length === 1 ? 'bruker' : 'brukere'} · {p.aktiv ? intervall[p.timer] : 'Manuell'}</T>
              {!!problem && <T color={colors.accentText}>{problem}</T>}
              {!!feil && <T accessibilityRole="alert" color={colors.danger}>{feil}</T>}
            </Card>
            <Button title="Lagre plan" disabled={opptatt || !utkast || !!problem} onPress={() => send('lagre')} />
            <Button title="Kopier nå" variant="secondary" disabled={opptatt || !!utkast || !!problem} onPress={() => send('start')} />
            {utkast && <Button title="Forkast endringer" variant="ghost" onPress={() => { visFeil(''); sett(undefined); }} />}
          </View>
        </View>}
      </Page>}
  </View>;
}
