// «Se sammen»: chat, reactions and «Gi kontroll til alle». Used in the room page and in the player's chip.
//  · Chat: the newest messages come with every room state; sending applies the answer right away.
//  · Reactions float up over the video (PartyReactionLayer) and are gone after a few seconds.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { party, PARTY_REACTIONS, type PartyReaction, type PartyRoom } from '../api/party';
import { useToast } from '../components/Toast';
import { errorMessage } from '../utils/hooks';
import { applyRoom, onPartyReaction, sendPartyReaction } from './store';

const time = (ms: number) => new Date(ms).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' });

/** The chat list and the field. `compact` = inside the player's chip. */
export function PartyChat({ room, compact = false }: { room: PartyRoom; compact?: boolean }) {
  const notify = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const chat = room.chat ?? [];
  const last = chat[chat.length - 1]?.id;

  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [last]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    try {
      applyRoom(room.code, await party.chat(room.code, t));
      setText('');
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`ptalk ${compact ? 'ptalk--compact' : ''}`}>
      <ol className="ptalk__list" ref={list} aria-live="polite" aria-label="Meldinger">
        {chat.length === 0 && <li className="ptalk__empty">Ingen meldinger ennå. Si hei!</li>}
        {chat.map((m) => (
          <li key={m.id} className={`ptalk__msg ${m.mine ? 'is-mine' : ''}`}>
            <span className="ptalk__meta">
              <span className="ptalk__who">{m.mine ? 'Du' : m.name}</span>
              <time className="ptalk__time">{time(m.at)}</time>
            </span>
            <span className="ptalk__text">{m.text}</span>
          </li>
        ))}
      </ol>
      <form className="ptalk__form" onSubmit={send}>
        <input
          className="input ptalk__input"
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          placeholder="Skriv en melding …"
          aria-label="Melding"
          onKeyDown={(e) => e.stopPropagation()}
        />
        <button className="btn btn--primary btn--sm" type="submit" disabled={busy || !text.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}

/** The row of reaction buttons. */
export function PartyReactionBar({ code }: { code: string }) {
  const notify = useToast();
  const send = (emoji: string) => sendPartyReaction(code, emoji).catch((err) => notify(errorMessage(err), 'error'));
  return (
    <div className="preact-bar" role="group" aria-label="Reaksjoner">
      {PARTY_REACTIONS.map((e) => (
        <button key={e} type="button" className="preact-bar__btn" onClick={() => send(e)} aria-label={`Send ${e}`}>
          {e}
        </button>
      ))}
    </div>
  );
}

interface Floating extends PartyReaction {
  x: number;
}

/** Reactions floating up from the bottom right (over the video, or over the room page). */
export function PartyReactionLayer({ code }: { code: string }) {
  const [items, setItems] = useState<Floating[]>([]);
  useEffect(
    () =>
      onPartyReaction(code, (r) => {
        const f = { ...r, x: 8 + Math.random() * 20 };
        setItems((xs) => [...xs.slice(-20), f]);
        window.setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== r.id)), 3600);
      }),
    [code],
  );
  return (
    <div className="preact-layer" aria-hidden>
      {items.map((r) => (
        <span key={r.id} className="preact-layer__item" style={{ right: `${r.x}%` }}>
          <span className="preact-layer__emoji">{r.emoji}</span>
          <span className="preact-layer__name">{r.name}</span>
        </span>
      ))}
    </div>
  );
}

/** Host only: «Gi kontroll til alle» (in a «Verten velger» room). */
export function PartyControlSwitch({ room }: { room: PartyRoom }) {
  const notify = useToast();
  const [busy, setBusy] = useState(false);
  if (!room.isHost || room.mode !== 'host') return null;
  const on = !!room.everyoneControls;
  const toggle = async () => {
    setBusy(true);
    try {
      applyRoom(room.code, await party.setEveryoneControls(room.code, !on));
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <label className="pswitch">
      <input type="checkbox" role="switch" checked={on} disabled={busy} onChange={toggle} />
      <span className="pswitch__text">
        <span className="pswitch__title">Gi kontroll til alle</span>
        <span className="pswitch__hint">{on ? 'Alle kan spille av, pause og spole.' : 'Bare du styrer avspillingen.'}</span>
      </span>
    </label>
  );
}
