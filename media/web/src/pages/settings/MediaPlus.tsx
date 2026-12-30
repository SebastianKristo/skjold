import { readLocal, writeLocal } from '../../utils/storage';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE, getToken, request, mediaUrl } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Page, Section } from './ui';
import { Modal } from '../../components/Modal';
import './mediaPlus.css';
const base = '/api/media-plus/';
function post<T = unknown>(path: string, body: unknown, method: 'POST' | 'PUT' | 'DELETE' = 'POST') {
  return request<T>(base + path, { method, body });
}
const message = (e: unknown) => (e instanceof Error ? e.message : 'Noe gikk galt');
function download(name: string, data: unknown) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  link.download = name + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export function Invite() {
  const [msg, say] = useState(''),
    [done, setDone] = useState(false);
  return (
    <main className="mediaPlus invite">
      <h1>Velkommen til Skjold Media</h1>
      {done ? (
        <a className="btn btn--primary" href="/">
          Logg inn
        </a>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            try {
              await request(base + 'claim', {
                method: 'POST',
                anonymous: true,
                body: { ...Object.fromEntries(fields), code: location.hash.slice(12) },
              });
              history.replaceState({}, '', '/');
              setDone(true);
            } catch (err) {
              say(message(err));
            }
          }}
        >
          <label>
            Brukernavn
            <input name="username" autoComplete="username" required maxLength={60} />
          </label>
          <label>
            Passord
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              placeholder="Minst 12 tegn"
            />
          </label>
          <button className="btn btn--primary">Opprett konto</button>
        </form>
      )}
      <p role="status">{msg}</p>
    </main>
  );
}
export function Report({ id, close }: { id: string; close: () => void }) {
  const [msg, say] = useState(''),
    [done, finish] = useState(false);
  return (
    <Modal container={document.fullscreenElement} title="Rapporter feil" onClose={close}>
      <div className="mediaPlus">
        {done ? (
          <p>Takk! Du finner svaret under Innstillinger → Meldinger og samlinger.</p>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              try {
                await post('issues', { item: id, ...Object.fromEntries(fields) });
                finish(true);
              } catch (err) {
                say(message(err));
              }
            }}
          >
            <label>
              Hva gjelder det?
              <select name="category">
                {['Bilde', 'Lyd', 'Undertekster', 'Feil utgave', 'Metadata', 'Annet'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Beskrivelse
              <textarea name="message" placeholder="Hva skjedde, og når i filmen?" required maxLength={1000} />
            </label>
            <button className="btn btn--primary">Send til administrator</button>
            <span role="alert">{msg}</span>
          </form>
        )}
      </div>
    </Modal>
  );
}
type Issue = {
  id: string;
  item: string;
  title: string;
  category: string;
  message: string;
  answer: string;
  status: string;
  at: string;
};
type Desk = { reports: Issue[]; shelves: { id: string; name: string; shared: number }[] };
type Admin = {
  os: boolean;
  health: { engine: string; mbps: number; memoryMiB: number; active: number };
  nodes: { url: string; busy: number; ms: number | null; capacity: number }[];
  keys: { id: string; label: string; expires: number }[];
  invites: { id: string; expires: number }[];
  events: { action: string; at: string }[];
};
type Check = { count: number; at?: string; total: number; issues: { id: string; title: string; issue: string }[] };
export function MediaPlus() {
  const { user } = useAuth();
  const [desk, setDesk] = useState<Desk>(),
    [admin, setAdmin] = useState<Admin>(),
    [audit, setAudit] = useState<Check>(),
    [msg, say] = useState(''),
    [busy, wait] = useState(false),
    [token, key] = useState(''),
    [picks, setPicks] = useState<{ id: string; title: string }[]>([]);
  const [revision, reload] = useState(0);
  useEffect(() => {
    if (!user || user.isKid) return;
    const ac = new AbortController(),
      opts = { signal: ac.signal };
    const fail = (err: unknown) => {
      if (!ac.signal.aborted) say(message(err));
    };
    request<Desk>(base + 'desk', opts)
      .then(setDesk)
      .catch(fail);
    if (user.isAdmin) {
      request<Admin>(base + 'admin', opts)
        .then(setAdmin)
        .catch(fail);
      request<Check>(base + 'audit', opts)
        .then(setAudit)
        .catch(fail);
    }
    return () => ac.abort();
  }, [revision, user?.id, user?.isAdmin, user?.isKid]);
  async function run(fn: () => Promise<unknown>, refresh = true) {
    if (busy) return;
    wait(true);
    say('Arbeider …');
    try {
      const result = await fn();
      say(typeof result === 'string' ? result : 'Lagret');
      if (refresh) reload((n) => n + 1);
    } catch (err) {
      say(message(err));
    } finally {
      wait(false);
    }
  }
  if (user?.isKid) return <Page title="Meldinger og samlinger">Bytt til en voksenprofil for å bruke disse valgene.</Page>;
  return (
    <Page
      title="Meldinger og samlinger"
      actions={
        <button className="btn" onClick={() => reload((n) => n + 1)}>
          Oppdater
        </button>
      }
    >
      <div className="mediaPlus">
        {msg && (
          <div className="plusStatus" role="status">
            {msg}
            <button onClick={() => say('')} aria-label="Lukk">
              ×
            </button>
          </div>
        )}
        <fieldset disabled={busy}>
          <Section
            title="Feilrapporter"
            description={
              user?.isAdmin
                ? 'Alle meldinger fra brukerne på serveren.'
                : 'Send en melding fra menyen på filmen eller i spilleren.'
            }
          >
            {desk && !desk.reports.length && <p>Ingen meldinger ennå.</p>}
            {desk?.reports.map((x) => (
              <details key={x.id}>
                <summary>
                  {x.status} · {x.title} · {x.category}
                </summary>
                <p>{x.message}</p>
                <Link to={'/item/' + encodeURIComponent(x.item)}>Åpne tittelen</Link>
                {user?.isAdmin ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = Object.fromEntries(new FormData(e.currentTarget));
                      void run(() => post('issues/' + x.id, data, 'PUT'));
                    }}
                  >
                    <select aria-label="Status" name="status" defaultValue={x.status}>
                      <option>Åpen</option>
                      <option>Undersøkes</option>
                      <option>Løst</option>
                    </select>
                    <textarea
                      required
                      name="answer"
                      aria-label="Svar"
                      placeholder="Svar til brukeren"
                      defaultValue={x.answer}
                      maxLength={1000}
                    />
                    <button className="btn">Send svar</button>
                  </form>
                ) : (
                  <p>{x.answer}</p>
                )}
              </details>
            ))}
          </Section>
          <Section
            title="Samlinger"
            description="Andre voksenprofiler på denne serveren kan se delte samlinger. Bare du kan redigere dem."
          >
            {desk?.shelves.map((x) => (
              <label className="plusLine" key={x.id}>
                {x.name}
                <button className="btn" onClick={() => run(() => post('share', { id: x.id, share: !x.shared }))}>
                  {x.shared ? 'Stopp deling' : 'Del med voksne'}
                </button>
              </label>
            ))}
            <details>
              <summary>Importer en liste</summary>
              <p>Legger til titler som finnes i biblioteket ditt.</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = Object.fromEntries(new FormData(e.currentTarget));
                  void run(async () => {
                    const c = await post<{ count: number }>('import', data);
                    return c.count + ' titler lagt til';
                  });
                }}
              >
                <select aria-label="Tjeneste" name="source">
                  <option value="tmdb">TMDB</option>
                  <option value="mdb">MDBList</option>
                </select>
                <input aria-label="Liste-ID" name="list" required placeholder="Liste-ID" pattern="[0-9]+" />
                <input aria-label="Navn" name="name" placeholder="Navn på samlingen" required />
                <button className="btn">Importer</button>
              </form>
            </details>
          </Section>
          <Section
            title="Filmtips"
            description="Sender ønsket ditt, nylig sette titler og korte handlingsreferater til serverens valgte KI-modell."
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const data = Object.fromEntries(new FormData(e.currentTarget));
                void run(async () => {
                  const results = await post<typeof picks>('suggest', data);
                  setPicks(results);
                  return results.length ? '' : 'Fant ingen usette titler';
                }, false);
              }}
            >
              <input
                name="mood"
                aria-label="Hva har du lyst til å se?"
                required
                placeholder="En rolig krim uten mye vold"
                maxLength={140}
              />
              <button className="btn">Finn forslag</button>
            </form>
            {picks.map((p) => (
              <Link className="plusLine" key={p.id} to={'/item/' + p.id}>
                {p.title}
              </Link>
            ))}
          </Section>
          <Section
            title="Min seerhistorikk"
            description="Flytt favoritter, avspillingsposisjoner og sett-status mellom profiler med samme bibliotek og motor."
          >
            <button
              className="btn"
              onClick={() =>
                run(async () => {
                  download('media-historikk', await request(base + 'backup'));
                  return 'Eksportert';
                }, false)
              }
            >
              Last ned kopi
            </button>
            <label>
              Importer fra kopi
              <input
                type="file"
                accept=".json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file && confirm('Erstatt historikk for samsvarende titler i denne profilen?'))
                    void run(async () => {
                      if (file.size > 10000000) throw Error('Filen er for stor');
                      const data = await post<{ restored: number; skipped: number }>(
                        'restore',
                        JSON.parse(await file.text())
                      );
                      return data.restored + ' gjenopprettet · ' + data.skipped + ' hoppet over';
                    });
                }}
              />
            </label>
          </Section>
          <Section title="Forbindelse">
            <label className="plusLine">
              Tilpass automatisk startkvalitet til nettverket på denne enheten
              <input
                type="checkbox"
                defaultChecked={readLocal<number>('media.autoBandwidth', 0) === 1}
                onChange={(e) => writeLocal('media.autoBandwidth', +e.target.checked)}
              />
            </label>
            <p>Bruker nettleserens anslag eller en måling fra de siste ti minuttene. Faste kvalitetsvalg beholdes.</p>
            <button
              className="btn"
              onClick={() =>
                run(async () => {
                  let total = 0;
                  const start = performance.now();
                  for (let i = 0; i < 3; i++) {
                    const r = await fetch(API_BASE + base + 'speed', {
                      headers: { Authorization: 'Bearer ' + getToken() },
                      cache: 'no-store',
                    });
                    if (!r.ok) throw Error('Målingen mislyktes');
                    total += (await r.arrayBuffer()).byteLength;
                  }
                  sessionStorage.setItem('media.mbps', String((total * 0.008) / (performance.now() - start)));
                  sessionStorage.setItem('media.measuredAt', String(Date.now()));
                  return 'Målt til serveren · ' + ((total * 0.008) / (performance.now() - start)).toFixed(1) + ' Mbit/s';
                }, false)
              }
            >
              Mål båndbredde
            </button>
          </Section>
          {admin && (
            <>
              <Section
                title="Bibliotekskontroll"
                description="Ser etter duplikater, hull i sesonger og filfeil. Grundig kontroll leser også lyd og video med FFprobe."
              >
                {[false, true].map((deep) => (
                  <button
                    className="btn"
                    key={String(deep)}
                    onClick={() =>
                      run(async () => {
                        await post('audit', { deep });
                        return 'Kontroll startet. Følg Aktivitet og trykk Oppdater når den er ferdig.';
                      })
                    }
                  >
                    {deep ? 'Grundig kontroll' : 'Hurtigkontroll'}
                  </button>
                ))}
                {audit?.at && (
                  <p>
                    {new Date(audit.at).toLocaleString('nb')} · {audit.count} filer · {audit.total} funn
                  </p>
                )}
                {audit?.issues.map((x, i) => (
                  <Link className="plusLine" key={i} to={'/item/' + x.id}>
                    {x.title} · {x.issue}
                  </Link>
                ))}
              </Section>
              {!admin.os && (
                <Section
                  title="Inviter med e-post"
                  description="Gir en vanlig voksenkonto med tilgang til hele biblioteket. Lenken kan brukes én gang i løpet av 48 timer."
                >
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = Object.fromEntries(new FormData(e.currentTarget));
                      void run(() => post('invites', data));
                    }}
                  >
                    <input type="email" name="email" aria-label="E-postadresse" required placeholder="E-postadresse" />
                    <button className="btn">Send invitasjon</button>
                  </form>
                  {admin.invites.map((x) => (
                    <div className="plusLine" key={x.id}>
                      Utløper {new Date(x.expires).toLocaleString('nb')}
                      <button className="btn" onClick={() => run(() => post('invites/' + x.id, undefined, 'DELETE'))}>
                        Trekk tilbake
                      </button>
                    </div>
                  ))}
                </Section>
              )}
              <Section title="Server og noder">
                <p>
                  {admin.health.engine} · {admin.health.memoryMiB} MiB · {admin.health.mbps} Mbit/s · {admin.health.active}{' '}
                  aktive jobber
                </p>
                {admin.nodes.map((n) => (
                  <p key={n.url}>
                    {n.url} · {n.ms === null ? 'Ingen svar' : n.busy + ' av ' + n.capacity + ' opptatt · ' + n.ms + ' ms'}
                  </p>
                ))}
                <button
                  className="btn"
                  onClick={() =>
                    download('media-diagnostikk', {
                      status: admin.health,
                      nodes: admin.nodes.map(({ url, ...n }) => n),
                      events: admin.events,
                    })
                  }
                >
                  Last ned diagnostikk
                </button>
                <details>
                  <summary>Hendelseslogg</summary>
                  {admin.events.map((x, i) => (
                    <p key={i}>
                      {new Date(x.at).toLocaleString('nb')} · {x.action}
                    </p>
                  ))}
                </details>
                <details>
                  <summary>API-nøkler for serverstatus</summary>
                  <p>Gir kun lesetilgang til /api/media-plus/health i 90 dager.</p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = Object.fromEntries(new FormData(e.currentTarget));
                      void run(async () => {
                        key((await post<{ token: string }>('keys', data)).token);
                        return 'Kopier nøkkelen nå. Den vises bare én gang.';
                      });
                    }}
                  >
                    <input name="label" required placeholder="Navn på nøkkel" aria-label="Navn på nøkkel" />
                    <button className="btn">Opprett nøkkel</button>
                  </form>
                  {token && <code>{token}</code>}
                  {admin.keys.map((x) => (
                    <div className="plusLine" key={x.id}>
                      {x.label}
                      <button
                        className="btn"
                        onClick={() =>
                          run(() => {
                            key('');
                            return post('keys/' + x.id, undefined, 'DELETE');
                          })
                        }
                      >
                        Tilbakekall
                      </button>
                    </div>
                  ))}
                </details>
              </Section>
            </>
          )}
        </fieldset>
      </div>
    </Page>
  );
}

