// Oppsettveiviseren (/oppsett): kommer rett etter at administratoren er opprettet, og kan kjøres igjen fra
// Innstillinger › Server › Generelt. Stegliste til venstre, ett tema per steg, «Fortsett» lagrer og «Hopp over» går
// videre uten å lagre. Alt her finnes også i Innstillinger. Samme bakgrunn som oppsett og innlogging (CLAUDE.md regel 3).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { admin, type AdminLibrary, type AdminSettings, type LocalAddressInfo, type MarkerMode } from '../api/admin';
import { api } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { BrandWordmark } from '../components/Onboarding';
import { useToast } from '../components/Toast';
import { errorMessage, useDocumentTitle } from '../utils/hooks';
import { FolderBrowser } from './settings/FolderBrowser';
import { LANGS } from './settings/langs';
import { AIcon, Disclosure, loadSettings, patchSettingsNow, Row, Select, TextField, Toggle, useAdminSystem, type AIconName } from './settings/ui';
import '../styles/settings.css';
import '../styles/setupwizard.css';

type StepId = 'konto' | 'server' | 'avspilling' | 'biblioteker' | 'metadata' | 'tilgang' | 'funksjoner' | 'ferdig';

const STEPS: { id: StepId; label: string }[] = [
  { id: 'konto', label: 'Konto' },
  { id: 'server', label: 'Server' },
  { id: 'avspilling', label: 'Avspilling' },
  { id: 'biblioteker', label: 'Biblioteker' },
  { id: 'metadata', label: 'Metadata og undertekster' },
  { id: 'tilgang', label: 'Tilgang og apper' },
  { id: 'funksjoner', label: 'Funksjoner' },
  { id: 'ferdig', label: 'Ferdig' },
];

const HW_LABEL: Record<string, string> = { vaapi: 'VA-API', qsv: 'Intel Quick Sync', nvenc: 'NVIDIA NVENC', videotoolbox: 'VideoToolbox' };
type WizLib = Pick<AdminLibrary, 'id' | 'name' | 'type' | 'paths'>;
const markersOn = (m: MarkerMode | undefined) => m !== 'never';

