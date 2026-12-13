// Innstillinger › Server › «Intro og forhåndsbilder»: når intro, rulletekst og forhåndsbilder i tidslinjen (trickplay)
// lages (flyttet hit fra Biblioteker 1.12.2026), hvilke serier og filmer som har dem, hva som står i kø, siste feil – og
// knapper for å starte jobbene selv.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { admin, type AnalysisOverview, type MarkerMode, type MarkerRun } from '../../api/admin';
import { api } from '../../api/endpoints';
import { useToast } from '../../components/Toast';
import { errorMessage } from '../../utils/hooks';
import { formatDateTime } from '../../utils/webPrefs';
import { APill, Button, Drawer, Empty, ErrorBox, FormBody, Loading, Page, Row, Section, Seg, Select, useAdminSystem, usePoll, useSettingsForm } from './ui';

const MARKER_OPTIONS: { value: MarkerMode; label: string }[] = [
  { value: 'never', label: 'Aldri' },
  { value: 'scheduled', label: 'I vedlikeholdsvinduet' },
  { value: 'scheduledAndAdded', label: 'I vinduet og når noe legges til' },
];

type Filter = 'alle' | 'intro' | 'trickplay' | 'feil';

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
/** Jobbens fremdrift: én desimal under 10 % (med tusenvis av titler går den sakte forbi 0 %). */
const pctText = (p: number) => `${(p * 100).toLocaleString('nb-NO', { maximumFractionDigits: p < 0.1 ? 1 : 0 })} %`;

function Coverage({ label, n, total }: { label: string; n: number; total: number }) {
  const p = pct(n, total);
  return (
    <span className="scover__item">
      {label}
      <span className="a-progress">
        <span style={{ width: `${p}%`, background: p >= 80 ? 'var(--a-green)' : p >= 30 ? 'var(--a-gold)' : 'var(--a-amber)' }} />
      </span>
      <span className="num">
        {n}/{total}
      </span>
    </span>
  );
}

const seasonsText = (n: number) => `${n.toLocaleString('nb-NO')} ${n === 1 ? 'sesong' : 'sesonger'}`;
const episodesText = (n: number) => `${n.toLocaleString('nb-NO')} ${n === 1 ? 'episode' : 'episoder'}`;
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const OFF_TEXT = 'Intro- og rulletekstmarkører står på «Aldri» – slå dem på under «Når de lages» øverst.';

/**
 * Meldingen etter «Finn intro og rulletekst» for alt: hva som ble startet, og hvorfor resten ikke ble det. Før sa den
 * «Ingenting nytt å analysere» også når mange episoder manglet intro – sesonger som var analysert uten funn ble hoppet over.
 */
function markerRunText(r: Partial<MarkerRun>): { text: string; kind: 'success' | 'info' } {
  if (r.disabled) return { text: OFF_TEXT, kind: 'info' };
  const rest: string[] = [];
  if (r.inQueue) rest.push(`${seasonsText(r.inQueue)} står allerede i kø`);
  if (r.exhausted) rest.push(`${seasonsText(r.exhausted)} (${episodesText(r.exhaustedEpisodes ?? 0)}) mangler fortsatt intro eller rulletekst etter et nytt forsøk – trolig har de ingen. «Prøv alle på nytt» analyserer dem likevel`);
  if (r.failedRecently) rest.push(`${seasonsText(r.failedRecently)} feilet nylig og prøves igjen om noen timer`);
  const tail = rest.length ? ` ${rest.map(cap).join('. ')}.` : '';
  if (r.queued) {
    const parts = [
      r.fresh ? `${seasonsText(r.fresh)} er nye eller ikke analysert` : '',
      r.retry ? `${seasonsText(r.retry)} med ${episodesText(r.retryEpisodes ?? 0)} uten intro eller rulletekst prøves på nytt` : '',
    ].filter(Boolean);
    return { text: `Starter analyse av ${seasonsText(r.queued)} (${episodesText(r.episodes ?? 0)})${parts.length ? `: ${parts.join(', ')}` : ''}.${tail}`, kind: 'success' };
  }
  if (rest.length) return { text: `Ingenting å starte nå.${tail}`, kind: 'info' };
  return { text: 'Alle sesonger er analysert, og ingen episoder mangler intro eller rulletekst.', kind: 'info' };
}

