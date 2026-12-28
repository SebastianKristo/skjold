// Server › Tillegg › Plex-synk (docs/PLEX-SYNK.md): koble til en Plex-server, koble Skjold-profiler til Plex-brukere og
// synk sett / ikke sett, fremdrift, sist sett og antall visninger begge veier. Ingen Plex-logo eller -grafikk: nøytralt
// synk-ikon i Skjold-stil. Tokenet kommer aldri til nettleseren (bare «lagret»).
import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../../api/client';
import { plexApi, type PlexAccountOption, type PlexCompare, type PlexCompareItem, type PlexCompareStatus, type PlexDirection, type PlexLogEntry, type PlexOverview, type PlexServerOption } from '../../api/plex';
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
    <Page title={data?.builtin ? "Plex- og Jellyfin-synk" : "Plex-synk"} description="Hold avspillingsposisjon og settstatus oppdatert på tvers av servere.">
      {error && !data ? (
        <ErrorBox error={error} onRetry={() => void load()} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          {!data.engineReady && <Note tone="amber">Jellyfin-motoren er ikke klar ennå.</Note>}
          {(data.builtin || !!data.externalJellyfin?.length) && <JellyfinSection data={data} setData={setData} />}
          <ConnectionSection data={data} setData={setData} act={act} />
          {data.hasToken && data.account && (
            <>
              <SyncSection data={data} act={act} />
              <UsersSection data={data} act={act} />
              {data.users.some((u) => u.plex) && <CompareSection data={data} act={act} />}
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
    <Section title="Plex" aside={<span className="sstate">{state}</span>}>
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
      <Row label="Synk automatisk" help="Hjem sjekker nylige stoppunkter i Plex. Skjold sender endringer ved pause, stopp og endret settstatus. Resten sjekkes hvert 10. minutt.">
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

// ───────────── Sammenlign med Plex (feilsøking): Plex' egen «Fortsett å se» mot Skjold, element for element

/** 1:05:09 / 12:30 */
export function fmtPos(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

function stateText(s: { played: boolean; posMs: number; count: number }, durationMs?: number | null) {
  const pos = s.posMs > 10_000 ? `${fmtPos(s.posMs)}${durationMs ? ` av ${fmtPos(durationMs)}` : ''}` : null;
  if (s.played) return `Sett${s.count > 1 ? ` ${s.count} ganger` : ''}${pos ? ` · ser igjen, ${pos}` : ''}`;
  return pos ? `Fremdrift ${pos}` : 'Ikke sett';
}

const STATUS_TONE: Record<PlexCompareStatus, 'green' | 'gold' | 'red' | 'amber'> = { same: 'green', pending: 'gold', unmatched: 'red', blocked: 'amber' };
const STATUS_SHORT: Record<PlexCompareStatus, string> = { same: 'Likt', pending: 'Venter på synk', unmatched: 'Ikke matchet', blocked: 'Plex vinner ikke' };

function CompareSection({ data, act }: { data: PlexOverview; act: Act }) {
  const notify = useToast();
  const linked = data.users.filter((u) => u.plex);
  const [userId, setUserId] = useState(linked[0]?.id ?? '');
  const [cmp, setCmp] = useState<PlexCompare | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!linked.some((u) => u.id === userId)) setUserId(linked[0]?.id ?? '');
  }, [linked, userId]);

  const load = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    try {
      setCmp(await plexApi.compare(id));
      setError(null);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => void load(userId), [load, userId]);
  // Laster på nytt når en synk er ferdig
  const lastFinished = data.status.lastRun?.finishedAt;
  useEffect(() => {
    if (lastFinished && cmp) void load(userId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastFinished]);

  const syncOne = async (it: PlexCompareItem) => {
    setBusy(it.ratingKey);
    try {
      const r = await plexApi.syncItem(userId, it.ratingKey);
      if (r.error) notify(r.error, 'error');
      else if (!r.matched) notify(`${it.title} finnes ikke i Skjold-biblioteket`, 'error');
      else notify(r.toSkjold ? `${it.title} er synket til Skjold` : r.toPlex ? `${it.title} er synket til Plex` : `${it.title} er likt begge steder`, 'success');
      await load(userId);
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const counts = (cmp?.items ?? []).reduce<Record<PlexCompareStatus, number>>((a, i) => ({ ...a, [i.status]: a[i.status] + 1 }), { same: 0, pending: 0, unmatched: 0, blocked: 0 });
  const who = linked.find((u) => u.id === userId);

  return (
    <Section
      title="Sammenlign med Plex"
      description="Det Plex viser i «Fortsett å se» for Plex-brukeren, element for element: er det matchet, hva står i Skjold, og hva gjør synken?"
      aside={
        <Button size="sm" icon="refresh" disabled={loading || !userId} onClick={() => void load(userId)}>
          {loading ? 'Henter …' : 'Oppdater'}
        </Button>
      }
    >
      <Row label="Profil" help={who?.plex ? `Følger ${who.plex.title}${who.plex.isMain ? ' (hovedkontoen)' : ' (Plex Home)'} i Plex.` : undefined}>
        <Select<string> label="Profil å sammenligne" value={userId} onChange={(v) => setUserId(v)} options={linked.map((u) => ({ value: u.id, label: u.username, hint: u.plex?.title }))} />
      </Row>
      <Row
        label="Synk alt på nytt (full)"
        help="Glemmer det synken husker for profilen og sammenligner hele biblioteket som første gang. Nyeste «sist sett» vinner."
      >
        <Button icon="sync" disabled={data.status.running || !userId} onClick={() => setConfirm(true)}>
          Synk alt på nytt
        </Button>
      </Row>
      {error && !cmp ? (
        <div className="plexcmp__state">
          <ErrorBox error={error} onRetry={() => void load(userId)} />
        </div>
      ) : !cmp ? (
        <Loading />
      ) : (
        <>
          <div className="plexcmp__summary">
            <span>
              {nb(cmp.items.length)} i Plex' {cmp.source === 'onDeck' ? '«On Deck»' : '«Fortsett å se»'}
            </span>
            {(['same', 'pending', 'unmatched', 'blocked'] as const)
              .filter((k) => counts[k])
              .map((k) => (
                <APill key={k} tone={STATUS_TONE[k]}>
                  {nb(counts[k])} {STATUS_SHORT[k].toLowerCase()}
                </APill>
              ))}
            <span className="a-faint">hentet {fmtAgo(cmp.fetchedAt)}</span>
          </div>
          {cmp.items.length ? (
            <ul className="plexcmp__list">
              {cmp.items.map((it) => (
                <CompareRow key={it.ratingKey} it={it} busy={busy === it.ratingKey} onSync={() => void syncOne(it)} />
              ))}
            </ul>
          ) : (
            <Empty title="Ingenting i «Fortsett å se» i Plex">
              <span className="a-muted">Plex-brukeren har ikke noe påbegynt eller neste episode akkurat nå.</span>
            </Empty>
          )}
        </>
      )}
      {confirm && (
        <Sheet
          title="Synk alt på nytt?"
          onClose={() => setConfirm(false)}
          footer={
            <>
              <Button onClick={() => setConfirm(false)}>Avbryt</Button>
              <Button
                variant="primary"
                onClick={() => {
                  setConfirm(false);
                  void act(() => plexApi.resync(userId), `Synker ${who?.username ?? 'profilen'} på nytt …`);
                }}
              >
                Synk alt på nytt
              </Button>
            </>
          }
        >
          <p className="a-muted">
            Skjold glemmer hva som er synket for {who?.username ?? 'profilen'} og går gjennom hele biblioteket. Der Plex og Skjold er ulike, vinner det som ble sett sist. Ingenting
            slettes.
          </p>
        </Sheet>
      )}
    </Section>
  );
}

function CompareRow({ it, busy, onSync }: { it: PlexCompareItem; busy: boolean; onSync: () => void }) {
  const ep = it.kind === 'episode';
  const head = ep ? it.showTitle ?? it.title : it.title;
  const code = ep ? `S${String(it.season ?? 0).padStart(2, '0')}E${String(it.episode ?? 0).padStart(2, '0')}` : null;
  const pct = (posMs: number, played: boolean) => (played && posMs <= 10_000 ? 100 : it.plex.durationMs ? Math.min(100, Math.round((posMs / it.plex.durationMs) * 100)) : 0);
  return (
    <li className={`plexcmp__item plexcmp__item--${it.status}`}>
      <span className={`plexcmp__art ${ep ? 'plexcmp__art--wide' : ''}`}>
        {it.posterUrl ? <img src={it.posterUrl} alt="" loading="lazy" /> : <Initials name={head} size={ep ? 44 : 40} />}
      </span>
      <div className="plexcmp__body">
        <div className="plexcmp__title">
          <b>{head}</b>
          {code && <span className="mono">{code}</span>}
          {it.name && <span className="a-muted">{it.name}</span>}
        </div>
        <dl className="plexcmp__facts">
          <dt>Plex</dt>
          <dd>
            {stateText(it.plex, it.plex.durationMs)}
            {it.plex.lastViewedAt && <span className="a-faint"> · sist sett {fmtAgo(it.plex.lastViewedAt)}</span>}
            {(it.plex.posMs > 10_000 || it.plex.played) && (
              <span className="a-progress plexcmp__bar">
                <span style={{ width: `${pct(it.plex.posMs, it.plex.played)}%` }} />
              </span>
            )}
          </dd>
          <dt>Match</dt>
          <dd>
            {it.match ? (
              <>
                <AIcon name="check" size={12} /> {it.match.saved ? 'Matchet' : 'Funnet'} på {it.match.byLabel}
                {!it.match.saved && <span className="a-faint"> · ikke koblet ennå</span>}
              </>
            ) : (
              <span className="a-error">
                <AIcon name="info" size={12} /> {it.reason ?? 'Ikke matchet'}
              </span>
            )}
          </dd>
          {it.match && (
            <>
              <dt>Skjold</dt>
              <dd>
                {it.skjold ? (
                  <>
                    {stateText(it.skjold, it.plex.durationMs)}
                    {it.skjold.lastPlayedAt ? <span className="a-faint"> · sist sett {fmtAgo(it.skjold.lastPlayedAt)}</span> : <span className="a-faint"> · ingen «sist sett»</span>}
                    {it.skjold.inHome ? <APill tone="green">I «Fortsett å se»</APill> : <APill>Ikke i «Fortsett å se»</APill>}
                  </>
                ) : (
                  <span className="a-error">{it.reason}</span>
                )}
              </dd>
            </>
          )}
        </dl>
        {it.note && <p className="plexcmp__note">{it.note}</p>}
      </div>
      <div className="plexcmp__side">
        <APill tone={STATUS_TONE[it.status]}>{it.status === 'blocked' ? STATUS_SHORT.blocked : it.statusText}</APill>
        {it.status === 'blocked' && <span className="plexcmp__why">{it.statusText.replace(/^Plex vinner ikke /, '')}</span>}
        <Button size="sm" icon="sync" disabled={busy || it.status === 'same'} onClick={onSync}>
          {busy ? 'Synker …' : 'Synk dette'}
        </Button>
      </div>
    </li>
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

function JellyfinSection({ data, setData }: { data: PlexOverview; setData: (d: PlexOverview) => void }) {
  const notify = useToast();
  const links = data.externalJellyfin ?? [];
  const available = data.users.filter((u) => !links.some((l) => l.userId === u.id));
  const [url, setUrl] = useState(links[0]?.url ?? '');
  const [key, setKey] = useState('');
  const [profiles, setProfiles] = useState<{ id: string; name: string }[]>([]);
  const [remote, setRemote] = useState('');
  const [user, setUser] = useState('');
  const [busy, setBusy] = useState(false);
  const path = '/api/admin/jellyfin-sync';
  function reset() {
    setProfiles([]);
    setRemote('');
    setUser('');
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }
  const load = () =>
    run(async () => {
      const users = await request<typeof profiles>(path + '/users', { method: 'POST', body: { url, key } });
      if (!users.length) return notify('Fant ingen aktive Jellyfin-brukere.', 'error');
      setProfiles(users);
    });
  const connect = () =>
    run(async () => {
      setData(await request<PlexOverview>(path, { method: 'PUT', body: { url, key, userId: user, remoteId: remote } }));
      setKey('');
      reset();
      notify('Koblet til. Første synk er startet.', 'success');
    });
  const change = (id: string, method: 'POST' | 'DELETE') =>
    run(async () => {
      setData(await request<PlexOverview>(path + '/' + encodeURIComponent(id), { method }));
    });
  return (
    <Section
      title="Jellyfin"
      description={
        data.builtin
          ? 'Koble en Skjold-profil til en bruker på en egen Jellyfin-server. Synken går begge veier, også uten Plex.'
          : 'Synken er satt på pause mens Jellyfin er mediemotor.'
      }
    >
      {links.map((l) => (
        <Row
          key={l.userId}
          label={data.users.find((u) => u.id === l.userId)?.username + ' ↔ ' + l.name}
          help={l.url + ' · ' + (l.error ?? (l.lastSync ? nb(l.matched) + ' koblet · ' + fmtAgo(l.lastSync) : 'Første synk pågår'))}
        >
          {data.builtin && (
            <Button disabled={busy} onClick={() => void change(l.userId, 'POST')}>
              Synk nå
            </Button>
          )}
          <Button disabled={busy} onClick={() => void change(l.userId, 'DELETE')}>
            Koble fra
          </Button>
        </Row>
      ))}
      {data.builtin && available.length > 0 && (
        <>
          <Row label="Serveradresse" help="Bruk HTTPS utenfor hjemmenettet.">
            <TextField
              label="Jellyfin-adresse"
              value={url}
              placeholder="https://media.eksempel.no"
              disabled={busy}
              onChange={(v) => {
                reset();
                setUrl(v);
              }}
            />
          </Row>
          <Row label="API-nøkkel" help="Opprett en egen nøkkel i kontrollpanelet på Jellyfin-serveren.">
            <TextField
              label="API-nøkkel for Jellyfin"
              type="password"
              value={key}
              disabled={busy}
              onChange={(v) => {
                reset();
                setKey(v);
              }}
            />
            <Button disabled={busy || !url.trim() || !key.trim()} onClick={load}>
              Hent brukere
            </Button>
          </Row>
          {profiles.length > 0 && (
            <>
              <Row label="Skjold-profil">
                <Select<string>
                  label="Skjold-profil"
                  value={user}
                  onChange={setUser}
                  options={[{ value: '', label: 'Velg profil' }, ...available.map((u) => ({ value: u.id, label: u.username }))]}
                />
              </Row>
              <Row label="Jellyfin-bruker">
                <Select<string>
                  label="Jellyfin-bruker"
                  value={remote}
                  onChange={setRemote}
                  options={[{ value: '', label: 'Velg bruker' }, ...profiles.map((u) => ({ value: u.id, label: u.name }))]}
                />
              </Row>
              <Row
                label="Synkroniser historikken"
                help="Endringer lagres på begge servere. Sjekk at profilene tilhører samme person. Frakobling stopper fremtidige endringer."
              >
                <Button variant="primary" disabled={busy || !user || !remote} onClick={connect}>
                  Koble til og synk
                </Button>
              </Row>
            </>
          )}
        </>
      )}
    </Section>
  );
}
