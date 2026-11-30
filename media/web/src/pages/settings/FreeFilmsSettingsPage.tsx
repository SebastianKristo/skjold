// Server › Gratis filmer (docs/GRATIS-FILMER.md): slå modulen på, hvem som ser den, kildene og en valgfri
// YouTube Data API-nøkkel. Av som standard, og bare for administratorer når den slås på.
import { useState } from 'react';
import { freeApi, type FreeDownload, type FreeFolder, type FreeSourceTest } from '../../api/free';
import type { AdminSettings } from '../../api/admin';
import { useToast } from '../../components/Toast';
import { errorMessage, useAsync } from '../../utils/hooks';
import { APill, Button, ButtonLink, Dot, Empty, fmtAgo, fmtBytes, FormBody, Note, NumberField, Page, Row, Section, Seg, Select, TextField, Toggle, usePoll, useSettingsForm } from './ui';

type SourceId = AdminSettings['freeFilmsSources'][number];

const SOURCES: { id: SourceId; label: string; help: string }[] = [
  { id: 'archive', label: 'Internet Archive', help: 'Spillefilmer i offentlig eiendom fra de kuraterte samlingene (klassikere, film noir, skrekk, stumfilm, komedie). Nyere filmer uten fri lisens hoppes over.' },
  { id: 'youtube', label: 'YouTube', help: 'Hele filmer som studioene selv legger ut gratis på sine offisielle kanaler. Spilles i YouTube sin egen spiller.' },
  { id: 'blender', label: 'Blender Studio', help: 'De åpne filmene fra Blender (Big Buck Bunny, Sintel, Tears of Steel, Spring …), CC BY.' },
  { id: 'commons', label: 'Wikimedia Commons', help: 'Kortfilmer og dokumentarer med fri lisens. Opphav og lisens vises på hver film.' },
];

