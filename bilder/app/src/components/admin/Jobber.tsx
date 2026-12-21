import { useState } from 'react';
import { androidOppsett as android } from '../layout';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { api } from '../../api';
import { hentJobber } from '../../admin';
import { jobbInfo, jobbTall, jobbTilstand, prosent, sorterJobber, tall, type JobbTilstand } from '../../adminLogikk';
import { useApiVersion, useInterval, useQuery } from '../../hooks';
import { toast } from '../../store';
import { colors, uttrykk as u } from '../../theme';
import { choose } from '../Dialog';
import { Button, Card, ErrorView, IconButton, Loading, T } from '../ui';
import { HjelpKnapp, Maaler, Pille, Seksjon, Under, type Tone } from './deler';

const TILSTAND: Record<JobbTilstand, { tekst: string; tone: Tone }> = {
  kjører: { tekst: 'I gang', tone: 'aktiv' },
  kø: { tekst: 'I kø', tone: 'gull' },
  feil: { tekst: 'Feilet', tone: 'feil' },
  ferdig: { tekst: 'Ferdig', tone: 'ok' },
};

/** Jobbene på serveren: fremdrift, kø og feil per type, med «Kjør» (det som mangler) og «Kjør alle på nytt». */
function useJobber() {
  useApiVersion();
  const q = useQuery(() => hentJobber(), [], api.isAdmin);
  useInterval(q.reload, api.isAdmin ? 4000 : null);
  return q;
}

type JobbData = ReturnType<typeof useJobber>;

function ProvPaNytt({ q }: { q: JobbData }) {
  const jobs = q.data?.jobs ?? [];
  return jobs.some(j => jobbTall(j.counts).failed) ? <Button title="Prøv feilede på nytt" icon="refresh" small style={android ? { backgroundColor: u.korall, borderRadius: 24, height: 44 } : undefined} onPress={() => void Promise.all(jobs.filter((j) => jobbTall(j.counts).failed).map((j) => api.runJob(j.type, 'missing'))).then(() => { toast('Prøver på nytt'); q.reload(); }).catch((e: Error) => toast(e.message))} /> : null;
}

type Props = { bred: boolean; style?: StyleProp<ViewStyle> };

export function Jobber(props: Props) {
  const q = useJobber();
  return <Jobbliste {...props} q={q} />;
}

export { useJobber, ProvPaNytt };

