// Server › Direkte-TV (docs/DIREKTE-TV.md): ferdige, lovlige gratiskanaler (NRK, SVT, DR, internasjonale
// nyhetskanaler, Pluto TV med reklame), egne M3U/XMLTV-kilder, kanalnummer og rekkefølge, på/av, status,
// «Oppdater tablå nå» og «Utganger: Skjold-noder og VPN» (f.eks. SVT via hytta i Sverige, DR via Proton VPN i Danmark –
// WireGuard-filen fra Proton limes inn her, og serveren kjører tunnelen selv).
import { useEffect, useMemo, useState } from 'react';
import { REC_CODECS, REC_COMPRESS, REC_QUALITIES, bytesText, compressBytesPerHour, livetvApi, type DvrSettings, type RecCompress, type RecCompressCodec, type RecQuality, type LiveAdminChannel, type LiveAdminOverview, type LiveChannelTest, type LivePresetList, type LiveRelay, type LiveRelayKind, type LiveRelayTest, type LiveWgTunnel } from '../../api/livetv';
import { useToast } from '../../components/Toast';
import { ChannelChip } from '../../player/LivePlayer';
import { errorMessage } from '../../utils/hooks';
import { AIcon, APill, Button, ButtonLink, Choice, Dot, Drawer, Empty, ErrorBox, Loading, Note, Page, Row, Section, Seg, Select, Sheet, TextField, Toggle, fmtAgo, usePoll } from './ui';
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

      <Status data={data} busy={busy === 'refresh'} onRefresh={() => void refreshGuide()} logosBusy={busy === 'logos'} onLogos={() => void apply('logos', () => livetvApi.admin.refreshLogos(), 'Kanallogoene er hentet på nytt')} />

      <Channels data={data} busy={busy} apply={apply} onAdd={() => setPicker(true)} />

      <Relays data={data} apply={apply} />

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

      <Recordings />

      <Advanced data={data} apply={apply} />

      {picker && <PresetPicker onClose={() => setPicker(false)} onAdded={(o) => (setData(o), refreshShell(), setPicker(false))} />}
      {own && <OwnSourceSheet onClose={() => setOwn(false)} onAdded={(o) => (setData(o), refreshShell(), setOwn(false))} />}
    </Page>
  );
}

function Status({ data, busy, onRefresh, logosBusy, onLogos }: { data: LiveAdminOverview; busy: boolean; onRefresh: () => void; logosBusy: boolean; onLogos: () => void }) {
  const logos = data.status.logos;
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
      {logos && logos.channels > 0 && (
        <Row
          label="Kanallogoer"
          help={
            logos.missing.length
              ? `Uten logo (vises med navn): ${logos.missing.map((m) => m.name).slice(0, 6).join(', ')}${logos.missing.length > 6 ? ' …' : ''}. Logoene hentes fra kildens spilleliste, Pluto TV og iptv-orgs åpne database.`
              : 'Alle kanalene har logo. Logoene hentes fra kildens spilleliste, Pluto TV og iptv-orgs åpne database, og Jellyfin får de samme.'
          }
        >
          <span className="sstate">
            <Dot tone={logos.withLogo === logos.channels ? 'green' : 'amber'} /> {logos.withLogo} av {logos.channels}
          </span>
          <Button size="sm" icon="refresh" onClick={onLogos} disabled={logosBusy}>
            {logosBusy ? 'Henter …' : 'Hent på nytt'}
          </Button>
        </Row>
      )}
      {task && (
        <Row label="Jellyfin: «Refresh Guide»" help={task.lastError ? <span className="a-error">{task.lastError}</span> : task.lastRunAt ? `Sist kjørt ${fmtAgo(task.lastRunAt)} (${task.lastStatus ?? '–'})` : 'Ikke kjørt ennå'}>
          <span className="sstate">{task.state === 'running' ? <><Dot tone="amber" /> Kjører {task.progress != null ? `${Math.round(task.progress)} %` : ''}</> : <><Dot tone="green" /> Klar</>}</span>
        </Row>
      )}
    </Section>
  );
}

