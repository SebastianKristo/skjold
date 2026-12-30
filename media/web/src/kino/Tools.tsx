import { Monitor } from './Monitor';
import { useState, useEffect } from 'react';
import type { Film } from './Kino';
import { api } from '../api/endpoints';
import type { PlaybackSession, SubtitleSearchResult } from '../api/types';
import { Icon } from '../components/Icon';
type Props = { films: Film[]; admin: boolean; demo: boolean; update: (f: Film) => void };
export function TextCenter({ films, admin, demo, update }: Props) {
  const [hits, set] = useState<Record<string, SubtitleSearchResult[]>>({}),
    [status, msg] = useState(''),
    [busy, wait] = useState(false),
    [lang, pick] = useState('nor'),
    [missing, filter] = useState(false);
  const visible = films.filter((f) => f.ep !== 'Serie' && (!missing || f.sub === false));
  async function run(job: () => Promise<void>) {
    if (busy) return;
    wait(true);
    msg('Arbeider …');
    try {
      await job();
    } catch {
      msg('Kunne ikke fullføre. Kontroller tilgang, fil og tekstleverandør.');
    } finally {
      wait(false);
    }
  }
  function search(list: Film[]) {
    return run(async () => {
      let count = 0,
        errors = 0;
      for (const f of list) {
        try {
          const r = demo
            ? [
                {
                  provider: 'Demo',
                  id: f.id,
                  release: f.title + ' · ' + lang.toUpperCase() + ' · BluRay',
                  fileName: '',
                  language: lang,
                  downloads: 330,
                  rating: 9,
                  hearingImpaired: false,
                },
              ]
            : await api.searchSubtitles(f.id, [lang]);
          set((old) => ({ ...old, [f.id]: r }));
          count += r.length;
        } catch {
          errors++;
        }
      }
      msg(count + ' treff. ' + (errors ? errors + ' søk feilet.' : 'Velg treff for å hente teksten.'));
    });
  }
  function complete(f: Film) {
    if (lang === 'nor') update({ ...f, sub: true });
    set((old) => {
      const next = { ...old };
      delete next[f.id];
      return next;
    });
    msg(demo ? 'Teksten er lagt til i eksempelet.' : 'Underteksten er hentet.');
  }
  function upload(f: Film, files: File[]) {
    if (!files.length || !admin || busy) return;
    run(async () => {
      for (const file of files) {
        if (file.size > 2000000 || !file.name.toLowerCase().endsWith('.srt')) {
          msg('Velg en SRT-fil under 2 MB.');
          return;
        }
        const content = await file.text();
        if (!content.includes('-->')) {
          msg('Fant ingen tidskoder i filen.');
          return;
        }
        if (!demo) await api.uploadSubtitle(f.id, { fileName: file.name, language: lang, content });
        complete(f);
      }
      msg(files.length + ' tekstfil(er) ' + (demo ? 'lagt til i eksempelet.' : 'lastet opp.'));
    });
  }
  return (
    <>
      <h2>{films.length === 1 ? films[0].title : 'Tekstsenter'}</h2>
      <p>
        {demo ? 'Eksempeldata. Søk og opplasting er simulert.' : 'Søk etter tekst til filmer og episoder i utvalget.'}{' '}
        {admin
          ? 'Slipp én eller flere SRT-filer på riktig rad. Alle får valgt språk.'
          : 'En administrator kan hente teksten.'}
      </p>
      <div className="kactions">
        <select
          disabled={busy}
          value={lang}
          onChange={(e) => {
            pick(e.target.value);
            set({});
            msg('');
          }}
        >
          <option value="nor">Norsk</option>
          <option value="eng">Engelsk</option>
          <option value="swe">Svensk</option>
          <option value="dan">Dansk</option>
        </select>
        {films.length > 1 && (
          <>
            <button className="ksoft" disabled={busy} aria-pressed={missing} onClick={() => filter(!missing)}>
              Mangler norsk tekst
            </button>
            {!demo && (
              <button
                className="ksoft"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    let unknown = 0;
                    for (const f of films.filter((f) => f.ep !== 'Serie')) {
                      try {
                        const { convert } = await import('./Live');
                        const sub = convert(await api.item(f.id)).sub;
                        update({ ...f, sub });
                        if (sub === undefined) unknown++;
                      } catch {
                        unknown++;
                      }
                    }
                    msg('Kontroll ferdig. Ukjent status for ' + unknown + ' titler.');
                  })
                }
              >
                Kontroller spor
              </button>
            )}
            <button disabled={busy || !visible.length} className="kgold" onClick={() => search(visible)}>
              Søk i utvalget ({visible.length})
            </button>
          </>
        )}
      </div>
      <p role="status">{status}</p>
      {visible.map((f) => (
        <div
          key={f.id}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            upload(f, Array.from(e.dataTransfer.files));
          }}
        >
          <div className="kentry">
            <img src={f.poster} alt="" />
            <b>
              {f.title} {f.ep}
            </b>
            <span>{f.sub === undefined ? 'Ikke kontrollert' : f.sub ? 'Norsk ✓' : 'Mangler norsk'}</span>
            <button className="ksoft" disabled={busy} onClick={() => search([f])}>
              Søk
            </button>
            {admin && (
              <label className="kfile">
                Last opp
                <input
                  disabled={busy}
                  type="file"
                  multiple
                  accept=".srt"
                  onChange={(e) => {
                    upload(f, Array.from(e.target.files || []));
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
          {hits[f.id]?.map((h) => (
            <div className="kentry" key={h.provider + h.id}>
              <b>{h.release || h.fileName}</b>
              {h.provider}
              <button
                className="kgold"
                disabled={busy || !admin}
                onClick={() =>
                  run(async () => {
                    if (!demo) await api.downloadSubtitle(f.id, h.provider, h.id);
                    complete(f);
                  })
                }
              >
                Hent
              </button>
            </div>
          ))}
          {hits[f.id]?.length === 0 && <p>Ingen treff.</p>}
        </div>
      ))}
      {!visible.length && <p>Ingen titler i utvalget. Kontroller spor før filtrering.</p>}
      {demo && <p>Krever servertjeneste · Automatisk synkronisering, oversettelse og Whisper.</p>}
    </>
  );
}
export function PreviewPlayer({ f }: { f: Film }) {
  const [size, font] = useState(19),
    [offset, shift] = useState(0),
    [night, dim] = useState(false);
  const [playing, play] = useState(false),
    [pos, seek] = useState(Math.floor(f.progress * f.min * 60)),
    [panel, show] = useState(false),
    [speed, rate] = useState(1),
    [text, sub] = useState('Norsk');
  useEffect(() => {
    if (playing) {
      const id = setInterval(() => seek((t) => Math.min(f.min * 60, t + speed)), 1000);
      return () => clearInterval(id);
    }
  }, [playing, speed, f.min]);
  return (
    <div className="kplayer">
      <img
        style={{ filter: night ? 'brightness(.6)' : undefined }}
        src={f.back}
        alt=""
        onDoubleClick={(e) =>
          seek(Math.max(0, Math.min(f.min * 60, pos + (e.nativeEvent.offsetX > e.currentTarget.width / 2 ? 10 : -10))))
        }
      />
      <div className="kpad">
        <b>{f.title} · Spillerdemo med stillbilde</b>
        <p style={{ fontSize: size }}>
          {text !== 'Av' && 'Eksempeltekst på norsk'}
          {text.includes('+') && ' / Sample subtitles in English'}
        </p>
        <input
          type="range"
          aria-label="Posisjon"
          min={0}
          max={f.min * 60}
          value={pos}
          onChange={(e) => seek(+e.target.value)}
        />
        <div className="kactions">
          <button aria-label="Spill eller pause" onClick={() => play(!playing)}>
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          {Math.floor(pos / 60)} min / {f.min} min
          <select value={speed} onChange={(e) => rate(+e.target.value)}>
            {[0.5, 1, 1.25, 1.5, 2].map((x) => (
              <option key={x} value={x}>
                {x}×
              </option>
            ))}
          </select>
          <select value={text} onChange={(e) => sub(e.target.value)}>
            {['Av', 'Norsk', 'Norsk + engelsk'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button onClick={() => show(!panel)}>Statistikk</button>
        </div>
        <div className="kpills">
          {['Start', 'Kapittel 2', 'Kapittel 3', 'Rulletekst'].map((s, i) => (
            <button key={s} onClick={() => seek(Math.floor([0, 0.33, 0.65, 0.94][i] * f.min * 60))}>
              {s}
            </button>
          ))}
        </div>
        <label>
          Tekststørrelse · {size} px
          <input type="range" min="12" max="36" value={size} onChange={(e) => font(+e.target.value)} />
        </label>
        <label>
          Tidsforskyvning · {offset} ms
          <input
            type="range"
            min="-3000"
            max="3000"
            step="100"
            value={offset}
            onChange={(e) => shift(+e.target.value)}
          />
        </label>
        <label>
          <input type="checkbox" checked={night} onChange={(e) => dim(e.target.checked)} /> Demp bildet
        </label>
        {panel && <p>Eksempel · HEVC · 4K HDR · 42 Mbps · Buffer 38 s</p>}
      </div>
    </div>
  );
}
export function Tools({
  page,
  films,
  demo,
  admin,
  name,
  go,
  update,
  act,
}: Props & { page: string; name: string; go: (p: string) => void; act: (f: Film) => void }) {
  const [sessions, set] = useState<PlaybackSession[]>([]),
    [status, msg] = useState(''),
    [grid, multi] = useState(false),
    [jobs, toggle] = useState<string[]>([]),
    [edit, select] = useState<Film>(),
    [vote, pick] = useState(''),
    [channel, tune] = useState('');
  useEffect(() => {
    if (!demo && admin && page === 'Serveroversikt') {
      let active = true;
      const load = () =>
        api
          .sessions()
          .then((s) => active && set(s))
          .catch(() => active && msg('Kunne ikke hente aktive økter.'));
      load();
      const id = setInterval(load, 15000);
      return () => {
        active = false;
        clearInterval(id);
      };
    }
  }, [demo, admin, page]);
  const active = demo
    ? films
        .slice(1, 4)
        .map((f, i) => ({
          id: f.id,
          title: f.title,
          user: ['Sebastian', 'Liv', 'Ola'][i],
          device: ['Apple TV', 'Chrome', 'iPhone'][i],
          method: i === 1 ? 'Transcode' : 'Direct Play',
        }))
    : sessions;
  const link: Record<string, string> = {
    'Direkte-TV': '/tv/guide',
    'Se sammen': '/se-sammen',
    Profil: '/settings',
    Vedlikehold: '/settings/server/oppgaver',
    Metadata: '/settings/server/metadata',
    Serveroversikt: '/settings/status/dashbord',
    Bibliotekhelse: '/settings/server/biblioteker',
  };
  const problems = films.filter((f) => !f.year || !f.genre || !f.about || f.sub === false);
  return (
    <>
      {demo ? (
        <p>Designvisning · Eksempeldata og lokale valg</p>
      ) : (
        <a className="kgold" href={link[page]}>
          Åpne {page.toLowerCase()} →
        </a>
      )}
      {!demo && ((admin && ['Serveroversikt', 'Vedlikehold'].includes(page)) || page === 'Direkte-TV') && (
        <Monitor page={page} />
      )}
      {page === 'Profil' && (
        <>
          <h2>{name}</h2>
          <div className="kpills">
            {['Min liste', 'Utseende', 'Samlinger', 'Se sammen'].map((s) => (
              <button key={s} onClick={() => go(s)}>
                {s}
              </button>
            ))}
          </div>
          {demo && (
            <>
              <h2>Mitt år</h2>
              <p>247 timer · 86 filmer · 14 fullførte serier</p>
              <div className="kbars">
                {[30, 60, 70, 45, 80, 35, 24, 54, 82, 67, 96, 74].map((v, i) => (
                  <i key={i} style={{ height: v + '%' }}>
                    {'JFMAMJJASOND'[i]}
                  </i>
                ))}
              </div>
            </>
          )}
          <h2>Påbegynt</h2>
          {films
            .filter((f) => f.progress)
            .map((f) => (
              <button key={f.id} className="kentry" onClick={() => act(f)}>
                {f.title}
                <progress value={f.progress} />
              </button>
            ))}
        </>
      )}
      {page === 'Serveroversikt' && admin && (
        <>
          <h2>Aktive avspillinger ({active.length})</h2>
          {active.map((s) => (
            <div key={s.id} className="kentry">
              <b>{s.title}</b>
              {s.user} · {s.device} · {s.method}
            </div>
          ))}
          {demo &&
            ['CPU', 'GPU', 'Minne', 'Lagring'].map((s, i) => (
              <div className="kentry" key={s}>
                <b>{s}</b>
                <progress value={[0.24, 0.43, 0.31, 0.76][i]} />
              </div>
            ))}
          <div className="kpills">
            {['Bibliotekhelse', 'Vedlikehold', 'Metadata', 'Undertekster'].map((s) => (
              <button key={s} onClick={() => go(s)}>
                {s}
              </button>
            ))}
          </div>
        </>
      )}
      {page === 'Bibliotekhelse' && (
        <>
          <h2>Ufullstendig informasjon i utvalget</h2>
          <p>Kontroller tekstspor i tekstsenteret. Manglende informasjon på Hjem må bekreftes på detaljsiden.</p>
          {problems.map((f) => (
            <button className="kentry" key={f.id} onClick={() => act(f)}>
              <b>{f.title}</b>
              {[!f.year && 'År', !f.genre && 'Sjanger', !f.about && 'Beskrivelse', f.sub === false && 'Norsk tekst']
                .filter(Boolean)
                .join(' · ')}
            </button>
          ))}
          <button className="ksoft" onClick={() => go('Undertekster')}>
            Kontroller undertekster
          </button>
        </>
      )}
      {page === 'Metadata' && admin && (
        <>
          {edit ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  if (!demo) await api.patchItem(edit.id, { title: edit.title, overview: edit.about });
                  update(edit);
                  select(undefined);
                  msg('Endringen er lagret.');
                } catch {
                  msg('Kunne ikke lagre.');
                }
              }}
            >
              <label>
                Tittel
                <input required value={edit.title} onChange={(e) => select({ ...edit, title: e.target.value })} />
              </label>
              <label>
                Beskrivelse
                <textarea value={edit.about} onChange={(e) => select({ ...edit, about: e.target.value })} />
              </label>
              <button className="kgold">Lagre</button>{' '}
              <button type="button" onClick={() => select(undefined)}>
                Avbryt
              </button>
            </form>
          ) : (
            films
              .filter((f) => !f.ep)
              .map((f) => (
                <button className="kentry" key={f.id} onClick={() => select(f)}>
                  <img src={f.poster} alt="" />
                  <b>{f.title}</b>Rediger
                </button>
              ))
          )}
        </>
      )}
      {page === 'Vedlikehold' &&
        demo &&
        [
          'Undertekstsøk',
          'Kontroller filer',
          'Oppdater metadata',
          'Lag spolebilder',
          'Finn introer',
          'Tøm hurtigbuffer',
          'Sikkerhetskopier databasen',
        ].map((s, i) => (
          <label key={s} className="kentry">
            <b>{s}</b>
            <input type="time" defaultValue={'0' + (i + 1) + ':00'} />
            <input
              type="checkbox"
              checked={jobs.includes(s)}
              onChange={() => toggle(jobs.includes(s) ? jobs.filter((j) => j !== s) : [...jobs, s])}
            />
          </label>
        ))}
      {page === 'Direkte-TV' && demo && (
        <>
          <button className="ksoft" onClick={() => multi(!grid)}>
            {grid ? 'Programguide' : 'Vis fire kanaler'}
          </button>
          {channel && <h2>{channel}</h2>}
          <div className={grid ? 'kmulti' : ''}>
            {films.slice(1, 5).map((f, i) => (
              <button className="kentry" key={f.id} onClick={() => tune(f.title)}>
                <img src={f.back} alt="" />
                <b>Kanal {i + 1}</b>20.00 · {f.title}
                <progress value={f.progress} />
              </button>
            ))}
          </div>
        </>
      )}
      {page === 'Se sammen' && demo && (
        <>
          <h2>Hva skal vi se?</h2>
          <p>Avstemning · Sebastian, Liv og Ola</p>
          {films.slice(0, 3).map((f) => (
            <button key={f.id} className="kentry" onClick={() => pick(f.id)}>
              <b>{f.title}</b>
              {vote === f.id ? 'Din stemme ✓' : 'Stem'}
            </button>
          ))}
        </>
      )}
      <p role="status">{status}</p>
    </>
  );
}
