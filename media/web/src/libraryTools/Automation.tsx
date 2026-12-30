import { Page, Row, Section, Toggle, Select, ButtonLink } from '../pages/settings/ui';
import { useEffect, useState } from 'react';
import type { ItemDetail } from '../api/types';
import { request } from '../api/client';
import { identity } from './filter';
type Plan = { inspect: boolean; posters: boolean; prepare: boolean; onImport: boolean; language: string };
type State = {
  plan: Plan;
  status: string;
  inspection: number;
  gpu: { name: string; load: number | null; temp: number | null }[];
  sessions: { title: string; device: string; method: string; quality: string; reasons: string[] }[];
};
const url = '/api/admin/automation';
const options = {
  inspect: ['Kontroller mediefiler', 'Se etter feil i filer i vedlikeholdsvinduet.'],
  prepare: [
    'Klargjør en 720p-kopi hver natt',
    'Velger en populær tittel fra din historikk. Kopien blir i Nedlastinger til du fjerner den. Krever 10 GB ledig.',
  ],
  posters: ['Ta med bilder i sikkerhetskopien', 'Lagre bilder sammen med planlagte kopier av databasen.'],
  onImport: ['Søk etter undertekster', 'Finn undertekster når nye titler legges til.'],
};
export function Automation({ playback = false }: { playback?: boolean }) {
  const [data, show] = useState<State>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  useEffect(() => {
    let mounted = true;
    const refresh = () =>
      request<State>(url).then(
        (s) => {
          if (mounted) {
            show(s);
            fail('');
          }
        },
        () => {
          if (mounted) fail('Får ikke kontakt med serververktøyene.');
        },
      );
    void refresh();
    const t = playback ? setInterval(refresh, 15000) : undefined;
    return () => {
      mounted = false;
      clearInterval(t);
    };
  }, [playback]);
  async function change(p: Partial<Plan>) {
    if (!data) return;
    wait(true);
    try {
      const plan = await request<Plan>(url, { method: 'PUT', body: { ...data.plan, ...p } });
      show({ ...data, plan });
      fail('');
    } catch {
      fail('Kunne ikke lagre innstillingene.');
    } finally {
      wait(false);
    }
  }
  const option = (key: keyof typeof options) =>
    data && (
      <Row label={options[key][0]} help={options[key][1]}>
        <Toggle
          label={options[key][0]}
          checked={data.plan[key]}
          disabled={busy}
          onChange={(value) => change({ [key]: value })}
        />
      </Row>
    );
  const status = error ? <p role="alert">{error}</p> : !data ? <p role="status">Henter status …</p> : null;
  if (playback)
    return (
      <Page
        title="Avspillingsstatus"
        description="Aktive strømmer og grafikkort oppdateres hvert 15. sekund."
        actions={<ButtonLink to="/settings/server/transkoding">Transkoding</ButtonLink>}
      >
        {status}
        {data && (
          <>
            <Section
              title="Avspilling"
              aside={data.sessions.filter((s) => s.method === 'transcode').length + ' aktive omkodinger'}
            >
              {!data.sessions.length && <Row label="Ingen aktive strømmer" />}
              {data.sessions.map((s, i) => (
                <Row
                  key={i}
                  label={s.title + ' · ' + s.device}
                  help={
                    s.reasons.join(' · ') ||
                    (s.method === 'direct'
                      ? 'Enheten støtter originalfilen.'
                      : 'Motoren har ikke oppgitt årsaken.')
                  }
                >
                  {[
                    s.method === 'direct'
                      ? 'Direkte avspilling'
                      : s.method === 'remux'
                        ? 'Ny innpakning'
                        : 'Omkoding',
                    s.quality,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Row>
              ))}
            </Section>
            <Section title="Grafikkort">
              {!data.gpu.length && (
                <Row
                  label="Ingen måledata tilgjengelig"
                  help="Belastning og temperatur vises når grafikkortet rapporterer dem."
                />
              )}
              {data.gpu.map((g, i) => (
                <Row key={i} label={g.name}>
                  Belastning {g.load ?? '–'} % · Temperatur {g.temp ?? '–'} °C
                </Row>
              ))}
            </Section>
          </>
        )}
      </Page>
    );
  return (
    <Page
      title="Automatisk vedlikehold"
      description="Valgene lagres med én gang og gjelder hele serveren."
      actions={<ButtonLink to="/settings/server/oppgaver">Planlagte oppgaver</ButtonLink>}
    >
      {status}
      {data && (
        <>
          <Section
            title="Filer og sikkerhetskopi"
            aside={[data.inspection + ' filer kontrollert', data.status].filter(Boolean).join(' · ')}
          >
            {option('inspect')}
            {option('posters')}
          </Section>
          <Section
            title="Nedlastinger og undertekster"
            description="Disse oppgavene kjøres med profilen til administratoren som lagrer."
          >
            {option('prepare')}
            {option('onImport')}
            {data.plan.onImport && (
              <Row label="Språk ved import">
                <Select
                  label="Språk ved import"
                  value={data.plan.language}
                  disabled={busy}
                  onChange={(language) => change({ language })}
                  options={Object.entries({
                    nor: 'Norsk',
                    eng: 'Engelsk',
                    dan: 'Dansk',
                    swe: 'Svensk',
                    fin: 'Finsk',
                  }).map(([value, label]) => ({ value, label }))}
                />
              </Row>
            )}
          </Section>
          <ButtonLink to="/verktoy?tab=health">Bibliotekhelse</ButtonLink>
        </>
      )}
    </Page>
  );
}

export function Storage({ details }: { details: Map<string, ItemDetail> }) {
  const groups = new Map<string, number>();
  const files = [...details.values()].flatMap((item) =>
    item.mediaSources.map((source) => ({ item, source })),
  );
  const sizes = new Map<string, { name: string; size: number }>();
  for (const { item, source } of files) {
    const key = item.showId || item.id;
    sizes.set(key, { name: item.showTitle || item.title, size: (sizes.get(key)?.size || 0) + source.size });
    groups.set(identity(item), 1 + (groups.get(identity(item)) || 0));
  }
  const gb = (n: number) => {
    const unit = n >= 1024 ** 3 ? 3 : n >= 1024 ** 2 ? 2 : n >= 1024 ? 1 : 0;
    return (
      (n / 1024 ** unit).toLocaleString('nb-NO', { maximumFractionDigits: 2 }) +
      ' ' +
      ['B', 'kB', 'MB', 'GB'][unit]
    );
  };
  const duplicates = files
    .filter(({ item }) => (groups.get(identity(item)) || 0) > 1)
    .sort((a, b) => identity(a.item).localeCompare(identity(b.item)));
  return (
    <>
      <details>
        <summary>Lagring og mulige duplikater · {gb(files.reduce((n, x) => n + x.source.size, 0))}</summary>
        {!files.length ? (
          <p>Velg «Kontroller lyd, bilde og størrelse» for å hente filene i utvalget.</p>
        ) : (
          <>
            <h3>Størst i utvalget</h3>
            {[...sizes.values()]
              .sort((a, b) => b.size - a.size)
              .slice(0, 20)
              .map((v, i) => (
                <p key={i}>
                  {v.name} · {gb(v.size)}
                </p>
              ))}
            <h3>Mulige duplikater og utgaver</h3>
            {!duplicates.length && <p>Ingen like titler og år eller episoder i utvalget.</p>}
            {duplicates.map(({ item, source: s }) => (
              <p key={s.id}>
                <strong>
                  {item.title} · {s.video?.height}p · {s.video?.codec} · {s.video?.hdr} · {gb(s.size)}
                </strong>
                <br />
                {s.audioTracks
                  .map((t) => [t.language, t.codec, t.channels + ' kanaler'].join(' '))
                  .join(' / ')}
                <br />
                <small style={{ overflowWrap: 'anywhere' }}>{s.path}</small>
              </p>
            ))}
          </>
        )}
      </details>
    </>
  );
}
