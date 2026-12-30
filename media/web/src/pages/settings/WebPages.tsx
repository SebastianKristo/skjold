// «Denne nettleseren» (Skjold Web): Utseende, Avspilling, Undertekster. Most choices are stored in the browser; languages,
// autoplay, «Hopp over» and «Fortsett» are account preferences (they follow you to the apps), and a fixed quality is saved on
// the account too.
import { useEffect, useMemo, useState } from 'react';
import type { Preferences, QualityId, SkipMode, SubtitleMode } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../components/Toast';
import { LANGUAGE_CHOICES } from '../../utils/format';
import { errorMessage } from '../../utils/hooks';
import { getWebPrefs, setWebPrefs, type WebPrefs, type WebQuality } from '../../utils/webPrefs';
import { APill, Page, Row, SaveBar, Section, Select, Toggle, useShowAdvanced } from './ui';
import { subtitleStyle, SUB_BG, SUB_SIZE } from './subtitleStyle';
import { comfortPrefs } from '../../player/comfort';
import { ACCENT_THEMES, accentById, applyAccent, showAccent } from '../../utils/accent';

type AccountPrefs = Pick<
  Preferences,
  | 'autoPlayNext'
  | 'audioLanguage'
  | 'preferSDH'
  | 'subtitleFallbacks'
  | 'subtitleLanguage'
  | 'subtitleMode'
  | 'skipIntro'
  | 'skipRecap'
  | 'skipCredits'
  | 'skipCommercials'
  | 'stillWatchingAfter'
  | 'resumeRewind'
>;

