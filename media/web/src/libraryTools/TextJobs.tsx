import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/endpoints';
import { request } from '../api/client';
import type { ItemSummary, SubtitleSearchResult, SubtitleTrack } from '../api/types';
import { errorMessage } from '../utils/hooks';
import { useAuth } from '../auth/AuthContext';
const languages = { nor: 'Norsk', eng: 'Engelsk', swe: 'Svensk', dan: 'Dansk', fin: 'Finsk' };
type Report = {
  enabled: boolean;
  language: string;
  busy: boolean;
  last: number;
  checked: number;
  added: number;
  errors: number;
};
const url = '/api/admin/subtitle-night';
function Plan({ language }: { language: string }) {
  const [plan, set] = useState<Report>(),
    [error, fail] = useState('');
  useEffect(() => {
    request<Report>(url).then(set, () => fail('Serveren støtter ikke nattlig søk.'));
  }, []);
  return (
    <details>
      <summary>Automatisk tekstsøk om natten</summary>
      <p>
        Opptil 50 titler i vedlikeholdsvinduet. Kun komplette tekster med bekreftet filtreff. Søket bruker serverens
        tekstleverandører og kan bruke nedlastingskvoten.
      </p>
      {plan && (
        <>
          <p>
            {plan.enabled ? 'På · ' + plan.language : 'Av'} ·{' '}
            {plan.busy ? 'Kjører' : plan.last ? new Date(plan.last).toLocaleString('nb-NO') : 'Ikke kjørt'} ·{' '}
            {plan.checked} kontrollert · {plan.added} hentet · {plan.errors} feil
          </p>
          <button
            className="btn"
            onClick={() =>
              request<Report>(url, { method: 'PUT', body: { enabled: !plan.enabled, language } }).then(set, (e) =>
                fail(errorMessage(e)),
              )
            }
          >
            {plan.enabled ? 'Slå av' : 'Slå på for ' + language}
          </button>
        </>
      )}
      {error}
    </details>
  );
}
function Track({ track, id }: { track: SubtitleTrack; id: string }) {
  const [offset, shift] = useState(track.offsetMs || 0),
    [status, msg] = useState('');
  const [busy, setBusy] = useState(false);
  async function check(sync = false, clean = false) {
    setBusy(true);
    msg('Analyserer …');
    try {
      const r = await request<{
        score: number;
        fast: number;
        errors: number;
        language: string | null;
        mismatch: boolean;
        ads: number[];
        offsetMs: number | null;
        removed: number;
        count: number;
      }>('/api/subtitles/' + encodeURIComponent(track.id) + '/analyze', { method: 'POST', body: { sync, clean } });
      if (sync && r.offsetMs !== null) shift(r.offsetMs);
      msg(
        r.count +
          ' linjer · ' +
          r.score +
          '/100 · ' +
          r.errors +
          ' tidsfeil · ' +
          r.fast +
          ' raske · ' +
          (r.language || 'ukjent språk') +
          (r.mismatch ? ' (sjekk språk!)' : '') +
          ' · ' +
          (clean ? r.removed + ' reklamelinjer fjernet' : r.ads.length + ' mulige reklamelinjer') +
          (sync
            ? r.offsetMs === null
              ? ' · Usikkert treff. Beholder tiden.'
              : ' · Forslag ' + r.offsetMs + ' ms. Trykk Lagre for å bruke det.'
            : ''),
      );
    } catch (e) {
      msg(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="btn-row">
      {track.language} · {track.title || track.format}
      <button className="btn btn--sm" disabled={busy} onClick={() => check()}>
        Kontroller
      </button>
      <button className="btn btn--sm" disabled={busy} onClick={()=>check(true)}>Synkroniser mot lyd</button>
      <button className="btn btn--sm" disabled={busy} onClick={()=>{if(confirm('Fjerne kjente reklamelinjer fra den redigerte teksten for alle? Originalen beholdes.'))void check(false,true)}}>Fjern reklame</button>
      <label>
        Forskyvning i ms{' '}
        <input
          type="number"
          min="-600000"
          max="600000"
          step="100"
          value={offset}
          onChange={(e) => shift(Number(e.target.value))}
        />
      </label>
      <button
        className="btn btn--sm"
        onClick={() =>
          api.patchSubtitle(track.id, { offsetMs: offset }).then(
            () => msg('Lagret'),
            (e) => msg(errorMessage(e)),
          )
        }
      >
        Lagre
      </button>
      <Link
        className="btn btn--sm"
        to={'/subtitles/' + encodeURIComponent(track.id) + '/edit?item=' + encodeURIComponent(id)}
      >
        Rediger
      </Link>
      {status}
    </div>
  );
}
export function TextJobs({ items }: { items: ItemSummary[] }) {
  const { user } = useAuth();
  const admin = !!user?.isAdmin;
  const [models, available] = useState<string[]>([]),
    [model, choose] = useState('');
  useEffect(() => {
    if (admin)
      request<{ available: boolean; models: string[] }>('/api/admin/transcription').then(
        (r) => {
          if (r.available) available(r.models);
        },
        () => {},
      );
  }, [admin]);
  const [lang, pick] = useState(
    Object.hasOwnProperty.call(languages, user?.preferences.subtitleLanguage || '')
      ? user!.preferences.subtitleLanguage!
      : 'nor',
  );
  const [hits, set] = useState<Record<string, SubtitleSearchResult[]>>({}),
    [tracks, show] = useState<Record<string, SubtitleTrack[]>>({});
  const [busy, wait] = useState(false),
    [log, append] = useState<string[]>([]),
    [page, more] = useState(30);
  const stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  function note(text: string) {
    append((a) => [text, ...a].slice(0, 150));
  }
  async function run(rows: ItemSummary[], job: (item: ItemSummary) => Promise<string>) {
    if (busy) return;
    stop.current = false;
    wait(true);
    let n = 0;
    for (const x of rows) {
      if (stop.current) break;
      try {
        note([x.showTitle, x.title, await job(x)].filter(Boolean).join(' · '));
      } catch (e) {
        note(x.title + ' · ' + errorMessage(e));
      }
      n++;
    }
    wait(false);
    note(n + ' av ' + rows.length + ' behandlet');
  }
  async function inspect(x: ItemSummary) {
    const d = await api.item(x.id);
    const list = d.mediaSources.flatMap((m) => m.subtitleTracks);
    show((a) => ({ ...a, [x.id]: list }));
    return list;
  }
  async function download(x: ItemSummary, h: SubtitleSearchResult) {
    const t = await api.downloadSubtitle(x.id, h.provider, h.id, h);
    show((a) => ({ ...a, [x.id]: [...(a[x.id] || []), t] }));
    set((a) => ({ ...a, [x.id]: [] }));
    return 'Hentet ' + (t.language || lang);
  }
  async function search(x: ItemSummary, auto = false) {
    if (auto && (await inspect(x)).some((t) => !t.forced && t.language === lang)) return 'Har tekst';
    const list = (await api.searchSubtitles(x.id, [lang])).sort(
      (a, b) => Number(!!b.hashMatch) - Number(!!a.hashMatch) || b.rating - a.rating || b.downloads - a.downloads,
    );
    set((a) => ({ ...a, [x.id]: list }));
    const best = list.find((h) => h.hashMatch && !h.forced && h.language === lang);
    if (auto && best && admin && !stop.current) return download(x, best);
    return list.length + ' treff';
  }
  function upload(x: ItemSummary, files: File[]) {
    if (!admin || !files.length) return;
    void run([x], async () => {
      for (const file of files) {
        if (stop.current) break;
        if (!/\.(srt|vtt)$/i.test(file.name) || file.size > 5000000) throw new Error('Velg SRT eller VTT under 5 MB.');
        const content = await file.text();
        if (!content.includes('-->')) throw new Error('Mangler tidskoder');
        const t = await api.uploadSubtitle(x.id, { language: lang, content, fileName: file.name });
        show((a) => ({ ...a, [x.id]: [...(a[x.id] || []), t] }));
        note('Lastet opp ' + file.name);
      }
      return 'Opplasting avsluttet';
    });
  }
  return (
    <>
      <div className="btn-row">
        <select
          aria-label="Tekstspråk"
          className="input input--sm"
          disabled={busy}
          value={lang}
          onChange={(e) => {
            pick(e.target.value);
            set({});
          }}
        >
          {Object.entries(languages).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
        <button disabled={busy || !items.length} className="btn" onClick={() => run(items, (x) => search(x))}>
          Søk i utvalget ({items.length})
        </button>
        {admin && (
          <button
            disabled={busy || !items.length}
            className="btn"
            onClick={() => {
              if (
                confirm(
                  'Hente komplette tekster med bekreftet filtreff for utvalget? Nedlastinger kan bruke leverandørens kvote.',
                )
              )
                void run(items, (x) => search(x, true));
            }}
          >
            Hent sikre treff
          </button>
        )}
        {busy && (
          <button
            className="btn"
            onClick={() => {
              stop.current = true;
            }}
          >
            Stopp etter denne
          </button>
        )}
      </div>
      {admin && (
        <>
          <Plan language={lang} />
          <details>
            <summary>Whisper · Lag tekst fra første lydspor</summary>
            {models.length ? (
              <label>
                Velg talespråket over og modell her{' '}
                <select className="input" value={model} onChange={(e) => choose(e.target.value)}>
                  <option value="">Velg modell</option>
                  {models.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
            ) : (
              <p>Serveren trenger whisper-cli og en lokal ggml-modell. Ingen modell lastes ned.</p>
            )}
          </details>
        </>
      )}
      {log.length > 0 && (
        <details>
          <summary role="status">{log[0]}</summary>
          {log.slice(1).map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </details>
      )}
      {items.slice(0, page).map((x) => (
        <section
          className="lt-entry"
          key={x.id}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            upload(x, Array.from(e.dataTransfer.files));
          }}
        >
          <div className="btn-row">
            <strong>
              {x.showTitle} {x.title} {x.year}
            </strong>
            <button disabled={busy} className="btn btn--sm" onClick={() => run([x], (x) => search(x))}>
              Søk
            </button>
            {admin && (
              <>
                <button
                  disabled={busy}
                  className="btn btn--sm"
                  onClick={() => run([x], async (x) => (await inspect(x)).length + ' spor')}
                >
                  Vis spor
                </button>
                {model && (
                  <button
                    className="btn btn--sm"
                    disabled={busy}
                    onClick={() =>
                      run([x], async (x) => {
                        await request('/api/items/' + encodeURIComponent(x.id) + '/transcribe', {
                          method: 'POST',
                          body: { model, language: lang },
                        });
                        return 'Whisper lagt i oppgavekøen';
                      })
                    }
                  >
                    Lag med Whisper
                  </button>
                )}
                <label className="btn btn--sm lt-file">
                  Last opp eller slipp her
                  <input
                    disabled={busy}
                    type="file"
                    multiple
                    accept=".srt,.vtt"
                    onChange={(e) => {
                      upload(x, Array.from(e.target.files || []));
                      e.target.value = '';
                    }}
                  />
                </label>
              </>
            )}
          </div>
          {tracks[x.id]
            ?.filter((t) => t.textBased)
            .map((t) => (
              <Track id={x.id} track={t} key={t.id} />
            ))}
          {hits[x.id]?.map((h) => (
            <div className="btn-row" key={h.provider + h.id}>
              {h.release || h.fileName} · {h.language} {h.hashMatch ? ' · Filtreff' : ''}{' '}
              {h.forced ? ' · Kun fremmedspråk' : ''}
              {admin && (
                <button disabled={busy} className="btn btn--sm" onClick={() => run([x], (x) => download(x, h))}>
                  Hent
                </button>
              )}
            </div>
          ))}
        </section>
      ))}
      {items.length > page && (
        <button className="btn" onClick={() => more(page + 30)}>
          Vis flere
        </button>
      )}
    </>
  );
}
