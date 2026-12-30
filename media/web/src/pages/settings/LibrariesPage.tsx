// Server › Biblioteker: mappene (legg til, rediger, skann, rekkefølge), helsen og skanningen. Forsiden, «Fortsett å se»,
// sett, samlinger og temamusikk ligger under Forside og visning (DisplayPage), markørene under Intro og forhåndsbilder.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { admin, type AdminLibrary, type AutoScanStatus, type HealthItem } from '../../api/admin';
import { api } from '../../api/endpoints';
import { useToast } from '../../components/Toast';
import { pokeActivity } from '../../utils/activity';
import { errorMessage } from '../../utils/hooks';
import { formatDateTime } from '../../utils/webPrefs';
import { FolderBrowser } from './FolderBrowser';
import {
  AIcon, APill, Button, Drawer, Empty, Field, fmtAgo, fmtBytes, FormBody, Loading, Note, NumberField, Page, Row, Section, Select, Sheet, TextField, Toggle,
  patchSettingsNow, useAdminSystem, usePoll, useSettingsForm, Seg,
} from './ui';

const JF = 'Med Jellyfin som motor';
/** «hvert minutt», «hvert 2. minutt», «hvert 30. sekund» */
const every = (sec: number) => (sec % 60 === 0 ? (sec === 60 ? 'hvert minutt' : `hvert ${sec / 60}. minutt`) : `hvert ${sec}. sekund`);
type DrawerId = 'umatchede' | 'matcher' | 'feilsoking';

/** «i dag kl. 18:40», «i morgen kl. 00:40», ellers dato og tid. */
function whenText(iso: string): string {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(new Date())) / 86_400_000);
  const time = d.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' });
  return diff === 0 ? `i dag kl. ${time}` : diff === 1 ? `i morgen kl. ${time}` : formatDateTime(d);
}

/** Admin › Biblioteker: hva den automatiske skanningen gjør (Jellyfin-motoren, server/src/engine/jellyfin/partialScan.ts). */
function AutoScanSection({ st }: { st: AutoScanStatus }) {
  const watching = !st.enabled
    ? 'Automatisk skanning er av – nye filer kommer bare inn når du skanner selv.'
    : st.watching > 0
      ? `Overvåker ${st.watching} ${st.watching === 1 ? 'mappe' : 'mapper'} – sjekker ${every(st.pollSec)}`
      : 'Jellyfin følger med på mappene selv (lokale disker).';
  return (
    <Section title="Automatisk skanning" description="Nye filmer og episoder kommer inn av seg selv, vanligvis innen et par minutter.">
      <Row label="Overvåking" help="Mapper på Unraid-shares, nettverksdisker og mapper montert inn i en container sjekkes av Skjold, fordi Jellyfin ikke får beskjed om endringer der.">
        <span className="num">{watching}</span>
      </Row>
      {st.enabled && (
        <Row label="Sist funnet">
          <span className="num">{st.lastFound ? `${st.lastFound.name} (${fmtAgo(st.lastFound.at)})` : 'Ingenting nytt siden serveren startet'}</span>
        </Row>
      )}
      {st.enabled && (
        <Row label="Neste fulle skanning" help="Alt skannes som sikring med jevne mellomrom, i tilfelle noe ble oversett.">
          <span className="num">
            {st.nextFullScanAt ? `${whenText(st.nextFullScanAt)} (hver ${st.fullScanHours}. time)` : 'Av – slå på «Skann jevnlig» under'}
          </span>
        </Row>
      )}
      {st.lastScan && (
        <Row label="Siste skanning">
          <span className="num">
            {st.lastScan.summary} ({fmtAgo(st.lastScan.at)})
          </span>
        </Row>
      )}
    </Section>
  );
}