/** Kilden en kanal hører til i lista: kanalgruppen for de ferdige kanalene (f.eks. «Norge – NRK»), ellers kilden. */
const sourceOf = (c: LiveAdminChannel) => (c.presetId ? c.group ?? 'Skjold-kanaler' : c.sourceName ?? 'Egen kilde');
/** Små bokstaver uten aksenter, så «tv 2» finner «TV 2» og «sverige» finner «Sverige – SVT» */
const fold = (s: string) => s.toLocaleLowerCase('nb-NO').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Søket: alle ordene må finnes i navnet, nummeret, kilden, gruppen, landet, noden eller «pluto». */
function channelMatches(c: LiveAdminChannel, words: string[]): boolean {
  if (!words.length) return true;
  const hay = fold([c.name, c.number ?? '', sourceOf(c), c.group ?? '', c.sourceName ?? '', c.geoLabel ?? '', c.pluto ? 'pluto' : '', c.via?.name ?? ''].join(' '));
  return words.every((w) => hay.includes(w));
}
type ChannelFilter = 'all' | 'on' | 'off';
/** Kilder med flere kanaler enn dette er sammenfoldet til du åpner dem (Pluto-listene har 150–200) */
const FOLD_OVER = 20;
const FOLD_KEY = 'skjold.livetv.folded';
const readFolded = (): Record<string, boolean> => {
  try {
    return JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
};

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
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<ChannelFilter>('all');
  // Sammenfoldet per kilde (husket i nettleseren); ukjent = standard (store kilder er sammenfoldet)
  const [folded, setFolded] = useState<Record<string, boolean>>(readFolded);
  const list = data.channels;
  const words = useMemo(() => fold(q).split(/\s+/).filter(Boolean), [q]);
  const shown = useMemo(() => list.filter((c) => (filter === 'all' || c.enabled === (filter === 'on')) && channelMatches(c, words)), [list, filter, words]);
  const groups = useMemo(() => {
    const m = new Map<string, { all: number; on: number; rows: LiveAdminChannel[] }>();
    for (const c of list) {
      const k = sourceOf(c);
      const g = m.get(k) ?? { all: 0, on: 0, rows: [] };
      g.all++;
      if (c.enabled) g.on++;
      m.set(k, g);
    }
    for (const c of shown) m.get(sourceOf(c))!.rows.push(c);
    return [...m.entries()].filter(([, g]) => g.rows.length);
  }, [list, shown]);
  const searching = words.length > 0 || filter !== 'all';
  const isFolded = (k: string, all: number) => !searching && (folded[k] ?? (groups.length > 1 && all > FOLD_OVER));
  const toggleFold = (k: string, all: number) =>
    setFolded((f) => {
      const next = { ...f, [k]: !isFolded(k, all) };
      try {
        localStorage.setItem(FOLD_KEY, JSON.stringify(next));
      } catch {
        /* privat vindu: bare for denne økten */
      }
      return next;
    });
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
  const row = (c: LiveAdminChannel) => {
    const t = tests[c.id];
    return (
      <div className={`ltv-crow ${c.enabled ? '' : 'is-off'}`} key={c.id}>
        <NumberBox channel={c} onSave={(n) => apply(`num-${c.id}`, () => livetvApi.admin.patchChannel(c.id, { number: n }))} />
        <ChannelChip channel={{ name: c.name, color: c.color, logoUrl: c.logoUrl ?? null, logoBackground: c.logoBackground }} size={20} />
        <div className="ltv-crow__text">
          <span className="ltv-crow__name" title={c.name}>
            {c.name}
          </span>
          <span className="ltv-crow__pills">
            {c.geoLabel && <APill tone="amber">{c.geoLabel}</APill>}
            {c.kids && <APill tone="blue">barn</APill>}
            {c.pluto && <APill tone="gold">reklame</APill>}
            {c.via?.name && <APill tone="blue">via {c.via.name}</APill>}
            {!c.hasGuide && <APill>uten tablå</APill>}
            {c.streamError && (!t || t === 'running') && (
              <span title={c.streamError}>
                <APill tone="red">feil</APill>
              </span>
            )}
            {t && t !== 'running' && (
              <span title={t.ok ? undefined : t.error ?? undefined}>
                <APill tone={t.ok ? 'green' : 'red'}>{t.ok ? (t.diagnosis?.hasVideo ? 'bilde og lyd' : 'svarer') : t.diagnosis?.hasVideo === false ? 'mangler bilde' : 'feil'}</APill>
              </span>
            )}
            {t && t !== 'running' && t.diagnosis && (
              <button type="button" className="ltv-link" onClick={() => setDetails({ name: c.name, test: t })}>
                Detaljer
              </button>
            )}
          </span>
          {/* Feilen i klartekst under navnet (ellers bare i verktøytipset) */}
          {(t && t !== 'running' && !t.ok && t.error) || (c.streamError && (!t || t === 'running')) ? (
            <span className="ltv-crow__err">{t && t !== 'running' && !t.ok ? t.error : c.streamError}</span>
          ) : null}
        </div>
        <div className="ltv-crow__actions">
          <Button size="sm" variant="ghost" onClick={() => void test(c)} disabled={t === 'running'} title="Hent strømmen fra serveren og vis variantene, kodekene og om den har bilde">
            {t === 'running' ? 'Tester …' : 'Test'}
          </Button>
          {(data.relays?.length ?? 0) > 0 && <ChannelRoute channel={c} relays={data.relays!} apply={apply} />}
          {c.presetId && (
            <Button size="sm" variant="ghost" iconOnly icon="trash" aria-label={`Fjern ${c.name}`} title="Fjern" onClick={() => void apply(`del-${c.id}`, () => livetvApi.admin.deleteChannel(c.id))} />
          )}
          <Toggle checked={c.enabled} onChange={(v) => void apply(`en-${c.id}`, () => livetvApi.admin.patchChannel(c.id, { enabled: v }))} label={`${c.name} på`} />
        </div>
      </div>
    );
  };
  const on = list.filter((c) => c.enabled).length;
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
          <>
            <div className="ltv-ctools">
              <div className="ltv-search" role="search">
                <AIcon name="search" size={15} />
                <input
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  placeholder="Søk etter kanal, kilde eller land"
                  aria-label="Søk i kanalene"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => e.key === 'Escape' && setQ('')}
                />
                {q && (
                  <button type="button" className="ltv-search__clear" aria-label="Tøm søket" title="Tøm søket" onClick={() => setQ('')}>
                    <AIcon name="close" size={14} />
                  </button>
                )}
              </div>
              <Seg<ChannelFilter>
                label="Vis kanaler"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: 'Alle' },
                  { value: 'on', label: 'På' },
                  { value: 'off', label: 'Av' },
                ]}
              />
              <span className="ltv-count" aria-live="polite">
                {shown.length === list.length ? `${list.length} kanaler · ${on} på` : `${shown.length} av ${list.length} kanaler`}
              </span>
            </div>
            {groups.length === 0 && (
              <div className="ltv-none">
                Ingen kanaler passer til søket.{' '}
                <button type="button" className="ltv-link" onClick={() => (setQ(''), setFilter('all'))}>
                  Vis alle
                </button>
              </div>
            )}
            {groups.map(([k, g]) => {
              const closed = isFolded(k, g.all);
              return (
                <div className="ltv-cgroup" key={k}>
                  <button type="button" className={`ltv-cgroup__head ${closed ? '' : 'is-open'}`} aria-expanded={!closed} onClick={() => toggleFold(k, g.all)} disabled={searching}>
                    <AIcon name="chevronDown" size={15} className="ltv-cgroup__chev" />
                    <b>{k}</b>
                    <span className="ltv-cgroup__count">{searching ? `${g.rows.length} treff` : `${g.on} av ${g.all} på`}</span>
                  </button>
                  {!closed && g.rows.map(row)}
                </div>
              );
            })}
          </>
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
          {test.relay && (
            <Note>
              Hentet via {test.relay.kind === 'proxy' || test.relay.kind === 'wireguard' ? 'VPN-utgangen' : 'noden'} «{test.relay.name}»{test.relay.countryName ? ` (${test.relay.countryName})` : ''} – kringkasteren ser{' '}
              {test.relay.kind === 'proxy' || test.relay.kind === 'wireguard' ? 'VPN-adressen' : 'nodens IP-adresse'}.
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
                {d.playlist.discontinuities ? ` · ${d.playlist.discontinuities} ${d.playlist.discontinuities === 1 ? 'skjøt' : 'skjøter'}` : ''}
              </div>
            )}
            {d.discontinuity && (
              <table className="ltv-diag__table">
                <thead>
                  <tr>
                    <th>Reklameavbrudd ({d.discontinuity.count} {d.discontinuity.count === 1 ? 'skjøt' : 'skjøter'})</th>
                    <th>Lengde</th>
                    <th>Bilde</th>
                    <th>Lyd</th>
                  </tr>
                </thead>
                <tbody>
                  {d.discontinuity.parts.map((p) => (
                    <tr key={p.index}>
                      <td>
                        Del {p.index + 1} · {p.segments} segm.
                      </td>
                      <td className="num">{Math.round(p.seconds)} s</td>
                      <td className="mono">{p.format === 'ukjent' ? '–' : p.video ?? 'mangler'}</td>
                      <td className="mono">{p.format === 'ukjent' ? '–' : p.audio.join(', ') || 'mangler'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {d.discontinuity && (
              <div className="ltv-diag__meta">
                {d.discontinuity.differentCodecs ? (
                  <APill tone="amber">ulike kodeker i delene</APill>
                ) : (
                  <APill tone="green">samme kodeker i delene</APill>
                )}{' '}
                Reklamen ligger i strømmen og spilles som hos kanalen. Direkte avspilling tåler skjøtene; Jellyfin-tuneren har «Ignore DTS» på.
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
        Danmark (eller via en Skjold-node i landet eller en VPN-utgang, se «Utganger: Skjold-noder og VPN»). Pluto TV er gratis med reklame, og utvalget følger landet. Til
        privat bruk.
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
  const [all, setList] = useState<{ id: string; name: string; guide: boolean; added: boolean; pluto?: boolean }[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    livetvApi.admin.freeTv().then(setList, () => setList([]));
  }, [sourcesKey]);
  if (!all?.length) return null;
  const list = all.filter((c) => !c.pluto);
  const pluto = all.filter((c) => c.pluto);
  const button = (c: (typeof all)[number], label: string) => (
    <Button
      key={c.id}
      size="sm"
      icon={c.added ? 'check' : 'plus'}
      variant={c.added ? undefined : 'gold'}
      disabled={disabled || c.added || busy !== null}
      onClick={async () => {
        setBusy(c.id);
        await apply(`freetv-${c.id}`, () => livetvApi.admin.addFreeTv(c.id), `${label}: kanalene er lagt til under «Egne kilder» (slå på dem du vil ha)`);
        setBusy(null);
      }}
    >
      {busy === c.id ? 'Legger til …' : c.name}
      {c.guide ? '' : ' (uten guide)'}
    </Button>
  );
  return (
    <>
    {pluto.length > 0 && (
      <Section
        title="Alle Pluto TV-kanalene i et land"
        description="Plutos egne kanaler fra iptv-org-listen, gratis med reklame. Skjold spiller dem med sin egen Pluto-økt og henter programoversikten fra Pluto. Kanal-id-ene er ulike fra land til land: velg landet serveren står i, eller landet til noden kilden går via."
      >
        <div className="a-filters">{pluto.map((c) => button(c, `Pluto TV – ${c.name}`))}</div>
      </Section>
    )}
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
    </>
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

/**
 * Opptak (DVR): opptaksmappen (Jellyfin skanner den som biblioteket «Opptak»), diskplass, buffer før/etter,
 * reklamedeteksjon (Comskip, ffmpeg-reserven eller av) og komprimering (Av / Liten / Middels / Egendefinert, kodek).
 */
function Recordings() {
  const notify = useToast();
  const { data, error, reload, setData } = usePoll(() => livetvApi.recordings.settings(), 30_000);
  const [folder, setFolder] = useState<string | null>(null);
  const [customMb, setCustomMb] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (error && !data) return <Section title="Opptak"><ErrorBox error={error} onRetry={reload} /></Section>;
  if (!data) return null;
  const save = async (patch: Partial<Pick<DvrSettings, 'folder' | 'prePad' | 'postPad' | 'commercials' | 'quality' | 'maxConcurrent' | 'compress' | 'compressMbPerHour' | 'compressCodec'>>, ok = 'Lagret') => {
    setBusy(true);
    try {
      setData(await livetvApi.recordings.saveSettings(patch));
      notify(ok, 'success');
      if (patch.folder) setFolder(null);
      if (patch.compressMbPerHour) setCustomMb(null);
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const st = data.status;
  const pads = [0, 1, 2, 3, 5, 10, 15, 30];
  const comp = st.compression;
  const compressMode = data.compress ?? 'off';
  const per40 = (bph: number | null) => (bph ? bytesText((bph * 40) / 60) : '');
  const hwName: Record<string, string> = { vaapi: 'VAAPI', qsv: 'Quick Sync', nvenc: 'NVENC', videotoolbox: 'VideoToolbox' };
  return (
    <Section title="Opptak" description="Planlagte opptak av kanalene til en mappe på serveren. Privat opptak av gratis-TV til eget bruk – ingen DRM-omgåelse og ingen deling.">
      <Row
        label="Opptaksmappe"
        help={
          st.folderProblem
            ? `${st.folderProblem}${st.folderFallback ? ` Til det er rettet, lagres opptakene i ${st.folder}.` : ''}`
            : st.disk
              ? `${bytesText(st.disk.free)} ledig av ${bytesText(st.disk.total)} · opptakene bruker ${bytesText(st.disk.used)}. Jellyfin skanner mappen som biblioteket «Opptak». I Docker/Unraid må mappen være koblet til containeren.`
              : 'Mappen finnes ikke ennå. Skjold lager den når du lagrer. I Docker/Unraid må mappen være koblet til containeren (f.eks. /mnt/user/opptak → /media/opptak).'
        }
      >
        <TextField mono label="Opptaksmappe" placeholder="/media/opptak" value={folder ?? data.folder} onChange={setFolder} />
        <Button size="sm" disabled={busy || folder == null || folder.trim() === data.folder} onClick={() => void save({ folder: (folder ?? '').trim() }, 'Opptaksmappen er lagret')}>
          Lagre
        </Button>
      </Row>
      {(data.seriesFolders?.length ?? 0) > 0 && (
        <Row
          label="Rett i Serier"
          help="Opptakene legges i seriemappen (én mappe per program) og dukker opp i Serier-biblioteket sammen med resten. Mappen må være skrivbar i containeren (Unraid: «Access Mode: Read/Write» på stien)."
        >
          {data.seriesFolders!.map((f) => (
            <Button
              key={f.folder}
              size="sm"
              variant={data.folder === f.folder ? 'gold' : undefined}
              disabled={busy || data.folder === f.folder}
              onClick={() => void save({ folder: f.folder }, `Opptakene lagres nå i ${f.folder}`)}
            >
              {data.folder === f.folder ? `✓ ${f.library} · ${f.folder}` : `Bruk ${f.library} · ${f.folder}`}
            </Button>
          ))}
        </Row>
      )}
      <Row
        label="Standardkvalitet"
        help={`Varianten i kanalens strøm med høyest oppløsning som ikke overstiger valget, kopiert uten omkoding. Kan overstyres per opptak og per serie.${
          st.estimate?.hours != null ? ` Med dette valget er det plass til ca. ${Math.floor(st.estimate.uncompressedHours ?? st.estimate.hours)} timer${st.estimate.compress && st.estimate.compress !== 'off' ? ' uten komprimering' : ''}.` : ''
        }`}
      >
        <Select<string>
          label="Standardkvalitet"
          value={data.quality ?? 'best'}
          onChange={(v) => void save({ quality: v as RecQuality })}
          options={REC_QUALITIES.map((q) => ({ value: q.id, label: q.label }))}
        />
      </Row>
      <Row
        label="Komprimer opptak"
        help={`Etter opptaket (og reklamesøket) kodes filen om til en mindre fil, én om gangen og med lav prioritet. Originalen byttes ut først når den nye filen er sjekket. Liten ≈ 840 MB per time (≈ ${per40(840e6)} for 40 min), Middels ≈ 1,5 GB per time. Standard for nye opptak – kan overstyres per opptak og per serie.${
          st.estimate?.hours != null && compressMode !== 'off' ? ` Med komprimering er det plass til ca. ${Math.floor(st.estimate.hours)} timer${st.estimate.uncompressedHours != null ? ` (uten: ${Math.floor(st.estimate.uncompressedHours)})` : ''}.` : ''
        }`}
      >
        <Select<string>
          label="Komprimer opptak"
          value={compressMode}
          onChange={(v) => void save({ compress: v as RecCompress }, v === 'off' ? 'Opptakene komprimeres ikke' : 'Nye opptak komprimeres')}
          options={REC_COMPRESS.map((c) => {
            const bph = compressBytesPerHour(c.id, data.compressMbPerHour);
            return { value: c.id, label: c.id === 'off' ? 'Av (som sendt, ingen omkoding)' : `${c.label} – ${bytesText(bph ?? 0)} per time (≈ ${per40(bph)} for 40 min)` };
          })}
        />
      </Row>
      {compressMode === 'custom' && (
        <Row label="Størrelse per time" help={`Egendefinert: ${comp?.customMin ?? 200}–${comp?.customMax ?? 6000} MB per time. Under ca. 1 000 MB per time skaleres 1080p ned til 720p med H.264 (H.265 klarer seg med mindre).`}>
          <TextField label="MB per time" placeholder="900" value={customMb ?? String(data.compressMbPerHour ?? 900)} onChange={setCustomMb} />
          <Button size="sm" disabled={busy || customMb == null || Number(customMb) === data.compressMbPerHour} onClick={() => void save({ compressMbPerHour: Math.round(Number(customMb)) }, 'Størrelsen er lagret')}>
            Lagre
          </Button>
        </Row>
      )}
      {compressMode !== 'off' && (
        <Row
          label="Kodek"
          help={
            comp
              ? `Bruker nå ${comp.codecUsed === 'hevc' ? 'H.265 (HEVC)' : 'H.264'} med ${comp.hardware ? `${hwName[comp.hardware] ?? comp.hardware} (maskinvare, fra Transkoding)` : `programvare (${comp.encoder})`}. Feiler maskinvaren, brukes programvare.${
                  comp.running ? ` Komprimerer «${comp.running.title}» (${Math.round(comp.running.progress * 100)} %)${comp.queued ? `, ${comp.queued} i kø` : ''}.` : comp.queued ? ` ${comp.queued} i kø.` : ''
                }${comp.hardwareProblem ? ` Maskinvaren feilet nylig: ${comp.hardwareProblem}` : ''}`
              : 'Automatisk: H.265 når maskinvaren kan det, ellers H.264.'
          }
        >
          {comp && (
            <span className="sstate">
              <Dot tone={comp.hardwareProblem ? 'amber' : 'green'} /> {comp.encoder}
              {comp.running ? ` · ${Math.round(comp.running.progress * 100)} %` : ''}
            </span>
          )}
          <Select<string>
            label="Kodek"
            value={data.compressCodec ?? 'auto'}
            onChange={(v) => void save({ compressCodec: v as RecCompressCodec })}
            options={REC_CODECS.map((c) => ({ value: c.id, label: c.id === 'auto' ? 'Automatisk (H.265 når maskinvaren kan, ellers H.264)' : c.label }))}
          />
        </Row>
      )}
      <Row label="Opptak samtidig" help="Høyst så mange opptak om gangen (nettlinjen og disken). Opptaksmaskinen varsler om konflikter, og et opptak som ikke får plass, starter når et annet er ferdig.">
        <Select<number>
          label="Opptak samtidig"
          value={data.maxConcurrent ?? 2}
          onChange={(v) => void save({ maxConcurrent: v })}
          options={[0, 1, 2, 3, 4, 6, 8].map((n) => ({ value: n, label: n ? `Inntil ${n}` : 'Ingen grense' }))}
        />
      </Row>
      <Row label="Buffer før" help="Opptaket starter så mange minutter før programmet (sendinger starter ofte litt tidlig). Gjelder nye opptak; serier kan ha egen buffer.">
        <Select<number> label="Buffer før" value={data.prePad} onChange={(v) => void save({ prePad: v })} options={pads.map((n) => ({ value: n, label: `${n} min` }))} />
      </Row>
      <Row label="Buffer etter" help="Opptaket fortsetter så mange minutter etter programmet (sendinger blir ofte forsinket).">
        <Select<number> label="Buffer etter" value={data.postPad} onChange={(v) => void save({ postPad: v })} options={pads.map((n) => ({ value: n, label: `${n} min` }))} />
      </Row>
      <Row
        label="Reklamehopp"
        help={
          st.comskip
            ? 'Etter opptaket finner serveren reklamepausene med Comskip (åpen kildekode). Spillerne viser «Hopp over reklame», og pausene kan rettes i segmentredigereren.'
            : 'Comskip finnes ikke på serveren – reklamepausene finnes med svart bilde og stillhet (ffmpeg). Docker-bildet har Comskip.'
        }
      >
        <span className="sstate">
          <Dot tone={st.comskip ? 'green' : 'amber'} /> {st.comskip ? 'Comskip' : 'ffmpeg'}
        </span>
        <Select<string>
          label="Reklamehopp"
          value={data.commercials}
          onChange={(v) => void save({ commercials: v as DvrSettings['commercials'] })}
          options={[
            { value: 'auto', label: 'Comskip (ffmpeg som reserve)' },
            { value: 'ffmpeg', label: 'Bare ffmpeg (svart bilde + stillhet)' },
            { value: 'off', label: 'Av' },
          ]}
        />
      </Row>
      <Row label="Status" help={st.failedRecently ? `${st.failedRecently} opptak feilet siste uke – se Opptak og Logger › Varsler.` : 'Opptakene planlegges og tas opp av serveren, også når ingen ser på.'}>
        <span className="sstate">
          <Dot tone={st.recordingNow ? 'red' : st.failedRecently ? 'amber' : 'green'} /> {st.recordingNow ? `Tar opp ${st.recordingNow}` : 'Klar'} · {st.scheduled} planlagt
        </span>
        <ButtonLink to="/tv/opptak" size="sm">
          Opptak
        </ButtonLink>
      </Row>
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
            Valgfri. Uten nøkkel henter Skjold SVT-tablået fra en åpen XMLTV-kilde. Med SVTs egen tablå får du rikere
            beskrivelser. Gratis nøkkel fra SVT – se{' '}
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

// ---------------------------------------------------------------- utganger: Skjold-noder og VPN

/** En VPN-utgang av noe slag: innebygd WireGuard (Proton-filen) eller en VPN-proxy med egen adresse (Gluetun o.l.) */
const isVpn = (r: Pick<LiveRelay, 'kind'>) => r.kind === 'proxy' || r.kind === 'wireguard';
/** «Hytta (Sverige)», «Danmark (VPN)», «Proton · VPN (Danmark)»: typen og landet bare når navnet ikke sier det selv */
const relayLabel = (r: LiveRelay) =>
  `${r.name}${isVpn(r) && !/vpn|proton/i.test(r.name) ? ' · VPN' : ''}${r.countryName && !r.name.includes(r.countryName) ? ` (${r.countryName})` : ''}`;
const KIND_PILL: Record<LiveRelayKind, string> = { wireguard: 'Proton / WireGuard', proxy: 'VPN-proxy', node: 'Skjold-node' };

/** Hvor én kanal hentes fra: som gruppen/kilden, rett fra serveren, eller via en bestemt utgang (node eller VPN). */
function ChannelRoute({
  channel,
  relays,
  apply,
}: {
  channel: LiveAdminChannel;
  relays: LiveRelay[];
  apply: (what: string, fn: () => Promise<LiveAdminOverview>, ok?: string) => Promise<void>;
}) {
  const own = channel.via?.own ? (channel.via.relayId ?? 'direkte') : '';
  return (
    <Select<string>
      label={`Hvor ${channel.name} hentes fra`}
      value={own}
      onChange={(v) => void apply(`route-${channel.id}`, () => livetvApi.admin.route('channel', channel.id, v || null))}
      options={[
        { value: '', label: 'Som gruppen' },
        { value: 'direkte', label: 'Rett fra serveren' },
        ...relays.map((r) => ({ value: r.id, label: `Via ${relayLabel(r)}` })),
      ]}
    />
  );
}

/** Resultatet av «Test forbindelse» for en node */
function NodeTestResult({ r, t }: { r: LiveRelay; t: LiveRelayTest }) {
  return (
    <span>
      <Dot tone="green" /> {t.node ?? r.name} svarer ({t.ms} ms) · står i <b>{t.countryName ?? 'ukjent land'}</b>
      {t.homeName ? ` · denne serveren står i ${t.homeName}` : ''}
      {t.svt ? ` · SVT gjennom noden: ${t.svt === 'ok' ? 'svarer' : t.svt}` : ''}
      {t.hosts.length ? ` · tillatte verter: ${t.hosts.join(', ')}` : ''}
    </span>
  );
}

/** Resultatet av «Test forbindelse» for en VPN-utgang: tunnelen (wireguard), landet trafikken kommer ut i, og om DR svarer */
function VpnTestResult({ t }: { t: LiveRelayTest }) {
  return (
    <span>
      <Dot tone={t.warning ? 'amber' : 'green'} /> {t.kind === 'wireguard' ? 'Tunnelen kjører' : 'Proxyen svarer'} ({t.ms} ms) · trafikken kommer ut i{' '}
      <b>{t.countryName ?? 'ukjent land'}</b>
      {t.homeName ? ` · denne serveren står i ${t.homeName}` : ''}
      {t.dr ? ` · DR gjennom VPN-en: ${t.dr === 'ok' ? 'svarer' : t.dr}` : ''}
      {t.warning && (
        <>
          <br />
          <span className="a-error">{t.warning}</span>
        </>
      )}
    </span>
  );
}

/** Tunnelens tilstand som en pille: oppe, venter, starter, feil eller programmet mangler */
function TunnelPill({ t }: { t: LiveWgTunnel | null | undefined }) {
  if (!t) return null;
  if (t.state === 'kjører') return t.handshakeAt ? <APill tone="green">Tunnel oppe</APill> : <APill tone="amber">Venter på kontakt</APill>;
  if (t.state === 'starter') return <APill tone="amber">Starter</APill>;
  if (t.state === 'feil') return <APill tone="red">Feil</APill>;
  if (t.state === 'mangler') return <APill tone="red">wireproxy mangler</APill>;
  return <APill>Stoppet</APill>;
}

/** Serveren, adressen i tunnelen og at nøkkelen er satt (nøkkelen selv vises aldri) */
function WgSummary({ r }: { r: LiveRelay }) {
  const w = r.wireguard;
  if (!w) return null;
  const t = w.tunnel;
  return (
    <span>
      <span className="mono">
        {w.server ? `${w.server} · ` : ''}
        {w.endpoint} · {w.addresses.join(', ')} · nøkkel satt{w.presharedKeySet ? ' · delt nøkkel satt' : ''}
      </span>
      {t?.message && (
        <>
          <br />
          <span className={t.state === 'feil' || t.state === 'mangler' || /kom ikke opp/.test(t.message) ? 'a-error' : 'a-faint'}>
            {t.message}
          </span>
        </>
      )}
      {t?.handshakeAt && (
        <>
          <br />
          <span className="a-faint">Siste kontakt med VPN-serveren: {fmtAgo(t.handshakeAt)}</span>
        </>
      )}
    </span>
  );
}

/**
 * Tekstfelt for WireGuard-filen fra Proton, med «Last opp fil». Teksten blir bare i nettleseren til den lagres; serveren
 * sender aldri nøkkelen tilbake.
 */
function WgConfField({ value, onChange, invalid }: { value: string; onChange: (v: string) => void; invalid?: boolean }) {
  const [readErr, setReadErr] = useState<string | null>(null);
  const pick = async (f: File | undefined) => {
    setReadErr(null);
    if (!f) return;
    if (f.size > 16 * 1024) return setReadErr('Filen er for stor til å være en WireGuard-fil (maks 16 kB)');
    try {
      onChange(await f.text());
    } catch {
      setReadErr('Fikk ikke lest filen');
    }
  };
  return (
    <>
      <textarea
        className={`a-pre a-code a-code--small ltv-wgconf${invalid ? ' is-invalid' : ''}`}
        spellCheck={false}
        autoComplete="off"
        aria-label="WireGuard-filen fra Proton"
        placeholder={'[Interface]\nPrivateKey = …\nAddress = 10.2.0.2/32\nDNS = 10.2.0.1\n\n[Peer]\nPublicKey = …\nAllowedIPs = 0.0.0.0/0\nEndpoint = 192.0.2.10:51820'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="ltv-wgconf__bar">
        <label className="btn btn--sm ltv-wgconf__upload">
          <AIcon name="upload" size={14} /> Last opp fil
          <input type="file" accept=".conf,text/plain" onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
        <span className="a-faint">.conf-filen fra Proton. Nøkkelen lagres bare på serveren og vises aldri igjen.</span>
      </div>
      {readErr && <div className="a-error">{readErr}</div>}
    </>
  );
}

/** Kort veiledning: hent WireGuard-filen hos Proton */
function ProtonGuide() {
  return (
    <Note>
      <b>Proton VPN til Danmark, rett i Skjold:</b>
      <ol className="ltv-steps">
        <li>Logg inn på account.proton.me › Nedlastinger › WireGuard-konfigurasjon.</li>
        <li>Gi den et navn (f.eks. «skjold»), velg Router eller GNU/Linux, og velg en server i Danmark.</li>
        <li>Last ned .conf-filen, og lim den inn her eller trykk «Last opp fil».</li>
        <li>Trykk «Test forbindelse». Den første VPN-utgangen brukes for DR og de regionale danske kanalene.</li>
      </ol>
      Ingen .env-fil og ingen ekstra beholder: Skjold kjører WireGuard selv. Danmark krever trolig et betalt Proton-abonnement. DR tilbyr kanalene til seere i
      Danmark: bruk via VPN bryter DRs vilkår, og DR kan sperre kjente VPN-adresser. Se docs/DIREKTE-TV.md.
    </Note>
  );
}

/**
 * «Utganger: Skjold-noder og VPN»: innebygd Proton VPN / WireGuard (anbefalt), VPN-proxyer (Gluetun o.l.) og noder
 * (videresendingen i Skjold Backup, f.eks. på hytta i Sverige), «Test forbindelse» med landet, og hvilke kanalgrupper og
 * egne kilder som hentes gjennom hvilken utgang. Resten (og NRK) går rett fra serveren.
 */
function Relays({ data, apply }: { data: LiveAdminOverview; apply: (what: string, fn: () => Promise<LiveAdminOverview>, ok?: string) => Promise<void> }) {
  const notify = useToast();
  const relays = data.relays ?? [];
  const routes = data.routes ?? { groups: {}, sources: {}, channels: {} };
  const [adding, setAdding] = useState(false);
  const [replacing, setReplacing] = useState<LiveRelay | null>(null);
  const [logOpen, setLogOpen] = useState<Record<string, boolean>>({});
  const [tests, setTests] = useState<Record<string, LiveRelayTest | 'running'>>({});
  const test = async (r: LiveRelay) => {
    setTests((t) => ({ ...t, [r.id]: 'running' }));
    try {
      const res = await livetvApi.admin.testRelay(r.id);
      setTests((t) => ({ ...t, [r.id]: res }));
    } catch (e) {
      notify(errorMessage(e), 'error');
      setTests((t) => {
        const n = { ...t };
        delete n[r.id];
        return n;
      });
    }
  };
  const options = [{ value: '', label: 'Rett fra serveren' }, ...relays.map((r) => ({ value: r.id, label: `Via ${relayLabel(r)}` }))];
  const custom = data.sources.filter((s) => s.kind === 'm3u');
  return (
    <Section
      title="Utganger: Skjold-noder og VPN"
      description="Hent utvalgte kanaler fra et annet land: gjennom Proton VPN rett i Skjold (lim inn WireGuard-filen, f.eks. DR fra Danmark), en VPN-proxy du kjører selv (Gluetun o.l.), eller Skjold Backup på et annet sted over Tailscale (f.eks. SVT via hytta i Sverige). Da går oppslaget, listene, nøkkelen og segmentene gjennom utgangen. Alt annet, også NRK, går rett fra serveren. DRM-beskyttede strømmer spilles ikke."
      aside={
        <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
          Legg til utgang
        </Button>
      }
    >
      {relays.length === 0 ? (
        <Empty title="Ingen utganger">
          <p className="a-faint" style={{ marginTop: 6 }}>
            Legg til Proton VPN (lim inn WireGuard-filen fra Proton – anbefalt), en VPN-proxy (Gluetun o.l.), eller en Skjold-node (slå på «Videresending for Skjold
            Media» i Skjold Backup på noden).
          </p>
        </Empty>
      ) : (
        relays.map((r) => {
          const t = tests[r.id];
          const vpn = isVpn(r);
          const kind: LiveRelayKind = r.kind ?? 'node';
          const wgT = r.wireguard?.tunnel;
          // Testresultatet har ferskere tunnelstatus enn oversikten
          const tunnel = t && t !== 'running' && t.tunnel ? t.tunnel : wgT;
          return (
            <Row
              key={r.id}
              label={
                <>
                  {r.name} <APill tone={vpn ? 'gold' : undefined}>{KIND_PILL[kind]}</APill> {kind === 'wireguard' && <TunnelPill t={tunnel} />}{' '}
                  {r.countryName ? <APill tone="green">{r.countryName}</APill> : <APill>land ikke sjekket</APill>}
                </>
              }
              help={
                <>
                  {t === 'running' ? (
                    'Tester forbindelsen …'
                  ) : t ? (
                    t.ok ? (
                      vpn ? <VpnTestResult t={t} /> : <NodeTestResult r={r} t={t} />
                    ) : (
                      <span className="a-error">{t.error}</span>
                    )
                  ) : kind === 'wireguard' ? (
                    <WgSummary r={r} />
                  ) : (
                    <span className="mono">
                      {r.url}
                      {vpn && r.username ? ` · bruker ${r.username}` : ''}
                    </span>
                  )}
                  {kind === 'wireguard' && logOpen[r.id] && (
                    <pre className="a-pre ltv-wglog" aria-label={`Logg for ${r.name}`}>
                      {tunnel?.log.length ? tunnel.log.join('\n') : 'Ingen logglinjer ennå.'}
                    </pre>
                  )}
                </>
              }
            >
              <Button size="sm" icon="globe" disabled={t === 'running'} onClick={() => void test(r)}>
                Test forbindelse
              </Button>
              {kind === 'wireguard' && (
                <>
                  <Button size="sm" icon="refresh" onClick={() => setReplacing(r)}>
                    Bytt fil
                  </Button>
                  <Button size="sm" variant="ghost" icon="log" onClick={() => setLogOpen((o) => ({ ...o, [r.id]: !o[r.id] }))}>
                    {logOpen[r.id] ? 'Skjul logg' : 'Logg'}
                  </Button>
                </>
              )}
              <Button
                size="sm"
                variant="danger"
                icon="trash"
                onClick={() => {
                  const what = vpn ? `VPN-utgangen «${r.name}»` : `noden «${r.name}»`;
                  if (window.confirm(`Fjerne ${what}? Kanalene som går via den, hentes rett fra serveren igjen.`))
                    void apply(`relay-del-${r.id}`, () => livetvApi.admin.deleteRelay(r.id), vpn ? 'VPN-utgangen er fjernet' : 'Noden er fjernet');
                }}
              >
                Fjern
              </Button>
            </Row>
          );
        })
      )}
      {relays.length > 0 && (
        <>
          {(data.groups ?? []).map((g) => (
            <Row
              key={g.id}
              label={g.label}
              help={
                g.id === 'no'
                  ? 'NRK sperrer utenlandske adresser og VPN: la NRK gå rett fra serveren.'
                  : g.id === 'se'
                    ? 'SVT er sperret utenfor Sverige.'
                    : g.id === 'dk'
                      ? 'DR er sperret utenfor Danmark (noe er åpent i EU/EØS). Velg VPN-utgangen eller en node i Danmark.'
                      : g.id === 'pluto'
                        ? 'Plutos utvalg følger landet kanalen hentes fra.'
                        : undefined
              }
            >
              <Select<string>
                label={`Hvor ${g.label} hentes fra`}
                value={routes.groups[g.id] ?? ''}
                onChange={(v) => void apply(`route-g-${g.id}`, () => livetvApi.admin.route('group', g.id, v || null), 'Lagret')}
                options={options}
              />
            </Row>
          ))}
          {custom.map((s) => (
            <Row key={s.id} label={s.name} help="Egen kilde">
              <Select<string>
                label={`Hvor ${s.name} hentes fra`}
                value={routes.sources[s.id] ?? ''}
                onChange={(v) => void apply(`route-s-${s.id}`, () => livetvApi.admin.route('source', s.id, v || null), 'Lagret')}
                options={options}
              />
            </Row>
          ))}
        </>
      )}
      {adding && (
        <RelaySheet
          onClose={() => setAdding(false)}
          onAdded={(o, kind) => (
            void apply('relay-add', async () => o, kind === 'node' ? 'Noden er lagt til – trykk «Test forbindelse»' : 'VPN-utgangen er lagt til – trykk «Test forbindelse»'), setAdding(false)
          )}
        />
      )}
      {replacing && (
        <WgReplaceSheet
          relay={replacing}
          onClose={() => setReplacing(null)}
          onSaved={(o) => {
            setTests((t) => {
              const n = { ...t };
              delete n[replacing.id];
              return n;
            });
            void apply(`relay-wg-${replacing.id}`, async () => o, 'Filen er byttet – tunnelen starter på nytt. Trykk «Test forbindelse»');
            setReplacing(null);
          }}
        />
      )}
    </Section>
  );
}

/** «Bytt fil»: hele WireGuard-oppsettet erstattes (f.eks. en annen dansk server), og tunnelen startes på nytt. */
function WgReplaceSheet({ relay, onClose, onSaved }: { relay: LiveRelay; onClose: () => void; onSaved: (o: LiveAdminOverview) => void }) {
  const [conf, setConf] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      onSaved(await livetvApi.admin.patchRelay(relay.id, { conf }));
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Sheet
      title={`Bytt WireGuard-fil for «${relay.name}»`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Avbryt
          </Button>
          <Button variant="gold" disabled={!conf.trim() || saving} onClick={() => void save()}>
            {saving ? 'Lagrer …' : 'Bytt fil'}
          </Button>
        </>
      }
    >
      <Note>
        Den nye filen erstatter hele oppsettet: nøkkelen, adressen og serveren. Last ned en ny fil hos Proton (account.proton.me › Nedlastinger › WireGuard-konfigurasjon),
        f.eks. med en annen server i Danmark hvis DR sperrer den du har.
      </Note>
      <Row label="WireGuard-filen" stack>
        <WgConfField value={conf} onChange={setConf} invalid={!!err} />
      </Row>
      {err && <Note tone="red">{err}</Note>}
    </Sheet>
  );
}

function RelaySheet({ onClose, onAdded }: { onClose: () => void; onAdded: (o: LiveAdminOverview, kind: LiveRelayKind) => void }) {
  const [kind, setKind] = useState<LiveRelayKind>('wireguard');
  const [name, setName] = useState('Danmark (Proton)');
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [conf, setConf] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const SUGGESTED: Record<LiveRelayKind, string> = { wireguard: 'Danmark (Proton)', proxy: 'Danmark (VPN)', node: 'Hytta' };
  const pickKind = (k: LiveRelayKind) => {
    setKind(k);
    setErr(null);
    // Forslag til navn og adresse som passer typen (eieren kan endre dem)
    if (!name.trim() || Object.values(SUGGESTED).includes(name)) setName(SUGGESTED[k]);
    if (k === 'proxy' && !url.trim()) setUrl('http://skjold-vpn:8888');
    if (k !== 'proxy' && url === 'http://skjold-vpn:8888') setUrl('');
  };
  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      const body =
        kind === 'wireguard'
          ? { kind, name: name.trim(), conf }
          : kind === 'proxy'
            ? { kind, name: name.trim(), url: url.trim(), username: username.trim() || undefined, password: password || undefined }
            : { kind, name: name.trim(), url: url.trim(), token: token.trim() };
      onAdded(await livetvApi.admin.addRelay(body), kind);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  const ready = !!name.trim() && (kind === 'wireguard' ? !!conf.trim() : !!url.trim() && (kind === 'proxy' || !!token.trim()));
  return (
    <Sheet
      title={kind === 'node' ? 'Legg til node' : 'Legg til VPN-utgang'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Avbryt
          </Button>
          <Button variant="gold" disabled={!ready || saving} onClick={() => void save()}>
            {saving ? 'Lagrer …' : 'Legg til'}
          </Button>
        </>
      }
    >
      <Row label="Type" stack>
        <Choice<LiveRelayKind>
          label="Type utgang"
          value={kind}
          onChange={pickKind}
          options={[
            {
              value: 'wireguard',
              label: (
                <>
                  Proton VPN / WireGuard (innebygd) <APill tone="gold">Anbefalt</APill>
                </>
              ),
              hint: 'Lim inn WireGuard-filen fra Proton. Skjold kjører tunnelen selv: ingen .env-fil og ingen ekstra beholder.',
            },
            { value: 'proxy', label: 'VPN via egen proxy (Gluetun o.l.)', hint: 'En HTTP-proxy du kjører selv, f.eks. Gluetun med profilen «vpn».' },
            { value: 'node', label: 'Skjold-node', hint: 'Skjold Backup på et annet sted over Tailscale, f.eks. hytta i Sverige.' },
          ]}
        />
      </Row>
      {kind === 'wireguard' ? (
        <ProtonGuide />
      ) : kind === 'proxy' ? (
        <Note>
          <b>Proton VPN med Gluetun (alternativ):</b>
          <ol className="ltv-steps">
            <li>Hent en WireGuard-nøkkel hos Proton: account.proton.me › Nedlastinger › WireGuard. Velg en server i Danmark.</li>
            <li>
              Sett nøkkelen i Gluetun: <span className="mono">WIREGUARD_PRIVATE_KEY</span> i <span className="mono">.env</span> (Docker Compose) eller i Unraid-malen «Skjold VPN».
            </li>
            <li>
              Start profilen <span className="mono">vpn</span>: <span className="mono">docker compose --profile vpn up -d</span>.
            </li>
            <li>Legg til utgangen her med adressen til proxyen, og trykk «Test forbindelse». Den første VPN-utgangen brukes for DR og de regionale danske kanalene.</li>
          </ol>
          Enklere: velg «Proton VPN / WireGuard (innebygd)» og lim inn filen. DR tilbyr kanalene til seere i Danmark. Bruk via VPN bryter DRs vilkår, og DR kan sperre kjente
          VPN-adresser. Se docs/DIREKTE-TV.md.
        </Note>
      ) : (
        <Note>
          På noden: Skjold Backup › Innstillinger › «Videresending for Skjold Media» › slå på, og kopier adressen og tokenet. Den første noden brukes for SVT-kanalene.
        </Note>
      )}
      <Row label="Navn" stack>
        <TextField wide label="Navn" placeholder={SUGGESTED[kind]} value={name} onChange={setName} autoFocus />
      </Row>
      {kind === 'wireguard' ? (
        <Row label="WireGuard-filen fra Proton" help="Hele .conf-filen: [Interface] med PrivateKey, Address og DNS, og [Peer] med PublicKey og Endpoint." stack>
          <WgConfField value={conf} onChange={setConf} invalid={!!err} />
        </Row>
      ) : kind === 'proxy' ? (
        <>
          <Row label="Adressen til proxyen" help="Gluetuns HTTP-proxy (HTTPPROXY=on), port 8888. Bare http:// eller https://, uten brukernavn og passord i adressen." stack>
            <TextField wide mono label="Adresse" inputMode="url" placeholder="http://skjold-vpn:8888" value={url} onChange={setUrl} invalid={!!err && /dresse/.test(err)} />
          </Row>
          <Row label="Brukernavn (valgfritt)" help="Bare hvis du har satt HTTPPROXY_USER i Gluetun." stack>
            <TextField wide mono label="Brukernavn" value={username} onChange={setUsername} invalid={!!err && /rukernavn/.test(err)} />
          </Row>
          <Row label="Passord (valgfritt)" help="HTTPPROXY_PASSWORD i Gluetun. Lagres på serveren og vises aldri igjen." stack>
            <TextField wide mono secret label="Passord" value={password} onChange={setPassword} invalid={!!err && /assord/.test(err)} />
          </Row>
        </>
      ) : (
        <>
          <Row label="Adresse over Tailscale" help="Skjold Backup på noden, port 8091 (maskin-til-maskin-porten)." stack>
            <TextField wide mono label="Adresse" inputMode="url" placeholder="http://hytta.tailnet-navn.ts.net:8091" value={url} onChange={setUrl} invalid={!!err && /dresse/.test(err)} />
          </Row>
          <Row label="Token" help="Det delte tokenet fra Skjold Backup på noden." stack>
            <TextField wide mono secret label="Token" value={token} onChange={setToken} invalid={!!err && /oken/.test(err)} />
          </Row>
        </>
      )}
      {err && <Note tone="red">{err}</Note>}
    </Sheet>
  );
}