type Book = { id: string; title: string; ext: string; position: number };
function Reader({ book, close }: { book: Book; close: () => void }) {
  const url = base + 'books/' + book.id;
  const [page, go] = useState(Math.floor(book.position)),
    [pages, count] = useState(0),
    [text, show] = useState(''),
    [error, fail] = useState('');
  const comic = book.ext === 'cbz',
    audio = !comic && book.ext !== 'epub';
  const last = useRef(book.position);
  function save(position: number) {
    if (!Number.isFinite(position) || position < 0) return;
    last.current = position;
    void request(url, { method: 'PUT', body: { position }, keepalive: true }).catch(() =>
      fail('Bokmerket ble ikke lagret.')
    );
  }
  useEffect(() => {
    if (!audio)
      request<{ pages: number }>(url)
        .then((r) => {
          count(r.pages);
          go((n) => Math.min(n, r.pages - 1));
        })
        .catch((e) => fail(message(e)));
  }, [url]);
  useEffect(() => {
    if (!pages) return;
    const ac = new AbortController();
    if (!comic) {
      show('');
      request<{ text: string }>(url, { query: { page }, signal: ac.signal })
        .then((r) => {
          if (!ac.signal.aborted) {
            show(r.text || 'Ingen tekst på denne siden');
            save(page);
          }
        })
        .catch((e) => {
          if (!ac.signal.aborted) fail(message(e));
        });
    }
    return () => ac.abort();
  }, [page, pages, url]);
  return (
    <Modal title={book.title} size="lg" onClose={close}>
      <div className="mediaPlus">
        {error && <p role="alert">{error}</p>}
        {audio ? (
          <audio
            controls
            src={mediaUrl(url)!}
            onLoadedMetadata={(e) => (e.currentTarget.currentTime = Math.min(last.current, e.currentTarget.duration))}
            onTimeUpdate={(e) => {
              if (Math.abs(e.currentTarget.currentTime - last.current) > 8) save(e.currentTarget.currentTime);
            }}
            onPause={(e) => save(e.currentTarget.currentTime)}
            onEnded={() => save(0)}
            onError={() => fail('Kan ikke spille dette lydformatet.')}
          />
        ) : (
          pages > 0 && (
            <>
              <div className="plusLine">
                <button className="btn" disabled={!page} onClick={() => go(page - 1)}>
                  Forrige
                </button>
                <span>
                  {comic ? 'Side' : 'Kapittel'} {page + 1} av {pages}
                </span>
                <button className="btn" disabled={page + 1 >= pages} onClick={() => go(page + 1)}>
                  Neste
                </button>
              </div>
              {comic ? (
                <img
                  key={page}
                  src={mediaUrl(url, { page })!}
                  alt={'Side ' + (page + 1)}
                  onLoad={() => save(page)}
                  onError={() => fail('Kunne ikke åpne siden')}
                />
              ) : (
                <article key={page}>{text}</article>
              )}
            </>
          )
        )}
      </div>
    </Modal>
  );
}
export function Books() {
  const { user } = useAuth();
  const [books, set] = useState<Book[]>([]),
    [book, open] = useState<Book>(),
    [offset, move] = useState(0),
    [q, search] = useState(''),
    [msg, say] = useState(''),
    [refresh, update] = useState(0);
  useEffect(() => {
    if (user?.isKid) return;
    const ac = new AbortController();
    const timer = setTimeout(
      () =>
        request<Book[]>(base + 'books', { query: { q, offset }, signal: ac.signal })
          .then((r) => {
            set(r);
            say(r.length ? '' : 'Fant ingen bøker.');
          })
          .catch((e) => {
            if (!ac.signal.aborted) say(message(e));
          }),
      200
    );
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [q, offset, refresh, user?.id]);
  return (
    <Page title="Bøker" description="Lydbøker, e-bøker og tegneserier">
      <div className="mediaPlus">
        {user?.isKid ? (
          'Krever voksenprofil'
        ) : (
          <>
            <div className="plusLine">
              <input
                type="search"
                aria-label="Søk i bøker"
                placeholder="Søk i bøker"
                value={q}
                onChange={(e) => {
                  search(e.target.value);
                  move(0);
                }}
              />
              {user?.isAdmin && (
                <button
                  className="btn"
                  onClick={async () => {
                    say('Skanner …');
                    try {
                      await post('books/scan', {});
                      move(0);
                      update((n) => n + 1);
                    } catch (e) {
                      say(message(e));
                    }
                  }}
                >
                  Skann bokmappe
                </button>
              )}
            </div>
            <p role="status">{msg}</p>
            {books.map((b) => (
              <div className="plusLine" key={b.id}>
                <span>
                  {b.title}
                  <br />
                  <small>
                    {b.ext.toUpperCase()} {b.position > 0 ? ' · Påbegynt' : ''}
                  </small>
                </span>
                <button className="btn" onClick={() => open(b)}>
                  {b.position ? 'Fortsett' : 'Åpne'}
                </button>
              </div>
            ))}
            {offset > 0 && (
              <button className="btn" onClick={() => move(offset - 60)}>
                Forrige
              </button>
            )}
            {books.length === 60 && (
              <button className="btn" onClick={() => move(offset + 60)}>
                Neste
              </button>
            )}
            {book && (
              <Reader
                book={book}
                close={() => {
                  open(undefined);
                  update((n) => n + 1);
                }}
              />
            )}
          </>
        )}
      </div>
    </Page>
  );
}
