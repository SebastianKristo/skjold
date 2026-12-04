// Server › Forside og visning: det alle brukerne ser på forsiden og detaljsidene – radene på forsiden, «Fortsett å se»,
// når noe regnes som sett, samlinger og temamusikk. Flyttet fra Biblioteker (1.12.2026) så den siden bare handler om
// mappene og skanningen. Én skjema, én lagrelinje.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { admin, type HomeSectionId } from '../../api/admin';
import { imageUrl } from '../../api/client';
import { engineApi } from '../../api/engine';
import { useToast } from '../../components/Toast';
import { errorMessage } from '../../utils/hooks';
import { AIcon, APill, Button, ButtonLink, Drawer, Empty, ErrorBox, FormBody, Loading, Note, Page, Row, Section, Select, Toggle, useAdminSystem, usePoll, useSettingsForm } from './ui';

const JF = 'Med Jellyfin som motor';
const SECTION_LABEL: Record<HomeSectionId, [string, string]> = {
  continueWatching: ['Fortsett å se', 'Påbegynte filmer og episoder'],
  nextUp: ['Neste episode', 'Neste uspilte episode i serier du følger'],
  recentMovies: ['Nylig lagt til – filmer', 'De nyeste filmene'],
  recentShows: ['Nylig lagt til – serier', 'Serier med nye episoder'],
  because: ['Fordi du så …', 'Anbefalt ut fra det du har sett'],
  genre: ['Sjangre', 'Rader for sjangrene du ser mest'],
  toprated: ['Høyest rangert', 'Best vurdert på TMDB'],
  favorites: ['Favoritter', 'Det du har merket som favoritt'],
  unwatched: ['Noe du ikke har sett', 'Tilfeldige filmer du ikke har sett'],
};

