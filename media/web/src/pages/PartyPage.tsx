// «Se sammen» (watch party): /se-sammen opens or joins a room, /se-sammen/:code is the room (invite links land here).
// Everybody streams on their own; the room shares what is shown and the timeline (docs/API.md › Se sammen).
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/endpoints';
import { cleanPartyCode, party, partyInviteUrl, type PartyItem, type PartyMode, type PartyRoom } from '../api/party';
import type { ItemSummary } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { Spinner } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Img } from '../components/Img';
import { PageHeader } from '../components/PageHeader';
import { useToast } from '../components/Toast';
import { PartyAvatar } from '../party/PartyAvatar';
import { enterRoom, playableFor, useStartParty } from '../party/start';
import { PartyChat, PartyControlSwitch, PartyReactionBar, PartyReactionLayer } from '../party/PartyTalk';
import { applyRoom, dropRoom, expectedPosition, getActiveParty, setActiveParty, useParty } from '../party/store';
import { usePlayerHost } from '../player/PlayerHost';
import { episodeCode, formatRuntime } from '../utils/format';
import { errorMessage, useDebounced, useDocumentTitle } from '../utils/hooks';
import '../styles/party.css';

/** Original line icons for this page (24×24, stroke). */
const GLYPH = {
  crown: 'M3.5 8.5 8 12l4-6.5 4 6.5 4.5-3.5L19 18H5zM5 21h14',
  ballot: 'M4 11h16v9H4zM8 11V4h8v7M10 7.5l1.5 1.5 3-3M4 15h16',
  ticket: 'M3 7.5a1.5 1.5 0 0 1 1.5-1.5h15A1.5 1.5 0 0 1 21 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5V14a2 2 0 0 0 0-4zM14.5 6v2M14.5 11v2M14.5 16v2',
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z',
  paste: 'M9 4h6v3H9zM7 5.5H5.5A1.5 1.5 0 0 0 4 7v12.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V7a1.5 1.5 0 0 0-1.5-1.5H17M8.5 12.5h7M8.5 16h5',
};
function Glyph({ name, size = 22 }: { name: keyof typeof GLYPH; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={GLYPH[name]} />
    </svg>
  );
}

export function PartyPage() {
  const { code } = useParams();
  useDocumentTitle('Se sammen');
  return code ? <RoomRoute key={code} code={cleanPartyCode(code)} /> : <PartyStart />;
}

// ---------------------------------------------------------------- start page

