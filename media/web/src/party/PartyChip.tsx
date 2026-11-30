// «Se sammen» chip in the player's top bar: room code, who is watching, how in sync we are, and what you may control.
import { useEffect, useRef, useState } from 'react';
import type { PartyRoom } from '../api/party';
import { Icon } from '../components/Icon';
import { PartyAvatar } from './PartyAvatar';
import '../styles/party.css';
import type { SyncState } from './usePartySync';

const STATE_LABEL: Record<SyncState, string> = {
  synced: 'I takt',
  catching: 'Tar igjen …',
  paused: 'På pause',
  waiting: 'Venter …',
};

export function PartyChip({ room, state, onRoom, onStopFollowing }: { room: PartyRoom; state: SyncState; onRoom: () => void; onStopFollowing: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const host = room.members.find((m) => m.isHost);
  const rule = room.isHost
    ? 'Du er verten: avspilling, pause og spoling gjelder for alle.'
    : room.mode === 'vote'
      ? 'Alle kan spille av, pause og spole – det gjelder for hele rommet.'
      : `${host?.name ?? 'Verten'} styrer avspillingen. Du følger med automatisk – pause og spoling er låst.`;

  return (
    <div className="pchip" ref={ref}>
      <button className={`pchip__btn ${open ? 'is-open' : ''}`} onClick={() => setOpen((x) => !x)} aria-expanded={open} aria-haspopup="dialog" title="Se sammen">
        <span className={`pchip__dot pchip__dot--${state}`} aria-hidden />
        <span className="pchip__label">Se sammen</span>
        <span className="pchip__avatars" aria-hidden>
          {room.members.slice(0, 4).map((m) => (
            <PartyAvatar key={m.id} member={m} size={22} />
          ))}
          {room.members.length > 4 && <span className="pchip__more">+{room.members.length - 4}</span>}
        </span>
        <span className="sr-only">
          {room.members.length} {room.members.length === 1 ? 'person' : 'personer'}, {STATE_LABEL[state]}
        </span>
      </button>
      {open && (
        <div className="pchip__panel glass" role="dialog" aria-label="Se sammen">
          <div className="pchip__head">
            <span className="pchip__code">{room.code}</span>
            <span className={`pchip__state pchip__state--${state}`}>{STATE_LABEL[state]}</span>
          </div>
          <p className="pchip__rule">{rule}</p>
          <ul className="pchip__members">
            {room.members.map((m) => (
              <li key={m.id}>
                <PartyAvatar member={m} size={26} />
                <span className="pchip__name">{m.id === room.you ? `${m.name} (deg)` : m.name}</span>
                {m.isHost && <span className="pchip__tag">Vert</span>}
                {!m.online && <span className="pchip__tag pchip__tag--off">Borte</span>}
              </li>
            ))}
          </ul>
          <div className="pchip__actions">
            <button className="btn btn--secondary btn--sm" onClick={onRoom}>
              <Icon name="users" size={16} />
              Til rommet
            </button>
            <button className="btn btn--secondary btn--sm" onClick={() => (setOpen(false), onStopFollowing())}>
              Slutt å følge
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