export function DisplayPage() {
  const col = usePoll(() => admin.collections(), 0);
  const f = useSettingsForm();
  const sys = useAdminSystem();
  const s = f.form;
  const jf = (s?.engineMode ?? sys?.engine.mode) === 'jellyfin';
  const [params, setParams] = useSearchParams();
  const [drawer, setDrawer] = useState<'samlinger' | null>(() => (params.get('vis') === 'samlinger' ? 'samlinger' : null));
  const [dragRow, setDragRow] = useState<number | null>(null);
  const closeDrawer = () => {
    setDrawer(null);
    if (params.get('vis')) setParams({}, { replace: true });
  };
  const home = s?.homeSections ?? [];
  const moveHome = (from: number, to: number) => {
    if (to < 0 || to >= home.length || from === to) return;
    const next = [...home];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x!);
    f.set('homeSections', next);
  };

  return (
    <Page title="Forside og visning" description="Radene på forsiden, «Fortsett å se», når noe regnes som sett, samlinger og temamusikk – for alle brukerne." advanced>
      <FormBody f={f} note={jf ? 'Lagres i Skjold og overføres til Jellyfin.' : undefined}>
        {s && (
          <>
            <Section title="Forsiden" id="forsiden" description="Radene på forsiden for alle brukere. Dra eller bruk pilene for å endre rekkefølgen.">
              {home.map((x, i) => (
                <div
                  key={x.id}
                  className={`arow arow--media ${dragRow === i ? 'is-dragging' : ''}`}
                  draggable
                  onDragStart={() => setDragRow(i)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragRow !== null) moveHome(dragRow, i);
                    setDragRow(null);
                  }}
                  onDragEnd={() => setDragRow(null)}
                >
                  <span className="a-drag" aria-hidden>
                    <AIcon name="drag" />
                  </span>
                  <div className="arow__text">
                    <div className="arow__label">{SECTION_LABEL[x.id][0]}</div>
                    <div className="arow__help">{SECTION_LABEL[x.id][1]}</div>
                  </div>
                  <div className="arow__control">
                    <Button size="sm" variant="ghost" iconOnly aria-label="Flytt opp" disabled={i === 0} onClick={() => moveHome(i, i - 1)}>
                      ↑
                    </Button>
                    <Button size="sm" variant="ghost" iconOnly aria-label="Flytt ned" disabled={i === home.length - 1} onClick={() => moveHome(i, i + 1)}>
                      ↓
                    </Button>
                    <Toggle checked={x.enabled} onChange={(v) => f.set('homeSections', home.map((y) => (y.id === x.id ? { ...y, enabled: v } : y)))} label={SECTION_LABEL[x.id][0]} />
                  </div>
                </div>
              ))}
            </Section>
            <Section title="Fortsett å se" id="fortsett">
              <Row label="Hvor lenge" help="Påbegynte filmer og episoder som er sett innenfor perioden.">
                <Select label="Hvor lenge" value={s.cwWeeks} onChange={(v) => f.set('cwWeeks', v)} options={[1, 2, 4, 8, 12, 16, 26, 52].map((w) => ({ value: w, label: w === 1 ? '1 uke' : `${w} uker` }))} />
              </Row>
              <Row label="Maks antall" help="Påbegynte og neste episoder til sammen.">
                <Select label="Maks antall" value={s.cwMaxItems} onChange={(v) => f.set('cwMaxItems', v)} options={[10, 15, 20, 30, 40, 60, 100].map((n) => ({ value: n, label: String(n) }))} />
              </Row>
              <Row label="Ta med sesongpremierer" help="Første episode i en ny sesong når du har sett forrige.">
                <Toggle checked={s.cwSeasonPremieres} onChange={(v) => f.set('cwSeasonPremieres', v)} label="Ta med sesongpremierer" />
              </Row>
            </Section>

            <Section title="Sett" id="sett">
              <Row label="Regnes som sett etter" help="Andel av spilletiden.">
                <Select label="Regnes som sett etter" value={s.playedThresholdPct} onChange={(v) => f.set('playedThresholdPct', v)} options={[70, 75, 80, 85, 90, 92, 95, 98, 100].map((n) => ({ value: n, label: `${n} %` }))} />
              </Row>
              <Row label="Merk som sett" help="Når en video merkes som sett mens den spilles." disabledReason={jf ? `${JF} gjelder det som kommer først.` : null} advanced>
                <Select
                  label="Merk som sett"
                  disabled={jf}
                  value={s.playCompletion}
                  onChange={(v) => f.set('playCompletion', v)}
                  options={[
                    { value: 'threshold', label: 'Ved andelen over' },
                    { value: 'credits', label: 'Når rulleteksten starter' },
                    { value: 'earliest', label: 'Det som kommer først' },
                  ]}
                />
              </Row>
            </Section>

            <Section title="Samlinger" id="samlinger">
              <Row label="Lag samlinger automatisk" help="Filmer i samme filmserie samles i én flis ved skanning." disabledReason={col.data && !col.data.supported ? col.data.reason ?? null : null}>
                <Toggle checked={s.autoCollections} onChange={(v) => f.set('autoCollections', v)} label="Lag samlinger automatisk" disabled={!!col.data && !col.data.supported} />
              </Row>
              {col.data?.supported && (
                <Row label="Samlinger" help={`${col.data.items.length} filmserier.`}>
                  <Button onClick={() => setDrawer('samlinger')}>Vis samlinger</Button>
                </Row>
              )}
            </Section>

            <Section title="Temamusikk" id="temamusikk">
              <Row label="Temamusikk på detaljsider" help="Temasangen til serien eller filmen spilles lavt når noen åpner siden. Hver bruker kan slå den av under Denne nettleseren › Avspilling.">
                <Toggle checked={s.themeMusicEnabled !== false} onChange={(v) => f.set('themeMusicEnabled', v)} label="Temamusikk på detaljsider" />
              </Row>
              {s.themeMusicEnabled !== false && <ThemeMusicRows jf={jf} />}
            </Section>

          </>
        )}
      </FormBody>
      {drawer === 'samlinger' && <CollectionsDrawer c={col} onClose={closeDrawer} />}
    </Page>
  );
}