/** One draft for the browser prefs and the account prefs shown on a page. */
function useWebForm() {
  const { user, updatePreferences } = useAuth();
  const notify = useToast();
  const initialAccount: AccountPrefs = useMemo(() => {
    const p = user!.preferences;
    // comfortPrefs: standardverdier (og den gamle «Hopp over intro automatisk») også mot en eldre server
    return { autoPlayNext: p.autoPlayNext, audioLanguage: p.audioLanguage, subtitleLanguage: p.subtitleLanguage, preferSDH: !!p.preferSDH, subtitleFallbacks: p.subtitleFallbacks ?? [], subtitleMode: p.subtitleMode, ...comfortPrefs(p) };
  }, [user]);
  const [base, setBase] = useState({ web: getWebPrefs(), acc: initialAccount });
  const [web, setWeb] = useState<WebPrefs>(base.web);
  const [acc, setAcc] = useState<AccountPrefs>(initialAccount);
  const [saving, setSaving] = useState(false);
  useEffect(() => setBase((b) => ({ ...b, acc: initialAccount })), [initialAccount]);
  const dirty = JSON.stringify(web) !== JSON.stringify(base.web) || JSON.stringify(acc) !== JSON.stringify(base.acc);

  const save = async () => {
    setSaving(true);
    try {
      const patch: Partial<Preferences> = {};
      for (const k of Object.keys(acc) as (keyof AccountPrefs)[]) if (JSON.stringify(acc[k]) !== JSON.stringify(base.acc[k])) (patch as Record<string, unknown>)[k] = acc[k];
      // An explicit quality is also stored on the account (used by the apps); «Auto» stays per browser.
      if (web.qualityHome !== base.web.qualityHome && web.qualityHome !== 'auto') patch.qualityWifi = web.qualityHome as QualityId;
      if (web.qualityAway !== base.web.qualityAway && web.qualityAway !== 'auto') patch.qualityCellular = web.qualityAway as QualityId;
      if (Object.keys(patch).length) await updatePreferences(patch);
      setWebPrefs(web);
      setBase({ web, acc });
      notify('Endringene er lagret', 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    setWeb(base.web);
    setAcc(base.acc);
    notify('Endringene er forkastet', 'info');
  };
  return {
    web,
    acc,
    w: <K extends keyof WebPrefs>(k: K, v: WebPrefs[K]) => setWeb((x) => ({ ...x, [k]: v })),
    a: <K extends keyof AccountPrefs>(k: K, v: AccountPrefs[K]) => setAcc((x) => ({ ...x, [k]: v })),
    bar: <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />,
  };
}

const ACCOUNT = <APill>Kontoen</APill>;

/* ───────────────────────────── Generelt */
export function WebGeneralPage() {
  const { system } = useAuth();
  const f = useWebForm();
  return (
    <Page title="Utseende" description="Farger og visning i denne nettleseren, og versjonen du bruker. Fargetemaet følger kontoen din." advanced>
      <Section title="Fargetema" description={<>Aksentfargen på knapper, markeringer og fremdrift. Lagres på {ACCOUNT}, så appene kan følge etter.</>} plain>
        <AccentPicker />
      </Section>
      <Section title="Visning">
        <Row label="Tidsformat" help="Klokkeslett i spilleren, aktivitet og logger.">
          <Select label="Tidsformat" value={f.web.timeFormat} onChange={(v) => f.w('timeFormat', v)} options={[{ value: '24h', label: '24 timer (21:30)' }, { value: '12h', label: '12 timer (9:30 PM)' }]} />
        </Row>
        <Row label="Husk valgt fane" help="Åpner Anbefalt, Bibliotek eller Kategorier slik du sist forlot hvert bibliotek.">
          <Toggle checked={f.web.rememberTab} onChange={(v) => f.w('rememberTab', v)} label="Husk valgt fane" />
        </Row>
      </Section>
      <Section title="Om denne nettleseren">
        <Row label="Skjold Web" help={navigator.userAgent}>
          <span className="num a-muted">{import.meta.env.MODE === 'production' ? 'produksjon' : import.meta.env.MODE}</span>
        </Row>
        <Row label={system?.name ?? 'Server'} help={system?.isRemote ? 'Du er koblet til utenfra (via internett).' : 'Du er på samme nettverk som serveren.'}>
          <span className="num a-muted">{system?.version ?? '–'}</span>
        </Row>
        <Row label="Loggnivå" help="Hva Skjold Web skriver til nettleserens konsoll ved feilsøking." advanced>
          <Select
            label="Loggnivå"
            value={f.web.logLevel}
            onChange={(v) => f.w('logLevel', v)}
            options={[{ value: 'error', label: 'Bare feil' }, { value: 'warn', label: 'Advarsler' }, { value: 'info', label: 'Info' }, { value: 'debug', label: 'Alt' }]}
          />
        </Row>
      </Section>
      {f.bar}
    </Page>
  );
}

/** Runde fargeprøver med navn. Pek for å forhåndsvise, klikk for å velge (lagres med en gang). */
function AccentPicker() {
  const { user, updatePreferences } = useAuth();
  const notify = useToast();
  const chosen = accentById(user?.preferences.accentTheme).id;
  const [busy, setBusy] = useState<string | null>(null);
  const choose = async (id: string) => {
    if (id === chosen) return;
    applyAccent(id);
    setBusy(id);
    try {
      await updatePreferences({ accentTheme: id });
      notify(`Fargetema: ${accentById(id).name}`, 'success');
    } catch (e) {
      applyAccent(chosen);
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="accent-pick" role="radiogroup" aria-label="Fargetema" onPointerLeave={() => showAccent(busy ?? chosen)}>
      {ACCENT_THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={t.id === chosen}
          className={`accent-pick__item ${t.id === chosen ? 'is-on' : ''}`}
          onClick={() => void choose(t.id)}
          onPointerEnter={() => showAccent(t.id)}
          onFocus={() => showAccent(t.id)}
          onBlur={() => showAccent(busy ?? chosen)}
          disabled={!!busy}
          data-nav
        >
          <span className="accent-pick__swatch" style={{ background: `linear-gradient(145deg, ${t.light}, ${t.base})` }} aria-hidden>
            {t.id === chosen && (
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="rgba(0,0,0,.72)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </span>
          <span className="accent-pick__name">{t.name}</span>
        </button>
      ))}
    </div>
  );
}

/* ───────────────────────────── Avspilling */
/* «Hopp over»: Spør / Automatisk / Av, med én setning om hva valget gjør */
const SKIP_OPTIONS: { value: SkipMode; label: string }[] = [
  { value: 'ask', label: 'Spør' },
  { value: 'auto', label: 'Automatisk' },
  { value: 'off', label: 'Av' },
];
const SKIP_HELP: Record<'skipIntro' | 'skipRecap' | 'skipCredits' | 'skipCommercials', Record<SkipMode, string>> = {
  skipIntro: {
    ask: 'Viser knappen «Hopp over intro» mens introen spilles.',
    auto: 'Hopper over introen med en gang – «Angre» vises i noen sekunder.',
    off: 'Ingen knapp. Introen spilles som vanlig.',
  },
  skipRecap: {
    ask: 'Viser knappen «Hopp over sammendrag» når episoden starter med «tidligere i serien».',
    auto: 'Hopper over sammendraget med en gang – «Angre» vises i noen sekunder.',
    off: 'Ingen knapp. Sammendraget spilles som vanlig.',
  },
  skipCredits: {
    ask: 'Serier viser neste episode når rulleteksten starter. Filmer får «Hopp over rulletekst» og «Hva nå?» til slutt.',
    auto: 'Serier går rett videre til neste episode. Filmer avsluttes når rulleteksten starter.',
    off: 'Rulleteksten spilles. Neste episode vises først de siste 30 sekundene.',
  },
  skipCommercials: {
    ask: 'Viser knappen «Hopp over reklame» i reklamepauser (f.eks. TV-opptak).',
    auto: 'Hopper over reklamepausene – «Angre» vises i noen sekunder.',
    off: 'Ingen knapp. Reklamen spilles, men vises fortsatt på tidslinjen.',
  },
};
const REWIND_OPTIONS = [0, 5, 10, 15, 30].map((n) => ({ value: n, label: n ? `${n} sekunder` : 'Av' }));

const QUALITY_OPTIONS: { value: WebQuality; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'original', label: 'Original' },
  { value: '1080p-20', label: '1080p · 20 Mbps' },
  { value: '1080p-8', label: '1080p · 8 Mbps' },
  { value: '1080p-4', label: '1080p · 4 Mbps' },
  { value: '1080p-2', label: '1080p · 2 Mbps' },
  { value: '720p-2', label: '720p · 2 Mbps' },
];

export function WebPlaybackPage() {
  const { system } = useAuth();
  const f = useWebForm();
  const adv = useShowAdvanced();
  const langs = [{ value: '', label: 'Originalspråk' }, ...LANGUAGE_CHOICES.map((l) => ({ value: l.code, label: l.name }))];
  return (
    <Page title="Avspilling" description="Kvalitet, neste episode, hopp over, lyd og temamusikk. Du kan alltid endre kvaliteten i spilleren." advanced>
      <Section title="Kvalitet">
        <Row label="Kvalitet hjemme" help="På samme nettverk som serveren. Auto bruker kontoens valg (standard Original).">
          <Select label="Kvalitet hjemme" value={f.web.qualityHome} onChange={(v) => f.w('qualityHome', v)} options={QUALITY_OPTIONS} />
        </Row>
        <Row label="Kvalitet utenfra" help={`Via internett eller mobildata. Auto bruker kontoens valg (standard 720p). ${system?.isRemote ? 'Du er utenfra nå.' : 'Du er hjemme nå.'}`}>
          <Select label="Kvalitet utenfra" value={f.web.qualityAway} onChange={(v) => f.w('qualityAway', v)} options={QUALITY_OPTIONS} />
        </Row>
        <Row label="Juster automatisk på tregt nett" help="Går ned én kvalitet når videoen stopper for å laste flere ganger.">
          <Toggle checked={f.web.autoAdjustSlow} onChange={(v) => f.w('autoAdjustSlow', v)} label="Juster automatisk på tregt nett" />
        </Row>
      </Section>
      <Section title="Serier">
        <Row label={<>Spill av neste episode automatisk {ACCOUNT}</>} help="Starter neste episode etter en nedtelling. Etter tre episoder på rad uten at du har trykket på noe, venter spilleren på «Spill av neste».">
          <Toggle checked={f.acc.autoPlayNext} onChange={(v) => f.a('autoPlayNext', v)} label="Spill av neste episode automatisk" />
        </Row>
        {f.acc.autoPlayNext && (
          <Row label="Nedtelling" help="Sekunder før neste episode starter.">
            <Select label="Nedtelling" value={f.web.nextCountdown} onChange={(v) => f.w('nextCountdown', v)} options={[5, 10, 15, 20, 30].map((n) => ({ value: n, label: `${n} sekunder` }))} />
          </Row>
        )}
      </Section>
      <Section title="Hopp over">
        {(
          [
            ['skipIntro', 'Intro'],
            ['skipRecap', 'Sammendrag'],
            ['skipCredits', 'Rulletekst'],
            ['skipCommercials', 'Reklamepauser'],
          ] as const
        ).map(([key, label]) => (
          <Row key={key} label={<>{label} {ACCOUNT}</>} help={SKIP_HELP[key][f.acc[key]]}>
            <Select label={label} value={f.acc[key]} onChange={(v) => f.a(key, v)} options={SKIP_OPTIONS} />
          </Row>
        ))}
      </Section>
      <Section title="Fortsett">
        <Row
          label={<>Spol tilbake når du fortsetter {ACCOUNT}</>}
          help={
            f.acc.resumeRewind
              ? `Starter ${f.acc.resumeRewind} sekunder før der du slapp – også etter mer enn 10 minutters pause.`
              : 'Starter akkurat der du slapp.'
          }
        >
          <Select label="Spol tilbake når du fortsetter" value={f.acc.resumeRewind} onChange={(v) => f.a('resumeRewind', v)} options={REWIND_OPTIONS} />
        </Row>
      </Section>
      <Section title="Lyd">
        <Row label={<>Lydspråk {ACCOUNT}</>} help="Lydsporet som velges når filmen eller episoden har flere.">
          <Select label="Lydspråk" value={f.acc.audioLanguage ?? ''} onChange={(v) => f.a('audioLanguage', v || null)} options={langs} />
        </Row>
      </Section>
      <Section title="Temamusikk">
        <Row label="Spill av temamusikk på detaljsider" help="Temasangen til serien eller filmen spilles lavt når du åpner siden. Høyttalerknappen på siden demper den resten av økten.">
          <Toggle checked={f.web.themeMusic} onChange={(v) => f.w('themeMusic', v)} label="Spill av temamusikk på detaljsider" />
        </Row>
        {f.web.themeMusic && (
          <Row label="Volum" help="I forhold til volumet i spilleren.">
            <Select
              label="Volum for temamusikk"
              value={f.web.themeMusicVolume}
              onChange={(v) => f.w('themeMusicVolume', v)}
              options={[{ value: 'low', label: 'Lav' }, { value: 'medium', label: 'Middels' }, { value: 'high', label: 'Høy' }]}
            />
          </Row>
        )}
      </Section>
      {adv && (
        <Section title="Feilsøking">
          <Row label="Vis avspillingsstatistikk" help="Viser metode, oppløsning, bitrate, buffer og tapte bilder oppå videoen." advanced>
            <Toggle checked={f.web.showStats} onChange={(v) => f.w('showStats', v)} label="Vis avspillingsstatistikk" />
          </Row>
        </Section>
      )}
      {f.bar}
    </Page>
  );
}

/* ───────────────────────────── Undertekster */
const SUB_MODES: { value: SubtitleMode; label: string }[] = [
  { value: 'auto', label: 'Når lyden er på et annet språk' },
  { value: 'always', label: 'Alltid' },
  { value: 'forcedOnly', label: 'Bare tvungne' },
  { value: 'off', label: 'Av' },
];

export function WebSubtitlesPage() {
  const f = useWebForm();
  return (
    <Page title="Undertekster" description="Språk og utseende. Språket gjelder kontoen din; utseendet bare denne nettleseren.">
      <Section title="Språk">
        <Row label={<>Vis undertekster {ACCOUNT}</>} help="Når undertekster slås på av seg selv.">
          <Select label="Vis undertekster" value={f.acc.subtitleMode} onChange={(v) => f.a('subtitleMode', v)} options={SUB_MODES} />
        </Row>
        <Row label={<>Foretrekk tekst for hørselshemmede {ACCOUNT}</>} help="Velg SDH-spor med lydbeskrivelser og navn på den som snakker når de finnes.">
          <Toggle label="Foretrekk SDH" checked={!!f.acc.preferSDH} onChange={v => f.a('preferSDH',v)} />
        </Row>
        <Row label={<>Undertekstspråk {ACCOUNT}</>} help="Språket som velges først.">
          <Select label="Undertekstspråk" value={f.acc.subtitleLanguage ?? ''} onChange={(v) => {
            f.a('subtitleLanguage', v || null);
            f.a('subtitleFallbacks', v ? (f.acc.subtitleFallbacks ?? []).filter(code => code !== v) : []);
          }} options={[{ value: '', label: 'Ingen' }, ...LANGUAGE_CHOICES.map((l) => ({ value: l.code, label: l.name }))]} />
        </Row>
        {f.acc.subtitleLanguage && Array.from({length: Math.min(3, (f.acc.subtitleFallbacks?.length ?? 0) + 1)}, (_, i) => (
          <Row key={i} label={`Reservespråk ${i + 1}`}>
            <Select key={i} label={`Reservespråk ${i + 1}`} value={f.acc.subtitleFallbacks?.[i] ?? ''} onChange={v => {
              const next = [...(f.acc.subtitleFallbacks ?? [])]; if (v) next[i] = v; else next.splice(i,1); f.a('subtitleFallbacks', next);
            }} options={[{value:'',label:'Ingen'}, ...LANGUAGE_CHOICES.filter(l => l.code === f.acc.subtitleFallbacks?.[i] || (l.code !== f.acc.subtitleLanguage && !f.acc.subtitleFallbacks?.includes(l.code))).map(l => ({value:l.code,label:l.name}))]} />
          </Row>
        ))}
      </Section>
      <Section title="Utseende">
        <div className="arow arow--preview">
          <SubtitlePreview prefs={f.web} />
        </div>
        <Row label="Lysstyrke">
          <Select label="Lysstyrke" value={f.web.subtitleBrightness} onChange={v => f.w('subtitleBrightness', v)} options={[{'value': '100', 'label': '100 %'}, {'value': '85', 'label': '85 %'}, {'value': '70', 'label': '70 %'}, {'value': '55', 'label': '55 %'}]} />
        </Row>
        <Row label="Tekstfarge">
          <Select label="Tekstfarge" value={f.web.subtitleInk} onChange={v => f.w('subtitleInk', v)} options={[{'value': 'white', 'label': 'Hvit'}, {'value': 'yellow', 'label': 'Gul'}, {'value': 'cyan', 'label': 'Lyseblå'}]} />
        </Row>
        <Row label="Skrift">
          <Select label="Skrift" value={f.web.subtitleFont} onChange={v => f.w('subtitleFont', v)} options={[{'value': 'sans-serif', 'label': 'Standard'}, {'value': 'serif', 'label': 'Antikva'}, {'value': 'monospace', 'label': 'Fast bredde'}]} />
        </Row>
        <Row label="Størrelse">
          <Select label="Størrelse" value={f.web.subtitleSize} onChange={(v) => f.w('subtitleSize', v)} options={[{ value: 'small', label: 'Liten' }, { value: 'normal', label: 'Normal' }, { value: 'large', label: 'Stor' }, { value: 'xlarge', label: 'Ekstra stor' }]} />
        </Row>
        <Row label="Bakgrunn">
          <Select label="Bakgrunn" value={f.web.subtitleBackground} onChange={(v) => f.w('subtitleBackground', v)} options={[{ value: 'none', label: 'Ingen' }, { value: 'shadow', label: 'Skygge' }, { value: 'translucent', label: 'Halvgjennomsiktig' }, { value: 'solid', label: 'Svart' }]} />
        </Row>
        <Row label="Posisjon">
          <Select label="Posisjon" value={f.web.subtitlePosition} onChange={(v) => f.w('subtitlePosition', v)} options={[{ value: 'bottom', label: 'Nederst' }, { value: 'raised', label: 'Litt høyere' }, { value: 'top', label: 'Øverst' }]} />
        </Row>
      </Section>
      {f.bar}
    </Page>
  );
}

function SubtitlePreview({ prefs }: { prefs: WebPrefs }) {
  const bg = SUB_BG[prefs.subtitleBackground];
  const pos = prefs.subtitlePosition === 'top' ? { top: 16 } : { bottom: prefs.subtitlePosition === 'raised' ? 44 : 16 };
  return (
    <div className="subprev" aria-hidden>
      <span style={{ position: 'absolute', left: 0, right: 0, textAlign: 'center', ...pos }}>
        <span style={{ background: bg.bg, textShadow: bg.shadow, ...subtitleStyle(prefs), padding: '2px 8px', fontWeight: 600, fontSize: 16 * Number(SUB_SIZE[prefs.subtitleSize]) }}>Hei, er det noen her?</span>
      </span>
    </div>
  );
}
