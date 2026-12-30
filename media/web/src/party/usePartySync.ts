// «Se sammen» in the player: every member streams on their own; only the timeline follows the room.
//  · Followers seek when they are more than 2 s off, and nudge the speed (0.95× / 1.05×) for smaller drift.
//  · The host is the clock: their play / pause / seek go to the room, and when their own video drifts from the room's
//    timeline (buffering, a slow start) they re-anchor it («sync»). In a vote room – or when the host gave control to
//    everybody – anyone may play, pause and seek.
//  · In a «Verten velger» room the members' own pause / seek are not sent – the player explains why.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { party, type PartyRoom } from '../api/party';
import { errorMessage } from '../utils/hooks';
import { applyRoom, expectedPosition, serverNow, useParty } from './store';

export type SyncState = 'synced' | 'catching' | 'paused' | 'waiting';

interface Options {
  code: string | null;
  itemId: string;
  videoRef: RefObject<HTMLVideoElement>;
  /** the stream is loaded and showing (no spinner, no error) */
  ready: boolean;
  casting: boolean;
  notice: (text: string) => void;
  /** open another item in the player (the room moved on) */
  openItem: (id: string, t: number) => void;
  /** the room ended / we are no longer in it */
  onGone: (reason: string) => void;
}

const HARD_DRIFT = 2;
const SOFT_DRIFT = 0.25;
const HOST_DRIFT = 1;