/** Hvor sangene kommer fra: filer ved siden av mediene, og med Jellyfin pluginen Theme Songs. */
function ThemeMusicRows({ jf }: { jf: boolean }) {
  const notify = useToast();
  const st = usePoll(() => (jf ? engineApi.themeSongs() : Promise.resolve(null)), 0, [jf]);
  const [busy, setBusy] = useState(false);
  const files = (
    <>
      Legg <span className="num">theme.mp3</span> (eller .m4a, .ogg, .flac) i mappen til serien eller filmen, eller lydfiler i en undermappe <span className="num">theme-music</span>.
    </>
  );
  if (!jf) return <Row label="Egne filer" help={<>{files} Sesonger og episoder bruker seriens sang.</>} />;
  const t = st.data;
  const install = async () => {
    setBusy(true);
    try {
      await engineApi.installThemeSongs();
      notify('Theme Songs installeres – start Jellyfin på nytt for å ta den i bruk', 'success');
      void st.reload();
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const runNow = async () => {
    setBusy(true);
    try {
      const r = await engineApi.runThemeSongs();
      notify(r.alreadyRunning ? 'Jellyfin henter temasanger allerede' : 'Jellyfin henter temasanger nå – nye serier og filmer får sangen om noen minutter', 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Row label="Egne filer" help={<>{files} Jellyfin finner dem ved neste skanning.</>} />
      <Row
        label="Hent temasanger automatisk"
        help={
          t?.installed
            ? 'Pluginen Theme Songs laster ned temasanger til seriene og filmene dine (oppgaven «Download Theme Songs» i Jellyfin). Når en ny serie eller film kommer inn, starter Skjold oppgaven av seg selv etter et par minutter.'
            : 'Pluginen Theme Songs for Jellyfin laster ned temasanger til seriene og filmene dine.'
        }
      >
        {st.error && !t ? (
          <span className="a-muted">Får ikke kontakt med Jellyfin</span>
        ) : !t ? null : t.installed ? (
          <>
            <APill tone={t.status === 'active' ? 'green' : 'amber'}>{t.status === 'active' ? `Installert${t.installedVersion ? ` · v${t.installedVersion}` : ''}` : t.status === 'restart' ? 'Omstart kreves' : 'Installert'}</APill>
            {t.status === 'active' && (
              <Button size="sm" icon="refresh" disabled={busy} onClick={() => void runNow()}>
                Hent temasanger nå
              </Button>
            )}
          </>
        ) : t.inCatalog ? (
          <Button size="sm" variant="primary" icon="plus" disabled={busy} onClick={() => void install()}>
            Installer Theme Songs-pluginen
          </Button>
        ) : null}
      </Row>
      {t && !t.installed && !t.inCatalog && (
        <div className="arow">
          <Note action={<ButtonLink size="sm" to="/settings/server/metadata?vis=kilder#plugins">Plugin-kilder</ButtonLink>}>
            Pluginen finnes ikke i plugin-kildene dine. Legg til kilden «{t.repository.name}» under Metadata og plugins › Plugin-kilder (adresse{' '}
            <span className="num">{t.repository.url}</span>), så kan du installere den her. Skjold legger ikke til kilder fra andre utviklere av seg selv.
          </Note>
        </div>
      )}
    </>
  );
}

function CollectionsDrawer({ c, onClose }: { c: ReturnType<typeof usePoll<Awaited<ReturnType<typeof admin.collections>>>>; onClose: () => void }) {
  return (
    <Drawer title="Samlinger" onClose={onClose}>
      {c.error && !c.data ? (
        <ErrorBox error={c.error} onRetry={c.reload} />
      ) : !c.data ? (
        <Loading />
      ) : !c.data.supported ? (
        <div className="agroup">
          <Empty title="Samlinger er ikke tilgjengelig">{c.data.reason}</Empty>
        </div>
      ) : (
        <div className="agroup">
          {c.data.items.length === 0 ? (
            <Empty title="Ingen samlinger ennå" />
          ) : (
            c.data.items.map((x) => (
              <div key={x.id} className="arow arow--media">
                {x.posterUrl ? <img className="sposter" src={imageUrl(x.posterUrl, 100) ?? undefined} alt="" /> : <span className="sposter" />}
                <div className="arow__text">
                  <div className="arow__label">{x.name}</div>
                </div>
                <div className="arow__control">
                  <span className="num a-muted">{x.count} filmer</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </Drawer>
  );
}