function PartyStart() {
  const { system } = useAuth();
  const navigate = useNavigate();
  const notify = useToast();
  const startParty = useStartParty();
  const [mode, setMode] = useState<PartyMode>('host');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [mine, setMine] = useState<PartyRoom[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    party.mine().then(setMine, () => undefined);
  }, []);

  const create = async () => {
    setBusy(true);
    await startParty({ mode });
    setBusy(false);
  };
  const join = (e?: FormEvent) => {
    e?.preventDefault();
    if (code.length === 8) navigate(`/se-sammen/${code}`);
  };
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      // An invitation link or the bare code
      const last = text.trim().split(/[/?#]/).filter(Boolean).pop() ?? '';
      const c = cleanPartyCode(last.length >= 8 ? last : text);
      setCode(c);
      if (c.length < 8) notify('Fant ingen kode på åtte tegn i utklippstavlen', 'info');
    } catch {
      notify('Nettleseren slapp ikke til utklippstavlen – skriv koden inn', 'info');
      inputRef.current?.focus();
    }
  };

  return (
    <div className="page party">
      <PageHeader title="Se sammen" subtitle={system?.name} />
      <header className="party__hero">
        <h1 className="party__title">Se sammen, uansett hvor dere er.</h1>
        <p className="party__lead">Åpne et rom, del koden, og alle spiller av samtidig. Verten velger hva som vises, eller hele rommet stemmer.</p>
      </header>

      {mine.length > 0 && (
        <div className="party__rejoin">
          {mine.map((r) => (
            <Link key={r.code} to={`/se-sammen/${r.code}`} className="party__rejoin-row" data-nav>
              <Icon name="users" size={18} />
              <span>
                Du er med i rommet <b className="mono">{r.code}</b>
                {r.item ? ` – ${r.item.showTitle ?? r.item.title}` : ''}
              </span>
              <span className="party__rejoin-go">
                Gå til rommet <Icon name="chevronRight" size={16} />
              </span>
            </Link>
          ))}
        </div>
      )}

      <div className="party__cards">
        <section className="party-card" aria-labelledby="party-start">
          <div className="party-card__icon">
            <Glyph name="spark" />
          </div>
          <h2 id="party-start" className="party-card__title">
            Start en visning
          </h2>
          <p className="party-card__text">Åpne et tomt rom nå og velg hva dere skal se når folk har kommet.</p>
          <div className="party-modes" role="radiogroup" aria-label="Hvem velger">
            <ModeTile mode="host" current={mode} onPick={setMode} icon={<Glyph name="crown" size={20} />} title="Verten velger" text="Du velger, alle ser." />
            <ModeTile mode="vote" current={mode} onPick={setMode} icon={<Glyph name="ballot" size={20} />} title="Alle stemmer" text="Alle foreslår, rommet stemmer." />
          </div>
          <button className="btn btn--primary btn--lg" onClick={() => void create()} disabled={busy} data-nav>
            {busy ? <Spinner size={18} /> : null}
            Lag rom
          </button>
          <p className="party-card__note">
            Vet du allerede hva du vil se? Åpne siden for filmen eller serien og velg <b>Start «Se sammen» med denne</b> i menyen.
          </p>
        </section>

        <section className="party-card" aria-labelledby="party-join">
          <div className="party-card__icon">
            <Glyph name="ticket" />
          </div>
          <h2 id="party-join" className="party-card__title">
            Bli med
          </h2>
          <p className="party-card__text">Har du fått en kode fra verten? Skriv den inn her. Invitasjonslenker åpner rommet direkte.</p>
          <form className="party-join" onSubmit={join}>
            <label className="sr-only" htmlFor="party-code">
              Romkode
            </label>
            <div className="party-code">
              <input
                id="party-code"
                ref={inputRef}
                className="party-code__input"
                value={code}
                onChange={(e) => setCode(cleanPartyCode(e.target.value))}
                placeholder="ABCD1234"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                inputMode="text"
                maxLength={12}
                aria-describedby="party-code-hint"
                data-nav
              />
              <button type="button" className="party-code__paste" onClick={() => void paste()} data-nav>
                <Glyph name="paste" size={17} />
                Lim inn
              </button>
            </div>
            <span id="party-code-hint" className="sr-only">
              Åtte tegn, bokstaver og tall
            </span>
            <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={code.length !== 8} data-nav>
              Bli med
            </button>
          </form>
        </section>
      </div>

      <ol className="party-steps">
        <Step n={1} title="Åpne et rom" text="Lag et her, eller start fra en hvilken som helst film eller episode." />
        <Step n={2} title="Del koden" text="Send invitasjonslenken eller den åtte tegn lange koden." />
        <Step n={3} title="Se samtidig" text="Spill av, pause og spol sammen." />
      </ol>
    </div>
  );
}

function ModeTile({ mode, current, onPick, icon, title, text }: { mode: PartyMode; current: PartyMode; onPick: (m: PartyMode) => void; icon: ReactNode; title: string; text: string }) {
  const on = mode === current;
  return (
    <button type="button" role="radio" aria-checked={on} className={`party-mode ${on ? 'is-on' : ''}`} onClick={() => onPick(mode)} data-nav>
      <span className="party-mode__icon">{icon}</span>
      <span className="party-mode__title">{title}</span>
      <span className="party-mode__text">{text}</span>
      <span className="party-mode__check" aria-hidden>
        {on && <Icon name="check" size={13} strokeWidth={3} />}
      </span>
    </button>
  );
}

