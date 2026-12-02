// Server › Direkte-TV (docs/DIREKTE-TV.md): ferdige, lovlige gratiskanaler (NRK, SVT, DR, internasjonale
// nyhetskanaler), egne M3U/XMLTV-kilder, kanalnummer og rekkefølge, på/av, status og «Oppdater tablå nå».
import { useEffect, useMemo, useState } from 'react';
import { livetvApi, type LiveAdminChannel, type LiveAdminOverview, type LiveChannelTest, type LivePresetList } from '../../api/livetv';
import { useToast } from '../../components/Toast';
import { ChannelChip } from '../../player/LivePlayer';
import { errorMessage } from '../../utils/hooks';
import { APill, Button, ButtonLink, Dot, Drawer, Empty, ErrorBox, Loading, Note, Page, Row, Section, Sheet, TextField, Toggle, fmtAgo, usePoll } from './ui';
import '../../styles/livetv.css';

const refreshShell = () => window.dispatchEvent(new Event('skjold:system-refresh'));

export function LiveTvSettingsPage() {
  const notify = useToast();
  const { data, error, reload, setData } = usePoll(() => livetvApi.admin.overview(), 15_000);
  const [picker, setPicker] = useState(false);
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const apply = async (what: string, fn: () => Promise<LiveAdminOverview>, ok?: string) => {
    setBusy(what);
    try {
      setData(await fn());
      refreshShell();
      if (ok) notify(ok, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const refreshGuide = async () => {
    setBusy('refresh');
    try {
      const r = await livetvApi.admin.refresh();
      setData(r.overview);
      notify(r.errors.length ? `Oppdatert med feil: ${r.errors[0]}` : 'Jellyfin henter kanaler og programoversikt på nytt', r.errors.length ? 'error' : 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  if (error && !data) return <Page title="Direkte-TV"><ErrorBox error={error} onRetry={reload} /></Page>;
  if (!data) return <Page title="Direkte-TV"><Loading /></Page>;
  const jellyfin = data.engine.mode === 'jellyfin';
  const custom = data.sources.filter((s) => s.kind === 'm3u');

  return (
    <Page
      title="Direkte-TV"
      description="TV-kanaler med programoversikt. Bare lovlige, gratis strømmer som kanalene selv tilbyr – Jellyfin åpner strømmene og leser tablåen."
      advanced
      actions={
        <Button variant="gold" icon="plus" onClick={() => setPicker(true)} disabled={!jellyfin}>
          Legg til kanaler
        </Button>
      }
    >
      {!jellyfin && (
        <Note tone="amber" action={<ButtonLink to="/settings/server/metadata" size="sm">Medie-motor</ButtonLink>}>
          Direkte-TV krever Jellyfin som medie-motor.
        </Note>
      )}

      <Status data={data} busy={busy === 'refresh'} onRefresh={() => void refreshGuide()} />

      <Channels data={data} busy={busy} apply={apply} onAdd={() => setPicker(true)} />

      <Section
        title="Egne kilder"
        description="En M3U-spilleliste og eventuelt en XMLTV-programoversikt du har lov til å bruke (f.eks. fra din egen TV-boks eller IPTV-leverandør)."
        aside={
          <Button size="sm" icon="plus" onClick={() => setOwn(true)} disabled={!jellyfin}>
            Egen kilde
          </Button>
        }
      >
        {custom.length === 0 ? (
          <Empty title="Ingen egne kilder" />
        ) : (
          custom.map((s) => (
            <Row
              key={s.id}
              label={
                <>
                  {s.name} <APill>{s.enabledCount} av {s.channelCount} kanaler på</APill>
                </>
              }
              help={
                s.lastError ? (
                  <span className="a-error">{s.lastError}</span>
                ) : (
                  <span className="mono">{s.m3uUrl}{s.xmltvUrl ? ` · XMLTV: ${s.xmltvUrl}` : ''}</span>
                )
              }
            >
              <Toggle checked={s.enabled} onChange={(v) => void apply(`src-${s.id}`, () => livetvApi.admin.patchSource(s.id, { enabled: v }))} label={`${s.name} på`} />
              <Button size="sm" icon="refresh" disabled={busy === `reload-${s.id}`} onClick={() => void apply(`reload-${s.id}`, () => livetvApi.admin.reloadSource(s.id), 'Spillelisten er lest inn på nytt')}>
                Les inn
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon="trash"
                onClick={() => {
                  if (window.confirm(`Fjerne «${s.name}» og kanalene fra den?`)) void apply(`del-${s.id}`, () => livetvApi.admin.deleteSource(s.id), 'Kilden er fjernet');
                }}
              >
                Fjern
              </Button>
            </Row>
          ))
        )}
      </Section>

      <FreeTv disabled={!jellyfin} sourcesKey={custom.map((c) => c.id).join(',')} apply={apply} />

      <NotAvailable />

      <Advanced data={data} apply={apply} />

      {picker && <PresetPicker onClose={() => setPicker(false)} onAdded={(o) => (setData(o), refreshShell(), setPicker(false))} />}
      {own && <OwnSourceSheet onClose={() => setOwn(false)} onAdded={(o) => (setData(o), refreshShell(), setOwn(false))} />}
    </Page>
  );
}

function Status({ data, busy, onRefresh }: { data: LiveAdminOverview; busy: boolean; onRefresh: () => void }) {
  const g = data.status.guide;
  const task = data.status.guideTask;
  return (
    <Section title="Status">
      <Row
        label="Kanaler"
        help={
          data.status.jellyfinChannels == null
            ? 'Jellyfin er ikke klar.'
            : data.status.jellyfinChannels < data.status.channels
              ? `${data.status.jellyfinChannels} av ${data.status.channels} er hentet inn i Jellyfin – trykk «Oppdater tablå nå» om det ikke retter seg.`
              : 'Alle påslåtte kanaler er i Jellyfin.'
        }
      >
        <span className="sstate">
          <Dot tone={data.status.channels && data.status.jellyfinChannels === data.status.channels ? 'green' : data.status.channels ? 'amber' : undefined} /> {data.status.channels} på
        </span>
      </Row>
      <Row
        label="Programoversikt"
        help={
          g.errors.length ? (
            <span className="a-error">{g.errors.join(' · ')}</span>
          ) : g.updatedAt ? (
            `${g.programmes.toLocaleString('nb-NO')} programmer · ${g.withGuide} kanaler med tablå fra kringkasteren · oppdatert ${fmtAgo(g.updatedAt)}`
          ) : (
            'Ikke hentet ennå.'
          )
        }
      >
        <Button icon="refresh" onClick={onRefresh} disabled={busy || !data.engine.ready}>
          {busy ? 'Oppdaterer …' : 'Oppdater tablå nå'}
        </Button>
      </Row>
      {task && (
        <Row label="Jellyfin: «Refresh Guide»" help={task.lastError ? <span className="a-error">{task.lastError}</span> : task.lastRunAt ? `Sist kjørt ${fmtAgo(task.lastRunAt)} (${task.lastStatus ?? '–'})` : 'Ikke kjørt ennå'}>
          <span className="sstate">{task.state === 'running' ? <><Dot tone="amber" /> Kjører {task.progress != null ? `${Math.round(task.progress)} %` : ''}</> : <><Dot tone="green" /> Klar</>}</span>
        </Row>
      )}
    </Section>
  );
}

function Channels({
  data,
  busy,
  apply,
  onAdd,
}: {
  data: LiveAdminOverview;
  busy: string | null;
  apply: (what: string, fn: () => Promise<LiveAdminOverview>, ok?: string) => Promise<void>;
  onAdd: () => void;
}) {
  const notify = useToast();
  const [tests, setTests] = useState<Record<string, LiveChannelTest | 'running'>>({});
  const [details, setDetails] = useState<{ name: string; test: LiveChannelTest } | null>(null);
  const list = data.channels;
  const renumber = () => {
    const ids = [...list].sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9)).map((c) => c.id);
    void apply('order', () => livetvApi.admin.order(ids), 'Kanalene er nummerert 1, 2, 3 …');
  };
  const test = async (c: LiveAdminChannel) => {
    setTests((t) => ({ ...t, [c.id]: 'running' }));
    try {
      const r = await livetvApi.admin.test(c.id);
      setTests((t) => ({ ...t, [c.id]: r }));
    } catch (e) {
      notify(errorMessage(e), 'error');
      setTests((t) => ({ ...t, [c.id]: { ok: false, ms: 0, error: errorMessage(e) } }));
    }
  };
  return (
    <Section
      title="Kanaler"
      description="Nummeret bestemmer rekkefølgen i TV-guiden og kanal opp/ned i spilleren."
      aside={
        list.length > 1 ? (
          <Button size="sm" onClick={renumber} disabled={busy === 'order'}>
            Nummerer på nytt
          </Button>
        ) : undefined
      }
      plain
    >
      <div className="agroup">
        {list.length === 0 ? (
          <Empty title="Ingen kanaler">
            <Button size="sm" variant="gold" icon="plus" style={{ marginTop: 10 }} onClick={onAdd}>
              Legg til kanaler
            </Button>
          </Empty>
        ) : (
          list.map((c) => {
            const t = tests[c.id];
            return (
              <div className="ltv-chrow" key={c.id}>
                <NumberBox channel={c} onSave={(n) => apply(`num-${c.id}`, () => livetvApi.admin.patchChannel(c.id, { number: n }))} />
                <ChannelChip channel={{ name: c.name, color: c.color, logoUrl: null }} size={30} />
                <div className="ltv-chrow__text">
                  <div className="ltv-chrow__name">{c.name}</div>
                  <div className="ltv-chrow__meta">
                    {c.group && <span>{c.group}</span>}
                    {c.geoLabel && <APill tone="amber">{c.geoLabel}</APill>}
                    {c.kids && <APill tone="blue">barn</APill>}
                    <APill tone={c.hasGuide ? 'green' : undefined}>{c.hasGuide ? 'tablå' : 'uten tablå'}</APill>
                    {c.streamError && (!t || t === 'running') && (
                      <APill tone="red">
                        {c.streamError}
                      </APill>
                    )}
                    {t && t !== 'running' && (
                      <APill tone={t.ok ? 'green' : 'red'}>{t.ok ? (t.diagnosis?.hasVideo ? 'bilde og lyd' : 'strømmen svarer') : t.diagnosis?.hasVideo === false ? 'mangler bilde' : t.error ?? 'feil'}</APill>
                    )}
                    {t && t !== 'running' && t.diagnosis && (
                      <button type="button" className="ltv-link" onClick={() => setDetails({ name: c.name, test: t })}>
                        Detaljer
                      </button>
                    )}
                  </div>
                </div>
                <div className="ltv-chrow__actions">
                  <Button size="sm" onClick={() => void test(c)} disabled={t === 'running'} title="Hent strømmen fra serveren og vis variantene, kodekene og om den har bilde">
                    {t === 'running' ? 'Tester …' : 'Test'}
                  </Button>
                  {c.presetId && (
                    <Button size="sm" variant="ghost" iconOnly icon="trash" aria-label={`Fjern ${c.name}`} title="Fjern" onClick={() => void apply(`del-${c.id}`, () => livetvApi.admin.deleteChannel(c.id))} />
                  )}
                  <Toggle checked={c.enabled} onChange={(v) => void apply(`en-${c.id}`, () => livetvApi.admin.patchChannel(c.id, { enabled: v }))} label={`${c.name} på`} />
                </div>
              </div>
            );
          })
        )}
      </div>
      {details && (
        <TestDetails
          name={details.name}
          test={details.test}
          onClose={() => setDetails(null)}
          refreshing={busy === 'refresh'}
          onRefresh={() => void apply('refresh', async () => (await livetvApi.admin.refresh()).overview, 'Jellyfin leser kanalene på nytt – test igjen om et minutt')}
        />
      )}
    </Section>
  );
}

const mbit = (bw: number) => (bw ? `${(bw / 1_000_000).toFixed(1).replace('.', ',')} Mbit/s` : '–');

/** «Test kanalen»: variantene, kodekene, sporene og konklusjonen (svart bilde: finnes det et bildespor?). */
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'aldri');
const INPUT_KIND: Record<string, string> = {
  skjold: 'Skjold-adressen (riktig)',
  'annen-skjold': 'en gammel Skjold-adresse',
  kilden: 'rett fra kringkasteren (gammel adresse)',
  ukjent: 'ukjent',
};
const FFMPEG_KIND: Record<string, string> = { hardware: 'maskinvarekodingen', source: 'kilden', stopped: 'stoppet uten feil', other: 'annen feil' };

function TestDetails({
  name,
  test,
  onClose,
  onRefresh,
  refreshing,
}: {
  name: string;
  test: LiveChannelTest;
  onClose: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const d = test.diagnosis;
  const jf = test.jellyfin && 'verdict' in test.jellyfin ? test.jellyfin : null;
  const jfError = test.jellyfin ? test.jellyfin.error : null;
  return (
    <Drawer title={`Test av ${name}`} onClose={onClose} wide>
      {d ? (
        <>
          <Note tone={d.ok ? 'green' : 'red'}>{d.verdict}</Note>
          {test.transcoding && (test.transcoding.hwFallback || test.transcoding.hwAccel !== 'none') && (
            <Note>
              Omkoding: {test.transcoding.hwFallback ? 'programvare (maskinvarekoding feilet – se Transkoding)' : `maskinvare (${test.transcoding.hwAccel})`}
            </Note>
          )}
          <div className="ltv-diag">
            <div className="ltv-diag__meta">
              {d.source} · <span className="mono">{d.address}</span> · {test.ms} ms
            </div>
            <ol className="ltv-diag__steps">
              {d.steps.map((s, i) => (
                <li key={i} className={s.ok ? 'is-ok' : 'is-bad'}>
                  <Dot tone={s.ok ? 'green' : 'red'} />
                  <b>{s.label}</b> <span>{s.detail}</span>
                </li>
              ))}
            </ol>
            {d.variants.length > 0 && (
              <table className="ltv-diag__table">
                <thead>
                  <tr>
                    <th>Variant</th>
                    <th>Bitrate</th>
                    <th>Kodeker</th>
                    <th>Lyd</th>
                  </tr>
                </thead>
                <tbody>
                  {d.variants.map((v, i) => (
                    <tr key={i} className={v.chosen ? 'is-chosen' : undefined}>
                      <td>
                        {v.audioOnly ? 'bare lyd' : v.resolution ?? 'ukjent'}
                        {v.chosen && <APill tone="green">valgt</APill>}
                      </td>
                      <td className="num">{mbit(v.bandwidth)}</td>
                      <td className="mono">{v.codecs}</td>
                      <td>{v.separateAudio ? 'eget spor' : 'i varianten'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {d.key && (
              <table className="ltv-diag__table">
                <thead>
                  <tr>
                    <th>Nøkkel ({d.key.method})</th>
                    <th>Svar</th>
                    <th>Byte</th>
                  </tr>
                </thead>
                <tbody>
                  {d.key.attempts.map((a, i) => (
                    <tr key={i} className={a.ok ? 'is-chosen' : undefined}>
                      <td>
                        {a.label}
                        {a.ok && d.key!.works === a.label && <APill tone="green">virker</APill>}
                      </td>
                      <td className="num">{a.status ?? a.error ?? 'feil'}</td>
                      <td className="num">{a.status != null && a.status < 400 ? a.bytes : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {d.key && (
              <div className="ltv-diag__meta">
                Nøkkelen: <span className="mono">{d.key.address}</span> · IV fra {d.key.iv}
              </div>
            )}
            {d.playlist && (
              <div className="ltv-diag__meta">
                Medielisten: {d.playlist.segments} segmenter · {d.playlist.type ? `type ${d.playlist.type}` : 'vanlig direkte-liste'} · sekvens fra {d.playlist.mediaSequence}
              </div>
            )}
            {d.audioTracks.length > 0 && (
              <div className="ltv-diag__meta">
                Lydspor: {d.audioTracks.map((a) => `${a.name}${a.language ? ` (${a.language})` : ''}${a.chosen ? ' – valgt' : ''}`).join(', ')}
              </div>
            )}
          </div>
          {test.direct && (
            <Note tone={test.direct.ok ? 'green' : undefined}>
              {test.direct.ok
                ? `Direkte avspilling via Skjold: ja (${test.direct.codecs.join(', ')}). Spillerne bruker den først og faller tilbake til Jellyfin hvis den feiler.`
                : `Direkte avspilling via Skjold: nei – ${test.direct.reason}. Kanalen spilles gjennom Jellyfin.`}
            </Note>
          )}
          {(jf || jfError) && (
            <div className="ltv-diag">
              <div className="ltv-diag__meta">
                <b>Jellyfin-veien</b>
              </div>
              {jf && (
                <Note
                  tone={jf.needsRefresh || (jf.ffmpeg && jf.ffmpeg.kind !== 'stopped') ? 'red' : 'green'}
                  action={
                    jf.needsRefresh ? (
                      <Button size="sm" onClick={onRefresh} disabled={refreshing}>
                        {refreshing ? 'Oppdaterer …' : 'Oppdater kanaler i Jellyfin'}
                      </Button>
                    ) : undefined
                  }
                >
                  {jf.verdict}
                </Note>
              )}
              {jfError && <Note tone="red">{jfError}</Note>}
              {jf && (
                <ol className="ltv-diag__steps">
                  {jf.tuner && (
                    <li className={jf.tuner.ok ? 'is-ok' : 'is-bad'}>
                      <Dot tone={jf.tuner.ok ? 'green' : 'red'} />
                      <b>Tuneren</b> <span>{jf.tuner.detail}</span>
                    </li>
                  )}
                  <li className={jf.hits.feed ? 'is-ok' : 'is-bad'}>
                    <Dot tone={jf.hits.feed ? 'green' : 'red'} />
                    <b>Hentet fra Skjold</b>{' '}
                    <span>
                      hovedlisten {when(jf.hits.feed)} · medielisten {when(jf.hits.media)} · nøkkelen {when(jf.hits.key)}
                    </span>
                  </li>
                  {jf.ffmpeg ? (
                    <li className={jf.ffmpeg.inputKind === 'skjold' && jf.ffmpeg.kind === 'stopped' ? 'is-ok' : 'is-bad'}>
                      <Dot tone={jf.ffmpeg.inputKind === 'skjold' && jf.ffmpeg.kind === 'stopped' ? 'green' : 'red'} />
                      <b>ffmpeg</b>{' '}
                      <span>
                        {when(jf.ffmpeg.at)} · leser fra {INPUT_KIND[jf.ffmpeg.inputKind] ?? jf.ffmpeg.inputKind} · {FFMPEG_KIND[jf.ffmpeg.kind] ?? jf.ffmpeg.kind}
                      </span>
                    </li>
                  ) : (
                    <li className="is-bad">
                      <Dot tone="red" />
                      <b>ffmpeg</b> <span>ingen logg for kanalen i Jellyfin</span>
                    </li>
                  )}
                </ol>
              )}
              {jf?.ffmpeg && (
                <>
                  {jf.ffmpeg.input && (
                    <div className="ltv-diag__meta">
                      Inndata: <span className="mono">{jf.ffmpeg.input}</span>
                    </div>
                  )}
                  {jf.ffmpeg.errorLines.length > 0 && (
                    <pre className="ltv-diag__log mono">{jf.ffmpeg.errorLines.join('\n')}</pre>
                  )}
                  {jf.ffmpeg.command && (
                    <details className="ltv-diag__meta">
                      <summary>Kommandoen ({jf.ffmpeg.name})</summary>
                      <pre className="ltv-diag__log mono">{jf.ffmpeg.command}</pre>
                    </details>
                  )}
                </>
              )}
            </div>
          )}
        </>
      ) : (
        <Note tone="red">{test.error ?? 'Ingen detaljer'}</Note>
      )}
    </Drawer>
  );
}

function NumberBox({ channel, onSave }: { channel: LiveAdminChannel; onSave: (n: number) => Promise<void> }) {
  const [v, setV] = useState(String(channel.number ?? ''));
  useEffect(() => setV(String(channel.number ?? '')), [channel.number]);
  const commit = () => {
    const n = Number.parseInt(v, 10);
    if (!Number.isFinite(n) || n === channel.number) return setV(String(channel.number ?? ''));
    void onSave(n).then(() => undefined);
  };
  return (
    <label className="ltv-chrow__num">
      <span className="sr-only">Kanalnummer for {channel.name}</span>
      <input inputMode="numeric" value={v} maxLength={4} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} />
    </label>
  );
}

function PresetPicker({ onClose, onAdded }: { onClose: () => void; onAdded: (o: LiveAdminOverview) => void }) {
  const notify = useToast();
  const [list, setList] = useState<LivePresetList | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    livetvApi.admin.presets().then(setList, setError);
  }, []);
  const toggle = (id: string) => setChosen((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const add = async () => {
    setSaving(true);
    try {
      onAdded(await livetvApi.admin.addPresets([...chosen]));
      notify(`${chosen.size} ${chosen.size === 1 ? 'kanal' : 'kanaler'} lagt til – Jellyfin henter dem nå`, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer
      title="Legg til kanaler"
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Avbryt
          </Button>
          <Button variant="gold" disabled={!chosen.size || saving} onClick={() => void add()}>
            {saving ? 'Legger til …' : chosen.size ? `Legg til ${chosen.size}` : 'Velg kanaler'}
          </Button>
        </>
      }
    >
      <Note>
        Bare strømmer som kanalene selv tilbyr gratis. Offentlige kringkastere er sperret til sitt eget land – NRK virker i Norge, SVT i Sverige og DR i
        Danmark. Til privat bruk.
      </Note>
      {error ? <ErrorBox error={error} /> : !list ? <Loading /> : null}
      {list?.groups.map((g) => (
        <section key={g.id} className="ssec">
          <div className="ssec__head">
            <div>
              <h2>{g.label}</h2>
              <p>{g.note}</p>
            </div>
          </div>
          <div className="agroup">
            <div className="ltv-presets">
              {g.channels.map((p) => {
                const on = chosen.has(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`ltv-preset ${on ? 'is-on' : ''} ${p.added ? 'is-added' : ''}`}
                    onClick={() => !p.added && toggle(p.id)}
                    disabled={p.added}
                    aria-pressed={on}
                    title={p.termsNote}
                  >
                    <ChannelChip channel={{ name: p.name, color: p.color, logoUrl: null }} size={30} />
                    <span className="ltv-preset__text">
                      <span className="ltv-preset__name">{p.name}</span>
                      <span className="ltv-preset__meta">
                        {[p.added ? 'lagt til' : `nr. ${p.number}`, p.geoLabel, p.kids && 'barn', p.guideNote ?? 'tablå'].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="ltv-preset__check" aria-hidden>
                      {on ? '✓' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="arow">
              <div className="arow__text">
                <div className="arow__help">
                  Kilder:{' '}
                  {g.channels.map((p, i) => (
                    <span key={p.id}>
                      {i > 0 && ' · '}
                      <a href={p.sourceUrl} target="_blank" rel="noreferrer">
                        {p.name}
                      </a>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      ))}
    </Drawer>
  );
}

function OwnSourceSheet({ onClose, onAdded }: { onClose: () => void; onAdded: (o: LiveAdminOverview) => void }) {
  const notify = useToast();
  const [name, setName] = useState('');
  const [m3u, setM3u] = useState('');
  const [xmltv, setXmltv] = useState('');
  const [ua, setUa] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      onAdded(await livetvApi.admin.addSource({ name: name.trim(), m3uUrl: m3u.trim(), xmltvUrl: xmltv.trim() || undefined, userAgent: ua.trim() || undefined }));
      notify('Kilden er lagt til', 'success');
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Sheet
      title="Egen kilde"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Avbryt
          </Button>
          <Button variant="gold" disabled={!name.trim() || !m3u.trim() || saving} onClick={() => void save()}>
            {saving ? 'Leser spillelisten …' : 'Legg til'}
          </Button>
        </>
      }
    >
      <Note tone="amber">Bruk bare kilder du har lov til å bruke. Innsamlede lister med betal-TV-kanaler er ikke lovlige.</Note>
      <Row label="Navn" stack>
        <TextField wide label="Navn" placeholder="TV-boksen" value={name} onChange={setName} autoFocus />
      </Row>
      <Row label="M3U-adresse" help="Spillelisten med kanalene (#EXTM3U)." stack>
        <TextField wide mono label="M3U-adresse" inputMode="url" placeholder="http://192.168.1.20:8080/kanaler.m3u" value={m3u} onChange={setM3u} invalid={!!err && /M3U/.test(err)} />
      </Row>
      <Row label="XMLTV-adresse (valgfri)" help="Programoversikten. Kanal-id-ene må stemme med tvg-id i spillelisten." stack>
        <TextField wide mono label="XMLTV-adresse" inputMode="url" placeholder="http://tv.eksempel.no/guide.xml" value={xmltv} onChange={setXmltv} invalid={!!err && /XMLTV/.test(err)} />
      </Row>
      <Row label="Brukeragent (valgfri)" help="Noen kilder krever en bestemt User-Agent." stack>
        <TextField wide mono label="Brukeragent" placeholder="Mozilla/5.0 …" value={ua} onChange={setUa} />
      </Row>
      {err && <Note tone="red">{err}</Note>}
    </Sheet>
  );
}

/** Gratis kanaler fra Free-TV-listen (github.com/Free-TV/IPTV): ett land om gangen, med TV-guide der den finnes. */
function FreeTv({
  disabled,
  sourcesKey,
  apply,
}: {
  disabled: boolean;
  sourcesKey: string;
  apply: (what: string, fn: () => Promise<LiveAdminOverview>, ok?: string) => Promise<void>;
}) {
  const [list, setList] = useState<{ id: string; name: string; guide: boolean; added: boolean }[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    livetvApi.admin.freeTv().then(setList, () => setList([]));
  }, [sourcesKey]);
  if (!list?.length) return null;
  return (
    <Section
      title="Gratis kanaler fra hele verden"
      description="Ferdige lister fra Free-TV-prosjektet på GitHub. Listene har bare kanaler som sendes gratis i hjemlandet – ingen betalingskanaler. Mange er sperret utenfor landet sitt, og noen kan slutte å virke uten varsel."
    >
      <div className="a-filters">
        {list.map((c) => (
          <Button
            key={c.id}
            size="sm"
            icon={c.added ? 'check' : 'plus'}
            variant={c.added ? undefined : 'gold'}
            disabled={disabled || c.added || busy !== null}
            onClick={async () => {
              setBusy(c.id);
              await apply(`freetv-${c.id}`, () => livetvApi.admin.addFreeTv(c.id), `${c.name}: kanalene er lagt til under «Egne kilder»`);
              setBusy(null);
            }}
          >
            {busy === c.id ? 'Legger til …' : c.name}
            {c.guide ? '' : ' (uten guide)'}
          </Button>
        ))}
      </div>
    </Section>
  );
}

function NotAvailable() {
  const [list, setList] = useState<LivePresetList['notAvailable'] | null>(null);
  useEffect(() => {
    livetvApi.admin.presets().then((r) => setList(r.notAvailable), () => setList([]));
  }, []);
  if (!list?.length) return null;
  return (
    <Section title="Ikke tilgjengelig gratis" description="Kanaler som ikke kan tilbys lovlig gratis her, og hva du kan bruke i stedet.">
      <ul className="ltv-na">
        {list.map((n) => (
          <li key={n.name}>
            <b>{n.name}</b> – {n.reason} <span className="a-faint">I stedet: {n.alternative}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Advanced({ data, apply }: { data: LiveAdminOverview; apply: (what: string, fn: () => Promise<LiveAdminOverview>, ok?: string) => Promise<void> }) {
  const [url, setUrl] = useState(data.settings.internalUrl);
  const [svt, setSvt] = useState('');
  const dirty = useMemo(() => url !== data.settings.internalUrl, [url, data.settings.internalUrl]);
  return (
    <Section title="Avansert">
      <Row
        advanced
        label="Adressen Jellyfin bruker for å nå Skjold"
        help={`Tom = ${data.settings.internalUrlDefault} (riktig for den innebygde Jellyfin). Med ekstern Jellyfin: Skjold-adressen sett fra Jellyfin, f.eks. http://192.168.1.20:7979.`}
      >
        <TextField mono label="Intern adresse" placeholder={data.settings.internalUrlDefault} value={url} onChange={setUrl} />
        <Button size="sm" disabled={!dirty} onClick={() => void apply('url', () => livetvApi.admin.settings({ internalUrl: url.trim() }), 'Lagret')}>
          Lagre
        </Button>
      </Row>
      <Row
        advanced
        label="SVT-nøkkel (Tablåtjänsten)"
        help={
          <>
            Gir programoversikt for SVT-kanalene. Gratis nøkkel fra SVT – se{' '}
            <a href="https://api.svt.se/tablatjansten/docs" target="_blank" rel="noreferrer">
              api.svt.se/tablatjansten/docs
            </a>
            .
          </>
        }
      >
        <TextField secret saved={data.settings.svtApiKeySet} label="SVT-nøkkel" value={svt} onChange={setSvt} />
        <Button size="sm" disabled={!svt.trim()} onClick={() => void apply('svt', () => livetvApi.admin.settings({ svtApiKey: svt.trim() }), 'Nøkkelen er lagret').then(() => setSvt(''))}>
          Lagre
        </Button>
      </Row>
      <Row label="Lovlige kilder" help="Skjold leverer bare kanaler som rettighetshaverne selv tilbyr gratis. Se docs/DIREKTE-TV.md for kilder og vilkår." />
    </Section>
  );
}
