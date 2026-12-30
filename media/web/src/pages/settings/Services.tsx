import { useState, useEffect } from 'react';
import { request } from '../../api/client';
import { refreshStyle } from '../../services';
import { LANGUAGE_CHOICES } from '../../utils/format';
import { Page, Row, Section, Toggle, Select, SaveBar } from './ui';
type Config = Record<string, string | number | boolean>;
type Data = {
  config: Config;
  smtp: { from: string; host: string; port: number } | null;
  aiReady: boolean;
  nodes: string[];
  stats: { ready: number; pending: number; bytes: number };
};
const url = '/api/admin/media-services';
export function Services({ title, category }: { title: string; category: string }) {
  const [data, load] = useState<Data>(),
    [draft, change] = useState<Config>({}),
    [msg, say] = useState(''),
    [busy, wait] = useState(false);
  const [models, list] = useState<{ ID: string; Kind: string }[]>([]);
  const [text, edit] = useState(''),
    [answer, show] = useState('');
  useEffect(() => {
    request<Data>(url)
      .then(load)
      .catch((e) => say(e.message));
  }, []);
  if (!data)
    return (
      <Page title={title}>
        <p>{msg || 'Henter innstillinger …'}</p>
      </Page>
    );
  const cfg = { ...data.config, ...draft };
  const set = (key: string, v: string | number | boolean) => {
    say('');
    change((old) => ({ ...old, [key]: v }));
  };
  const field = (key: string, label: string, help?: string) => (
    <Row key={key} label={label} help={help}>
      {typeof cfg[key] === 'boolean' ? (
        <Toggle label={label} checked={!!cfg[key]} onChange={(v) => set(key, v)} />
      ) : (
        <input
          aria-label={label}
          className="media-field"
          type={typeof cfg[key] === 'number' ? 'number' : 'text'}
          min={0}
          value={String(cfg[key])}
          onChange={(e) => set(key, typeof cfg[key] === 'number' ? Number(e.target.value) : e.target.value)}
        />
      )}
    </Row>
  );
  const select = (key: string, label: string, list: { value: string; label: string }[]) => (
    <Row label={label}>
      <Select label={label} value={String(cfg[key])} options={list} onChange={(v) => set(key, v)} />
    </Row>
  );
  const file = (key: string, label: string) => (
    <Row label={label} help="PNG, JPEG eller WebP, maks 400 kB.">
      {cfg[key] && (
        <>
          <img height={44} style={{ maxWidth: 100, objectFit: 'contain' }} src={String(cfg[key])} alt={label} />
          <button className="btn" onClick={() => set(key, '')}>
            Fjern
          </button>
        </>
      )}
      <input
        className="media-field"
        aria-label={label}
        type="file"
        accept="image/png,image/webp,image/jpeg"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          if (f.size > 400000) {
            say('Velg en mindre fil');
            return;
          }
          const reader = new FileReader();
          reader.onload = () => set(key, String(reader.result));
          reader.readAsDataURL(f);
        }}
      />
    </Row>
  );
  async function ai(task: string) {
    wait(true);
    show('');
    try {
      show(
        (
          await request<{ text: string }>('/api/media-ai', {
            method: 'POST',
            body: { task, text: task === 'test' ? 'Test' : text },
          })
        ).text
      );
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const fallbacks = String(cfg.fallback || '')
    .split(',')
    .filter(Boolean);
  const langs = [{ value: '', label: 'Ingen' }, ...LANGUAGE_CHOICES.map((l) => ({ value: l.code, label: l.name }))];
  return (
    <Page title={title}>
      {category === 'download' && (
        <>
          <Section
            title="Nedlastinger på serveren"
            description={
              data.stats.ready +
              ' klare · ' +
              data.stats.pending +
              ' i kø eller under arbeid · ' +
              (data.stats.bytes / 1024 ** 3).toFixed(2) +
              ' GiB med konverterte kopier'
            }
          >
            {field('downloads', 'Tillat nedlastinger')}
            {field('convert', 'Tillat omkoding', 'Slå av for bare å tillate filer som kan brukes direkte.')}
            {field('preparations', 'Samtidige klargjøringer', '0 følger serverens valg for bakgrunnsjobber. Maks 16.')}
            {field(
              'diskGiB',
              'Plassgrense i GiB',
              'Stopper nye bestillinger når lagrede kopier har nådd grensen. 0 er ubegrenset.'
            )}
          </Section>
          <Section title="Grenser per bruker" description="Sett til 0 for å fjerne grensen.">
            {field('concurrent', 'Aktive bestillinger')}
            {field('daily', 'Nye bestillinger per døgn')}
            {field('mbps', 'Mbit/s per lokal filoverføring')}
          </Section>
        </>
      )}
      {category === 'mail' && (
        <Section
          title="E-post via Skjold"
          description={
            data.smtp
              ? data.smtp.from + ' · ' + data.smtp.host + ' · ' + data.smtp.port
              : 'Mangler SMTP-oppsett. Angi e-postserver og avsender i Skjold OS eller på Media-serveren.'
          }
        >
          {field('email', 'Aktiver e-post', 'Bruk E-postvarsler på kontoen din for å sende en testkode.')}
          {field('errors', 'Send feilvarsler til administratorer')}
          {field(
            'additions',
            'Varsle om nye medier',
            'Brukeren må bekrefte adressen og velge varsler. Maks ett per time per type.'
          )}
        </Section>
      )}
      {category === 'style' && (
        <>
          <Section title="Merke og innlogging" description="Vises i nettklienten og Windows.">
            {field('wordmark', 'Navn i toppmenyen')}
            {file('mark', 'Logo')}
            {file('favicon', 'Faneikon')}
            {file('background', 'Bakgrunn ved innlogging')}
          </Section>
          <Section title="Farger og plakater">
            <Row label="Aksentfarge">
              <input
                type="color"
                aria-label="Aksentfarge"
                className="media-field"
                value={String(cfg.accent || '#e0a93e')}
                onChange={(e) => set('accent', e.target.value)}
              />
              <button className="btn" onClick={() => set('accent', '')}>
                Standard
              </button>
            </Row>
            {field('badges', 'Vis kvalitetsmerker')}
            {field('badgeLeft', 'Flytt merkene nederst til høyre')}
          </Section>
        </>
      )}
      {category === 'lang' && (
        <Section title="Nye kontoer og husstandsprofiler" description="Eksisterende profiler beholder sine egne valg.">
          {select('audioLanguage', 'Foretrukket lyd', langs)}
          <Row label="Undertekster">
            <Select
              label="Undertekster"
              value={String(cfg.subtitleLanguage)}
              options={langs}
              onChange={(v) => {
                set('subtitleLanguage', v);
                set('fallback', v ? fallbacks.filter((l) => l !== v).join(',') : '');
              }}
            />
          </Row>
          {select('subtitleMode', 'Vis undertekster', [
            { value: 'auto', label: 'Automatisk' },
            { value: 'always', label: 'Alltid' },
            { value: 'forcedOnly', label: 'Bare tvungne' },
            { value: 'off', label: 'Av' },
          ])}
          {field('preferSDH', 'Foretrekk tekst for hørselshemmede (SDH)')}
          {!!cfg.subtitleLanguage &&
            Array.from({ length: Math.min(3, fallbacks.length + 1) }, (_, i) => (
              <Row key={i} label={`Reservespråk ${i + 1}`}>
                <Select
                  label={`Reservespråk ${i + 1}`}
                  value={fallbacks[i] ?? ''}
                  options={langs.filter(
                    (l) => l.value === fallbacks[i] || (l.value !== cfg.subtitleLanguage && !fallbacks.includes(l.value))
                  )}
                  onChange={(v) => {
                    const next = [...fallbacks];
                    if (v) next[i] = v;
                    else next.splice(i, 1);
                    set('fallback', next.join(','));
                  }}
                />
              </Row>
            ))}
                    {field('subtitleJobs','Tillat tekstjobber','Lag nye tekstspor via Undertekster på filmen. Originalene beholdes.')}
          {!!cfg.subtitleJobs && <>
          {field('autoOcr','Les bildetekster automatisk (OCR)','Bruk Tesseract lokalt på innebygde bildebaserte spor ved avspilling.')}
          {field('autoTranslate','Oversett manglende tekst automatisk','Sender replikkene til valgt KI-modell ved avspilling. Krever KI og oversettelse. Det nye sporet blir tilgjengelig for alle med tilgang til filmen.')}
          </>}
          <Row label="Min profil">
            <a href="/settings/web/avspilling">Lyd og språk</a>
            <a href="/settings/web/undertekster">Tekststil</a>
          </Row>
        </Section>
      )}
      {category === 'ai' && (
        <>
          <Section
            title="Modeller"
            description={
              data.aiReady
                ? 'Modelltjenesten er konfigurert på serveren.'
                : 'Angi SKJOLD_MEDIA_AI_URL på serveren for å koble til en modell.'
            }
          >
            {field('ai', 'Aktiver KI', 'Valgt tekst sendes til modellserveren når brukeren ber om det.')}
            <Row
              label="Tilgjengelige modeller"
              help={<a href="/api/media-model-source">Kildekode for modellisten (AGPL v3)</a>}
            >
              <button
                className="btn"
                disabled={busy}
                onClick={async () => {
                  wait(true);
                  try {
                    const entries = await request<{ ID: string; Kind: string }[]>('/api/admin/media-models');
                    list(entries.filter((m) => m.Kind === 'chat'));
                    say('Modellisten er oppdatert');
                  } catch (e) {
                    say((e as Error).message);
                  } finally {
                    wait(false);
                  }
                }}
              >
                Hent modeller
              </button>
            </Row>
            {models.length > 0 &&
              select('model', 'Velg modell', [
                { value: '', label: 'Velg …' },
                ...models.map((m) => ({ label: m.ID, value: m.ID })),
              ])}
            {field('model', 'Tekstmodell')}
            {field('recapModel', 'Modell for tilbakeblikk', 'Tomt felt bruker tekstmodellen.')}
            {field('perDay', 'Forespørsler per konto per døgn', '0 er ubegrenset.')}
            <Row label="Tilkobling">
              <button disabled={busy} className="btn" onClick={() => ai('test')}>
                Test lagret modell
              </button>
            </Row>
          </Section>
          <Section title="Funksjoner">
            {field('suggestions','Personlige filmtips','Sender nylig sette titler og korte beskrivelser til modellen når brukeren ber om forslag.')}
            {field('recaps', 'Tilbakeblikk fra replikker')}
            {field('descriptions', 'Oversett beskrivelser')}
            {field('translate', 'Oversett undertekster og utdrag')}
            {cfg.translate && (
              <Row stack label="Utdrag til norsk" help="Lim inn inntil 12 000 tegn og kontroller tidskodene i resultatet.">
                <textarea
                  className="media-field"
                  rows={5}
                  maxLength={12000}
                  value={text}
                  onChange={(e) => edit(e.target.value)}
                />
                <button className="btn" disabled={!text || busy} onClick={() => ai('translate')}>
                  Oversett
                </button>
              </Row>
            )}
          </Section>
          <p className="media-result" role="status">
            {answer}
          </p>
        </>
      )}
      {category === 'nodes' && (
        <Section
          title="Direkteavspilling"
          description="Fordeler videofiler fra felles lagring. Media prøver noden før avspilling og bruker egen server hvis den ikke svarer."
        >
          {field('nodes', 'Bruk strømmingsnoder')}
          {field('remoteTranscode','Fordel transkoding','Bruk ledige noder til HLS-video. Krever delt mediemappe og en egen jobbnøkkel.')}
          {data.nodes.map((n) => (
            <Row key={n} label={n} help="Konfigurert på serveren" />
          ))}
          {!data.nodes.length && <p>Ingen noder konfigurert.</p>}
        </Section>
      )}
      {category === 'live' && (
        <Section title="Direkte-TV">
          {field('liveRecent', 'Husk sist valgte kanaler på denne enheten')}
          <Row label="Bredde på to timer i TV-guiden">
            <Select
              label="TV-guide"
              value={Number(cfg.guideMinutes)}
              options={[60, 120, 180, 240, 360].map((v) => ({ label: String(57600 / v) + ' px', value: v }))}
              onChange={(v) => set('guideMinutes', v)}
            />
          </Row>
        </Section>
      )}
      <p role="status">{msg}</p>
      <SaveBar
        dirty={Object.keys(draft).length > 0}
        saving={busy}
        onDiscard={() => {
          change({});
          say('');
        }}
        onSave={async () => {
          wait(true);
          try {
            const config = await request<Config>(url, { method: 'PUT', body: draft });
            load({ ...data, config });
            change({});
            say('Lagret');
            await refreshStyle();
          } catch (e) {
            say((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      />
    </Page>
  );
}
type Subscription = { email: string; news: boolean; errors: boolean; available: boolean; admin: boolean };
export function MailPreferences() {
  const path = '/api/me/media-mail';
  const [s, set] = useState<Subscription>(),
    [email, address] = useState(''),
    [code, enter] = useState(''),
    [status, say] = useState(''),
    [busy, wait] = useState(false);
  async function reload() {
    const next = await request<Subscription>(path);
    set(next);
    address(next.email);
    enter('');
  }
  useEffect(() => {
    reload().catch((e) => say(e.message));
  }, []);
  async function act(action: 'code' | 'save' | 'remove') {
    wait(true);
    try {
      if (action === 'code') {
        await request(path + '/code', { method: 'POST', body: { email } });
        say('Sjekk e-posten din. Koden varer i ti minutter.');
      } else {
        await request(path, {
          method: 'PUT',
          body: { news: s?.news, errors: s?.errors, remove: action === 'remove', code },
        });
        await reload();
        say('Lagret');
      }
    } catch (e) {
      say((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Page title="E-postvarsler">
      {s && (
        <Section
          title={s.email ? 'Bekreftet adresse' : 'Bekreft adressen din'}
          description={
            s.available ? 'Velg hvilke meldinger du vil motta fra Media.' : 'Serverens e-posttjeneste er slått av.'
          }
        >
          <Row label="E-post">
            <input
              className="media-field"
              type="email"
              aria-label="E-post"
              value={email}
              onChange={(e) => {
                address(e.target.value);
                enter('');
              }}
            />
          </Row>
          {(!s.email || s.email !== email) && (
            <Row label="Bekreftelseskode">
              <input
                className="media-field"
                aria-label="Kode"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => enter(e.target.value)}
              />
              <button className="btn" disabled={!s.available || busy || !email} onClick={() => act('code')}>
                Send kode
              </button>
            </Row>
          )}
          <Row label="Nytt i biblioteket">
            <Toggle label="Nytt i biblioteket" checked={s.news} onChange={(news) => set({ ...s, news })} />
          </Row>
          {s.admin && (
            <Row label="Feil på serveren">
              <Toggle label="Feil på serveren" checked={s.errors} onChange={(errors) => set({ ...s, errors })} />
            </Row>
          )}
          <Row label="Abonnement">
            {s.email && (
              <button className="btn" disabled={busy} onClick={() => act('remove')}>
                Fjern adresse
              </button>
            )}
            <button
              className="btn btn--primary"
              disabled={busy || ((!s.email || email !== s.email) && code.length !== 6)}
              onClick={() => act('save')}
            >
              Lagre
            </button>
          </Row>
        </Section>
      )}
      <p role="status">{status}</p>
    </Page>
  );
}
