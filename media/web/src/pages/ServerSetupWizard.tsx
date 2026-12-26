// Oppsettveiviseren (/oppsett): kommer rett etter at administratoren er opprettet, og kan kjøres igjen fra
// Innstillinger › Server › Generelt. Skjolds egen vri (12.12.2026): fremdriften er en vifte av blader øverst (som
// Vifte-merket), ett tema per steg med store valgkort, og «Serverkortet» til høyre som fylles ut mens du svarer – trykk
// på en linje for å gå tilbake til steget. Knappene ligger i en flytende kapsel nederst. «Fortsett» lagrer og
// «Hopp over» går videre uten å lagre. Alt her finnes også i Innstillinger. Bakgrunnen er den samme som oppsett og
// innlogging (CLAUDE.md regel 3).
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

const STEPS: { id: StepId; label: string; icon: AIconName }[] = [
  { id: 'konto', label: 'Konto', icon: 'user' },
  { id: 'server', label: 'Server', icon: 'server' },
  { id: 'avspilling', label: 'Avspilling', icon: 'cpu' },
  { id: 'biblioteker', label: 'Biblioteker', icon: 'library' },
  { id: 'metadata', label: 'Metadata og undertekster', icon: 'subtitles' },
  { id: 'tilgang', label: 'Tilgang og apper', icon: 'globe' },
  { id: 'funksjoner', label: 'Funksjoner', icon: 'sliders' },
  { id: 'ferdig', label: 'Ferdig', icon: 'check' },
];
/** Bladfargene i fremdriftsviften – de samme som i Vifte-merket, fra gull til blågrønt. */
const BLADES = ['#F0C46A', '#E9975E', '#E0705A', '#C85A84', '#B04A9A', '#8E6BD8', '#7A8CFF', '#5FB3A1'];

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
  const canOpen = (id: StepId) => id !== 'konto' && (visited.has(id) || id === step);

  const goTo = (id: StepId) => {
    setVisited((v) => new Set(v).add(step));
    setStep(id);
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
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

  const caps = sys?.capabilities;
  const foundHw = caps?.ready ? HW_KINDS.filter((k) => caps.encoders[k]) : [];

  let body: ReactNode = null;
  if (loadError) body = <p className="swz__error">Fikk ikke hentet innstillingene: {errorMessage(loadError)}</p>;
  else if (!s) body = <p className="swz__muted">Henter innstillingene …</p>;
  else if (step === 'server')
    body = (
      <>
        <Head n={index} title="Gi serveren et navn" text="Det folk ser når de logger inn, og adressen appene bruker for å nå deg." />
        <div className="swz__fields">
          <BigField icon="server" label="Servernavn" help="Vises på innloggingen og i appene.">
            <TextField label="Servernavn" value={s.serverName} onChange={(v) => set('serverName', v)} placeholder="Skjold" autoFocus />
          </BigField>
          <BigField icon="globe" label="Offentlig adresse" help="Adressen folk åpner i nettleseren utenfra. Brukes også i lenker og varsler. Tomt = bare hjemme eller via Skjold Cloud.">
            <TextField mono label="Offentlig adresse" value={s.remoteUrl} onChange={(v) => set('remoteUrl', v)} placeholder="https://media.eksempel.no" />
          </BigField>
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
        <Head n={index} title="Hvem gjør om videoen?" text="Når en enhet ikke kan spille en fil som den er, gjør Skjold den om underveis. En grafikkbrikke gjør det billig, uten tar prosessoren jobben." />
        <div className="swz__choices" role="radiogroup" aria-label="Videotranskoding">
          <Choice
            on={mode === 'gpu'}
            icon="bolt"
            title="Grafikkbrikken"
            text="Raskest og sparer strøm. Anbefalt når serveren har en."
            badge={foundHw.length ? `Fant ${foundHw.map((k) => HW_LABEL[k]).join(', ')}` : undefined}
            onClick={() => pickMode('gpu')}
          />
          <Choice on={mode === 'cpu'} icon="cpu" title="Bare prosessoren" text="Virker overalt, men bruker mer kraft på 4K." onClick={() => pickMode('cpu')} />
          <Choice on={mode === 'off'} icon="stop" title="Ikke gjør om video" text="Filene spilles som de er. Lyd og pakking gjøres fortsatt om." onClick={() => pickMode('off')} />
        </div>
        {mode === 'gpu' && (
          <div className="swz__sub">
            <span className="swz__subLabel">Hvilken brikke?</span>
            <div className="swz__chips">
              {HW_KINDS.map((k) => (
                <button key={k} type="button" className={`swz__chip ${s.hwAccel === k ? 'is-on' : ''}`} aria-pressed={s.hwAccel === k} onClick={() => set('hwAccel', k)}>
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
                <button key={v} type="button" role="radio" aria-checked={s.transcodeQuality === v} className={s.transcodeQuality === v ? 'is-on' : ''} onClick={() => set('transcodeQuality', v)}>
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
        <Head n={index} title="Legg til mediene dine" text="Pek Skjold på mappene der filene ligger. Hvert bibliotek har én type innhold og skannes av seg selv." />
        {libs.length > 0 && (
          <div className="swz__shelf">
            {libs.map((l) => (
              <div key={l.id} className={`swz__spine is-${l.type === 'shows' ? 'shows' : 'movies'}`}>
                <AIcon name={l.type === 'shows' ? 'tv' : 'film'} size={20} />
                <b>{l.name}</b>
                <small>{l.paths.join(' · ')}</small>
              </div>
            ))}
          </div>
        )}
        <NewLibrary first={!libs.length} onAdded={(l) => setLibs((x) => [...x, l])} />
      </>
    );
  else if (step === 'metadata') {
    const other = !QUICK_LANGS.includes(s.metadataLanguage);
    body = (
      <>
        <Head n={index} title="Hvilket språk vil du ha?" text="Skjold henter omslag, beskrivelser og rollelister av seg selv. Mangler en fil undertekster på språket du vil ha, kan Skjold hente dem." />
        <div className="swz__sub">
          <span className="swz__subLabel">Titler og beskrivelser</span>
          <div className="swz__chips">
            {QUICK_LANGS.map((v) => (
              <button key={v} type="button" className={`swz__chip ${s.metadataLanguage === v ? 'is-on' : ''}`} aria-pressed={s.metadataLanguage === v} onClick={() => set('metadataLanguage', v)}>
                {LANGS.find(([x]) => x === v)?.[1]}
              </button>
            ))}
            <span className={`swz__chipSelect ${other ? 'is-on' : ''}`}>
              <Select
                label="Annet språk"
                value={other ? s.metadataLanguage : ''}
                onChange={(v) => v && set('metadataLanguage', v)}
                options={[{ value: '', label: 'Annet språk …', disabled: true }, ...LANGS.filter(([v]) => !QUICK_LANGS.includes(v)).map(([v, l]) => ({ value: v as string, label: l as string }))]}
              />
            </span>
          </div>
        </div>
        <div className="swz__fields">
          <BigField icon="subtitles" label="Undertekstspråk" help="Språkkoder i rekkefølge, f.eks. nor,eng.">
            <TextField mono label="Undertekstspråk" value={s.subtitleLanguages} onChange={(v) => set('subtitleLanguages', v)} placeholder="nor,eng" />
          </BigField>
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
  } else if (step === 'tilgang') body = <Access n={index} s={s} />;
  else if (step === 'funksjoner')
    body = (
      <>
        <Head n={index} title="Slå på det du vil ha" text="Alt kan endres senere i Innstillinger." />
        <div className="swz__features">
          <FeatureCard
            icon="play"
            title="Hopp over intro og rulletekst"
            text="Skjold finner introer og rulletekster. Bruker prosessoren når nye episoder kommer."
            checked={markersOn(s.introMarkersMode) || markersOn(s.creditsMarkersMode)}
            onChange={(v) => setDraft((d) => ({ ...d, introMarkersMode: v ? 'scheduledAndAdded' : 'never', creditsMarkersMode: v ? 'scheduledAndAdded' : 'never' }))}
          />
          <FeatureCard icon="grid" title="Forhåndsbilder i tidslinjen" text="Små bilder når du spoler. Lages om natten og når nye filer kommer." checked={markersOn(s.trickplayMode)} onChange={(v) => set('trickplayMode', v ? 'scheduledAndAdded' : 'never')} />
          <FeatureCard icon="scan" title="Skann automatisk" text="Nye filer dukker opp av seg selv når de legges i mappene." checked={s.libraryAutoScan} onChange={(v) => set('libraryAutoScan', v)} />
          <FeatureCard icon="layers" title="Lag samlinger" text="Filmserier samles, f.eks. alle filmene i en trilogi." checked={s.autoCollections} onChange={(v) => set('autoCollections', v)} />
          <FeatureCard icon="pulse" title="Temamusikk" text="Spiller seriens kjenningsmelodi lavt på detaljsiden." checked={s.themeMusicEnabled} onChange={(v) => set('themeMusicEnabled', v)} />
          <FeatureCard icon="shield" title="Sikkerhetskopi av databasen" text="Hver natt i vedlikeholdsvinduet. Filmene og seriene kopieres ikke." checked={s.backupEnabled} onChange={(v) => set('backupEnabled', v)} />
          <FeatureCard icon="trash" title="Tillat sletting av media" text="Administratorer kan slette filer fra disken i appene og på web." checked={s.allowMediaDeletion} onChange={(v) => set('allowMediaDeletion', v)} />
        </div>
      </>
    );
  else if (step === 'ferdig')
    body = (
      <>
        <Head n={index} title="Alt er klart" text={libs.length ? 'Skjold skanner bibliotekene nå. Filmer og serier dukker opp på Hjem etter hvert.' : 'Du kan legge til biblioteker når du vil, under Innstillinger › Biblioteker.'} />
        <div className="swz__finalCard">{s && <ServerCard s={s} libs={libs} user={user?.username} visited={visited} current={step} onOpen={(id) => canOpen(id) && setStep(id)} done />}</div>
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
      <header className="swz__top">
        <BrandWordmark height={20} />
        <ol className="swz__fan" aria-label={`Steg ${index + 1} av ${STEPS.length}: ${STEPS[index].label}`}>
          {STEPS.map((x, i) => {
            const state = x.id === step ? 'is-current' : visited.has(x.id) ? 'is-done' : '';
            return (
              <li key={x.id} className={state} style={{ ['--blade' as string]: BLADES[i] }}>
                <button type="button" disabled={!canOpen(x.id)} onClick={() => setStep(x.id)} title={x.label} aria-label={x.label} aria-current={x.id === step ? 'step' : undefined} />
              </li>
            );
          })}
        </ol>
        <span className="swz__count">
          {String(index + 1).padStart(2, '0')} / {String(STEPS.length).padStart(2, '0')}
        </span>
      </header>
      <div className={`swz__grid ${step === 'ferdig' ? 'is-final' : ''}`}>
        <main className="swz__main" key={step}>
          {body}
          {hint[step] && <p className="swz__hint">{hint[step]}</p>}
        </main>
        {step !== 'ferdig' && s && (
          <aside className="swz__aside" aria-label="Serverkortet">
            <ServerCard s={s} libs={libs} user={user?.username} visited={visited} current={step} onOpen={(id) => canOpen(id) && setStep(id)} />
          </aside>
        )}
      </div>
      <div className="swz__dock" role="toolbar" aria-label="Veiviseren">
        {step === 'ferdig' ? (
          <>
            <Link className="swz__skip" to="/settings/server/generelt">
              Åpne innstillingene
            </Link>
            <button type="button" className="swz__cta" onClick={() => navigate('/', { replace: true })}>
              Gå til Skjold <AIcon name="arrowUpRight" size={16} />
            </button>
          </>
        ) : (
          <>
            <button type="button" className="swz__back" onClick={back} disabled={index <= 1} aria-label="Tilbake">
              <AIcon name="chevronLeft" size={18} />
            </button>
            <button type="button" className="swz__skip" onClick={skip}>
              Hopp over
            </button>
            <button type="button" className="swz__cta" onClick={saveAndNext} disabled={saving || !s}>
              {saving ? 'Lagrer …' : 'Fortsett'} {!saving && <AIcon name="chevron" size={16} />}
            </button>
          </>
        )}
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
  visited,
  current,
  onOpen,
  done,
}: {
  s: AdminSettings;
  libs: WizLib[];
  user?: string;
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
    { id: 'metadata', icon: 'subtitles', label: 'Språk', value: `${LANGS.find(([v]) => v === s.metadataLanguage)?.[1] ?? s.metadataLanguage} · ${s.subtitleLanguages || 'nor'}` },
    { id: 'tilgang', icon: 'globe', label: 'Utenfra', value: s.remoteUrl ? s.remoteUrl.replace(/^https?:\/\//, '') : s.cloudPairedAt ? 'Skjold Cloud' : 'Bare hjemme' },
    { id: 'funksjoner', icon: 'sliders', label: 'Funksjoner', value: features.length ? features.join(' · ') : 'Ingen' },
  ];
  return (
    <div className={`swz__card ${done ? 'is-done' : ''}`}>
      <div className="swz__cardHead">
        <span className="swz__cardKicker">Serverkort</span>
        <button type="button" className="swz__cardName" onClick={() => onOpen('server')} aria-current={current === 'server' ? 'step' : undefined}>
          {s.serverName || 'Skjold'}
        </button>
        <code>{s.remoteUrl ? s.remoteUrl.replace(/^https?:\/\//, '') : 'bare på hjemmenettet'}</code>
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

function Choice({ on, icon, title, text, badge, onClick }: { on: boolean; icon: AIconName; title: string; text: string; badge?: string; onClick: () => void }) {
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

function FeatureCard({ icon, title, text, checked, disabled, onChange }: { icon: AIconName; title: string; text: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={`swz__feature ${checked && !disabled ? 'is-on' : ''} ${disabled ? 'is-off' : ''}`} onClick={() => !disabled && onChange(!checked)}>
      <span className="swz__choiceIcon">
        <AIcon name={icon} size={18} />
      </span>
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

function Head({ n, title, text }: { n: number; title: string; text: ReactNode }) {
  return (
    <header className="swz__head">
      <span className="swz__num">{String(n + 1).padStart(2, '0')}</span>
      <h1>{title}</h1>
      <p>{text}</p>
    </header>
  );
}

const LIB_TYPES: { id: 'movies' | 'shows'; label: string; icon: AIconName }[] = [
  { id: 'movies', label: 'Filmer', icon: 'film' },
  { id: 'shows', label: 'Serier', icon: 'tv' },
];

function NewLibrary({ first, onAdded }: { first: boolean; onAdded: (l: WizLib) => void }) {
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
      <div className="swz__newTitle">{first ? 'Første bibliotek' : 'Ett til?'}</div>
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

function Access({ n, s }: { n: number; s: AdminSettings }) {
  const [local, setLocal] = useState<LocalAddressInfo | null>(null);
  useEffect(() => {
    admin.localAddress().then(setLocal, () => {});
  }, []);
  const lan = local?.url ?? local?.urls[0] ?? null;
  return (
    <>
      <Head n={n} title="Slik når appene deg" text="Skjold Media finnes for iPhone, iPad, Mac, Apple TV og Android. Hjemme finner appene serveren selv. Utenfra går de via Skjold Cloud eller den offentlige adressen." />
      <div className="swz__routes">
        <div className="swz__route">
          <span className="swz__choiceIcon">
            <AIcon name="home" size={18} />
          </span>
          <b>Hjemme</b>
          <span>Den lokale adressen. Brukes også til casting.</span>
          <code className="swz__addr">{lan ?? 'Finner adressen …'}</code>
        </div>
        <div className="swz__route">
          <span className="swz__choiceIcon">
            <AIcon name="globe" size={18} />
          </span>
          <b>Utenfra</b>
          <span>{s.remoteUrl ? 'Den offentlige adressen du valgte.' : s.cloudPairedAt ? 'Koblet til Skjold Cloud.' : 'Ikke satt opp ennå. Skjold Cloud gir tilgang uten å åpne porter.'}</span>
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
        <div className="swz__route">
          <span className="swz__choiceIcon">
            <AIcon name="tv" size={18} />
          </span>
          <b>TV eller ny enhet</b>
          <span>Vis koden fra appen her, så slipper du å skrive passord på fjernkontrollen.</span>
          <Link className="swz__link" to="/link">
            Koble til en enhet <AIcon name="arrowUpRight" size={13} />
          </Link>
        </div>
      </div>
    </>
  );
}
