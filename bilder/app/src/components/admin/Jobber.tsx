import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { api } from '../../api';
import { hentJobber } from '../../admin';
import { jobbInfo, jobbTall, jobbTilstand, prosent, sorterJobber, tall, type JobbTilstand } from '../../adminLogikk';
import { useInterval, useQuery } from '../../hooks';
import { toast } from '../../store';
import { colors } from '../../theme';
import { choose } from '../Dialog';
import { Button, Card, ErrorView, IconButton, Loading, T } from '../ui';
import { Maaler, Pille, Seksjon, Under, type Tone } from './deler';

const TILSTAND: Record<JobbTilstand, { tekst: string; tone: Tone }> = {
  kjører: { tekst: 'I gang', tone: 'aktiv' },
  kø: { tekst: 'I kø', tone: 'gull' },
  feil: { tekst: 'Feilet', tone: 'feil' },
  ferdig: { tekst: 'Ferdig', tone: 'ok' },
};

/** Jobbene på serveren: fremdrift, kø og feil per type, med «Kjør» (det som mangler) og «Kjør alle på nytt». */
export function Jobber({ bred, style }: { bred: boolean; style?: StyleProp<ViewStyle> }) {
  const q = useQuery(() => hentJobber(), []);
  useInterval(() => q.reload(), 4000);
  const [visFeil, setVisFeil] = useState(false);

  const run = async (type: string, what: 'missing' | 'all') => {
    try { await api.runJob(type, what); toast(what === 'all' ? 'Kjører alt på nytt' : 'Kjører det som mangler'); q.reload(); } catch (e) { toast((e as Error).message); }
  };
  const mer = async (type: string, navn: string) => {
    const v = await choose(navn, [
      { value: 'missing', label: 'Kjør det som mangler', icon: 'play', subtitle: 'Og prøv de som feilet på nytt' },
      { value: 'all', label: 'Kjør alle på nytt', icon: 'refresh', subtitle: 'Alle bildene og videoene går gjennom jobben igjen' },
    ]);
    if (v === 'missing' || v === 'all') await run(type, v);
  };

  if (q.loading && !q.data) return <Seksjon tittel="Jobber" style={style}><Loading /></Seksjon>;
  if (q.error && !q.data) return <Seksjon tittel="Jobber" style={style}><ErrorView message={q.error} onRetry={q.reload} /></Seksjon>;
  const d = q.data!;
  const jobs = sorterJobber(d.jobs);
  const sum = jobs.reduce((a, j) => { const t = jobbTall(j.counts); return { p: a.p + t.pending, r: a.r + t.running, f: a.f + t.failed }; }, { p: 0, r: 0, f: 0 });

  return (
    <Seksjon
        tittel="Jobber"
        style={style}
        linje={[sum.r ? `${tall(sum.r)} i gang` : null, sum.p ? `${tall(sum.p)} i kø` : null, sum.f ? `${tall(sum.f)} feilet` : null].filter(Boolean).join(' · ') || 'Alt er ferdig. Nye bilder går gjennom jobbene av seg selv.'}
        hjelp="Hvert nytt bilde går gjennom jobbene: miniatyrer og metadata først, så ansikter, ting og smart søk (maskinlæringen). «Kjør» tar det som mangler og prøver de som feilet på nytt. «Kjør alle på nytt» i ⋯ tar alt. Serveren har ingen pause: jobbene går så fort serveren rekker."
        handling={sum.f ? <Button title="Prøv feilede på nytt" icon="refresh" small onPress={() => void Promise.all(jobs.filter((j) => jobbTall(j.counts).failed).map((j) => api.runJob(j.type, 'missing'))).then(() => { toast('Prøver på nytt'); q.reload(); }).catch((e: Error) => toast(e.message))} /> : undefined}
      >
      {d.ml && !d.ml.ok ? (
        <Card style={{ padding: 14, marginBottom: 14, flexDirection: 'row', gap: 10, alignItems: 'center', borderColor: 'rgba(231,115,95,0.4)', backgroundColor: colors.bgDeep }}>
          <Pille tekst="Maskinlæring" tone="feil" prikk />
          <T size={13} color={colors.dim} style={{ flex: 1 }}>Svarer ikke. Ansikter, ting og smart søk venter til den er tilbake.</T>
        </Card>
      ) : null}

      <View>
        {jobs.map((j, i) => {
          const info = jobbInfo(j.type);
          const t = jobbTall(j.counts);
          const st = jobbTilstand(j.counts);
          const p = d.progress[j.type];
          const pst = p ? prosent(p.done, p.total) : null;
          const fremdrift = p && p.total ? `${tall(p.done)} av ${tall(p.total)} · ${pst} %` : p ? 'Ingenting å gjøre' : t.running ? 'Jobber …' : '';
          const ko = `${tall(t.pending)} i kø`;
          const knapper = (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Button title="Kjør" icon="play" small variant="secondary" onPress={() => void run(j.type, 'missing')} style={{ height: 32, paddingHorizontal: 12 }} />
              <IconButton icon="more" label={`Mer for ${info.navn}`} size={19} color={colors.dim} onPress={() => void mer(j.type, info.navn)} style={{ width: 34, height: 34 }} />
            </View>
          );
          // «Ferdig» bare når alt er gjort. Står ingenting i kø, men noe mangler (eldre bilder som aldri ble lagt i kø),
          // vises «Mangler N», og «Kjør» tar dem.
          const mangler = st === 'ferdig' && p ? Math.max(0, p.total - p.done) : 0;
          const pille = mangler ? <Pille tekst={`Mangler ${tall(mangler)}`} tone="gull" prikk /> : <Pille tekst={TILSTAND[st].tekst} tone={TILSTAND[st].tone} prikk />;
          const tall2 = (
            <View style={{ flexDirection: 'row', gap: 10, flexShrink: 1 }}>
              <T size={11.5} mono color={colors.dim} numberOfLines={1}>{ko}</T>
              {t.failed ? <T size={11.5} mono color={colors.danger}>{tall(t.failed)} feilet</T> : null}
            </View>
          );
          if (bred) {
            return (
              <View key={j.type} style={[s.rad, i < jobs.length - 1 && s.linje, { flexDirection: 'row', alignItems: 'center' }]}>
                <View style={{ flex: 1.2, minWidth: 0, gap: 3 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <T weight="semibold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{info.navn}</T>
                    {info.ml ? <T size={10.5} mono color={colors.faint}>ML</T> : null}
                  </View>
                  {info.om ? <T size={12.5} color={colors.dim} numberOfLines={1}>{info.om}</T> : null}
                </View>
                <View style={{ flex: 1.3, gap: 6 }}>
                  {p && p.total ? <Maaler andel={p.done / p.total} tone={pst === 100 ? 'ok' : undefined} /> : null}
                  <T size={11.5} mono color={colors.dim} numberOfLines={1}>{fremdrift}</T>
                </View>
                <View style={{ width: 96, gap: 4, alignItems: 'flex-start' }}>{pille}{tall2}</View>
                {knapper}
              </View>
            );
          }
          return (
            <View key={j.type} style={[s.rad, i < jobs.length - 1 && s.linje, { gap: 7 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T weight="semibold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{info.navn}</T>
                {info.ml ? <T size={10.5} mono color={colors.faint}>ML</T> : null}
                <View style={{ flex: 1 }} />
                {pille}
              </View>
              {p && p.total ? <Maaler andel={p.done / p.total} hoyde={4} tone={pst === 100 ? 'ok' : undefined} /> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <T size={11.5} mono color={colors.dim} numberOfLines={1}>{fremdrift}</T>
                  {tall2}
                </View>
                {knapper}
              </View>
            </View>
          );
        })}
      </View>

      {d.failed.length ? (
        <>
          <Under tittel={`Siste feil (${d.failed.length})`} />
          <Card style={{ backgroundColor: colors.bgDeep }}>
            {(visFeil ? d.failed : d.failed.slice(0, 4)).map((f, i, arr) => (
              <View key={f.id} style={[{ paddingHorizontal: 16, paddingVertical: 10, gap: 3 }, i < arr.length - 1 && s.linje]}>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <T size={13} weight="medium" style={{ flex: 1 }}>{jobbInfo(f.type).navn}</T>
                  <T size={11.5} mono color={colors.faint}>{f.attempts} forsøk</T>
                </View>
                <T size={12} mono color={colors.danger} numberOfLines={2} selectable>{f.error || 'Ukjent feil'}</T>
              </View>
            ))}
          </Card>
          {d.failed.length > 4 ? <Button title={visFeil ? 'Vis færre' : `Vis alle ${d.failed.length}`} variant="ghost" small onPress={() => setVisFeil((x) => !x)} style={{ alignSelf: 'flex-start', marginTop: 10 }} /> : null}
        </>
      ) : null}
    </Seksjon>
  );
}

const s = StyleSheet.create({
  rad: { paddingVertical: 12, gap: 14 },
  linje: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
});