export function Jobbliste({ bred, style, egenSide, q, visHjelpTekst }: Props & { egenSide?: boolean; q: JobbData; visHjelpTekst?: boolean }) {
  const [filter, settFilter] = useState<'running' | 'pending' | 'failed' | null>(null);
  const [hjelp, visHjelp] = useState(false);
  const paNytt = <ProvPaNytt q={q} />;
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

  const forklaring = "Hvert nytt bilde går gjennom jobbene: miniatyrer og metadata først, så ansikter, ting og smart søk (maskinlæringen). «Kjør» tar det som mangler og prøver de som feilet på nytt. «Kjør alle på nytt» i ⋯ tar alt. Serveren har ingen pause: jobbene går så fort serveren rekker.";
  const liste = jobs.filter(j => !android || !filter || jobbTall(j.counts)[filter] > 0);
  const innhold = <>
      {d.ml && !d.ml.ok ? (
        <Card style={{ padding: 14, marginBottom: 14, flexDirection: 'row', gap: 10, alignItems: 'center', borderColor: 'rgba(231,115,95,0.4)', backgroundColor: colors.bgDeep }}>
          <Pille tekst="Maskinlæring" tone="feil" prikk />
          <T size={13} color={colors.dim} style={{ flex: 1 }}>Svarer ikke. Ansikter, ting og smart søk venter til den er tilbake.</T>
        </Card>
      ) : null}

      <View>
        {liste.map((j, i) => {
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
          if (android) return (
            <View key={j.type} style={{ paddingHorizontal: bred ? 17 : 12, paddingVertical: 8, gap: 6, marginBottom: 4, backgroundColor: u.panel, borderRadius: 6,
              ...(i === 0 && { borderTopLeftRadius: 22, borderTopRightRadius: 22 }),
              ...(i === liste.length - 1 && { borderBottomLeftRadius: 22, borderBottomRightRadius: 22 }) }}>
              <View style={s.linjeRad}>
                <T color={u.tekst} weight="semibold" size={16} style={{ flex: 1 }}>{info.navn}</T>
                {t.failed ? <T color={u.feil} size={13}>{tall(t.failed)} feilet</T> : null}
                {t.running || !t.failed ? <T color={t.running ? u.aktiv : u.dempet} size={12}>{mangler ? `Mangler ${tall(mangler)}` : TILSTAND[st].tekst}</T> : null}
                <IconButton icon="more" label={`Mer for ${info.navn}`} color={u.tekst} onPress={() => void mer(j.type, info.navn)} />
              </View>
              {p && p.total > 0 ? <View style={{ backgroundColor: u.rad, height: 7, borderRadius: 5 }}>
                <View style={{ width: `${Math.min(100, 100 * p.done / p.total)}%`, backgroundColor: u.ko, height: 7, borderRadius: 5 }} />
              </View> : null}
              <View style={s.linjeRad}>
                <T color={u.dempet} size={12} style={{ flex: 1 }}>{fremdrift}</T>
                <T color={u.dempet} size={12}>{ko}</T>
                <Button title="Kjør" small icon="play" variant="secondary" onPress={() => void run(j.type, 'missing')} style={{ borderRadius: 22, backgroundColor: u.rad, height: 40 }} />
              </View>
            </View>
          );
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
  </>;
  if (!android) return (
    <Seksjon
        tittel="Jobber"
        style={style}
        linje={[sum.r ? `${tall(sum.r)} i gang` : null, sum.p ? `${tall(sum.p)} i kø` : null, sum.f ? `${tall(sum.f)} feilet` : null].filter(Boolean).join(' · ') || 'Alt er ferdig. Nye bilder går gjennom jobbene av seg selv.'}
        hjelp={forklaring}
        handling={paNytt}
      >{innhold}</Seksjon>);
  return (
    <View style={[{ gap: 10 }, style]}>
      {!egenSide && <View style={s.linjeRad}>
        <T size={21} weight="semibold">Jobber</T>
        <HjelpKnapp open={hjelp} onPress={() => visHjelp(!hjelp)} label="Om jobbene" />
        <View style={{ flex: 1 }} />
        {bred && paNytt}
      </View>}
      {(visHjelpTekst || hjelp) && <T size={13}>{forklaring}</T>}
      <View style={{ flexDirection: 'row', gap: 4, borderRadius: 23, overflow: 'hidden' }}>
        {([
          ['running', sum.r, 'i gang', u.aktiv, u.aktivBak],
          ['pending', sum.p, 'i kø', u.ko, u.koBak],
          ['failed', sum.f, 'feilet', u.feil, u.feilBak],
        ] as const).map(([id, antall, navn, fg, bg]) =>
          <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: filter === id }} onPress={() => settFilter(filter === id ? null : id)}
            style={{ flex: 1, backgroundColor: bg, padding: bred ? 14 : 9, borderRadius: 6, borderWidth: 2, borderColor: filter === id ? fg : bg }}>
            <T weight="bold" color={fg} size={bred ? 29 : 24} numberOfLines={1} adjustsFontSizeToFit>{tall(antall)}</T>
            <T weight="semibold" color={fg} size={13}>{navn}</T>
          </Pressable>)}
      </View>
      {!bred && sum.f > 0 && <View style={{ alignSelf: 'flex-end' }}>{paNytt}</View>}
      {!liste.length && <T>Ingen jobber å vise</T>}
      {innhold}
    </View>
  );
}

const s = StyleSheet.create({
  linjeRad: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  rad: { paddingVertical: 12, gap: 14 },
  linje: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
});