// «Aborted»: Jellyfin startet på nytt midt i jobben (serveren fortsetter den av seg selv). «Cancelled»: stoppet for hånd
// eller fordi vedlikeholdsvinduet tok slutt – den fortsetter neste natt.
const STATUS: Record<string, string> = {
  Completed: 'fullført',
  Failed: 'feilet',
  Cancelled: 'stoppet – fortsetter i neste vedlikeholdsvindu',
  Aborted: 'stoppet fordi serveren startet på nytt – fortsetter av seg selv',
};

export function AnalysisPage() {
  const notify = useToast();
  const a = usePoll(() => admin.analysis(), 5000);
  const [filter, setFilter] = useState<Filter>('alle');
  const [busy, setBusy] = useState<string | null>(null);
  /** Siste svar på «Finn intro og rulletekst» for alt (vises under knappen, med «Prøv alle på nytt» når noe ble holdt igjen). */
  const [lastRun, setLastRun] = useState<Partial<MarkerRun> | null>(null);
  const f = useSettingsForm();
  const s = f.form;
  const sys = useAdminSystem();
  const jf = (s?.engineMode ?? sys?.engine.mode) === 'jellyfin';
  const [params, setParams] = useSearchParams();
  const [coverageOpen, setCoverageOpen] = useState(() => params.get('vis') === 'markorer');
  const closeCoverage = () => {
    setCoverageOpen(false);
    if (params.get('vis')) setParams({}, { replace: true });
  };

  const start = async (what: 'markers' | 'trickplay', itemId?: string, title?: string, force = false) => {
    const key = `${what}:${itemId ?? ''}`;
    setBusy(key);
    try {
      const r = await admin.runAnalysis(what, itemId, { force });
      if (what === 'markers' && itemId) {
        // Én serie: analyseres alltid på nytt fra filene (lagrede lydavtrykk slettes)
        const n = r.queued ?? 0;
        if (r.disabled) notify(OFF_TEXT, 'info');
        else if (n) notify(`${title ? `${title}: ` : ''}analyserer ${seasonsText(n)} (${episodesText(r.episodes ?? 0)}) på nytt`, 'success');
        else notify(`${title ? `${title}: ` : ''}fant ingen episoder å analysere`, 'info');
      } else if (what === 'markers') {
        const m = markerRunText(r);
        setLastRun(r);
        notify(m.text, m.kind);
      } else {
        notify(title ? `Lager forhåndsbilder for ${title}` : 'Jellyfin lager forhåndsbilder for alt som mangler', 'success');
      }
      void a.reload();
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const data = a.data && a.data.supported ? (a.data as AnalysisOverview) : null;
  const shows = useMemo(() => {
    const list = data?.shows ?? [];
    switch (filter) {
      case 'intro':
        return list.filter((s) => s.intro < s.episodes);
      case 'trickplay':
        return list.filter((s) => s.trickplay < s.episodes);
      case 'feil':
        return list.filter((s) => !!s.error);
      default:
        return list;
    }
  }, [data, filter]);

  const trickTask = data?.tasks.find((t) => t.kind === 'trickplay') ?? null;
  const otherTasks = data?.tasks.filter((t) => t.kind !== 'trickplay') ?? [];
  const running = data?.queue.find((q) => q.status === 'running') ?? null;
  const waiting = data?.queue.filter((q) => q.status === 'queued').length ?? 0;
  const totals = useMemo(() => {
    const list = data?.shows ?? [];
    return list.reduce((t, s) => ({ episodes: t.episodes + s.episodes, intro: t.intro + s.intro, credits: t.credits + s.credits, trickplay: t.trickplay + s.trickplay }), { episodes: 0, intro: 0, credits: 0, trickplay: 0 });
  }, [data]);

  const taskLine = (t: AnalysisOverview['tasks'][number]) =>
    t.state === 'running'
      ? `Kjører nå${t.progress != null ? ` – ${pctText(t.progress)}` : ''}`
      : t.lastEnd
        ? `Sist kjørt ${formatDateTime(t.lastEnd)}${t.lastStatus ? ` (${STATUS[t.lastStatus] ?? t.lastStatus})` : ''}`
        : 'Har ikke kjørt ennå';

  return (
    <Page
      title="Intro og forhåndsbilder"
      description="Når intro, rulletekst og forhåndsbilder i tidslinjen lages, hvilke serier og filmer som har dem – og start jobbene selv."
      actions={
        <Button icon="refresh" onClick={() => void a.reload()}>
          Oppdater
        </Button>
      }
    >
      <FormBody f={f} note={jf ? 'Lagres i Skjold og overføres til Jellyfin.' : undefined}>
        {s && (
          <Section title="Når de lages" id="markorer" description="Gjelder alle bibliotekene. «I vedlikeholdsvinduet» følger tidene under Planlagte oppgaver.">
            <Row label="Forhåndsvisninger i tidslinjen" help="Små bilder når du drar i tidslinjen.">
              <Select label="Forhåndsvisninger i tidslinjen" value={s.trickplayMode} onChange={(v) => f.set('trickplayMode', v)} options={MARKER_OPTIONS} />
            </Row>
            <Row label="Intromarkører" help="Finner introen så «Hopp over intro» kan vises.">
              <Select label="Intromarkører" value={s.introMarkersMode} onChange={(v) => f.set('introMarkersMode', v)} options={MARKER_OPTIONS} />
            </Row>
            <Row label="Rulletekstmarkører" help="Finner rulleteksten for «Neste episode».">
              <Select label="Rulletekstmarkører" value={s.creditsMarkersMode} onChange={(v) => f.set('creditsMarkersMode', v)} options={MARKER_OPTIONS} />
            </Row>
            {!jf && (
              <Row label="Hopp-over-markører" help="Lydavtrykk sammenlignet mellom episoder, pluss kapittelnavn.">
                <Button onClick={() => setCoverageOpen(true)}>Vis dekning</Button>
              </Row>
            )}
          </Section>
        )}
      </FormBody>
      {a.error && !a.data ? (
        <ErrorBox error={a.error} onRetry={a.reload} />
      ) : !a.data ? (
        <Loading />
      ) : !a.data.supported ? (
        <Section title="Oversikt">
          <Empty title="Oversikten krever Jellyfin som motor">{a.data.reason}</Empty>
        </Section>
      ) : data ? (
        <>
          <Section title="Start nå">
            <Row
              label="Finn intro og rulletekst"
              help={
                <>
                  Sammenligner lyden i episodene i hver sesong, én sesong om gangen. Tar sesonger som er nye, endret eller ikke analysert, og prøver én gang til der episoder mangler intro eller rulletekst.
                  <br />
                  {lastRun && <span className="a-muted">{markerRunText(lastRun).text}<br /></span>}
                  {running ? (
                    <strong>
                      {running.title} – {Math.round(running.progress * 100)} %{waiting ? ` (${waiting} til i kø)` : ''}
                    </strong>
                  ) : waiting ? (
                    <strong>{waiting} i kø</strong>
                  ) : (
                    'Ingenting i kø akkurat nå.'
                  )}
                </>
              }
            >
              {!!(lastRun?.exhausted || lastRun?.failedRecently) && (
                <Button icon="refresh" disabled={busy === 'markers:'} onClick={() => void start('markers', undefined, undefined, true)}>
                  Prøv alle på nytt
                </Button>
              )}
              <Button icon="play" disabled={busy === 'markers:'} onClick={() => void start('markers')}>
                Start
              </Button>
            </Row>
            <Row
              label="Lag forhåndsbilder (trickplay)"
              help={
                <>
                  Jellyfin lager små bilder for tidslinjen for alt som mangler, fra nøkkelbildene i filen og med lav prioritet. Prosenten gjelder alle filmer og episoder, så den går sakte. {totals.episodes + data.movies.total > 0 && <>Har forhåndsbilder nå: {(totals.trickplay + data.movies.trickplay).toLocaleString('nb-NO')} av {(totals.episodes + data.movies.total).toLocaleString('nb-NO')}.</>}
                  <br />
                  {trickTask ? (
                    <>
                      <strong>{taskLine(trickTask)}</strong>
                      {trickTask.lastError && <span className="a-error"> · {trickTask.lastError}</span>}
                    </>
                  ) : (
                    'Fant ikke oppgaven i Jellyfin.'
                  )}
                </>
              }
            >
              <Button icon="play" disabled={busy === 'trickplay:' || trickTask?.state === 'running'} onClick={() => void start('trickplay')}>
                {trickTask?.state === 'running' ? 'Kjører' : 'Start'}
              </Button>
            </Row>
            {otherTasks.map((t) => (
              <Row key={t.id} label={t.name} help={<strong>{taskLine(t)}</strong>} />
            ))}
            {(data.modes.intro === 'never' || data.modes.credits === 'never' || data.modes.trickplay === 'never') && (
              <Row
                label="Slått av"
                help={
                  <>
                    {[data.modes.intro === 'never' && 'intromarkører', data.modes.credits === 'never' && 'rulletekstmarkører', data.modes.trickplay === 'never' && 'forhåndsbilder'].filter(Boolean).join(', ')} er satt til «Aldri» under «Når de lages» øverst.
                  </>
                }
              />
            )}
          </Section>

          <Section title="Oversikt">
            {data.coverage?.loading && (
              <p className="a-muted" style={{ margin: '0 0 10px' }}>
                Teller episoder og filmer i Jellyfin … Det kan ta et minutt på store biblioteker. Siden oppdateres av seg selv.
              </p>
            )}
            {data.coverage?.error && (
              <p className="a-error" style={{ margin: '0 0 10px' }}>
                Fikk ikke telt episodene: {data.coverage.error}
              </p>
            )}
            <div className="a-filters">
              <APill>
                Episoder med intro: <span className="num">{totals.intro}/{totals.episodes}</span>
              </APill>
              <APill>
                Med rulletekst: <span className="num">{totals.credits}/{totals.episodes}</span>
              </APill>
              <APill>
                Med forhåndsbilder: <span className="num">{totals.trickplay}/{totals.episodes}</span>
              </APill>
              <APill>
                Filmer med forhåndsbilder: <span className="num">{data.movies.trickplay}/{data.movies.total}</span>
              </APill>
              <APill>
                Filmer med rulletekst: <span className="num">{data.movies.credits}/{data.movies.total}</span>
              </APill>
            </div>
          </Section>

          {data.failures.length > 0 && (
            <Section title="Siste feil">
              {data.failures.map((f) => (
                <Row key={`${f.label}-${f.at}`} label={f.label} help={<span className="a-error">{f.message}</span>}>
                  <span className="num a-muted">{formatDateTime(f.at)}</span>
                </Row>
              ))}
            </Section>
          )}

          <Section
            title="Serier"
            aside={
              <Seg
                label="Vis"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'alle', label: 'Alle' },
                  { value: 'intro', label: 'Mangler intro' },
                  { value: 'trickplay', label: 'Mangler forhåndsbilder' },
                  { value: 'feil', label: 'Feil' },
                ]}
              />
            }
          >
            {shows.length === 0 ? (
              <Empty title={data.coverage?.loading ? 'Teller serier …' : data.shows.length ? 'Ingen serier her' : 'Ingen serier ennå'} />
            ) : (
              shows.map((s) => (
                <Row
                  key={s.id}
                  label={
                    <Link to={`/item/${s.id}`} className="a-link" style={{ color: 'var(--a-text)' }}>
                      {s.title}
                    </Link>
                  }
                  help={
                    <>
                      <span className="scover">
                        <Coverage label="Intro" n={s.intro} total={s.episodes} />
                        <Coverage label="Rulletekst" n={s.credits} total={s.episodes} />
                        <Coverage label="Forhåndsbilder" n={s.trickplay} total={s.episodes} />
                        {s.manual > 0 && <span className="num">{s.manual} manuelle</span>}
                        {s.analysed < s.episodes && <span className="num a-muted">{s.episodes - s.analysed} ikke analysert</span>}
                      </span>
                      {s.error && <div className="a-error">{s.error}</div>}
                    </>
                  }
                >
                  <Button size="sm" disabled={busy === `markers:${s.id}`} onClick={() => void start('markers', s.id, s.title)}>
                    Finn intro
                  </Button>
                  <Button size="sm" disabled={busy === `trickplay:${s.id}`} onClick={() => void start('trickplay', s.id, s.title)}>
                    Lag forhåndsbilder
                  </Button>
                </Row>
              ))
            )}
          </Section>
        </>
      ) : null}
      {coverageOpen && <MarkersDrawer onClose={closeCoverage} />}
    </Page>
  );
}

