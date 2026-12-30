// Administratorens oppsett etter innlogging. Kontoen er allerede opprettet, også via Skjold OS.
import { ApiError, getToken } from '../api/client';
import { Modal } from '../components/Modal';
import { LinkDevicePage } from './LinkDevicePage';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { admin, type AdminLibrary, type AdminSettings, type LocalAddressInfo, type MarkerMode } from '../api/admin';
import { api } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { BrandWordmark } from '../components/Onboarding';
import { useToast } from '../components/Toast';
import { errorMessage, useDocumentTitle } from '../utils/hooks';
import { whenReady } from '../utils/whenReady';
import { FolderBrowser } from './settings/FolderBrowser';
import { LANGS } from './settings/langs';
import {
  AIcon,
  Disclosure,
  loadSettings,
  patchSettingsNow,
  Row,
  Select,
  TextField,
  Toggle,
  useAdminSystem,
  type AIconName,
} from './settings/ui';
import '../styles/settings.css';
import '../styles/setupwizard.css';

type StepId = 'konto' | 'server' | 'avspilling' | 'biblioteker' | 'metadata' | 'tilgang' | 'funksjoner' | 'ferdig';

const STEPS: { id: StepId; label: string; icon: AIconName }[] = [
  { id: 'server', label: 'Server', icon: 'server' },
  { id: 'biblioteker', label: 'Samlingen', icon: 'library' },
  { id: 'avspilling', label: 'Avspilling', icon: 'cpu' },
  { id: 'metadata', label: 'Undertekster', icon: 'subtitles' },
  { id: 'funksjoner', label: 'Funksjoner', icon: 'sliders' },
  { id: 'tilgang', label: 'Enheter', icon: 'tv' },
  { id: 'ferdig', label: 'Fullfør', icon: 'check' },
];
const HW_LABEL: Record<string, string> = { vaapi: 'VA-API', qsv: 'Intel Quick Sync', nvenc: 'NVIDIA NVENC', videotoolbox: 'VideoToolbox' };
const HW_HINT: Record<string, string> = { vaapi: 'Intel/AMD på Linux', qsv: 'Intel', nvenc: 'NVIDIA', videotoolbox: 'macOS' };
const HW_KINDS = ['vaapi', 'qsv', 'nvenc', 'videotoolbox'] as const;
type WizLib = Pick<AdminLibrary, 'id' | 'name' | 'type' | 'paths'>;
const markersOn = (m: MarkerMode | undefined) => m !== 'never';
/** Språkene som får egne knapper; resten ligger i «Annet språk». */
const QUICK_LANGS = ['nb-NO', 'nn-NO', 'sv-SE', 'da-DK', 'en-US'];