export function ServerSetupWizard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const notify = useToast();
  const sys = useAdminSystem();
  const [base, setBase] = useState<AdminSettings | null>(null);
  const [draft, setDraft] = useState<Partial<AdminSettings>>({});
  const [loadError, setLoadError] = useState<unknown>(null);
  const [step, setStep] = useState<StepId>('server');
  const [visited, setVisited] = useState<Set<StepId>>(() => new Set(['konto']));
  const [saving, setSaving] = useState(false);
  const [libs, setLibs] = useState<WizLib[]>([]);
  useDocumentTitle('Sett opp serveren');

  useEffect(() => {
    loadSettings(true).then(setBase, setLoadError);
    admin.libraries().then((r) => setLibs(r.libraries), () => {});
  }, []);

  const s = useMemo(() => (base ? ({ ...base, ...draft } as AdminSettings) : null), [base, draft]);
  const set = <K extends keyof AdminSettings>(k: K, v: AdminSettings[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const index = STEPS.findIndex((x) => x.id === step);

  const goTo = (id: StepId) => {
    setVisited((v) => new Set(v).add(step));
    setStep(id);
    document.querySelector('.swz')?.scrollTo?.({ top: 0 });
    window.scrollTo({ top: 0 });
  };
  const next = () => goTo(STEPS[Math.min(index + 1, STEPS.length - 1)].id);
  const back = () => index > 1 && setStep(STEPS[index - 1].id);

  /** Lagrer det som er endret på dette steget og går videre. */
  const saveAndNext = async () => {
    if (!base) return next();
    const patch: Partial<AdminSettings> = {};
    for (const [k, v] of Object.entries(draft)) {
      if (JSON.stringify(v) !== JSON.stringify((base as unknown as Record<string, unknown>)[k])) (patch as Record<string, unknown>)[k] = v;
    }
    if (Object.keys(patch).length) {
      setSaving(true);
      try {
        setBase(await patchSettingsNow(patch));
        setDraft({});
      } catch (e) {
        notify(errorMessage(e), 'error');
        return;
      } finally {
        setSaving(false);
      }
    }
    next();
  };
  const skip = () => {
    setDraft({});
    next();
  };

  // Kort sammendrag under hvert ferdige steg i steglisten
  const summary = (id: StepId): string | null => {
    if (!visited.has(id) || !base) return null;
    switch (id) {
      case 'konto':
        return user?.username ?? null;
      case 'server':
        return base.serverName || null;
      case 'avspilling':
        return base.disableVideoTranscoding ? 'Uten videotranskoding' : base.hwAccel !== 'none' ? HW_LABEL[base.hwAccel] : 'Prosessoren';
      case 'biblioteker':
        return libs.length ? `${libs.length} ${libs.length === 1 ? 'bibliotek' : 'biblioteker'}` : null;
      case 'metadata':
        return LANGS.find(([v]) => v === base.metadataLanguage)?.[1] ?? base.metadataLanguage;
      case 'funksjoner': {
        const on = [markersOn(base.introMarkersMode) && 'Hopp over intro', markersOn(base.trickplayMode) && 'Forhåndsbilder'].filter(Boolean);
        return on.length ? on.join(', ') : null;
      }
      default:
        return null;
    }
  };

  const caps = sys?.capabilities;
  const foundHw = caps?.ready ? (['vaapi', 'qsv', 'nvenc', 'videotoolbox'] as const).filter((k) => caps.encoders[k]) : [];

  let body: ReactNode = null;
  if (loadError) body = <p className="swz__error">Fikk ikke hentet innstillingene: {errorMessage(loadError)}</p>;
  else if (!s) body = <p className="swz__muted">Henter innstillingene …</p>;
  else if (step === 'server')
    body = (
      <>
        <Head title="Gi serveren et navn" text="Det folk ser når de logger inn, og adressen appene bruker for å nå deg." />
        <div className="agroup">
          <Row label="Servernavn" help="Vises på innloggingen og i appene.">
            <TextField label="Servernavn" value={s.serverName} onChange={(v) => set('serverName', v)} placeholder="Skjold" autoFocus />
          </Row>
          <Row label="Offentlig adresse" help="Adressen folk åpner i nettleseren utenfra. Brukes også i lenker og varsler. Tomt = bare hjemme eller via Skjold Cloud.">
            <TextField mono label="Offentlig adresse" value={s.remoteUrl} onChange={(v) => set('remoteUrl', v)} placeholder="https://media.eksempel.no" />
          </Row>
        </div>
        <Disclosure title="Bak en omvendt proxy eller VPN?" description="Valgfritt">
          <div className="agroup">
            <Row label="Lokale nettverk" help="Adresser (CIDR) som alltid regnes som hjemme, i tillegg til private adresser. Tomt = bare private nett." stack>
              <TextField wide mono label="Lokale nettverk" value={s.localNetworks} onChange={(v) => set('localNetworks', v)} placeholder="192.168.1.0/24, 10.8.0.0/16" />
            </Row>
          </div>
        </Disclosure>
      </>
    );
  else if (step === 'avspilling')
    body = (
      <>
        <Head title="Avspilling" text="Når en enhet ikke kan spille en fil som den er, gjør Skjold den om underveis. En grafikkbrikke gjør det billig, uten en tar prosessoren jobben." />
        <div className="agroup">
          <Row label="Videotranskoding" help="Av: video gjøres aldri om. Skjold pakker fortsatt om filer og gjør om lyd for enheter som trenger det.">
            <Toggle label="Videotranskoding" checked={!s.disableVideoTranscoding} onChange={(v) => set('disableVideoTranscoding', !v)} />
          </Row>
          <Row label="Maskinvareakselerasjon" help="Bruk grafikkbrikken til å dekode og kode video.">
            <Select
              label="Maskinvareakselerasjon"
              value={s.hwAccel}
              disabled={s.disableVideoTranscoding}
              onChange={(v) => set('hwAccel', v)}
              options={[
                { value: 'none', label: 'Av (bare prosessor)' },
                { value: 'vaapi', label: 'VA-API', hint: 'Intel/AMD på Linux' },
                { value: 'qsv', label: 'Intel Quick Sync' },
                { value: 'nvenc', label: 'NVIDIA NVENC' },
                { value: 'videotoolbox', label: 'VideoToolbox', hint: 'macOS' },
              ]}
            />
          </Row>
          {caps?.ready && (
            <div className={`swz__found ${foundHw.length ? 'is-ok' : 'is-warn'}`}>
              <AIcon name={foundHw.length ? 'check' : 'alert'} size={15} />
              {foundHw.length
                ? `Fant: ${foundHw.map((k) => HW_LABEL[k]).join(', ')}${caps.renderDevices.length ? ` (${caps.renderDevices.join(', ')})` : ''}`
                : 'Fant ingen grafikkbrikke ffmpeg kan bruke. Prosessoren tar jobben.'}
            </div>
          )}
          <Row label="Kvalitet" help="Raskere bruker mindre kraft, bedre gir et finere bilde.">
            <Select
              label="Kvalitet"
              value={s.transcodeQuality}
              disabled={s.disableVideoTranscoding}
              onChange={(v) => set('transcodeQuality', v)}
              options={[
                { value: 'auto', label: 'Automatisk' },
                { value: 'speed', label: 'Raskere' },
                { value: 'quality', label: 'Bedre bilde' },
              ]}
            />
          </Row>
        </div>
        <div className="agroup">
          <Row label="HDR-tonemapping" help="Gjør HDR-video om til vanlig bilde for skjermer som ikke kan vise HDR, så fargene ikke blir bleke.">
            <Toggle label="HDR-tonemapping" checked={s.hdrToneMapping} disabled={s.disableVideoTranscoding} onChange={(v) => set('hdrToneMapping', v)} />
          </Row>
        </div>
      </>
    );
  else if (step === 'biblioteker')
    body = (
      <>
        <Head title="Legg til mediene dine" text="Pek Skjold på mappene der filene ligger. Hvert bibliotek har én type innhold og skannes av seg selv." />
        {libs.length > 0 && (
          <div className="agroup swz__libs">
            {libs.map((l) => (
              <div key={l.id} className="swz__lib">
                <AIcon name={l.type === 'shows' ? 'tv' : 'film'} size={18} />
                <div>
                  <b>{l.name}</b>
                  <small>{l.paths.join(' · ')}</small>
                </div>
                <span className="swz__pill">{l.type === 'shows' ? 'Serier' : 'Filmer'}</span>
              </div>
            ))}
          </div>
        )}
        <NewLibrary onAdded={(l) => setLibs((x) => [...x, l])} />
      </>
    );
  else if (step === 'metadata')
    body = (
      <>
        <Head title="Metadata og undertekster" text="Skjold henter omslag, beskrivelser og rollelister av seg selv. Mangler en fil undertekster på språket du vil ha, kan Skjold hente dem." />
        <div className="agroup">
          <Row label="Metadataspråk" help="Titler og beskrivelser hentes på dette språket når det finnes.">
            <Select label="Metadataspråk" value={s.metadataLanguage} onChange={(v) => set('metadataLanguage', v)} options={LANGS.map(([v, l]) => ({ value: v as string, label: l as string }))} />
          </Row>
          <Row label="Undertekstspråk" help="Språkkoder i rekkefølge, f.eks. nor,eng.">
            <TextField mono label="Undertekstspråk" value={s.subtitleLanguages} onChange={(v) => set('subtitleLanguages', v)} placeholder="nor,eng" />
          </Row>
        </div>
        <OpenSubtitles s={s} set={set} />
        <Disclosure title="Egen TMDB-nøkkel" description="Valgfritt. Skjold virker uten.">
          <div className="agroup">
            <Row label="TMDB API-nøkkel" help="Gratis på themoviedb.org. Gir egne grenser for oppslag.">
              <TextField mono secret label="TMDB API-nøkkel" value={s.tmdbApiKey} onChange={(v) => set('tmdbApiKey', v)} />
            </Row>
          </div>
        </Disclosure>
      </>
    );
  else if (step === 'tilgang') body = <Access s={s} />;
  else if (step === 'funksjoner')
    body = (
      <>
        <Head title="Funksjoner" text="Velg hva du vil bruke. Alt kan endres senere." />
        <div className="agroup">
          <Row label="Hopp over intro og rulletekst" help="Skjold finner introer og rulletekster, så du kan hoppe over dem. Bruker prosessoren når nye episoder kommer.">
            <Toggle
              label="Hopp over intro og rulletekst"
              checked={markersOn(s.introMarkersMode) || markersOn(s.creditsMarkersMode)}
              onChange={(v) => setDraft((d) => ({ ...d, introMarkersMode: v ? 'scheduledAndAdded' : 'never', creditsMarkersMode: v ? 'scheduledAndAdded' : 'never' }))}
            />
          </Row>
          <Row label="Forhåndsbilder i tidslinjen" help="Små bilder når du spoler. Lages om natten og når nye filer kommer.">
            <Toggle label="Forhåndsbilder i tidslinjen" checked={markersOn(s.trickplayMode)} onChange={(v) => set('trickplayMode', v ? 'scheduledAndAdded' : 'never')} />
          </Row>
          <Row label="Skann biblioteker automatisk" help="Nye filer dukker opp av seg selv når de legges i mappene.">
            <Toggle label="Skann biblioteker automatisk" checked={s.libraryAutoScan} onChange={(v) => set('libraryAutoScan', v)} />
          </Row>
          <Row label="Lag samlinger automatisk" help="Filmserier samles, f.eks. alle filmene i en trilogi.">
            <Toggle label="Lag samlinger automatisk" checked={s.autoCollections} onChange={(v) => set('autoCollections', v)} />
          </Row>
          <Row label="Temamusikk på detaljsider" help="Spiller seriens kjenningsmelodi lavt når du åpner den.">
            <Toggle label="Temamusikk på detaljsider" checked={s.themeMusicEnabled} onChange={(v) => set('themeMusicEnabled', v)} />
          </Row>
          <Row label="Sikkerhetskopi av databasen" help="Hver natt i vedlikeholdsvinduet. Filmene og seriene kopieres ikke.">
            <Toggle label="Sikkerhetskopi av databasen" checked={s.backupEnabled} onChange={(v) => set('backupEnabled', v)} />
          </Row>
          <Row label="Tillat sletting av media" help="Administratorer kan slette filer fra disken i appene og på web.">
            <Toggle label="Tillat sletting av media" checked={s.allowMediaDeletion} onChange={(v) => set('allowMediaDeletion', v)} />
          </Row>
        </div>
      </>
    );
  else if (step === 'ferdig')
    body = (
      <>
        <Head title="Alt er klart" text={libs.length ? 'Skjold skanner bibliotekene nå. Filmer og serier dukker opp på Hjem etter hvert.' : 'Du kan legge til biblioteker når du vil, under Innstillinger › Biblioteker.'} />
        <div className="agroup swz__done">
          {STEPS.slice(0, -1).map((x) => (
            <button key={x.id} type="button" className="swz__doneRow" onClick={() => x.id !== 'konto' && setStep(x.id)} disabled={x.id === 'konto'}>
              <span className="swz__check">
                <AIcon name="check" size={13} />
              </span>
              <b>{x.label}</b>
              <small>{summary(x.id) ?? (visited.has(x.id) ? 'Standard' : 'Hoppet over')}</small>
            </button>
          ))}
        </div>
      </>
    );

  if (user && !user.isAdmin) return <Navigate to="/" replace />;

  const hint: Partial<Record<StepId, ReactNode>> = {
    server: <>Alt her finnes i Innstillinger › Server › Generelt og Fjerntilgang.</>,
    avspilling: <>Mer i Innstillinger › Server › Transkoding.</>,
    biblioteker: <>Skanning og papirkurv finnes i Innstillinger › Biblioteker.</>,
    metadata: <>Plugins og flere kilder finnes i Innstillinger › Metadata og plugins.</>,
    tilgang: <>Skjold Cloud og lokal adresse finnes i Innstillinger › Fjerntilgang.</>,
    funksjoner: <>Mer i Innstillinger › Intro og forhåndsbilder og Planlagte oppgaver.</>,
  };

  return (
    <div className="onb set swz">
      <div className="onb__bg" aria-hidden="true">
        <div className="onb__glow onb__glow--indigo" />
        <div className="onb__glow onb__glow--gold" />
        <div className="onb__fade" />
      </div>
      <div className="swz__grid">
        <aside className="swz__side">
          <div className="swz__brand">
            <BrandWordmark height={22} />
            <small>Førstegangsoppsett</small>
          </div>
          <ol className="swz__steps">
            {STEPS.map((x, i) => {
              const state = x.id === step ? 'is-current' : visited.has(x.id) ? 'is-done' : '';
              const sub = summary(x.id);
              return (
                <li key={x.id} className={state}>
                  <button type="button" disabled={x.id === 'konto' || (!visited.has(x.id) && i > index)} onClick={() => setStep(x.id)}>
                    <span className="swz__dot">{state === 'is-done' && <AIcon name="check" size={12} />}</span>
                    <span className="swz__label">
                      {x.label}
                      {sub && state === 'is-done' && <small>{sub}</small>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="swz__progress" aria-hidden="true">
            Steg {index + 1} av {STEPS.length} · {STEPS[index].label}
            <span style={{ width: `${((index + 1) / STEPS.length) * 100}%` }} />
          </div>
        </aside>
        <main className="swz__main">
          {index > 1 && (
            <button type="button" className="swz__back" onClick={back} aria-label="Tilbake">
              <AIcon name="chevronLeft" size={20} />
            </button>
          )}
          {body}
          <div className="swz__foot">
            {step === 'ferdig' ? (
              <>
                <button type="button" className="swz__cta" onClick={() => navigate('/', { replace: true })}>
                  Gå til Skjold
                </button>
                <Link className="swz__skip" to="/settings/server/generelt">
                  Åpne innstillingene
                </Link>
              </>
            ) : (
              <>
                <button type="button" className="swz__cta" onClick={saveAndNext} disabled={saving || !s}>
                  {saving ? 'Lagrer …' : 'Fortsett'}
                </button>
                <button type="button" className="swz__skip" onClick={skip}>
                  Hopp over
                </button>
                {hint[step] && <span className="swz__hint">{hint[step]}</span>}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function Head({ title, text }: { title: string; text: ReactNode }) {
  return (
    <header className="swz__head">
      <h1>{title}</h1>
      <p>{text}</p>
    </header>
  );
}

const LIB_TYPES: { id: 'movies' | 'shows'; label: string; icon: AIconName }[] = [
  { id: 'movies', label: 'Filmer', icon: 'film' },
  { id: 'shows', label: 'Serier', icon: 'tv' },
];

function NewLibrary({ onAdded }: { onAdded: (l: WizLib) => void }) {
  const notify = useToast();
  const [type, setType] = useState<'movies' | 'shows'>('movies');
  const [name, setName] = useState('');
  const [paths, setPaths] = useState<string[]>(['']);
  const [browse, setBrowse] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const clean = paths.map((p) => p.trim()).filter(Boolean);
  const fallbackName = type === 'shows' ? 'Serier' : 'Filmer';

  const add = async () => {
    if (!clean.length) return notify('Velg minst én mappe.', 'error');
    setBusy(true);
    try {
      const lib = await api.createLibrary({ name: name.trim() || fallbackName, type, paths: clean });
      onAdded({ id: lib.id, name: lib.name, type, paths: clean });
      notify('Biblioteket er lagt til – skanningen har startet', 'success');
      setName('');
      setPaths(['']);
      setType((t) => (t === 'movies' ? 'shows' : 'movies'));
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="agroup swz__new">
      <div className="swz__newTitle">Nytt bibliotek</div>
      <label className="swz__lbl">Type</label>
      <div className="swz__types" role="radiogroup" aria-label="Type">
        {LIB_TYPES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={type === t.id} className={type === t.id ? 'is-on' : ''} onClick={() => setType(t.id)}>
            <AIcon name={t.icon} size={22} />
            {t.label}
          </button>
        ))}
      </div>
      <label className="swz__lbl">Navn</label>
      <TextField wide label="Navn" value={name} onChange={setName} placeholder={fallbackName} />
      <label className="swz__lbl">Mapper</label>
      {paths.map((p, i) => (
        <div key={i} className="swz__path">
          <AIcon name="library" size={16} />
          <TextField wide mono label={`Mappe ${i + 1}`} value={p} onChange={(v) => setPaths((x) => x.map((y, j) => (j === i ? v : y)))} placeholder={type === 'shows' ? '/media/serier' : '/media/filmer'} />
          <button type="button" className="swz__link" onClick={() => setBrowse(i)}>
            Bla gjennom
          </button>
          {paths.length > 1 && (
            <button type="button" className="swz__link" aria-label="Fjern mappen" onClick={() => setPaths((x) => x.filter((_, j) => j !== i))}>
              <AIcon name="close" size={14} />
            </button>
          )}
        </div>
      ))}
      <div className="swz__row">
        <button type="button" className="swz__link" onClick={() => setPaths((x) => [...x, ''])}>
          <AIcon name="plus" size={14} /> Legg til mappe
        </button>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn--primary" onClick={add} disabled={busy || !clean.length}>
          {busy ? 'Legger til …' : 'Legg til bibliotek'}
        </button>
      </div>
      {browse !== null && (
        <FolderBrowser
          initial={paths[browse] || undefined}
          onClose={() => setBrowse(null)}
          onPick={(path) => {
            setPaths((x) => x.map((y, j) => (j === browse ? path : y)));
            setBrowse(null);
          }}
        />
      )}
    </div>
  );
}

function OpenSubtitles({ s, set }: { s: AdminSettings; set: <K extends keyof AdminSettings>(k: K, v: AdminSettings[K]) => void }) {
  const [open, setOpen] = useState(!!(s.openSubtitlesUsername || s.openSubtitlesApiKey));
  return (
    <div className="agroup">
      <Row label="OpenSubtitles" help="Den største samlingen av undertekster. Krever en gratis konto.">
        <Toggle label="OpenSubtitles" checked={open} onChange={setOpen} />
      </Row>
      {open && (
        <>
          <Row label="Brukernavn">
            <TextField label="Brukernavn" value={s.openSubtitlesUsername} onChange={(v) => set('openSubtitlesUsername', v)} />
          </Row>
          <Row label="Passord">
            <TextField secret label="Passord" value={s.openSubtitlesPassword} onChange={(v) => set('openSubtitlesPassword', v)} />
          </Row>
          <Row label="API-nøkkel" help="Valgfritt. Lag en under «API consumers» på kontoen din.">
            <TextField mono secret label="API-nøkkel" value={s.openSubtitlesApiKey} onChange={(v) => set('openSubtitlesApiKey', v)} />
          </Row>
        </>
      )}
    </div>
  );
}

function Access({ s }: { s: AdminSettings }) {
  const [local, setLocal] = useState<LocalAddressInfo | null>(null);
  useEffect(() => {
    admin.localAddress().then(setLocal, () => {});
  }, []);
  const lan = local?.url ?? local?.urls[0] ?? null;
  return (
    <>
      <Head title="Tilgang og apper" text="Skjold Media finnes for iPhone, iPad, Mac, Apple TV og Android. Hjemme finner appene serveren på adressen under. Utenfra går de via Skjold Cloud eller den offentlige adressen." />
      <div className="agroup">
        <Row label="Hjemme" help="Den lokale adressen. Brukes også til casting.">
          <code className="swz__addr">{lan ?? 'Finner adressen …'}</code>
        </Row>
        <Row label="Utenfra" help={s.remoteUrl ? 'Den offentlige adressen du valgte.' : s.cloudPairedAt ? 'Koblet til Skjold Cloud.' : 'Ikke satt opp ennå. Koble til Skjold Cloud for tilgang uten å åpne porter.'}>
          {s.remoteUrl ? (
            <code className="swz__addr">{s.remoteUrl}</code>
          ) : s.cloudPairedAt ? (
            <span className="swz__ok">
              <AIcon name="check" size={14} /> Skjold Cloud
            </span>
          ) : (
            <Link className="swz__link" to="/settings/server/fjerntilgang">
              Sett opp
            </Link>
          )}
        </Row>
        <Row label="Logg inn på en TV eller ny enhet" help="Vis koden fra appen her, så slipper du å skrive passord på fjernkontrollen.">
          <Link className="swz__link" to="/link">
            Koble til en enhet
          </Link>
        </Row>
      </div>
    </>
  );
}
