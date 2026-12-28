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
  inspect: 'Kontroller mediefiler i vedlikeholdsvinduet',
  prepare: 'Klargjør én populær tittel fra min historikk i 720p hver natt',
  posters: 'Ta med lagrede bilder ved planlagt databasekopi',
  onImport: 'Søk automatisk etter undertekster ved import',
};
export function Automation({ details }: { details: Map<string, ItemDetail> }) {
  const [data, show] = useState<State>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  useEffect(() => {
    let mounted = true;
    const refresh = () =>
      request<State>(url).then(
        (s) => {
          if (mounted) show(s);
        },
        () => {
          if (mounted) fail('Får ikke kontakt med serververktøyene.');
        },
      );
    void refresh();
    const t = setInterval(refresh, 15000);
    return () => {
      mounted = false;
      clearInterval(t);
    };
  }, []);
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
  const groups = new Map<string, number>();
  const files = [...details.values()].flatMap((item) => item.mediaSources.map((source) => ({ item, source })));
  const sizes = new Map<string, { name: string; size: number }>();
  for (const { item, source } of files) {
    const key = item.showId || item.id;
    sizes.set(key, { name: item.showTitle || item.title, size: (sizes.get(key)?.size || 0) + source.size });
    groups.set(identity(item), 1 + (groups.get(identity(item)) || 0));
  }
  const gb = (n: number) => {
    const unit = n >= 1024 ** 3 ? 3 : n >= 1024 ** 2 ? 2 : n >= 1024 ? 1 : 0;
    return (n / 1024 ** unit).toLocaleString('nb-NO', {maximumFractionDigits: 2})+' '+['B','kB','MB','GB'][unit];
  };
  const duplicates = files
    .filter(({ item }) => (groups.get(identity(item)) || 0) > 1)
    .sort((a, b) => identity(a.item).localeCompare(identity(b.item)));
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <details>
            <summary>Automatisk vedlikehold</summary>
            <p>
              Valgene gjelder serveren. Nedlastinger og tekstsøk kjøres på vegne av administratoren som lagrer.
              720p-kopier lagres under Nedlastinger til de fjernes. Minst 10 GB ledig plass kreves.
            </p>
            {(Object.keys(options) as (keyof typeof options)[]).map((k) => (
              <p key={k}>
                <label>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={data.plan[k]}
                    onChange={(e) => change({ [k]: e.target.checked })}
                  />{' '}
                  {options[k]}
                </label>
              </p>
            ))}
            {data.plan.onImport && (
              <label>
                Språk ved import{' '}
                <select
                  value={data.plan.language}
                  disabled={busy}
                  onChange={(e) => change({ language: e.target.value })}
                >
                  {Object.entries({ nor: 'Norsk', eng: 'Engelsk', dan: 'Dansk', swe: 'Svensk', fin: 'Finsk' }).map(
                    ([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ),
                  )}
                </select>
              </label>
            )}
            <p>
              {data.inspection} filer kontrollert · {data.status}
            </p>
          </details>
          <details>
            <summary>
              Grafikkort og avspilling · {data.sessions.filter((s) => s.method === 'transcode').length} aktive
              omkodinger
            </summary>
            {!data.gpu.length && <p>Ingen måledata tilgjengelig fra grafikkort.</p>}
            {data.gpu.map((g, i) => (
              <p key={i}>
                {g.name} · {g.load ?? '–'} % · {g.temp ?? '–'} °C
              </p>
            ))}
            {data.sessions.map((s, i) => (
              <p key={i}>
                <strong>
                  {s.title} · {s.device}
                </strong>{' '}
                · {s.quality} ·{' '}
                {s.method === 'direct' ? 'Direkte avspilling' : s.method === 'remux' ? 'Ny innpakning' : 'Omkoding'}
                <br />
                {s.reasons.join(' · ') ||
                  (s.method === 'direct' ? 'Enheten støtter originalfilen.' : 'Motoren har ikke oppgitt årsaken.')}
              </p>
            ))}
          </details>
        </>
      )}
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
                {s.audioTracks.map((t) => [t.language, t.codec, t.channels + ' kanaler'].join(' ')).join(' / ')}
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