export function usePartySync(o: Options) {
  const { room, closed, error } = useParty(o.code);
  const opts = useRef(o);
  opts.current = o;
  const roomRef = useRef<PartyRoom | null>(room);
  roomRef.current = room;
  const appliedSeq = useRef(-1);
  const lastLocal = useRef(0);
  const lastSync = useRef(0);
  const lastHardSeek = useRef(0);
  const seekCost = useRef(0.2);
  const seekStarted = useRef(0);
  const playFailedAt = useRef(0);
  const openedFor = useRef<string | null>(null);
  const [state, setState] = useState<SyncState>('waiting');

  const reports = !!room?.queue && room.item?.id === o.itemId;
  useEffect(() => {
    const code = o.code;
    const v = o.videoRef.current;
    if (!code || !reports || !v) return;
    let sent = false;
    let timer = 0;
    const clear = () => {
      window.clearTimeout(timer);
      if (sent) void party.buffer(code, o.itemId, false).catch(() => {});
      sent = false;
    };
    const wait = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (sent || v.paused || v.readyState >= 3) return;
        sent = true;
        void party.buffer(code, o.itemId, true).catch(() => {});
      }, 1500);
    };
    v.addEventListener('waiting', wait);
    for (const event of ['playing','pause','ended','error']) v.addEventListener(event, clear);
    return () => {
      clear();
      v.removeEventListener('waiting', wait);
      for (const event of ['playing','pause','ended','error']) v.removeEventListener(event, clear);
    };
  }, [reports, o.code, o.itemId, o.videoRef]);
  const active = !!o.code && !!room;
  const onItem = active && room!.item?.id === o.itemId;

  // The room ended or we were removed → stop following.
  useEffect(() => {
    if (!o.code) return;
    const reason = closed ?? error;
    if (reason) opts.current.onGone(reason);
  }, [o.code, closed, error]);

  // Measure how long a seek takes (an HLS transcode may restart) so the next hard seek aims a little ahead.
  useEffect(() => {
    const v = o.videoRef.current;
    if (!v) return;
    const onSeeking = () => (seekStarted.current = performance.now());
    const onSeeked = () => {
      if (seekStarted.current) seekCost.current = Math.min(5, Math.max(0.1, (performance.now() - seekStarted.current) / 1000));
      seekStarted.current = 0;
    };
    v.addEventListener('seeking', onSeeking);
    v.addEventListener('seeked', onSeeked);
    return () => {
      v.removeEventListener('seeking', onSeeking);
      v.removeEventListener('seeked', onSeeked);
    };
  }, [o.videoRef]);

  const send = useCallback((action: 'play' | 'pause' | 'seek' | 'sync', position: number, playing?: boolean) => {
    const code = opts.current.code;
    if (!code) return;
    party.playback(code, action, position, playing).then(
      (r) => applyRoom(code, r),
      (e) => opts.current.notice(errorMessage(e)),
    );
  }, []);

  const tick = useCallback(() => {
    const { videoRef, itemId, ready, casting, openItem } = opts.current;
    const r = roomRef.current;
    const v = videoRef.current;
    if (!r || !r.item || casting) return;
    // The room plays something else: follow it (everybody, the host too – e.g. a vote picked a new title).
    if (r.item.id !== itemId) {
      if (r.started && openedFor.current !== `${r.item.id}:${r.playback.seq}`) {
        openedFor.current = `${r.item.id}:${r.playback.seq}`;
        openItem(r.item.id, expectedPosition(r));
      }
      return;
    }
    if (!v || !ready || v.readyState < 2 || v.seeking) {
      setState('waiting');
      return;
    }
    const p = r.playback;
    const exp = expectedPosition(r);
    const fresh = p.seq !== appliedSeq.current;
    const now = Date.now();

    if (r.isHost) {
      if (fresh) {
        appliedSeq.current = p.seq;
        // Somebody else paused / played / seeked (vote room): do it here too.
        if (p.by !== r.you && p.action !== 'sync') {
          if (Math.abs(v.currentTime - exp) > 0.5) v.currentTime = exp;
          if (p.playing && v.paused) v.play().catch(() => undefined);
          if (!p.playing && !v.paused) v.pause();
          lastLocal.current = now;
          return;
        }
      }
      if (now - lastLocal.current < 1500 || now - lastSync.current < 4000) return;
      const playing = !v.paused && !v.ended;
      if (playing !== p.playing || (playing && Math.abs(v.currentTime - exp) > HOST_DRIFT) || (!playing && Math.abs(v.currentTime - p.position) > HOST_DRIFT)) {
        lastSync.current = now;
        send('sync', v.currentTime, playing);
      }
      setState(playing ? 'synced' : 'paused');
      return;
    }

    if (fresh) appliedSeq.current = p.seq;
    if (!p.playing) {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - exp) > 0.75) v.currentTime = exp;
      if (v.playbackRate !== 1) v.playbackRate = 1;
      setState('paused');
      return;
    }
    if (v.paused && now - playFailedAt.current > 3000) {
      v.play().catch(() => (playFailedAt.current = Date.now()));
    }
    const drift = v.currentTime - exp;
    if (Math.abs(drift) > HARD_DRIFT && now - lastHardSeek.current > 2500) {
      lastHardSeek.current = now;
      v.playbackRate = 1;
      v.currentTime = Math.max(0, exp + seekCost.current);
      setState('catching');
    } else if (Math.abs(drift) > SOFT_DRIFT) {
      const rate = drift > 0 ? 0.95 : 1.05;
      if (v.playbackRate !== rate) v.playbackRate = rate;
      setState('catching');
    } else {
      if (v.playbackRate !== 1) v.playbackRate = 1;
      setState(v.paused ? 'waiting' : 'synced');
    }
  }, [send]);

  useEffect(() => {
    if (!active) return;
    tick();
    const t = window.setInterval(tick, 500);
    return () => window.clearInterval(t);
  }, [active, room, tick]);

  // Leaving sync: back to normal speed.
  useEffect(
    () => () => {
      const v = o.videoRef.current;
      if (v && v.playbackRate !== 1 && (v.playbackRate === 0.95 || v.playbackRate === 1.05)) v.playbackRate = 1;
    },
    [o.code, o.videoRef],
  );

  /** Before the user's play / pause. Returns true when the action was handled here (do nothing else). */
  const beforeToggle = useCallback((): boolean => {
    const r = roomRef.current;
    const v = opts.current.videoRef.current;
    if (!r || !v || r.item?.id !== opts.current.itemId) return false;
    const wantsPlay = v.paused || v.ended;
    // Catching up with a room that is already playing (e.g. after the browser blocked autoplay): just play here.
    if (wantsPlay && r.playback.playing) return false;
    if (!r.canControl) {
      opts.current.notice(wantsPlay ? 'Verten har satt visningen på pause' : 'Verten styrer avspillingen i dette rommet');
      return true;
    }
    lastLocal.current = Date.now();
    send(wantsPlay ? 'play' : 'pause', v.currentTime);
    return false;
  }, [send]);

  /** Before the user's seek. Returns true when the seek must not happen. */
  const beforeSeek = useCallback(
    (t: number): boolean => {
      const r = roomRef.current;
      if (!r || r.item?.id !== opts.current.itemId) return false;
      if (!r.canControl) {
        opts.current.notice('Bare verten kan spole i dette rommet');
        return true;
      }
      lastLocal.current = Date.now();
      send('seek', Math.max(0, t));
      return false;
    },
    [send],
  );

  /** The host moves the room to another item (next episode); everybody's player follows. */
  const announceItem = useCallback(async (id: string) => {
    const code = opts.current.code;
    if (!code) return false;
    try {
      applyRoom(code, await party.setItem(code, id));
      applyRoom(code, await party.start(code, 0));
      return true;
    } catch (e) {
      opts.current.notice(errorMessage(e));
      return false;
    }
  }, []);

  return {
    room: active ? room : null,
    /** following a room that shows this item */
    active: onItem,
    isHost: !!room?.isHost,
    /** a member who follows the host (no next / previous, no auto-play of the next episode) */
    follower: onItem && !room!.isHost,
    state,
    beforeToggle,
    beforeSeek,
    announceItem,
    serverNow,
  };
}