export function FreeFilmsSettingsPage() {
  const f = useSettingsForm();
  const form = f.form;
  const notify = useToast();
  const [tests, setTests] = useState<FreeSourceTest[] | null>(null);
  const [testing, setTesting] = useState(false);

  const save = async () => {
    if (await f.save()) window.dispatchEvent(new Event('skjold:system-refresh'));
  };
  const runTest = async () => {
    setTesting(true);
    try {
      setTests((await freeApi.test()).sources);
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setTesting(false);
    }
  };
  const clear = async () => {
    try {
      await freeApi.clearCache();
      notify('Bufferen er tømt', 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  const sources = form?.freeFilmsSources ?? [];
  const toggleSource = (id: SourceId, on: boolean) => {
    const next = on ? [...new Set([...sources, id])] : sources.filter((s) => s !== id);
    f.set('freeFilmsSources', SOURCES.map((s) => s.id).filter((s) => next.includes(s)));
  };

  return (
    <Page title="Gratis filmer" description="Lovlige gratis filmer fra Internet Archive, offisielle YouTube-kanaler, Blender Studio og Wikimedia Commons. Strømmes rett fra kilden, og kan lastes ned til biblioteket.">
      <FormBody f={{ ...f, save }}>
        {form && (
          <>
            <Section title="Modulen">
              <Row label="Slå på Gratis filmer" help="Av: menypunktet og sidene finnes ikke for noen.">
                <Toggle checked={form.freeFilmsEnabled} onChange={(v) => f.set('freeFilmsEnabled', v)} label="Slå på Gratis filmer" />
              </Row>
              <Row label="Hvem ser Gratis filmer" help="Barneprofiler ser aldri Gratis filmer – kildene har ingen aldersgrenser.">
                <Seg
                  label="Hvem ser Gratis filmer"
                  value={form.freeFilmsVisibility}
                  onChange={(v) => f.set('freeFilmsVisibility', v)}
                  options={[
                    { value: 'admins', label: 'Bare administratorer' },
                    { value: 'all', label: 'Alle brukere' },
                  ]}
                />
              </Row>
              {form.freeFilmsEnabled && (
                <Row label="Åpne Gratis filmer" help="Finnes også under «Mer» i sidemenyen.">
                  <ButtonLink to="/gratis" icon="film">
                    Gå til Gratis filmer
                  </ButtonLink>
                </Row>
              )}
            </Section>

            <Section title="Kilder" description="Bare innhold i offentlig eiendom, med Creative Commons-lisens, eller lagt ut gratis av rettighetshaveren.">
              {SOURCES.map((s) => (
                <Row key={s.id} label={s.label} help={s.help}>
                  <Toggle checked={sources.includes(s.id)} onChange={(v) => toggleSource(s.id, v)} label={s.label} />
                </Row>
              ))}
            </Section>

            {sources.includes('youtube') && (
              <Section title="YouTube" description="Kanalene står i server/src/free/channels.ts og kan endres der. Uten nøkkel brukes de offentlige RSS-strømmene (de siste 15 videoene per kanal).">
                <Row
                  label="YouTube Data API-nøkkel"
                  help={form.youtubeHasKey ? 'En nøkkel er lagret. Skriv en ny for å bytte den, eller tøm feltet for å fjerne den.' : 'Valgfri. Gir lengden på videoene (korte klipp filtreres bort) og søk i kanalene.'}
                >
                  <TextField wide secret saved={!!form.youtubeHasKey} label="YouTube Data API-nøkkel" placeholder="AIza…" value={form.youtubeApiKey ?? ''} onChange={(v) => f.set('youtubeApiKey', v)} />
                </Row>
              </Section>
            )}

            <Section
              title="Last ned til biblioteket"
              description="Administratorer kan laste ned filmer og serier fra Internet Archive, Blender Studio og Wikimedia Commons til bibliotekene. YouTube-filmer kan bare strømmes. Lisensen og kilden skrives i en .nfo ved siden av filen og i kilde.txt."
            >
              <FolderRows form={form} set={f.set} />
              <Row label="Samtidige nedlastinger" help="Én om gangen skåner nettet og kildene.">
                <Seg
                  label="Samtidige nedlastinger"
                  value={String(form.freeDownloadConcurrency ?? 1) as '1' | '2'}
                  onChange={(v) => f.set('freeDownloadConcurrency', Number(v))}
                  options={[
                    { value: '1', label: 'Én' },
                    { value: '2', label: 'To' },
                  ]}
                />
              </Row>
              <Row label="Største fil" help="Større filer lastes ikke ned. Skjold sjekker også at det er nok ledig plass (minst 1 GB igjen).">
                <NumberField label="Største fil" value={form.freeDownloadMaxGb ?? 20} min={1} max={500} unit="GB" onChange={(v) => f.set('freeDownloadMaxGb', v)} />
              </Row>
            </Section>

            <DownloadList />

            <Section title="Sjekk kildene" description="Henter litt fra hver kilde og viser om den svarer. Tømmer bufferen først.">
              <Row label="Test kildene" help={tests ? null : 'Tar noen sekunder.'}>
                <Button icon="refresh" disabled={testing} onClick={() => void runTest()}>
                  {testing ? 'Tester …' : 'Test kildene'}
                </Button>
              </Row>
              {tests?.map((t) => (
                <Row
                  key={t.source}
                  label={
                    <>
                      <Dot tone={t.ok ? 'green' : 'red'} /> {t.label}
                    </>
                  }
                  help={t.ok ? `${t.count} filmer · ${t.ms} ms` : <span className="a-error">{t.error}</span>}
                />
              ))}
              <Row label="Tøm bufferen" help="Svarene fra kildene huskes i noen timer. Tøm bufferen for å hente alt på nytt.">
                <Button icon="trash" onClick={() => void clear()}>
                  Tøm bufferen
                </Button>
              </Row>
            </Section>

            <Note>
              «Offentlig eiendom» er slik Internet Archive oppgir det, som regel etter amerikansk lov. Reglene kan være annerledes i Norge. Du bestemmer
              selv om modulen skal være på – se docs/GRATIS-FILMER.md.
            </Note>
          </>
        )}
      </FormBody>
    </Page>
  );
}

/** «Mappe for filmer» og «Mappe for serier»: bibliotekmappene i Skjold/Jellyfin, med om Skjold kan skrive dit. */
function FolderRows({ form, set }: { form: AdminSettings; set: <K extends keyof AdminSettings>(k: K, v: AdminSettings[K]) => void }) {
  const folders = useAsync(() => freeApi.folders(), []);
  if (folders.error) {
    return (
      <Row label="Mapper" help={<span className="a-error">{errorMessage(folders.error)}</span>}>
        <Button icon="refresh" onClick={folders.reload}>
          Prøv igjen
        </Button>
      </Row>
    );
  }
  const one = (key: 'freeMoviesFolder' | 'freeShowsFolder', label: string, list: FreeFolder[] | undefined, what: string) => {
    const value = form[key] ?? '';
    const chosen = list?.find((x) => x.enginePath === value) ?? list?.find((x) => x.writable) ?? list?.[0];
    const help = !list
      ? 'Henter bibliotekmappene …'
      : !list.length
        ? `Det finnes ikke noe bibliotek for ${what}. Lag et under Biblioteker.`
        : chosen && !chosen.writable
          ? <span className="a-error">{chosen.error}</span>
          : chosen
            ? `${chosen.library}${chosen.freeBytes != null ? ` · ${fmtBytes(chosen.freeBytes)} ledig` : ''}`
            : null;
    return (
      <Row label={label} help={help}>
        {list && list.length > 0 && (
          <Select
            wide
            label={label}
            value={value}
            onChange={(v) => set(key, v)}
            options={[
              { value: '', label: 'Den første Skjold kan skrive til', hint: list.find((x) => x.writable)?.enginePath ?? 'Ingen kan skrives til' },
              ...list.map((x) => ({ value: x.enginePath, label: x.enginePath, hint: x.writable ? x.library : `${x.library} · kan ikke skrive hit` })),
            ]}
          />
        )}
      </Row>
    );
  };
  return (
    <>
      {one('freeMoviesFolder', 'Mappe for filmer', folders.data?.movies, 'filmer')}
      {one('freeShowsFolder', 'Mappe for serier', folders.data?.shows, 'serier')}
    </>
  );
}

const STATUS: Record<FreeDownload['status'], { label: string; tone?: 'gold' | 'green' | 'amber' | 'red' | 'blue' }> = {
  queued: { label: 'I kø', tone: 'blue' },
  running: { label: 'Lastes ned', tone: 'gold' },
  done: { label: 'I biblioteket', tone: 'green' },
  failed: { label: 'Feilet', tone: 'red' },
  cancelled: { label: 'Avbrutt' },
};

/** «Nedlastinger»: køen med fremdrift, avbryt, prøv igjen og fjern. */
function DownloadList() {
  const notify = useToast();
  const [fast, setFast] = useState(false);
  const poll = usePoll(
    async () => {
      const r = await freeApi.downloads();
      setFast(r.downloads.some((d) => d.status === 'running' || d.status === 'queued'));
      return r.downloads;
    },
    fast ? 2000 : 15000,
    [fast],
  );
  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await poll.reload();
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  const list = poll.data ?? [];
  return (
    <Section title="Nedlastinger" description="Filmer og serier som lastes ned eller er lastet ned til biblioteket. Avbrutte nedlastinger fortsetter der de slapp når de prøves igjen.">
      {poll.error && !poll.data ? <Row label="Nedlastinger" help={<span className="a-error">{errorMessage(poll.error)}</span>} /> : null}
      {poll.data && !list.length && <Empty title="Ingen nedlastinger ennå">Velg «Last ned til biblioteket» på en film i Gratis filmer.</Empty>}
      {list.map((d) => {
        const st = STATUS[d.status];
        const pct = Math.round(d.progress * 100);
        const sizes = d.bytesTotal ? `${fmtBytes(d.bytesDone)} av ${fmtBytes(d.bytesTotal)}` : d.bytesDone ? fmtBytes(d.bytesDone) : null;
        const help =
          d.status === 'running'
            ? [`${pct} %`, sizes, d.speed ? `${fmtBytes(d.speed)}/s` : null].filter(Boolean).join(' · ')
            : d.status === 'failed'
              ? <span className="a-error">{d.error}</span>
              : d.status === 'done'
                ? d.missing
                  ? <span className="a-error">Filen er borte fra biblioteket</span>
                  : `${d.folder}/${d.path}${d.finishedAt ? ` · ${fmtAgo(d.finishedAt)}` : ''}`
                : `${d.folder}/${d.path}`;
        return (
          <Row
            key={d.id}
            label={
              <>
                <APill tone={st.tone}>{d.status === 'running' ? `${st.label} ${pct} %` : st.label}</APill> {d.title}
              </>
            }
            help={
              <>
                {help}
                {d.status === 'running' && (
                  <span className="free-dl-bar" aria-hidden>
                    <span style={{ width: `${Math.max(2, pct)}%` }} />
                  </span>
                )}
              </>
            }
          >
            <span className="free-dl-actions">
              {(d.status === 'running' || d.status === 'queued') && (
                <Button size="sm" icon="stop" onClick={() => void act(() => freeApi.cancel(d.id))}>
                  Avbryt
                </Button>
              )}
              {(d.status === 'failed' || d.status === 'cancelled' || (d.status === 'done' && d.missing)) && (
                <Button size="sm" icon="refresh" onClick={() => void act(() => freeApi.retry(d.id))}>
                  Prøv igjen
                </Button>
              )}
              {d.status !== 'running' && d.status !== 'queued' && (
                <Button size="sm" variant="ghost" icon="trash" iconOnly aria-label="Fjern fra listen" title="Fjern fra listen (filen blir liggende)" onClick={() => void act(() => freeApi.remove(d.id))} />
              )}
            </span>
          </Row>
        );
      })}
    </Section>
  );
}