export function ServerSetupWizard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const notify = useToast();
  const sys = useAdminSystem();
  const [base, setBase] = useState<AdminSettings | null>(null);
  const [draft, setDraft] = useState<Partial<AdminSettings>>({});
  const [loadError, setLoadError] = useState<unknown>(null);
  // Porten i Skjold OS setter studio-session. Serveren bekrefter det når oppsettet er hentet.
  const viaGate = getToken() === 'studio-session';
  const [step, setStep] = useState<StepId>(viaGate ? 'biblioteker' : 'server');
  const [starting, setStarting] = useState(false);
  const [visited, setVisited] = useState<Set<StepId>>(() => new Set(['konto']));
  const [saving, setSaving] = useState(false);
  const [libs, setLibs] = useState<WizLib[]>([]);
  useDocumentTitle('Sett opp serveren');

  const [studio, setStudio] = useState(viaGate);
  const [retry, setRetry] = useState(0);
  const [track, setTrack] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [linked, setLinked] = useState(false);
  const [editing, setEditing] = useState<WizLib | 'movies' | 'shows' | null>(null);
  useEffect(() => {
    let live = true;
    setLoadError(null);
    async function load() {
      const [settings, libraries, progress] = await whenReady(
        () =>
          Promise.all([
            loadSettings(true),
            api.libraries(),
            admin.setup().catch((e) => {
              if (e instanceof ApiError && e.status === 404) return null;
              throw e;
            }),
          ]),
        () => live,
        () => live && setStarting(true),
      );
      if (!live) return;
      const viaOS = !!progress?.studio;
      const initial = STEPS.find((x) => x.id === progress?.step)?.id ?? (viaOS ? 'biblioteker' : 'server');
      const pending = !!progress && progress.step !== 'fullfort' && (progress.step !== 'sjekk' || libraries.length === 0);
      if (pending && progress?.step === 'sjekk') await admin.saveSetup(initial);
      if (!live) return;
      setStudio(viaOS);
      setTrack(pending);
      setStep(initial);
      setLibs(libraries);
      setBase(settings);
    }
    load().catch((e) => {
      if (live) setLoadError(e);
    });
    return () => {
      live = false;
    };
  }, [retry]);

  const s = useMemo(() => (base ? ({ ...base, ...draft } as AdminSettings) : null), [base, draft]);
  const set = <K extends keyof AdminSettings>(k: K, v: AdminSettings[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const steps = STEPS.filter((x) => !studio || x.id !== 'server');
  const index = steps.findIndex((x) => x.id === step);
  const [subOpen, setSubOpen] = useState<boolean>();
  const subtitles = subOpen ?? !!s?.openSubtitlesApiKey;
  async function persist() {
    if (!base) return;
    if (step === 'metadata' && subtitles && !s?.openSubtitlesApiKey?.trim())
      throw new Error('Skriv inn API-nøkkel eller slå av OpenSubtitles.');
    const patch = Object.fromEntries(Object.entries(draft).filter(([k, v]) => v !== base[k as keyof AdminSettings]));
    if (Object.keys(patch).length) {
      setBase(await patchSettingsNow(patch));
      setDraft({});
    }
  }
  async function move(target: StepId | 'fullfort', skip = false) {
    if (saving || !s || target === 'konto') return;
    setSaving(true);
    try {
      if (!skip) await persist();
      if (track) await admin.saveSetup(target);
      if (target === 'fullfort') {
        navigate('/', { replace: true });
        return;
      }
      if (skip) setDraft({});
      setSubOpen(undefined);
      if (!skip) setVisited((v) => new Set(v).add(step));
      setStep(target);
      setExpanded(false);
      window.scrollTo(0, 0);
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }
  async function testSubs() {
    setSaving(true);
    try {
      await persist();
      const result = await admin.testOpenSubtitles();
      notify(
        result.ok ? result.detail || 'Tilkoblingen virker' : result.error || 'Tilkoblingen mislyktes',
        result.ok ? 'success' : 'error',
      );
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }
  const canOpen = (id: StepId) => id !== 'konto' && !saving;
  const open = (id: StepId) => {
    if (canOpen(id)) void move(id);
  };
  const caps = sys?.capabilities;
  const foundHw = caps?.ready ? HW_KINDS.filter((k) => caps.encoders[k]) : [];

  let body: ReactNode = null;
  if (loadError) body = <p className="swz__error">Fikk ikke hentet innstillingene: {errorMessage(loadError)}</p>;
  else if (!s) body = <p className="swz__muted">{starting ? 'Serveren starter. Oppsettet fortsetter av seg selv …' : 'Henter innstillingene …'}</p>;
  else if (step === 'server')
    body = (
      <>
        <Head n={index} title="Gi serveren et navn" text="Det folk ser når de logger inn, og adressen appene bruker for å nå deg." />
        <div className="swz__fields">
          <BigField icon="server" label="Servernavn" help="Vises på innloggingen og i appene.">
            <TextField label="Servernavn" value={s.serverName} onChange={(v) => set('serverName', v)} placeholder="Skjold" autoFocus />
          </BigField>
          <BigField
            icon="globe"
            label="Offentlig adresse"
            help="Adressen folk åpner i nettleseren utenfra. Brukes også i lenker og varsler. Tomt = bare hjemme eller via Skjold Cloud."
          >
            <TextField
              mono
              label="Offentlig adresse"
              value={s.remoteUrl}
              onChange={(v) => set('remoteUrl', v)}
              placeholder="https://media.eksempel.no"
            />
          </BigField>
        </div>
        <Disclosure title="Bak en omvendt proxy eller VPN?" description="Valgfritt">
          <div className="agroup">
            <Row
              label="Lokale nettverk"
              help="Adresser (CIDR) som alltid regnes som hjemme, i tillegg til private adresser. Tomt = bare private nett."
              stack
            >
              <TextField
                wide
                mono
                label="Lokale nettverk"
                value={s.localNetworks}
                onChange={(v) => set('localNetworks', v)}
                placeholder="192.168.1.0/24, 10.8.0.0/16"
              />
            </Row>
          </div>
        </Disclosure>
      </>
    );
  else if (step === 'avspilling') {
    const mode = s.disableVideoTranscoding ? 'off' : s.hwAccel !== 'none' ? 'gpu' : 'cpu';
    const pickMode = (m: 'gpu' | 'cpu' | 'off') =>
      setDraft((d) => ({
        ...d,
        disableVideoTranscoding: m === 'off',
        ...(m === 'cpu' ? { hwAccel: 'none' } : {}),
        ...(m === 'gpu' && s.hwAccel === 'none' ? { hwAccel: foundHw[0] ?? 'vaapi' } : {}),
      }));
    body = (
      <>
        <Head
          n={index}
          title="Avspilling"
          text="Når en enhet ikke kan spille en fil som den er, gjør Skjold den om underveis. En grafikkbrikke gjør det billig, uten tar prosessoren jobben."
        />
        <div className="swz__choices" role="radiogroup" aria-label="Videotranskoding">
          <Choice
            on={mode === 'gpu'}
            icon="bolt"
            title="Grafikkbrikken"
            text="Raskest og sparer strøm. Anbefalt når serveren har en."
            badge={foundHw.length ? `Fant ${foundHw.map((k) => HW_LABEL[k]).join(', ')}` : undefined}
            onClick={() => pickMode('gpu')}
          />
          <Choice
            on={mode === 'cpu'}
            icon="cpu"
            title="Bare prosessoren"
            text="Virker overalt, men bruker mer kraft på 4K."
            onClick={() => pickMode('cpu')}
          />
          <Choice
            on={mode === 'off'}
            icon="stop"
            title="Ikke gjør om video"
            text="Filene spilles som de er. Lyd og pakking gjøres fortsatt om."
            onClick={() => pickMode('off')}
          />
        </div>
        {mode === 'gpu' && (
          <div className="swz__sub">
            <span className="swz__subLabel">Hvilken brikke?</span>
            <div className="swz__chips">
              {HW_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`swz__chip ${s.hwAccel === k ? 'is-on' : ''}`}
                  aria-pressed={s.hwAccel === k}
                  onClick={() => set('hwAccel', k)}
                >
                  {HW_LABEL[k]}
                  <small>{foundHw.includes(k) ? 'funnet' : HW_HINT[k]}</small>
                </button>
              ))}
            </div>
            {caps?.ready && !foundHw.length && (
              <div className="swz__found is-warn">
                <AIcon name="alert" size={15} /> Fant ingen grafikkbrikke ffmpeg kan bruke. Velg «Bare prosessoren» hvis du er usikker.
              </div>
            )}
          </div>
        )}
        {mode !== 'off' && (
          <div className="swz__sub">
            <span className="swz__subLabel">Kvalitet</span>
            <div className="swz__seg" role="radiogroup" aria-label="Kvalitet">
              {(
                [
                  ['speed', 'Raskere'],
                  ['auto', 'Automatisk'],
                  ['quality', 'Bedre bilde'],
                ] as const
              ).map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={s.transcodeQuality === v}
                  className={s.transcodeQuality === v ? 'is-on' : ''}
                  onClick={() => set('transcodeQuality', v)}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
        )}
        <FeatureCard
          icon="eye"
          title="HDR-tonemapping"
          text="Gjør HDR-video om til vanlig bilde for skjermer som ikke kan vise HDR, så fargene ikke blir bleke."
          checked={s.hdrToneMapping}
          disabled={s.disableVideoTranscoding}
          onChange={(v) => set('hdrToneMapping', v)}
        />
      </>
    );
  } else if (step === 'biblioteker')
    body = (
      <>
        <Head n={index} title="Hva vil du se?" text="Velg mappene med filmene og seriene dine. Du kan legge til flere senere." />
        <div className="swz__tiles">
          {LIB_TYPES.map((t) => (
            <button key={t.id} type="button" className={'swz__tile ' + t.id} onClick={() => setEditing(t.id)}>
              <AIcon name={t.icon} size={25} />
              <strong>{t.label}</strong>
              <span>Legg til mappe</span>
              <i>
                <AIcon name="plus" size={20} />
              </i>
            </button>
          ))}
        </div>
        {libs.length > 0 && (
          <div className="swz__shelf">
            {libs.map((l) => (
              <div key={l.id} className={`swz__spine is-${l.type === 'shows' ? 'shows' : 'movies'}`}>
                <AIcon name={l.type === 'shows' ? 'tv' : 'film'} size={20} />
                <b>{l.name}</b>
                <small>{l.paths.join(' · ')}</small>
                <button className="swz__link" onClick={() => setEditing(l)}>
                  Endre
                </button>
              </div>
            ))}
          </div>
        )}
        {editing && (
          <LibraryEditor
            editing={editing}
            libs={libs}
            onClose={() => setEditing(null)}
            onAdded={(l) => {
              setLibs((x) => (x.some((a) => a.id === l.id) ? x.map((a) => (a.id === l.id ? l : a)) : [...x, l]));
              setEditing(null);
            }}
          />
        )}
      </>
    );
  else if (step === 'metadata') {
    const presets = [
      { value: 'nor,eng', label: 'Norsk, deretter engelsk' },
      { value: 'nor', label: 'Norsk' },
      { value: 'eng', label: 'Engelsk' },
      { value: 'swe,eng', label: 'Svensk, deretter engelsk' },
      { value: 'dan,eng', label: 'Dansk, deretter engelsk' },
    ];
    const other = !QUICK_LANGS.includes(s.metadataLanguage);
    body = (
      <>
        <img src="/oppsett/subtitles.svg" alt="" style={{ float: 'right', width: 'min(16%, 82px)', marginLeft: 12 }} />
        <Head
          n={index}
          title="Undertekster og språk"
          text="Skjold henter omslag, beskrivelser og rollelister av seg selv. Mangler en fil undertekster på språket du vil ha, kan Skjold hente dem."
        />
        <div className="swz__sub">
          <span className="swz__subLabel">Titler og beskrivelser</span>
          <div className="swz__chips">
            {QUICK_LANGS.map((v) => (
              <button
                key={v}
                type="button"
                className={`swz__chip ${s.metadataLanguage === v ? 'is-on' : ''}`}
                aria-pressed={s.metadataLanguage === v}
                onClick={() => set('metadataLanguage', v)}
              >
                {LANGS.find(([x]) => x === v)?.[1]}
              </button>
            ))}
            <span className={`swz__chipSelect ${other ? 'is-on' : ''}`}>
              <Select
                label="Annet språk"
                value={other ? s.metadataLanguage : ''}
                onChange={(v) => v && set('metadataLanguage', v)}
                options={[
                  { value: '', label: 'Annet språk …', disabled: true },
                  ...LANGS.filter(([v]) => !QUICK_LANGS.includes(v)).map(([v, l]) => ({ value: v as string, label: l as string })),
                ]}
              />
            </span>
          </div>
        </div>
        <div className="swz__fields">
          <BigField icon="subtitles" label="Undertekstspråk" help="Media søker i denne rekkefølgen.">
            <Select
              label="Foretrukne språk"
              value={s.subtitleLanguages}
              options={
                presets.some((p) => p.value === s.subtitleLanguages)
                  ? presets
                  : [...presets, { value: s.subtitleLanguages, label: s.subtitleLanguages || 'Ingen' }]
              }
              onChange={(v) => set('subtitleLanguages', v)}
            />
          </BigField>
          <Disclosure title="Egen språkrekkefølge" description="Bruk språkkoder skilt med komma, for eksempel nor,eng.">
            <TextField
              mono
              label="Undertekstspråk"
              value={s.subtitleLanguages}
              onChange={(v) => set('subtitleLanguages', v)}
              placeholder="nor,eng"
            />
          </Disclosure>
        </div>
        <OpenSubtitles
          s={s}
          set={set}
          open={subtitles}
          onTest={testSubs}
          setOpen={(v) => {
            setSubOpen(v);
            if (!v) setDraft((old) => ({ ...old, openSubtitlesUsername: '', openSubtitlesPassword: '', openSubtitlesApiKey: '' }));
            else if (base)
              setDraft((old) => ({
                ...old,
                openSubtitlesUsername: base.openSubtitlesUsername,
                openSubtitlesPassword: base.openSubtitlesPassword,
                openSubtitlesApiKey: base.openSubtitlesApiKey,
              }));
          }}
        />
        <Disclosure title="Egen TMDB-nøkkel" description="Valgfritt. Skjold virker uten.">
          <div className="agroup">
            <Row label="TMDB API-nøkkel" help="Gratis på themoviedb.org. Gir egne grenser for oppslag.">
              <TextField mono secret label="TMDB API-nøkkel" value={s.tmdbApiKey} onChange={(v) => set('tmdbApiKey', v)} />
            </Row>
          </div>
        </Disclosure>
      </>
    );
  } else if (step === 'tilgang') body = studio ? (
    <AccessViaOS n={index} />
  ) : (
    <Access n={index} s={s} onLinked={() => setLinked(true)} />
  );
  else if (step === 'funksjoner')
    body = (
      <>
        <Head n={index} title="Funksjoner" text="Alt kan endres senere i Innstillinger." />
        <div className="swz__features">
          <FeatureCard
            icon="play"
            title="Hopp over intro og rulletekst"
            text="Skjold finner introer og rulletekster. Bruker prosessoren når nye episoder kommer."
            checked={markersOn(s.introMarkersMode) || markersOn(s.creditsMarkersMode)}
            onChange={(v) =>
              setDraft((d) => ({
                ...d,
                introMarkersMode: v ? 'scheduledAndAdded' : 'never',
                creditsMarkersMode: v ? 'scheduledAndAdded' : 'never',
              }))
            }
          />
          <FeatureCard
            icon="grid"
            title="Forhåndsbilder i tidslinjen"
            text="Små bilder når du spoler. Lages om natten og når nye filer kommer."
            checked={markersOn(s.trickplayMode)}
            onChange={(v) => set('trickplayMode', v ? 'scheduledAndAdded' : 'never')}
          />
          <FeatureCard
            icon="scan"
            title="Skann automatisk"
            text="Nye filer dukker opp av seg selv når de legges i mappene."
            checked={s.libraryAutoScan}
            onChange={(v) => set('libraryAutoScan', v)}
          />
          <FeatureCard
            icon="layers"
            title="Lag samlinger"
            text="Filmserier samles, f.eks. alle filmene i en trilogi."
            checked={s.autoCollections}
            onChange={(v) => set('autoCollections', v)}
          />
          <FeatureCard
            icon="pulse"
            title="Temamusikk"
            text="Spiller seriens kjenningsmelodi lavt på detaljsiden."
            checked={s.themeMusicEnabled}
            onChange={(v) => set('themeMusicEnabled', v)}
          />
          <FeatureCard
            icon="shield"
            title="Sikkerhetskopi av databasen"
            text="Hver natt i vedlikeholdsvinduet. Filmene og seriene kopieres ikke."
            checked={s.backupEnabled}
            onChange={(v) => set('backupEnabled', v)}
          />
        </div>
        <Disclosure title="Sletting av mediefiler" description="Avansert">
          <FeatureCard
            icon="trash"
            title="Tillat sletting av media"
            text="Administratorer kan slette filer fra disken i appene og på web."
            checked={s.allowMediaDeletion}
            onChange={(v) => set('allowMediaDeletion', v)}
          />
        </Disclosure>
      </>
    );
  else if (step === 'ferdig')
    body = (
      <>
        <Head
          n={index}
          title="Se over oppsettet"
          text={
            libs.length
              ? 'Skjold skanner bibliotekene nå. Filmer og serier dukker opp på Hjem etter hvert.'
              : 'Du kan legge til biblioteker når du vil, under Innstillinger › Biblioteker.'
          }
        />
        <div className="swz__finalCard">
          {s && <ServerCard s={s} libs={libs} user={user?.displayName || user?.username} studio={studio} visited={visited} current={step} onOpen={open} done />}
        </div>
      </>
    );

  if (user && !user.isAdmin) return <Navigate to="/" replace />;

  const flags = s
    ? [
        markersOn(s.introMarkersMode) || markersOn(s.creditsMarkersMode),
        markersOn(s.trickplayMode),
        s.autoCollections,
        s.libraryAutoScan,
        s.themeMusicEnabled,
        s.backupEnabled,
      ]
    : [];
  const status: Partial<Record<StepId, string>> = {
    server: s?.serverName,
    biblioteker: libs.map((l) => l.name).join(', ') || 'Ingen mapper valgt',
    avspilling: s?.disableVideoTranscoding
      ? 'Originalvideo'
      : s?.hwAccel === 'none'
        ? 'Prosessoren'
        : HW_LABEL[s?.hwAccel ?? ''] || 'Automatisk',
    metadata: subtitles ? 'OpenSubtitles' : 'Lokale tekster',
    funksjoner: flags.filter(Boolean).length + ' av 6 på',
    tilgang: studio ? 'Logg inn med Skjold OS' : linked ? 'Enhet godkjent' : 'Koble til med kode',
    ferdig: 'Se over valgene',
  };
  const next = steps[index + 1]?.id ?? 'fullfort';
  const current = index + 1;
  return (
    <div className="onb set swz">
      <div className="swz__art" aria-hidden="true">
        {[0, 1].map((k) => (
          <svg key={k} viewBox="155 244 745 540">
            {['#ffb83b', '#fa695e', '#de4b9e', '#9561ff', '#6751da'].map((fill, j) => (
              <path
                key={j}
                transform={'translate(' + j * 62 + ' 0)'}
                fill={fill}
                stroke="#ffffff30"
                d="M190 322Q190 262 242 293L559 481Q610 512 559 543L242 731Q190 762 190 702Z"
              />
            ))}
          </svg>
        ))}
      </div>
      <header className="swz__top">
        <BrandWordmark height={26} />
        <button className="swz__server" disabled={!s || saving} onClick={() => open('server')}>
          <AIcon name="server" size={16} />
          {s?.serverName || 'Server'}
          {studio ? ' · Skjold OS' : ''}
        </button>
      </header>
      <div className="swz__layout">
        <nav className={'swz__menu ' + (expanded ? 'expanded' : '')} aria-label="Serveroppsett">
          <button className="swz__mobile" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            Alle steg · {steps[index]?.label ?? 'Server'} <AIcon name="chevron" size={16} />
          </button>
          <div className="swz__progress">
            <span
              style={{
                background:
                  'radial-gradient(circle,#1e192d 59%,transparent 61%),conic-gradient(#f4c86c ' +
                  (100 * current) / steps.length +
                  '%,#ffffff20 0%)',
              }}
            >
              {current}/{steps.length}
            </span>
            <div>
              <b>Sett opp Media</b>
              <small>{studio ? 'Via Skjold OS' : 'Egen installasjon'}</small>
            </div>
          </div>
          {steps.map((x) => (
            <button key={x.id} disabled={!s || saving} aria-current={step === x.id ? 'step' : undefined} onClick={() => open(x.id)}>
              <AIcon name={x.icon} size={20} />
              <span>
                <b>{x.label}</b>
                <small>{status[x.id]}</small>
              </span>
              <AIcon name={visited.has(x.id) && x.id !== step ? 'check' : 'chevron'} size={16} />
            </button>
          ))}
        </nav>
        <main className="swz__main" key={step} aria-busy={saving}>
          <div className="swz__steps">
            {index < 0 ? 'Server' : 'Steg ' + current + ' av ' + steps.length}
            {steps.map((x, j) => (
              <i key={x.id} className={j <= index ? 'lit' : ''} />
            ))}
          </div>
          <fieldset disabled={saving}>{body}</fieldset>
          {!!loadError && (
            <button className="btn" onClick={() => setRetry((x) => x + 1)}>
              Prøv igjen
            </button>
          )}
          {s && (
            <footer className="swz__actions">
              {index > 0 ? (
                <button disabled={saving} onClick={() => open(steps[index - 1].id)}>
                  ← Tilbake
                </button>
              ) : index === 0 && studio ? (
                <button disabled={saving} onClick={() => open('server')}>
                  Server
                </button>
              ) : null}
              {step !== 'ferdig' && !(step === 'biblioteker' && libs.length > 0) && (
                <button disabled={saving} onClick={() => move(next, true)}>
                  Hopp over
                </button>
              )}
              <button className="swz__continue" disabled={saving} onClick={() => move(next)}>
                {saving ? 'Lagrer …' : step === 'ferdig' ? 'Åpne Media' : 'Fortsett　→'}
              </button>
            </footer>
          )}
          {step === 'ferdig' && (
            <Link className="swz__link" to="/settings/server/generelt">
              Åpne innstillingene
            </Link>
          )}
        </main>
      </div>
    </div>
  );
}
/**
 * «Serverkortet»: et ID-kort for serveren som fylles ut steg for steg. Linjene for steg du ikke har vært på ennå er
 * stiplet; trykk på en utfylt linje for å gå tilbake til steget.
 */
function ServerCard({
  s,
  libs,
  user,
  studio,
  visited,
  current,
  onOpen,
  done,
}: {
  s: AdminSettings;
  libs: WizLib[];
  user?: string;
  studio: boolean;
  visited: Set<StepId>;
  current: StepId;
  onOpen: (id: StepId) => void;
  done?: boolean;
}) {
  const features = [
    (markersOn(s.introMarkersMode) || markersOn(s.creditsMarkersMode)) && 'Hopp over intro',
    markersOn(s.trickplayMode) && 'Forhåndsbilder',
    s.libraryAutoScan && 'Autoskann',
    s.autoCollections && 'Samlinger',
    s.themeMusicEnabled && 'Temamusikk',
    s.backupEnabled && 'Sikkerhetskopi',
  ].filter(Boolean) as string[];
  const lines: { id: StepId; icon: AIconName; label: string; value: ReactNode }[] = [
    { id: 'konto', icon: 'user', label: 'Administrator', value: user ?? '—' },
    {
      id: 'avspilling',
      icon: 'cpu',
      label: 'Transkoding',
      value: s.disableVideoTranscoding ? 'Ikke video' : s.hwAccel !== 'none' ? HW_LABEL[s.hwAccel] : 'Prosessoren',
    },
    {
      id: 'biblioteker',
      icon: 'library',
      label: 'Biblioteker',
      value: libs.length ? (
        <span className="swz__tags">
          {libs.map((l) => (
            <i key={l.id}>{l.name}</i>
          ))}
        </span>
      ) : (
        'Ingen ennå'
      ),
    },
    {
      id: 'metadata',
      icon: 'subtitles',
      label: 'Språk',
      value: `${LANGS.find(([v]) => v === s.metadataLanguage)?.[1] ?? s.metadataLanguage} · ${s.subtitleLanguages || 'nor'}`,
    },
    {
      id: 'tilgang',
      icon: 'globe',
      label: 'Utenfra',
      value: studio ? 'Styres i Skjold OS' : s.remoteUrl ? s.remoteUrl.replace(/^https?:\/\//, '') : s.cloudPairedAt ? 'Skjold Cloud' : 'Bare hjemme',
    },
    { id: 'funksjoner', icon: 'sliders', label: 'Funksjoner', value: features.length ? features.join(' · ') : 'Ingen' },
  ];
  return (
    <div className={`swz__card ${done ? 'is-done' : ''}`}>
      <div className="swz__cardHead">
        <span className="swz__cardKicker">Serverkort</span>
        <button
          type="button"
          className="swz__cardName"
          onClick={() => onOpen('server')}
          aria-current={current === 'server' ? 'step' : undefined}
        >
          {s.serverName || 'Skjold'}
        </button>
        <code>{studio ? window.location.host : s.remoteUrl ? s.remoteUrl.replace(/^https?:\/\//, '') : 'bare på hjemmenettet'}</code>
        {done && <span className="swz__stamp">Klar</span>}
      </div>
      <ul>
        {lines.map((l) => {
          const known = done || visited.has(l.id) || l.id === current;
          return (
            <li key={l.id} className={`${known ? 'is-known' : ''} ${l.id === current ? 'is-current' : ''}`}>
              <button type="button" disabled={l.id === 'konto' || !known} onClick={() => onOpen(l.id)}>
                <AIcon name={l.icon} size={15} />
                <span>{l.label}</span>
                <b>{known ? l.value : ''}</b>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Choice({
  on,
  icon,
  title,
  text,
  badge,
  onClick,
}: {
  on: boolean;
  icon: AIconName;
  title: string;
  text: string;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" role="radio" aria-checked={on} className={`swz__choice ${on ? 'is-on' : ''}`} onClick={onClick}>
      <span className="swz__choiceIcon">
        <AIcon name={icon} size={20} />
      </span>
      <b>{title}</b>
      <span>{text}</span>
      {badge && (
        <em>
          <AIcon name="check" size={12} /> {badge}
        </em>
      )}
    </button>
  );
}

function FeatureCard({
  icon,
  title,
  text,
  checked,
  disabled,
  onChange,
}: {
  icon: AIconName;
  title: string;
  text: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div
      className={`swz__feature ${checked && !disabled ? 'is-on' : ''} ${disabled ? 'is-off' : ''}`}
      onClick={() => !disabled && onChange(!checked)}
    >
      {['play', 'layers', 'scan', 'grid', 'pulse', 'shield'].includes(icon) ? (
        <img alt="" src={'/oppsett/' + icon + '.svg'} width="58" height="58" />
      ) : (
        <AIcon name={icon} size={24} />
      )}
      <div>
        <b>{title}</b>
        <span>{text}</span>
      </div>
      <span onClick={(e) => e.stopPropagation()}>
        <Toggle label={title} checked={checked} disabled={disabled} onChange={onChange} />
      </span>
    </div>
  );
}

function BigField({ icon, label, help, children }: { icon: AIconName; label: string; help?: string; children: ReactNode }) {
  return (
    <div className="swz__field">
      <span className="swz__fieldLabel">
        <AIcon name={icon} size={15} /> {label}
      </span>
      {children}
      {help && <small>{help}</small>}
    </div>
  );
}

function Head({ title, text }: { n: number; title: string; text: ReactNode }) {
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

function LibraryEditor({
  editing,
  libs,
  onAdded,
  onClose,
}: {
  editing: WizLib | 'movies' | 'shows';
  libs: WizLib[];
  onAdded: (lib: WizLib) => void;
  onClose: () => void;
}) {
  const notify = useToast();
  const original = typeof editing === 'string' ? null : editing;
  const type = typeof editing === 'string' ? editing : editing.type;
  const [name, setName] = useState(original?.name ?? (type === 'shows' ? 'Serier' : 'Filmer'));
  const [paths, setPaths] = useState<string[]>(original?.paths ?? ['']);
  const [browse, setBrowse] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const clean = paths.map((p) => p.trim()).filter(Boolean);
  const fallbackName = type === 'shows' ? 'Serier' : 'Filmer';

  const add = async () => {
    if (!clean.length) return notify('Velg minst én mappe.', 'error');
    const used = new Set(
      libs
        .filter((l) => l.id !== original?.id)
        .flatMap((l) => l.paths)
        .map((p) => p.replace(/\/+$/, '')),
    );
    for (const path of clean) {
      const key = path.replace(/\/+$/, '');
      if (!key || used.has(key)) return notify('Velg en mappe som ikke er lagt til fra før.', 'error');
      used.add(key);
    }
    setBusy(true);
    try {
      const lib = original
        ? await api.updateLibrary(original.id, { name: name.trim() || fallbackName, paths: clean })
        : await api.createLibrary({ name: name.trim() || fallbackName, type, paths: clean });
      onAdded({ id: original?.id ?? lib.id, name: name.trim() || fallbackName, type, paths: clean });
      notify(original ? 'Biblioteket er oppdatert' : 'Biblioteket er lagt til', 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={original ? 'Endre bibliotek' : 'Nytt bibliotek for ' + fallbackName.toLowerCase()}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="set swz__new">
        <label className="swz__lbl">Navn</label>
        <TextField wide label="Navn" value={name} onChange={setName} placeholder={fallbackName} />
        <label className="swz__lbl">Mapper</label>
        {paths.map((p, i) => (
          <div key={i} className="swz__path">
            <AIcon name="library" size={16} />
            <TextField
              wide
              mono
              label={`Mappe ${i + 1}`}
              value={p}
              onChange={(v) => setPaths((x) => x.map((y, j) => (j === i ? v : y)))}
              placeholder={type === 'shows' ? '/media/serier' : '/media/filmer'}
            />
            <button type="button" className="swz__link" onClick={() => setBrowse(i)}>
              Bla gjennom
            </button>
            {paths.length > 1 && (
              <button
                type="button"
                className="swz__link"
                aria-label="Fjern mappen"
                onClick={() => setPaths((x) => x.filter((_, j) => j !== i))}
              >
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
            {busy ? 'Legger til …' : original ? 'Lagre' : 'Legg til bibliotek'}
          </button>
        </div>
        {browse !== null && (
          <FolderBrowser
            shortcuts={libs.flatMap((l) => l.paths)}
            initial={paths[browse] || undefined}
            onClose={() => setBrowse(null)}
            onPick={(path) => {
              setPaths((x) => x.map((y, j) => (j === browse ? path : y)));
              setBrowse(null);
            }}
          />
        )}
      </div>
    </Modal>
  );
}

function OpenSubtitles({
  s,
  set,
  open,
  setOpen,
  onTest,
}: {
  s: AdminSettings;
  set: <K extends keyof AdminSettings>(k: K, v: AdminSettings[K]) => void;
  open: boolean;
  setOpen: (v: boolean) => void;
  onTest: () => void;
}) {
  return (
    <div className="agroup">
      <Row label="OpenSubtitles" help="Krever API-nøkkel for søk. Slår du av og lagrer, fjernes nøkkelen og kontodetaljene.">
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
          <Row label="API-nøkkel" help="Lag en under «API consumers» på kontoen din.">
            <TextField mono secret label="API-nøkkel" value={s.openSubtitlesApiKey} onChange={(v) => set('openSubtitlesApiKey', v)} />
          </Row>
          <button className="swz__link" disabled={!s.openSubtitlesApiKey} onClick={onTest}>
            Lagre og test tilkobling
          </button>
        </>
      )}
    </div>
  );
}

/**
 * Bak Skjold OS slipper porten bare inn enheter som er logget inn der. Koden og adressene fra Media selv virker ikke,
 * for Media står i en privat beholder.
 */
function AccessViaOS({ n }: { n: number }) {
  return (
    <>
      <img src="/oppsett/devices.svg" alt="" style={{ float: 'right', width: 'min(16%, 82px)', marginLeft: 12 }} />
      <Head n={n} title="Koble til enheter" text="Åpne Media på enheten og logg inn med Skjold OS-kontoen din. Tilgang styres i Skjold OS." />
      <div className="swz__routes">
        <div className="swz__route">
          <span className="swz__choiceIcon">
            <AIcon name="globe" size={18} />
          </span>
          <b>Adressen til Media</b>
          <span>Den samme adressen som du bruker nå.</span>
          <code className="swz__addr">{window.location.origin}</code>
        </div>
      </div>
    </>
  );
}

function Access({ n, s, onLinked }: { n: number; s: AdminSettings; onLinked: () => void }) {
  const [local, setLocal] = useState<LocalAddressInfo | 'ukjent' | null>(null);
  useEffect(() => {
    admin.localAddress().then(setLocal, () => setLocal('ukjent'));
  }, []);
  const lan = local === 'ukjent' ? null : local?.url ?? local?.urls[0] ?? null;
  return (
    <>
      <img src="/oppsett/devices.svg" alt="" style={{ float: 'right', width: 'min(16%, 82px)', marginLeft: 12 }} />
      <Head
        n={n}
        title="Koble til enheter"
        text="Skjold Media finnes for iPhone, iPad, Mac, Apple TV og Android. Hjemme finner appene serveren selv. Utenfra går de via Skjold Cloud eller den offentlige adressen."
      />
      <div className="swz__routes">
        <div className="swz__route">
          <span className="swz__choiceIcon">
            <AIcon name="home" size={18} />
          </span>
          <b>Hjemme</b>
          <span>Den lokale adressen. Brukes også til casting.</span>
          <code className="swz__addr">{lan ?? (local ? 'Fant ingen lokal adresse' : 'Finner adressen …')}</code>
        </div>
        <div className="swz__route">
          <span className="swz__choiceIcon">
            <AIcon name="globe" size={18} />
          </span>
          <b>Utenfra</b>
          <span>
            {s.remoteUrl
              ? 'Den offentlige adressen du valgte.'
              : s.cloudPairedAt
                ? 'Koblet til Skjold Cloud.'
                : 'Ikke satt opp ennå. Skjold Cloud gir tilgang uten å åpne porter.'}
          </span>
          {s.remoteUrl ? (
            <code className="swz__addr">{s.remoteUrl}</code>
          ) : s.cloudPairedAt ? (
            <span className="swz__ok">
              <AIcon name="check" size={14} /> Skjold Cloud
            </span>
          ) : (
            <Link className="swz__link" to="/settings/server/fjerntilgang">
              Sett opp <AIcon name="arrowUpRight" size={13} />
            </Link>
          )}
        </div>
      </div>
      <LinkDevicePage embedded onLinked={onLinked} />
    </>
  );
}