export function LibrariesPage() {
  const l = usePoll(() => admin.libraries(), 15_000);
  const h = usePoll(() => admin.libraryHealth(), 0);
  const f = useSettingsForm();
  const sys = useAdminSystem();
  const s = f.form;
  const jf = (s?.engineMode ?? sys?.engine.mode) === 'jellyfin';
  const notify = useToast();
  const [params, setParams] = useSearchParams();
  const [edit, setEdit] = useState<AdminLibrary | 'new' | null>(null);
  const [drawer, setDrawer] = useState<DrawerId | null>(() => (params.get('vis') as DrawerId) ?? null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const libs = l.data?.libraries ?? [];
  // «Rediger …» fra «⋮» på et bibliotek i sidepanelet: ?rediger=<id>
  const editId = params.get('rediger');
  useEffect(() => {
    if (!editId || !l.data) return;
    const lib = l.data.libraries.find((x) => x.id === editId);
    if (lib) setEdit(lib);
    setParams({}, { replace: true });
  }, [editId, l.data, setParams]);

  const act = (p: Promise<unknown>, ok: string) => p.then(() => (notify(ok, 'success'), void l.reload()), (e) => notify(errorMessage(e), 'error'));
  // Skanning: melding med en gang, aktivitetsringen henter oppgavene nå, resultatet kommer som egen melding når den er ferdig
  const scan = (p: Promise<unknown>, text: string) =>
    p.then(() => (notify(`${text} …`, 'info'), pokeActivity(), void l.reload()), (e) => notify(errorMessage(e), 'error'));
  const reorder = (from: string, to: string) => {
    if (from === to) return;
    const ids = libs.map((x) => x.id);
    const a = ids.indexOf(from);
    const b = ids.indexOf(to);
    ids.splice(a, 1);
    ids.splice(b, 0, from);
    l.setData((d) => (d ? { ...d, libraries: ids.map((i) => libs.find((x) => x.id === i)!) } : d));
    patchSettingsNow({ libraryOrder: ids }).then(() => notify('Rekkefølgen er lagret', 'success'), (e) => notify(errorMessage(e), 'error'));
  };
  const monitorPill = (x: AdminLibrary) => {
    const ms = x.monitors;
    if (!ms.length) return null;
    const bad = ms.find((m) => m.status === 'unsupported' || m.status === 'error');
    if (bad) return <span title={bad.message ?? ''}><APill tone="amber">Overvåking: {bad.status === 'error' ? 'feil' : 'støttes ikke'}</APill></span>;
    if (ms.every((m) => m.status === 'active')) {
      const poll = ms.find((m) => m.mode === 'poll');
      if (!poll) return <APill tone="green">Overvåkes</APill>;
      return (
        <span title={`${poll.reason ?? 'Nettverksdisk'}: Jellyfin får ikke beskjed om endringer her. Skjold sjekker mappene og skanner bare det som er nytt.`}>
          <APill tone="green">Overvåkes (sjekkes {every(poll.pollSec ?? 60)})</APill>
        </span>
      );
    }
    return null;
  };
  const closeDrawer = () => {
    setDrawer(null);
    if (params.get('vis')) setParams({}, { replace: true });
  };
  return (
    <Page
      title="Biblioteker"
      description="Mappene med filmer og serier, helsen deres og hvordan de skannes."
      advanced
      actions={
        <>
          <Button icon="scan" onClick={() => scan(admin.scanAll(), 'Skanner alle biblioteker')}>
            Skann alle
          </Button>
          <Button variant="primary" icon="plus" onClick={() => setEdit('new')}>
            Legg til bibliotek
          </Button>
        </>
      }
    >
      <Section title="Bibliotekene dine" description="Dra i håndtaket for å endre rekkefølgen i menyen." aside={l.data ? `${libs.length}` : undefined}>
        {l.error && !l.data ? (
          <Empty title="Kunne ikke hente bibliotekene">{errorMessage(l.error)}</Empty>
        ) : !l.data ? (
          <Loading />
        ) : libs.length === 0 ? (
          <Empty title="Ingen biblioteker ennå">Legg til en mappe med filmer eller serier for å komme i gang.</Empty>
        ) : (
          libs.map((x) => (
            <div
              key={x.id}
              className={`slib ${dragId === x.id ? 'is-dragging' : ''} ${overId === x.id && dragId !== x.id ? 'is-over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOverId(x.id);
              }}
              onDrop={() => {
                if (dragId) reorder(dragId, x.id);
                setDragId(null);
                setOverId(null);
              }}
            >
              <button className="a-drag" draggable onDragStart={() => setDragId(x.id)} onDragEnd={() => (setDragId(null), setOverId(null))} aria-label={`Flytt ${x.name}`}>
                <AIcon name="drag" />
              </button>
              <span className="slib__icon" aria-hidden>
                <AIcon name={x.type === 'shows' ? 'tv' : 'film'} size={18} />
              </span>
              <div className="slib__main">
                <div className="slib__name">
                  {x.name}
                  {monitorPill(x)}
                  {x.trash > 0 && <APill tone="amber">{x.trash} i papirkurven</APill>}
                  {x.refreshStatus && x.refreshStatus !== 'Idle' && <APill tone="blue">Skanner</APill>}
                </div>
                <div className="slib__meta num">
                  {x.itemCount.toLocaleString('nb-NO')} {x.type === 'shows' ? 'serier' : 'filmer'}
                  {x.files != null && ` · ${x.files.toLocaleString('nb-NO')} filer`}
                  {x.sizeBytes ? ` · ${fmtBytes(x.sizeBytes)}` : ''} · skannet {x.lastScanAt ? formatDateTime(x.lastScanAt) : jf ? '–' : 'aldri'}
                </div>
                <div className="slib__paths mono">{x.paths.join('  ·  ')}</div>
              </div>
              <div className="slib__actions">
                <Button size="sm" variant="ghost" iconOnly icon="scan" title="Skann" aria-label={`Skann ${x.name}`} onClick={() => scan(api.scanLibrary(x.id), `Skanner ${x.name}`)} />
                <Button size="sm" variant="ghost" iconOnly icon="refresh" title="Oppdater metadata" aria-label={`Oppdater metadata for ${x.name}`} onClick={() => act(admin.refreshLibraryMetadata(x.id), `Oppdaterer metadata for ${x.name}`)} />
                <Button size="sm" variant="ghost" iconOnly icon="wand" title="Analyser (markører og forhåndsvisninger)" aria-label={`Analyser ${x.name}`} onClick={() => act(admin.analyzeLibrary(x.id), `Analyserer ${x.name}`)} />
                <Button size="sm" variant="ghost" iconOnly icon="edit" title="Rediger" aria-label={`Rediger ${x.name}`} onClick={() => setEdit(x)} />
                <Button
                  size="sm"
                  variant="ghost"
                  iconOnly
                  icon="trash"
                  title="Slett"
                  aria-label={`Slett ${x.name}`}
                  onClick={() => window.confirm(`Slette biblioteket «${x.name}»? Filene på disken røres ikke.`) && act(api.deleteLibrary(x.id), 'Biblioteket er slettet')}
                />
              </div>
            </div>
          ))
        )}
        {l.data && !jf && l.data.trash > 0 && (
          <div className="arow">
            <Note tone="amber" action={<Button size="sm" onClick={() => act(admin.emptyTrash(), 'Papirkurven er tømt')}>Tøm papirkurven</Button>}>
              <b className="num">{l.data.trash}</b> {l.data.trash === 1 ? 'fil mangler' : 'filer mangler'} på disken og ligger i papirkurven.
            </Note>
          </div>
        )}
      </Section>

      {jf && l.data?.autoScanStatus && <AutoScanSection st={l.data.autoScanStatus} />}

      <MediaCheck />
      <Section title="Helse">
        <HealthRow n={h.data?.unmatched.count} label="Uten treff" help="Elementer som mangler metadata – velg riktig tittel." onOpen={() => setDrawer('umatchede')} />
        <HealthRow n={h.data?.pending.count} label="Venter på metadata" help={h.data?.pending.tmdb === false ? 'TMDB-nøkkelen mangler.' : 'Hentes ved neste skanning.'} onOpen={() => setDrawer('matcher')} />
        <HealthRow n={h.data?.troubleshooting.count} label="Mapper å se på" help="Mapper uten årstall eller id gir oftere feil treff." onOpen={() => setDrawer('feilsoking')} />
      </Section>

      <FormBody f={f} note={jf ? 'Lagres i Skjold og overføres til Jellyfin.' : undefined}>
        {s && (
          <>
            <Section title="Skanning" id="skanning">
              <Row label="Skann biblioteker automatisk" help={jf ? 'Nye filer kommer inn av seg selv, som i Plex. Unraid-shares, nettverksdisker og mapper i Docker sjekker Skjold hvert minutt.' : 'Skanner når filer legges til, flyttes eller slettes. Nettverksdisker varsler ikke – bruk jevnlig skanning for dem.'}>
                <Toggle checked={s.libraryAutoScan} onChange={(v) => f.set('libraryAutoScan', v)} label="Skann biblioteker automatisk" />
              </Row>
              {s.libraryAutoScan && (
                <Row
                  label="Skann bare mappen som endret seg"
                  help="Når en endring oppdages, skannes bare mappen som endret seg – nye filmer og episoder kommer inn med en gang."
                  disabledReason={jf ? null : 'Gjelder Jellyfin-motoren. Den innebygde skanneren leser bare nye og endrede filer.'}
                >
                  <Toggle checked={s.partialScan} onChange={(v) => f.set('partialScan', v)} label="Skann bare mappen som endret seg" disabled={!jf} />
                </Row>
              )}
              <Row label="Forsinkelse før skanning" help="Hvor lenge serveren venter etter siste endring, så kopier kan bli ferdige." advanced>
                <NumberField value={s.libraryMonitorDelaySec} min={5} max={3600} unit="sekunder" label="Forsinkelse før skanning" onChange={(v) => f.set('libraryMonitorDelaySec', v)} />
              </Row>
              <Row label="Skann jevnlig" help="Finner endringer som overvåkingen ikke ser.">
                {s.libraryScanIntervalHours > 0 && (
                  <Select
                    label="Hvor ofte"
                    value={s.libraryScanIntervalHours}
                    onChange={(v) => f.set('libraryScanIntervalHours', v)}
                    options={[1, 2, 3, 6, 12, 24, 48].map((n) => ({ value: n, label: n === 1 ? 'Hver time' : n < 24 ? `Hver ${n}. time` : n === 24 ? 'Hver dag' : 'Annenhver dag' }))}
                  />
                )}
                <Toggle checked={s.libraryScanIntervalHours > 0} onChange={(v) => f.set('libraryScanIntervalHours', v ? 6 : 0)} label="Skann jevnlig" />
              </Row>
              <Row
                label="Tøm papirkurven etter skanning"
                help="Av: filer som mangler, beholdes til du tømmer papirkurven. Frakoblede disker tømmes aldri automatisk."
                disabledReason={jf ? `${JF} fjerner Jellyfin manglende filer selv.` : null}
              >
                <Toggle checked={s.libraryEmptyTrash} onChange={(v) => f.set('libraryEmptyTrash', v)} label="Tøm papirkurven etter skanning" disabled={jf} />
              </Row>
              <Row label="Tillat sletting av media" help="Administratorer kan slette filer fra disken via «…»-menyen. Kan ikke angres.">
                <Toggle checked={s.allowMediaDeletion} onChange={(v) => f.set('allowMediaDeletion', v)} label="Tillat sletting av media" />
              </Row>
              <Row label="Rydd i katalogen" help="Tømmer papirkurven, rydder bufferen og optimaliserer databasen nå." advanced>
                <Button icon="wand" onClick={() => act(admin.catalogMaintenance(), 'Katalogvedlikehold er startet')}>
                  Rydd nå
                </Button>
              </Row>
            </Section>

          </>
        )}
      </FormBody>

      {edit && <LibrarySheet lib={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), void l.reload())} />}
      {(drawer === 'umatchede' || drawer === 'matcher' || drawer === 'feilsoking') && (
        <HealthDrawer kind={drawer} health={h.data ?? null} onClose={closeDrawer} />
      )}
    </Page>
  );
}

function HealthRow({ n, label, help, onOpen }: { n: number | undefined; label: string; help: string; onOpen: () => void }) {
  return (
    <Row label={label} help={help}>
      <span className={`scount num ${n ? 'is-on' : ''}`}>{n ?? '–'}</span>
      <Button size="sm" onClick={onOpen} disabled={n === undefined}>
        Vis
      </Button>
    </Row>
  );
}

function HealthDrawer({ kind, health, onClose }: { kind: 'umatchede' | 'matcher' | 'feilsoking'; health: Awaited<ReturnType<typeof admin.libraryHealth>> | null; onClose: () => void }) {
  const navigate = useNavigate();
  const fix = (i: HealthItem) => navigate(`/item/${i.id}?action=identify`);
  return (
    <Drawer title={kind === 'umatchede' ? 'Uten treff' : kind === 'matcher' ? 'Venter på metadata' : 'Mapper å se på'} onClose={onClose}>
      {!health ? (
        <Loading />
      ) : kind === 'umatchede' ? (
        <HealthList items={health.unmatched.items} empty="Alle elementer har treff" onFix={fix} />
      ) : kind === 'matcher' ? (
        <div className="a-muted">
          {health.pending.count > 0
            ? health.pending.tmdb === false
              ? `${health.pending.count} elementer venter på metadata. Legg inn en TMDB-nøkkel under Metadata og plugins.`
              : `${health.pending.count} elementer venter på metadata. De hentes ved neste skanning eller med «Oppdater metadata».`
            : 'Ingen elementer venter på metadata.'}
          {health.pending.tmdb === false && (
            <div style={{ marginTop: 16 }}>
              <Link className="btn btn--sm" to="/settings/server/metadata#kilder">
                Sett opp TMDB
              </Link>
            </div>
          )}
        </div>
      ) : (
        <>
          <p className="a-muted" style={{ margin: 0 }}>
            Gi mappene navn som <span className="mono">Tittel (2019)</span> eller <span className="mono">Tittel (2019) {'{tmdb-12345}'}</span>.
          </p>
          <HealthList items={health.troubleshooting.items} empty="Ingen mapper å se på" onFix={fix} />
        </>
      )}
    </Drawer>
  );
}

function HealthList({ items, empty, onFix }: { items: HealthItem[]; empty: string; onFix: (i: HealthItem) => void }) {
  if (!items.length) return <div className="agroup"><Empty title={empty} /></div>;
  return (
    <div className="agroup">
      {items.map((i) => (
        <Row
          key={i.id}
          label={
            <>
              {i.title} {i.year && <span className="a-faint num">({i.year})</span>} <APill>{i.type === 'show' ? 'Serie' : 'Film'}</APill>
            </>
          }
          help={i.path ? <span className="mono">{i.path}</span> : undefined}
        >
          <Button size="sm" onClick={() => onFix(i)}>
            Fiks treff
          </Button>
        </Row>
      ))}
    </div>
  );
}

function LibrarySheet({ lib, onClose, onSaved }: { lib: AdminLibrary | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(lib?.name ?? '');
  const [type, setType] = useState<'movies' | 'shows'>(lib?.type ?? 'movies');
  const [paths, setPaths] = useState<string[]>(lib?.paths ?? []);
  const [browse, setBrowse] = useState(false);
  const [busy, setBusy] = useState(false);
  const notify = useToast();
  const save = async () => {
    setBusy(true);
    try {
      if (lib) await api.updateLibrary(lib.id, { name, paths });
      else await api.createLibrary({ name, type, paths });
      notify(lib ? 'Biblioteket er oppdatert' : 'Biblioteket er lagt til – skanningen har startet', 'success');
      onSaved();
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Sheet
        title={lib ? `Rediger ${lib.name}` : 'Legg til bibliotek'}
        onClose={onClose}
        footer={
          <>
            <Button onClick={onClose}>Avbryt</Button>
            <Button variant="primary" disabled={busy || !name.trim() || !paths.length} onClick={() => void save()}>
              {busy ? 'Lagrer …' : lib ? 'Lagre endringer' : 'Legg til'}
            </Button>
          </>
        }
      >
        <Field label="Type" hint={lib ? 'Typen kan ikke endres etterpå.' : undefined}>
          {lib ? (
            <span>{lib.type === 'shows' ? 'Serier' : 'Filmer'}</span>
          ) : (
            <Seg label="Type" value={type} onChange={setType} options={[{ value: 'movies', label: 'Filmer' }, { value: 'shows', label: 'Serier' }]} />
          )}
        </Field>
        <Field label="Navn">
          <TextField wide label="Navn" value={name} onChange={setName} placeholder={type === 'shows' ? 'Serier' : 'Filmer'} />
        </Field>
        <Field label="Mapper">
          <div className="agroup">
            {paths.length === 0 && <Row label="Ingen mapper ennå" />}
            {paths.map((p) => (
              <Row key={p} label={<span className="mono" style={{ fontWeight: 400, fontSize: 13 }}>{p}</span>}>
                <Button size="sm" variant="ghost" iconOnly icon="close" aria-label={`Fjern ${p}`} onClick={() => setPaths(paths.filter((x) => x !== p))} />
              </Row>
            ))}
          </div>
          <div>
            <Button size="sm" icon="plus" onClick={() => setBrowse(true)}>
              Legg til mappe
            </Button>
          </div>
        </Field>
      </Sheet>
      {browse && <FolderBrowser initial={paths[paths.length - 1]} onPick={(p) => (setPaths([...new Set([...paths, p])]), setBrowse(false))} onClose={() => setBrowse(false)} />}
    </>
  );
}


function MediaCheck() {
  const [data,set] = useState<Awaited<ReturnType<typeof admin.mediaCheck>>>();
  const [error,fail] = useState('');
  useEffect(() => {
    if (data && !data.running) return;
    let active = true;
    const id = setTimeout(() => admin.mediaCheck().then(value => { if (active) set(value); })
      .catch(err => { if (active) fail(errorMessage(err)); }), data ? 2000 : 0);
    return () => { active = false; clearTimeout(id); };
  },[data]);
  if (!data) return null;
  return <Section title="Filkontroll" description="Kontrollerer varighet, videospor og slutten av hver fil. Ingen filer endres.">
    <Row label={`${data.checked} kontrollert · ${data.healthy} i orden · ${data.checked-data.healthy} merknader`}>
      <button className="btn btn--secondary" onClick={() => {fail(''); void admin.mediaCheck(data.running).then(set).catch(err => fail(errorMessage(err)));}}>
        {data.running ? 'Stopp etter denne filen' : data.checked ? 'Kontroller på nytt' : 'Start kontroll'}
      </button>
    </Row>
    {(error || data.error) && <p role="alert">{error || data.error}</p>}
    {data.issues.length > 0 && <details><summary>Vis merknader (inntil 500)</summary>
      {data.issues.map((r,i)=><Row key={r.id+i} label={r.title}><span>{r.reason}</span></Row>)}</details>}
  </Section>;
}