function MarkersDrawer({ onClose }: { onClose: () => void }) {
  const m = usePoll(() => admin.markers(), 0);
  const notify = useToast();
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
  return (
    <Drawer title="Hopp-over-markører" onClose={onClose} wide>
      {m.error && !m.data ? (
        <ErrorBox error={m.error} onRetry={m.reload} />
      ) : !m.data ? (
        <Loading />
      ) : !m.data.supported ? (
        <div className="agroup">
          <Empty title="Markørene kommer fra Jellyfin">
            <div className="a-muted">{m.data.reason}</div>
            <div className="a-muted" style={{ marginTop: 6 }}>
              Manuelle markører i Skjold: <span className="num">{m.data.overrides ?? 0}</span>
            </div>
          </Empty>
        </div>
      ) : (
        <>
          {m.data.movies && (
            <div className="a-filters">
              <APill>
                Filmer med rulletekst: <span className="num">{m.data.movies.credits}/{m.data.movies.total}</span>
              </APill>
            </div>
          )}
          <div className="agroup">
            {m.data.shows.length === 0 ? (
              <Empty title="Ingen serier ennå" />
            ) : (
              m.data.shows.map((s) => (
                <Row
                  key={s.id}
                  label={
                    <Link to={`/item/${s.id}`} className="a-link" style={{ color: 'var(--a-text)' }}>
                      {s.title}
                    </Link>
                  }
                  help={
                    <span className="scover">
                      <MarkerCoverage label="Intro" n={s.intro} total={s.episodes} pct={pct(s.intro, s.episodes)} />
                      <MarkerCoverage label="Rulletekst" n={s.credits} total={s.episodes} pct={pct(s.credits, s.episodes)} />
                      {s.manual > 0 && <span className="num">{s.manual} manuelle</span>}
                    </span>
                  }
                >
                  <Button size="sm" onClick={() => api.detectSegments(s.id).then(() => notify(`Analyserer ${s.title}`, 'success'), (e) => notify(errorMessage(e), 'error'))}>
                    Analyser
                  </Button>
                </Row>
              ))
            )}
          </div>
        </>
      )}
    </Drawer>
  );
}

function MarkerCoverage({ label, n, total, pct }: { label: string; n: number; total: number; pct: number }) {
  return (
    <span className="scover__item">
      {label}
      <span className="a-progress">
        <span style={{ width: `${pct}%`, background: pct >= 80 ? 'var(--a-green)' : pct >= 30 ? 'var(--a-gold)' : 'var(--a-amber)' }} />
      </span>
      <span className="num">
        {n}/{total}
      </span>
    </span>
  );
}
