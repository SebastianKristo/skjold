// Server › Tillegg › Plex-synk (docs/PLEX-SYNK.md): koble til en Plex-server, koble Skjold-profiler til Plex-brukere og
// synk sett / ikke sett, fremdrift, sist sett og antall visninger begge veier. Ingen Plex-logo eller -grafikk: nøytralt
// synk-ikon i Skjold-stil. Tokenet kommer aldri til nettleseren (bare «lagret»).
import { useCallback, useEffect, useRef, useState } from 'react';
import { plexApi, type PlexAccountOption, type PlexDirection, type PlexLogEntry, type PlexOverview, type PlexServerOption } from '../../api/plex';
import { useToast } from '../../components/Toast';
import { errorMessage } from '../../utils/hooks';
import { AIcon, APill, Button, Disclosure, Dot, Empty, ErrorBox, Field, Initials, Loading, Note, Page, Row, Section, Seg, Select, Sheet, TextField, Toggle, fmtAgo } from './ui';

const nb = (n: number) => n.toLocaleString('nb-NO');
const DIRECTION_HELP: Record<PlexDirection, string> = {
  both: 'Endringer går begge veier. Er noe endret begge steder, vinner det som skjedde sist.',
  'from-plex': 'Plex bestemmer: det du ser i Plex kommer til Skjold, men ingenting sendes til Plex.',
  'to-plex': 'Skjold bestemmer: det du ser i Skjold sendes til Plex, men ingenting hentes fra Plex.',
};

/** «Matchet 1 234 av 1 300 · 12 endret i Plex · 40 endret i Skjold» */
export function runSummary(r: { kind: string; matched: number; total: number; toPlex: number; toSkjold: number; errors: number }) {
  const parts = [
    r.kind === 'full' ? `Matchet ${nb(r.matched)} av ${nb(r.total)}` : `${nb(r.total)} ${r.total === 1 ? 'endring' : 'endringer'} sjekket`,
    `${nb(r.toPlex)} endret i Plex`,
    `${nb(r.toSkjold)} endret i Skjold`,
  ];
  if (r.errors) parts.push(`${nb(r.errors)} feil`);
  return parts.join(' · ');
}