function Step({ n, title, text }: { n: number; title: string; text: string }) {
  return (
    <li className="party-step">
      <span className="party-step__n">{n}</span>
      <div>
        <div className="party-step__title">{title}</div>
        <div className="party-step__text">{text}</div>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------- the room

function RoomRoute({ code }: { code: string }) {
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  useEffect(() => {
    let live = true;
    party.join(code).then(
      (room) => {
        if (!live) return;
        applyRoom(code, room);
        enterRoom(code);
        setJoined(true);
      },
      (e) => live && setJoinError(errorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [code]);

  if (joinError) return <RoomGone title="Kan ikke bli med" text={joinError} />;
  if (!joined) {
    return (
      <div className="page page--padded-top party party--center">
        <Spinner size={32} label="Blir med i rommet" />
      </div>
    );
  }
  return <Room code={code} />;
}

function RoomGone({ title, text }: { title: string; text: string }) {
  return (
    <div className="page page--padded-top party party--center">
      <div className="party-gone">
        <div className="party-card__icon">
          <Icon name="users" size={22} />
        </div>
        <h1 className="party-card__title">{title}</h1>
        <p className="party-card__text">{text}</p>
        <Link to="/se-sammen" className="btn btn--primary btn--lg" data-nav>
          Til «Se sammen»
        </Link>
      </div>
    </div>
  );
}

const itemLine = (it: PartyItem) =>
  it.type === 'episode'
    ? [episodeCode(it), it.title].filter(Boolean).join(' · ')
    : [it.year, formatRuntime(it.runtime)].filter(Boolean).join(' · ');

function Room({ code }: { code: string }) {
  const { room, closed, error } = useParty(code);
  const navigate = useNavigate();
  const notify = useToast();
  const { user } = useAuth();
  const player = usePlayerHost();
  const [busy, setBusy] = useState<string | null>(null);
  const followingHere = player.session?.party === code;

  const act = async (key: string, fn: () => Promise<PartyRoom | { ok: true }>) => {
    setBusy(key);
    try {
      const r = await fn();
      if ('code' in r) applyRoom(code, r);
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  /** Open the player in party mode at the room's position (or expand the mini player that already follows). */
  const watch = (r: PartyRoom) => {
    if (!r.item) return;
    if (followingHere && player.session?.itemId === r.item.id) return navigate(`/play/${encodeURIComponent(r.item.id)}`);
    navigate(`/play/${encodeURIComponent(r.item.id)}?party=${code}&t=${Math.floor(expectedPosition(r))}`);
  };

  // «Start» (the host, or a vote with a majority): everybody on this page goes to the player.
  const seenSeq = useRef<number | null>(null);
  useEffect(() => {
    if (!room) return;
    const first = seenSeq.current == null;
    const prev = seenSeq.current;
    seenSeq.current = room.playback.seq;
    if (first || prev === room.playback.seq) return;
    if (room.started && room.playback.action === 'start' && !followingHere) watch(room);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.playback.seq]);

  if (closed) return <RoomGone title="Rommet er stengt" text={closed} />;
  if (error && !room) return <RoomGone title="Kan ikke vise rommet" text={error} />;
  if (!room) {
    return (
      <div className="page page--padded-top party party--center">
        <Spinner size={32} />
      </div>
    );
  }

  const leave = async () => {
    try {
      await party.leave(code);
    } catch {
      /* already gone */
    }
    if (getActiveParty() === code) setActiveParty(null);
    if (player.session?.party === code) player.setParty(null);
    dropRoom(code);
    navigate('/se-sammen');
  };
  const end = async () => {
    if (!window.confirm('Avslutte visningen for alle i rommet?')) return;
    try {
      await party.end(code);
    } catch (e) {
      return notify(errorMessage(e), 'error');
    }
    if (player.session?.party === code) player.setParty(null);
    setActiveParty(null);
    dropRoom(code);
    navigate('/se-sammen');
  };
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(`${what} er kopiert`, 'success');
    } catch {
      notify(text);
    }
  };

  const item = room.item;
  const host = room.members.find((m) => m.isHost);
  const vote = room.mode === 'vote';
  const canPick = room.isHost || vote;

  return (
    <div className="page page--padded-top party party--room">
      <PartyReactionLayer code={code} />
      <header className="party-room__head">
        <div>
          <div className="t-label party__eyebrow">SE SAMMEN · {vote ? 'ALLE STEMMER' : 'VERTEN VELGER'}</div>
          <h1 className="party-room__title">{item ? item.showTitle ?? item.title : 'Velg hva dere skal se'}</h1>
          <p className="party__lead party__lead--sm">
            {room.isHost
              ? vote
                ? 'Du er verten. Alle kan foreslå og stemme – du kan starte forslaget som leder når som helst.'
                : room.started
                  ? room.everyoneControls
                    ? 'Du er verten. Alle i rommet kan spille av, pause og spole.'
                    : 'Du er verten. Avspilling, pause og spoling gjelder for alle.'
                  : 'Du er verten. Velg en tittel og trykk Start når alle er klare.'
              : vote
                ? 'Foreslå noe eller stem på et forslag. Får ett forslag flertall, starter det for alle.'
                : room.everyoneControls
                  ? `${host?.name ?? 'Verten'} velger hva dere ser. Alle kan spille av, pause og spole.`
                  : `${host?.name ?? 'Verten'} velger hva dere ser og styrer avspillingen.`}
          </p>
        </div>
      </header>

      <div className="party-room">
        <div className="party-room__main">
          {item ? (
            <NowShowing
              item={item}
              room={room}
              busy={busy}
              following={followingHere && player.session?.itemId === item.id}
              onStart={() => void act('start', () => party.start(code, 0))}
              onWatch={() => watch(room)}
            />
          ) : (
            <div className="party-empty">
              <Icon name="film" size={26} />
              <div>
                <div className="party-empty__title">{room.isHost || vote ? 'Velg hva dere skal se' : 'Venter på verten'}</div>
                <div className="party-empty__text">
                  {room.isHost ? 'Søk under. Du kan bytte når som helst.' : vote ? 'Søk under og foreslå noe – så stemmer rommet.' : `${host?.name ?? 'Verten'} velger snart.`}
                </div>
              </div>
            </div>
          )}

          {vote && (
            <section className="party-section" aria-labelledby="party-sugg">
              <div className="party-section__head">
                <h2 id="party-sugg" className="party-section__title">
                  Forslag
                </h2>
                <span className="party-section__hint">
                  Én stemme hver. {room.majority} av {room.members.length} stemmer starter forslaget.
                </span>
                {room.isHost && room.suggestions.length > 0 && (
                  <button className="btn btn--sm" onClick={() => void act('winner', () => party.winner(code))} disabled={busy === 'winner'}>
                    Start lederen
                  </button>
                )}
              </div>
              {room.suggestions.length === 0 ? (
                <p className="party-section__empty">Ingen forslag ennå.</p>
              ) : (
                <ul className="party-sugg">
                  {room.suggestions.map((s) => (
                    <li key={s.item.id} className={`party-sugg__row ${s.mine ? 'is-mine' : ''}`}>
                      <div className="party-sugg__art">
                        <Img src={s.item.posterUrl ?? s.item.thumbUrl} title={s.item.showTitle ?? s.item.title} width={120} showTitle={false} />
                      </div>
                      <div className="party-sugg__info">
                        <div className="party-sugg__title">{s.item.type === 'episode' ? s.item.showTitle ?? s.item.title : s.item.title}</div>
                        <div className="party-sugg__line">{itemLine(s.item)}</div>
                        <div className="party-votes" aria-label={`${s.votes.length} av ${room.members.length} stemmer`}>
                          <span className="party-votes__bar">
                            <span style={{ width: `${(s.votes.length / Math.max(1, room.members.length)) * 100}%` }} />
                          </span>
                          <span className="party-votes__n">
                            {s.votes.length} {s.votes.length === 1 ? 'stemme' : 'stemmer'}
                          </span>
                        </div>
                      </div>
                      <button
                        className={`btn btn--sm ${s.mine ? 'btn--primary' : ''}`}
                        aria-pressed={s.mine}
                        onClick={() => void act(`vote:${s.item.id}`, () => party.vote(code, s.mine ? null : s.item.id))}
                        disabled={busy === `vote:${s.item.id}`}
                      >
                        {s.mine ? (
                          <>
                            <Icon name="check" size={14} strokeWidth={3} /> Stemt
                          </>
                        ) : (
                          'Stem'
                        )}
                      </button>
                      {(room.isHost || s.by === room.you) && (
                        <button className="party-x" aria-label={`Fjern forslaget ${s.item.title}`} title="Fjern forslaget" onClick={() => void act(`rm:${s.item.id}`, () => party.removeSuggestion(code, s.item.id))}>
                          <Icon name="close" size={14} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {room.queue && <section className="party-section">
            <h2 className="party-section__title">Felles kø ({room.queue.length})</h2>
            {room.queue.map(x=><p key={x.id}>{x.showTitle} {x.title} {room.isHost && <>
              <button className="btn btn--sm" onClick={()=>void act('play',()=>party.queue(code,'play',x.id))}>Spill nå</button>
              <button className="btn btn--sm" onClick={()=>void act('remove',()=>party.queue(code,'remove',x.id))}>Fjern</button></>}</p>)}
            {room.isHost && <details><summary>Legg til i kø</summary><Picker label="Legg til" onPick={async id=>{applyRoom(code,await party.queue(code,'add',id))}}/></details>}
          </section>}
          {canPick && (
            <Picker
              label={vote ? 'Foreslå' : item ? 'Bytt' : 'Velg'}
              onPick={async (id) => {
                const r = vote ? await party.suggest(code, id) : await party.setItem(code, id);
                applyRoom(code, r);
              }}
            />
          )}
        </div>

        <aside className="party-room__side">
          <section className="party-invite" aria-label="Invitasjon">
            <div className="party-invite__label">Romkode</div>
            <div className="party-invite__code mono" aria-label={`Romkode ${room.code.split('').join(' ')}`}>
              {room.code.slice(0, 4)}
              <span>{room.code.slice(4)}</span>
            </div>
            <div className="party-invite__actions">
              <button className="btn btn--primary btn--sm" onClick={() => void copy(partyInviteUrl(room.code), 'Lenken')} data-nav>
                <Icon name="link" size={15} />
                Kopier lenke
              </button>
              <button className="btn btn--sm" onClick={() => void copy(room.code, 'Koden')} data-nav>
                <Icon name="copy" size={15} />
                Kopier kode
              </button>
            </div>
          </section>

          <section className="party-members" aria-labelledby="party-who">
            <h2 id="party-who" className="party-section__title">
              I rommet <span className="party-members__n">{room.members.length}</span>
            </h2>
            <ul>
              {room.members.map((m) => (
                <li key={m.id} className="party-member">
                  <PartyAvatar member={m} size={34} />
                  <span className="party-member__name">
                    {m.name}
                    {m.id === room.you && <span className="party-member__you"> (deg)</span>}
                  </span>
                  {m.isHost && (
                    <span className="party-member__host" title="Vert">
                      <Glyph name="crown" size={15} /> Vert
                    </span>
                  )}
                  {!m.online && <span className="party-member__away">Borte</span>}
                  {room.isHost && !m.isHost && (
                    <button className="party-member__make" onClick={() => void act(`host:${m.id}`, () => party.setHost(code, m.id))} title={`Gjør ${m.name} til vert`}>
                      Gjør til vert
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <PartyControlSwitch room={room} />

          <section className="party-chat" aria-labelledby="party-chat">
            <h2 id="party-chat" className="party-section__title">
              Chat
            </h2>
            <PartyReactionBar code={code} />
            <PartyChat room={room} />
          </section>

          <div className="party-room__foot">
            <button className="btn btn--sm btn--ghost" onClick={() => void leave()} data-nav>
              Forlat rommet
            </button>
            {room.isHost && (
              <button className="btn btn--sm btn--danger" onClick={() => void end()} data-nav>
                Avslutt for alle
              </button>
            )}
          </div>
          {user && <p className="party-room__fine">Alle strømmer i sin egen kvalitet – bare tidslinjen deles.</p>}
        </aside>
      </div>
    </div>
  );
}

function NowShowing({
  item,
  room,
  busy,
  following,
  onStart,
  onWatch,
}: {
  item: PartyItem;
  room: PartyRoom;
  busy: string | null;
  following: boolean;
  onStart: () => void;
  onWatch: () => void;
}) {
  return (
    <section className="party-now" aria-label="Det som vises">
      <div className="party-now__art">
        <Img src={item.backdropUrl ?? item.thumbUrl ?? item.posterUrl} title={item.showTitle ?? item.title} width={960} showTitle={false} />
      </div>
      <div className="party-now__body">
        <div className="party-now__status">{room.started ? (room.playback.playing ? 'Spilles nå' : 'På pause') : 'Klar'}</div>
        <div className="party-now__title">{item.type === 'episode' ? item.showTitle ?? item.title : item.title}</div>
        <div className="party-now__line">{itemLine(item)}</div>
        <div className="party-now__actions">
          {room.started ? (
            <button className="btn btn--play btn--lg" onClick={onWatch} data-nav>
              <Icon name="play" size={16} />
              {following ? 'Åpne spilleren' : 'Se med'}
            </button>
          ) : room.isHost ? (
            <button className="btn btn--play btn--lg" onClick={onStart} disabled={busy === 'start'} data-nav>
              <Icon name="play" size={16} />
              Start
            </button>
          ) : (
            <span className="party-now__wait">Venter på at verten starter …</span>
          )}
        </div>
      </div>
    </section>
  );
}

/** Search the library for a film or an episode (series use their next episode). */
function Picker({ label, onPick }: { label: string; onPick: (itemId: string) => Promise<void> }) {
  const notify = useToast();
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim(), 300);
  const [results, setResults] = useState<ItemSummary[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (query.length < 2) {
      setResults(null);
      return;
    }
    const ac = new AbortController();
    setLoading(true);
    api
      .search(query, ac.signal)
      .then((r) => setResults([...r.movies, ...r.shows, ...r.episodes].slice(0, 18)))
      .catch((e) => (e as Error).name !== 'AbortError' && setResults([]))
      .finally(() => !ac.signal.aborted && setLoading(false));
    return () => ac.abort();
  }, [query]);

  const pick = async (it: ItemSummary) => {
    setBusy(it.id);
    try {
      const id = await playableFor(it);
      if (!id) throw new Error('Fant ingen episode å se');
      await onPick(id);
      setQ('');
      setResults(null);
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const list = useMemo(() => results ?? [], [results]);
  return (
    <section className="party-section" aria-labelledby="party-pick">
      <h2 id="party-pick" className="party-section__title">
        {label === 'Foreslå' ? 'Foreslå noe' : 'Finn noe å se'}
      </h2>
      <div className="party-search">
        <Icon name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk etter film eller serie" aria-label="Søk etter film eller serie" data-nav />
        {loading && <Spinner size={16} />}
      </div>
      {results && list.length === 0 && !loading && <p className="party-section__empty">Fant ingenting som passer «{query}».</p>}
      {list.length > 0 && (
        <ul className="party-results">
          {list.map((it) => (
            <li key={it.id} className="party-result">
              <div className="party-result__art">
                <Img src={it.posterUrl ?? it.thumbUrl} title={it.showTitle ?? it.title} width={120} showTitle={false} />
              </div>
              <div className="party-result__info">
                <div className="party-result__title">{it.type === 'episode' ? it.showTitle ?? it.title : it.title}</div>
                <div className="party-result__line">
                  {it.type === 'episode'
                    ? [episodeCode(it), it.title].filter(Boolean).join(' · ')
                    : it.type === 'show'
                      ? 'Serie – neste episode'
                      : [it.year, formatRuntime(it.runtime)].filter(Boolean).join(' · ')}
                </div>
              </div>
              <button className="btn btn--sm" onClick={() => void pick(it)} disabled={busy === it.id} data-nav>
                {busy === it.id ? <Spinner size={14} /> : label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
