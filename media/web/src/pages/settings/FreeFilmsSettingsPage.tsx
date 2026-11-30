// Server › Gratis filmer (docs/GRATIS-FILMER.md): slå modulen på, hvem som ser den, kildene og en valgfri
// YouTube Data API-nøkkel. Av som standard, og bare for administratorer når den slås på.
import { useState } from 'react';
import { freeApi, type FreeSourceTest } from '../../api/free';
import type { AdminSettings } from '../../api/admin';
import { useToast } from '../../components/Toast';
import { errorMessage } from '../../utils/hooks';
import { Button, ButtonLink, Dot, FormBody, Note, Page, Row, Section, Seg, TextField, Toggle, useSettingsForm } from './ui';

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
    <Page title="Gratis filmer" description="Lovlige gratis filmer fra Internet Archive, offisielle YouTube-kanaler, Blender Studio og Wikimedia Commons. Strømmes rett fra kilden.">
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