export function PlexSyncPage() {
  const notify = useToast();
  const [data, setData] = useState<PlexOverview | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(async () => {
    try {
      setData(await plexApi.overview());
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, []);
  // Oftere mens en synk går (fremdriftslinjen)
  const running = !!data?.status.running;
  useEffect(() => {
    void load();
    const t = window.setInterval(() => document.visibilityState === 'visible' && void load(), running ? 1500 : 15_000);
    return () => window.clearInterval(t);
  }, [load, running]);

  const act = async (fn: () => Promise<PlexOverview>, ok?: string) => {
    try {
      const r = await fn();
      setData(r);
      if (r.serverError) notify(r.serverError, 'error');
      else if (ok) notify(ok, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };

  return (
    <Page title="Plex-synk" description="Hold sett / ikke sett, hvor langt du har kommet og sist sett likt i Plex og Skjold – begge veier.">
      {error && !data ? (
        <ErrorBox error={error} onRetry={() => void load()} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          {!data.engineReady && <Note tone="amber">Plex-synk krever Jellyfin-motoren. Den startes under Metadata og plugins › Motor.</Note>}
          <ConnectionSection data={data} setData={setData} act={act} />
          {data.hasToken && data.account && (
            <>
              <SyncSection data={data} act={act} />
              <UsersSection data={data} act={act} />
              <LogSection data={data} />
            </>
          )}
        </>
      )}
    </Page>
  );
}

type Act = (fn: () => Promise<PlexOverview>, ok?: string) => Promise<void>;

function ConnectionSection({ data, setData, act }: { data: PlexOverview; setData: (d: PlexOverview) => void; act: Act }) {
  const notify = useToast();
  const [url, setUrl] = useState(data.url);
  const [token, setToken] = useState('');
  const [test, setTest] = useState<{ ok: boolean; name?: string; version?: string; error?: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [pin, setPin] = useState<{ id: number; authUrl: string } | null>(null);
  const [servers, setServers] = useState<PlexServerOption[] | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const pinTimer = useRef<number | null>(null);
  useEffect(() => setUrl(data.url), [data.url]);
  useEffect(() => () => void (pinTimer.current && window.clearInterval(pinTimer.current)), []);

  const runTest = async (u = url) => {
    setTesting(true);
    try {
      const r = await plexApi.test(u, token || undefined);
      setTest(r);
    } catch (e) {
      setTest({ ok: false, error: errorMessage(e) });
    } finally {
      setTesting(false);
    }
  };

  const login = async () => {
    // Vinduet åpnes med en gang (ellers stopper nettleseren det), og får adressen når PIN-en er klar
    const w = window.open('', '_blank');
    try {
      const p = await plexApi.pin();
      if (w) w.location.href = p.authUrl;
      setPin({ id: p.id, authUrl: p.authUrl });
      const started = Date.now();
      pinTimer.current = window.setInterval(async () => {
        if (Date.now() - started > 10 * 60_000) {
          window.clearInterval(pinTimer.current!);
          setPin(null);
          notify('Innloggingen tok for lang tid – prøv igjen', 'error');
          return;
        }
        try {
          const s = await plexApi.pinStatus(p.id);
          if (!s.done) return;
          window.clearInterval(pinTimer.current!);
          setPin(null);
          if (s.overview) setData(s.overview);
          notify(s.serverError ?? 'Logget inn med Plex', s.serverError ? 'error' : 'success');
        } catch (e) {
          window.clearInterval(pinTimer.current!);
          setPin(null);
          notify(errorMessage(e), 'error');
        }
      }, 2000);
    } catch (e) {
      w?.close();
      notify(errorMessage(e), 'error');
    }
  };

  const state = data.server && data.hasToken ? (
    <>
      <Dot tone="green" /> Tilkoblet · {data.server.name} {data.server.version && <span className="a-faint">v{data.server.version.split('-')[0]}</span>}
    </>
  ) : data.hasToken ? (
    <>
      <Dot tone="amber" /> Logget inn – mangler server
    </>
  ) : (
    <span className="a-faint">Ikke koblet til</span>
  );

  return (
    <Section title="Tilkobling" aside={<span className="sstate">{state}</span>}>
      <div className="arow arow--media">
        <span className="slib__icon plexsync__icon" aria-hidden>
          <AIcon name="sync" size={18} />
        </span>
        <div className="arow__text">
          <div className="arow__help" style={{ marginTop: 0 }}>
            Skjold leser og skriver visningsstatus i Plex med kontoen din. Filmer og episoder kobles sammen på IMDb-, TMDB- og TVDB-ID-ene, med filnavnet som reserve.
          </div>
        </div>
      </div>
      <Row
        label="Plex-konto"
        help={
          pin ? (
            <>
              Venter på at du godkjenner i Plex … Fikk du ikke opp et vindu?{' '}
              <a href={pin.authUrl} target="_blank" rel="noreferrer">
                Åpne Plex-innloggingen
              </a>
            </>
          ) : data.account ? (
            `Logget inn som ${data.account.title || data.account.username}${data.account.username && data.account.title !== data.account.username ? ` (${data.account.username})` : ''}. Tokenet er lagret på serveren.`
          ) : (
            'Åpner Plex i en ny fane. Logg inn der, så henter Skjold tokenet selv.'
          )
        }
      >
        {pin ? (
          <Button
            onClick={() => {
              if (pinTimer.current) window.clearInterval(pinTimer.current);
              setPin(null);
            }}
          >
            Avbryt
          </Button>
        ) : (
          <Button variant={data.account ? 'secondary' : 'primary'} icon="external" onClick={() => void login()}>
            {data.account ? 'Logg inn på nytt' : 'Logg inn med Plex'}
          </Button>
        )}
      </Row>
      <Row label="Plex-adresse" help="Adressen til Plex-serveren på hjemmenettet, f.eks. http://192.168.1.20:32400." stack>
        <TextField wide mono label="Plex-adresse" placeholder="http://192.168.1.20:32400" value={url} onChange={setUrl} onEnter={() => void act(() => plexApi.save({ url }), 'Adressen er lagret')} />
        <Button disabled={url.trim() === data.url} onClick={() => void act(() => plexApi.save({ url }), 'Adressen er lagret')}>
          Lagre
        </Button>
        {data.hasToken && (
          <Button
            icon="search"
            onClick={async () => {
              try {
                setServers(await plexApi.servers());
              } catch (e) {
                notify(errorMessage(e), 'error');
              }
            }}
          >
            Finn servere
          </Button>
        )}
      </Row>
      {servers && (
        <Row label="Servere på kontoen" help={servers.length ? 'Velg adressen Skjold skal bruke. Lokale adresser er raskest.' : 'Fant ingen Plex-servere på kontoen.'} stack>
          <div className="plexsync__servers">
            {servers.flatMap((s) =>
              s.connections.map((c) => (
                <button
                  key={`${s.machineId}${c.uri}`}
                  type="button"
                  className="plexsync__server"
                  onClick={() => {
                    setUrl(c.uri);
                    setServers(null);
                    void act(() => plexApi.save({ url: c.uri }), `Bruker ${s.name}`);
                  }}
                >
                  <b>{s.name}</b>
                  <span className="mono">{c.uri}</span>
                  <APill tone={c.local ? 'green' : undefined}>{c.local ? 'Lokal' : 'Ekstern'}</APill>
                </button>
              )),
            )}
          </div>
        </Row>
      )}
      <Row
        label="Test tilkobling"
        help={
          test && !test.ok ? (
            <span className="a-error">
              <AIcon name="info" size={13} /> {test.error}
            </span>
          ) : test?.ok ? (
            <>
              <Dot tone="green" /> {test.name} svarer · Plex {test.version?.split('-')[0]}
            </>
          ) : (
            'Sjekker at adressen svarer og at tokenet blir godtatt.'
          )
        }
      >
        <Button icon="refresh" disabled={!url.trim() || testing} onClick={() => void runTest()}>
          {testing ? 'Tester …' : 'Test tilkobling'}
        </Button>
      </Row>
      <Disclosure title="Lim inn token manuelt" description="Reserve hvis «Logg inn med Plex» ikke virker.">
        <Row label="Plex-token" help={data.hasToken ? 'Et token er lagret. Lim inn et nytt for å bytte.' : 'Står i adressen når du åpner «Vis XML» på et element i Plex Web (X-Plex-Token).'}>
          <TextField wide secret saved={data.hasToken} label="Plex-token" placeholder="20 tegn" value={token} onChange={setToken} />
          <Button
            disabled={!token.trim()}
            onClick={() =>
              void act(async () => {
                const r = await plexApi.save({ token: token.trim(), url: url.trim() || undefined });
                setToken('');
                return r;
              }, 'Tokenet er lagret')
            }
          >
            Lagre token
          </Button>
        </Row>
      </Disclosure>
      {data.hasToken && (
        <Row label="Koble fra Plex" help="Glemmer tokenet, brukerkoblingene og det som er synket. Ingenting slettes i Plex eller Skjold.">
          <Button variant="danger" onClick={() => setConfirmOff(true)}>
            Koble fra
          </Button>
        </Row>
      )}
      {confirmOff && (
        <Sheet
          title="Koble fra Plex?"
          onClose={() => setConfirmOff(false)}
          footer={
            <>
              <Button onClick={() => setConfirmOff(false)}>Avbryt</Button>
              <Button
                variant="danger"
                onClick={() => {
                  setConfirmOff(false);
                  void act(() => plexApi.disconnect(), 'Plex er koblet fra');
                }}
              >
                Koble fra
              </Button>
            </>
          }
        >
          <p className="a-muted">Visningsstatusen blir liggende som den er begge steder. Du kan koble til igjen når som helst.</p>
        </Sheet>
      )}
    </Section>
  );
}

function SyncSection({ data, act }: { data: PlexOverview; act: Act }) {
  const st = data.status;
  const last = st.lastRun;
  const p = st.progress;
  const pct = p && p.total && p.done ? Math.min(100, Math.round((p.done / p.total) * 100)) : null;
  return (
    <Section
      title="Synk"
      aside={
        <Button size="sm" icon="sync" disabled={st.running || !data.server || !data.engineReady} onClick={() => void act(() => plexApi.sync(), 'Synker med Plex …')}>
          {st.running ? 'Synker …' : 'Synk nå'}
        </Button>
      }
    >
      <Row
        label={st.running ? (st.kind === 'full' ? 'Full synk pågår' : 'Synker') : 'Siste synk'}
        help={
          st.running ? (
            <>
              <span>{st.phase ?? 'Starter …'}</span>
              {p && <span className="plexsync__summary">{runSummary(p)}</span>}
              <span className="a-progress plexsync__bar" role="progressbar" aria-label="Fremdrift" aria-valuenow={pct ?? undefined}>
                <span style={{ width: `${pct ?? 8}%` }} className={pct == null ? 'plexsync__bar--busy' : undefined} />
              </span>
            </>
          ) : last ? (
            <>
              <span>
                {fmtAgo(last.finishedAt)} · {last.kind === 'full' ? 'full synk' : 'endringer siden sist'}
                {st.nextRunAt && <span className="a-faint"> · neste om {Math.max(1, Math.round((Date.parse(st.nextRunAt) - Date.now()) / 60_000))} min</span>}
              </span>
              <span className="plexsync__summary">{runSummary(last)}</span>
              {last.error && (
                <span className="a-error">
                  <AIcon name="info" size={13} /> {last.error}
                </span>
              )}
            </>
          ) : (
            'Første synk matcher hele biblioteket. Etterpå tas bare det som er endret.'
          )
        }
        stack
      />
      <Row label="Synk automatisk" help="Hvert 10. minutt, og med en gang når en avspilling stopper eller noe markeres som sett eller ikke sett i Skjold.">
        <Toggle checked={data.enabled} onChange={(v) => void act(() => plexApi.save({ enabled: v }))} label="Synk automatisk" />
      </Row>
      <Row label="Retning" help={DIRECTION_HELP[data.direction]}>
        <Seg<PlexDirection>
          label="Retning"
          value={data.direction}
          onChange={(v) => void act(() => plexApi.save({ direction: v }))}
          options={[
            { value: 'both', label: 'Begge veier' },
            { value: 'from-plex', label: 'Bare fra Plex' },
            { value: 'to-plex', label: 'Bare til Plex' },
          ]}
        />
      </Row>
      <Row label="Matchet" help="Filmer og episoder som finnes begge steder. Det som bare finnes i Plex, hoppes over.">
        <span className="mono">{nb(data.linkedItems)}</span>
      </Row>
      {data.webhookUrl && <WebhookRow url={data.webhookUrl} />}
    </Section>
  );
}

function WebhookRow({ url }: { url: string }) {
  const notify = useToast();
  return (
    <Row
      label="Webhook fra Plex (valgfritt)"
      help="Med Plex Pass: legg adressen inn under Webhooks i Plex-innstillingene. Da kommer det du ser i Plex hit med en gang, ikke først ved neste synk."
      stack
    >
      <span className="mono scopy">{url}</span>
      <Button
        size="sm"
        icon="copy"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            notify('Adressen er kopiert', 'success');
          } catch {
            notify('Kunne ikke kopiere – merk adressen og kopier den selv', 'error');
          }
        }}
      >
        Kopier
      </Button>
    </Row>
  );
}

function UsersSection({ data, act }: { data: PlexOverview; act: Act }) {
  const notify = useToast();
  const [accounts, setAccounts] = useState<PlexAccountOption[] | null>(null);
  const [pinFor, setPinFor] = useState<{ userId: string; username: string; account: PlexAccountOption } | null>(null);
  const [pin, setPin] = useState('');
  useEffect(() => {
    let alive = true;
    plexApi
      .accounts()
      .then((a) => alive && setAccounts(a))
      .catch(() => alive && setAccounts(data.account ? [{ id: data.account.id, title: data.account.title || data.account.username, isMain: true, protected: false }] : []));
    return () => {
      alive = false;
    };
  }, [data.account]);

  const options = [
    { value: 0, label: 'Ikke koblet' },
    ...(accounts ?? []).map((a) => ({ value: a.id, label: a.title, hint: a.isMain ? 'Hovedkontoen' : a.protected ? 'Plex Home · PIN' : 'Plex Home' })),
  ];
  const link = (userId: string, username: string, id: number) => {
    if (!id) return void act(() => plexApi.linkUser(userId, null), `${username} er ikke koblet lenger`);
    const a = accounts?.find((x) => x.id === id);
    if (a?.protected) {
      setPin('');
      setPinFor({ userId, username, account: a });
      return;
    }
    void act(() => plexApi.linkUser(userId, id), `${username} ↔ ${a?.title ?? 'Plex'}`);
  };

  return (
    <Section title="Brukere" description="Hver Skjold-profil kan følge én Plex-bruker: hovedkontoen eller en bruker i Plex Home. Profiler som ikke er koblet, synkes ikke.">
      {data.users.map((u) => (
        <Row
          key={u.id}
          label={
            <span className="plexsync__user">
              <Initials name={u.username} round size={28} />
              <span>{u.username}</span>
              {u.isAdmin && <APill>Admin</APill>}
              {u.isKid && <APill tone="blue">Barn</APill>}
            </span>
          }
          help={u.plex ? (u.plex.lastSyncAt ? `Synket ${fmtAgo(u.plex.lastSyncAt)}` : 'Ikke synket ennå') : undefined}
        >
          <Select<number> label={`Plex-bruker for ${u.username}`} value={u.plex?.id ?? 0} onChange={(v) => link(u.id, u.username, v)} options={options} />
        </Row>
      ))}
      {pinFor && (
        <Sheet
          title={`PIN for ${pinFor.account.title}`}
          onClose={() => setPinFor(null)}
          footer={
            <>
              <Button onClick={() => setPinFor(null)}>Avbryt</Button>
              <Button
                variant="primary"
                disabled={pin.length < 4}
                onClick={async () => {
                  try {
                    const r = await plexApi.linkUser(pinFor.userId, pinFor.account.id, pin);
                    setPinFor(null);
                    notify(`${pinFor.username} ↔ ${pinFor.account.title}`, 'success');
                    void act(async () => r);
                  } catch (e) {
                    notify(errorMessage(e), 'error');
                  }
                }}
              >
                Koble til
              </Button>
            </>
          }
        >
          <Field label="PIN-kode i Plex" hint="Brukes bare én gang for å hente tokenet til brukeren. Den lagres ikke.">
            <TextField label="PIN-kode" type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(v) => setPin(v.replace(/\D/g, ''))} autoFocus />
          </Field>
        </Sheet>
      )}
    </Section>
  );
}

const DIR_LABEL: Record<PlexLogEntry['direction'], string> = { 'from-plex': 'fra Plex', 'to-plex': 'til Plex', error: 'feil' };

function LogSection({ data }: { data: PlexOverview }) {
  return (
    <Section title="Logg" description="De siste endringene Skjold har sendt eller hentet.">
      {data.errors.length > 0 && (
        <Note tone="red">
          <b>Siste feil:</b> {data.errors[0]!.change} <span className="a-faint">({fmtAgo(data.errors[0]!.at)})</span>
        </Note>
      )}
      {data.log.length ? (
        <ul className="plexsync__log">
          {data.log.map((l, i) => (
            <li key={`${l.at}${i}`}>
              <span className={`plexsync__dir plexsync__dir--${l.direction}`} aria-hidden>
                <AIcon name={l.direction === 'to-plex' ? 'arrowUpRight' : 'arrowDownLeft'} size={13} />
              </span>
              <span className="plexsync__line">
                <b>{l.title}</b> – {l.change} <span className="a-muted">({DIR_LABEL[l.direction]})</span>
              </span>
              <span className="plexsync__meta">
                {l.user && <span>{l.user} · </span>}
                {fmtAgo(l.at)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="Ingen endringer ennå">
          <span className="a-muted">Når noe blir sett i Plex eller Skjold, står det her.</span>
        </Empty>
      )}
    </Section>
  );
}
