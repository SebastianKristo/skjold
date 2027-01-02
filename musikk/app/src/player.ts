import { spredtStokk } from './stokk';
import { blandNett, overgang } from './musikkvalg';
import { visPause } from './pauseknapp';
import { hentSpilleko } from './cast/lan';
import { mp3Start } from './mp3Start';
import { velgVarighet } from './varighet';
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { logg } from './feilsok';
import { createAudioPlaylist, setAudioModeAsync, type AudioPlaylist, type AudioPlaylistStatus } from 'expo-audio';
import { api } from './api';
import { isChromecast, remoteOut } from './cast/remote';
import { offline } from './offline';
import type { LydFeil, Output, Track } from './types';
import { HoppVakt } from './cast/hoppVakt';
import { isLan } from './cast/lanLogikk';
import { rememberSession } from './sessions';
import { saveEpisodeProgress } from './podcast';
import { getItem, setItem } from './storage';
import { RECOVER_DELAYS, parseSaved, resumeQueue, snapshot, type SavedPlayer } from './playerSession';
import { clearSavedPlayer, readSavedPlayer, writeSavedPlayer } from './playerSessionStore';
import { kanSynge, vokalnivå } from './karaoke';
import { toast } from './toast';
import { stedNa } from './lyttested';
import { ytDirekte } from './ytDirekteValg';


// Låseskjermen, Dynamic Island og Kontrollsenter: forrige/neste sang (iOS skjuler knappene uten disse),
// og du kan dra i tidslinja.
/**
 * Knappene på låseskjermen, i Kontrollsenter og på klokka: forrige/neste for musikk, og for podkaster
 * 15 s tilbake og 30 s frem (samme som i spilleren). iOS viser bare én av delene, så neste/forrige slås av for podkaster.
 */
const lockOpts = (t?: Track) =>
  t?.radio
    ? { showNextTrack: false, showPreviousTrack: false, showSeekForward: false, showSeekBackward: false }
    : t?.podcast || t?.book
    ? { showNextTrack: false, showPreviousTrack: false, showSeekForward: true, showSeekBackward: true, seekForwardIntervalSeconds: 30, seekBackwardIntervalSeconds: 15 }
    : { showNextTrack: true, showPreviousTrack: true, showSeekForward: false, showSeekBackward: false };
// Én avspillingskø for hele appen, bygget på expo-audio sin AudioPlaylist.
// Den gir bakgrunnsavspilling, låseskjerm, Android-mediekontroller og neste/forrige der.

export interface PlayerState {
  profil?: string;
  miks?: number;
  karaoke?: { id: string; nivå: number };
  sjekkerVokal?: string;
  /** Spillelisten/albumet køen kom fra (for «Fortsett der du slapp»). */
  context: string | null;
  queue: Track[];
  index: number;
  playing: boolean;
  visPause: boolean;
  buffering: boolean;
  positionSec: number;
  durationSec: number;
  shuffle: boolean;
  repeat: 'none' | 'all' | 'single';
  /** 0–1 (brukes på web og Mac; på telefon styrer volumknappene). */
  volume: number;
  /** Sovetimer: når musikken stopper (ms), «track» for slutten av sangen, «chapter» for slutten av kapitlet. */
  sleepAt: number | 'track' | 'chapter' | null;
  /** Hastigheten for lydbøker (0,75–3). Musikk og podkaster spilles alltid i 1×. */
  bookRate: number;
  /** Spiller på en annen enhet (Lyrion), ellers null = denne enheten. */
  output: Output | null;
  /** Mens vi kobler til en Skjold/Squeezebox. */
  connecting?: boolean;
  /** Siste feil ved casting (vises i enhetsmenyen). */
  connectError?: string | null;
  /** Enheten hoppet gjennom køen fordi den ikke fikk hentet sangene: stoppet, med årsak og råd. */
  outputFeil?: LydFeil | null;
  /** Strømmen falt ut (nettverk eller serveren startet på nytt), og vi prøver å få den tilbake. */
  reconnecting?: boolean;
  /** Køen fra forrige gang (etter en ny sideinnlasting eller omstart av appen): «Fortsett: <sang>». */
  resumable?: { title: string; artist: string; coverId?: string; positionSec: number } | null;
}

const initial: PlayerState = { queue: [], index: -1, playing: false, visPause: false, buffering: false, positionSec: 0, durationSec: 0, shuffle: false, repeat: 'none', volume: 1, sleepAt: null, output: null, context: null, bookRate: 1 };

/** iPhone kan dempe vokalen selv. Andre plattformer får den ferdig dempet fra serveren. */
function telefonfilter(pl: AudioPlaylist | null | undefined) {
  const p = pl as (AudioPlaylist & { setVocal?: (nivå: number) => boolean }) | null;
  return Platform.OS === 'ios' && typeof p?.setVocal === 'function' ? (nivå: number) => p.setVocal!(nivå) : null;
}
export const kanSyngeHer = (t: Track | undefined, fjern: boolean) => kanSynge(t, !!(api.demo || (api.lokal && Platform.OS !== 'ios')), fjern);

class Player {
  state: PlayerState = initial;
  private listeners = new Set<() => void>();
  private playlist?: AudioPlaylist;
  /** Hvor lenge nåværende sang faktisk har spilt (ms), til avspillingsloggen. */
  private listenedMs = 0;
  private lastTick = 0;
  private originalOrder: Track[] | null = null;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  get = () => this.state;

  private set(patch: Partial<PlayerState>) {
    const prev = this.state;
    this.state = { ...this.state, ...patch };
    const starter = patch.visPause ?? (prev.visPause && !prev.playing);
    this.state.visPause = visPause(this.state, starter, this.wantPlay,
      Platform.OS !== 'web' && !!this.current && !this.current.book && !this.current.podcast && !this.current.radio);
    if (this.state.output || this.state.index !== prev.index || this.current?.id !== prev.queue[prev.index]?.id) {
      if (this.state.profil) this.state.karaoke = undefined;
      this.state.profil = undefined;
      this.vokalValg++;
      this.state.sjekkerVokal = undefined;
      if (this.state.output || !this.current) this.state.karaoke = undefined;
    }
    if (this.state.queue !== prev.queue || this.state.index !== prev.index || this.state.context !== prev.context) this.persistSoon();
    this.listeners.forEach((l) => l());
  }

  // ---------- husk køen (fortsett der du slapp etter en sideinnlasting) ----------
  private saved: SavedPlayer | null = null;
  // Kø uten lastet lydmotor ved oppstart på web eller etter mislykkede forsøk på iOS.
  private queueOnly = false;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private persistedAt = 0;

  private who() {
    return { server: api.serverUrl, user: api.user?.id ?? null };
  }

  /** Lagre køen og plassen nå. Gjør ingenting når ingenting spilles (da beholdes den forrige køen). */
  persist() {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = null;
    if (api.demo || !api.loggedIn) return;
    // En urørt fane må ikke overskrive nyere avspilling fra en annen fane.
    if (this.queueOnly && this.saved?.queue === this.state.queue &&
        this.saved.index === this.state.index && this.saved.positionSec === this.state.positionSec) return;
    // `lastPos` er telefonens egen plass. Spiller et rom, er det plassen der som gjelder.
    const ventende = this.state.output ? this.state.positionSec : Platform.OS === 'web' ? this.pendingSeek : null;
    const snap = snapshot({ ...this.state, positionSec: ventende ?? (this.lastPos || this.state.positionSec) }, this.who());
    if (!snap) return;
    this.persistedAt = Date.now();
    // Filen ligger utenfor nøkkelringen: ingen innloggingsnøkkel i adressene (de lages på nytt ved avspilling).
    snap.queue = snap.queue.map((t) => (t.url ? { ...t, url: api.stripToken(t.url) } : t));
    writeSavedPlayer(JSON.stringify(snap));
  }

  private persistSoon() {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => this.persist(), 1000);
  }

  /** Vis køen på pause på nett. Mobilappene beholder «Fortsett». */
  loadSaved() {
    if (!api.ready || this.state.queue.length) return;
    if (api.demo || !api.loggedIn) {
      this.saved = null;
      if (this.state.resumable) this.set({ resumable: null });
      return;
    }
    const s = parseSaved(readSavedPlayer(), this.who());
    if (s && Platform.OS === 'web') {
      const { queue, index, startAt } = resumeQueue(s);
      this.queueOnly = true;
      this.saved = { ...s, queue, positionSec: startAt };
      this.lastPos = startAt;
      this.set({ queue, index, positionSec: startAt, context: s.context,
        durationSec: velgVarighet(queue[index], 0), playing: false, buffering: false, resumable: null });
      return;
    }
    this.saved = s;
    const t = s?.queue[s.index];
    const resumable = s && t ? { title: t.title, artist: t.artist, coverId: t.coverId, positionSec: s.positionSec } : null;
    if (JSON.stringify(resumable) !== JSON.stringify(this.state.resumable ?? null)) this.set({ resumable });
  }

  /** «Fortsett: <sang>»: start køen fra forrige gang der du slapp. */
  async resume(): Promise<boolean> {
    const s = this.saved;
    if (!s || this.state.queue.length) return false;
    const r = resumeQueue(s);
    await this.playList(r.queue, r.index, { context: s.context ?? undefined, startAt: r.startAt, keepOrder: true });
    return true;
  }

  // ---------- strømmen faller ut (nettverk, serveren starter på nytt) ----------
  /** Om musikken skal spille (det du sist valgte). Holdes når strømmen feiler, så vi vet at vi skal prøve igjen. */
  private wantPlay = false;
  /** Siste plass i sangen mens den faktisk spilte (feilmeldingen kan komme med 0). */
  private lastPos = 0;
  private recoverTimer: ReturnType<typeof setTimeout> | null = null;
  private recoverTries = 0;
  // Bare et mislykket iOS-forsøk som ennå ikke har gitt lyd kan startes ved retur.
  private ventendeStart?: { gen: number; index: number };
  private playingSince = 0;
  private stallTimer: ReturnType<typeof setTimeout> | null = null;

  private stopWatch() {
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.stallTimer = null;
  }

  // Native spillere kan bli stående uten flere hendelser, også med «playing» satt.
  private watchProgress() {
    this.stopWatch();
    const pl = this.playlist;
    const { index, positionSec } = this.state;
    if (Platform.OS === 'web' || !pl || !this.wantPlay || this.state.output || !this.current) return;
    const gen = this.playGen;
    // Får YouTube-sangen ikke lyd, tar serveren over. Den bruker selv flere sekunder, så en treg start skal få bli ferdig.
    // En avvist strøm melder feil med en gang og venter ikke på dette.
    // Første forsøk rett fra YouTube får kortere tid: en ny adresse hentes på et sekund.
    const rett = !positionSec && AppState.currentState === 'active' && this.viaYt.has(this.current.id);
    const vent = rett && !this.recoverTries ? 5000 : rett && !api.utenServer ? 7000 : 12000;
    this.stallTimer = setTimeout(() => {
      this.stallTimer = null;
      if (gen !== this.playGen || pl !== this.playlist || !this.wantPlay || this.state.output || index !== this.state.index) return;
      const status = pl.currentStatus;
      if (status.currentIndex !== index && this.state.queue[status.currentIndex]) {
        this.onTrackChanged(index, status.currentIndex);
        this.onStatus(status);
        return;
      }
      if (status.playing && status.currentTime > positionSec + 0.1) {
        this.onStatus(status);
        this.watchProgress();
        return;
      }
      const end = status.duration > 0 && status.currentTime >= status.duration - 0.25;
      logg('vakthund', `ingen framdrift på ${vent / 1000} s: spiller=${status.playing} bufrer=${status.isBuffering} tid=${Math.round(status.currentTime)}s forrige=${Math.round(positionSec)}s app=${AppState.currentState}`);
      // I bakgrunnen kommer ikke alltid ny status fram. Sier spilleren at den spiller, lar vi den være:
      // en ny start fra bakgrunnen kan iOS nekte, og da stopper musikken.
      if (Platform.OS === 'ios' && AppState.currentState !== 'active' && status.playing && !status.isBuffering && !end) {
        logg('vakthund', 'appen er i bakgrunnen og spilleren spiller: ingen omstart');
        this.watchProgress();
        return;
      }
      if (this.venterPåLyd(status)) {
        // iOS kan vekke tidsuret rett før appen går i forgrunnen.
        if (AppState.currentState === 'active') this.fortsettStart();
        return;
      }
      const next = end && this.state.repeat !== 'single' ? index + 1 : index;
      if (Platform.OS === 'ios' && end && this.venterPåMiks === gen && !this.state.queue[next] && this.state.sleepAt !== 'track') {
        this.watchProgress();
        return;
      }
      if (end && (!this.state.queue[next] || this.state.sleepAt === 'track')) {
        this.wantPlay = false;
        this.set({ playing: false, buffering: false });
        return;
      }
      void this.restartNative(next, end ? 0 : this.lastPos || positionSec);
    }, vent);
  }

  private async restartNative(index: number, pos: number) {
    this.stopWatch();
    // Gikk sangen rett fra YouTube, tar serveren over nå.
    const feilet = this.state.queue[index];
    // Første gang hentes en ny adresse fra YouTube, som går mye raskere enn serveren. Feiler den også, tar serveren over.
    const genFor = this.playGen;
    this.nyAdresse = feilet && this.viaYt.has(feilet.id) && ytDirekte.meldFeil(feilet.id) && await ytDirekte.klar(feilet.id, VENT_NY_ADRESSE, api.utenServer) ? feilet.id : null;
    // Du kan ha byttet sang eller trykket pause mens adressen ble hentet.
    if (genFor !== this.playGen || !this.wantPlay || this.state.output) return;
    logg('omstart', `forsøk ${this.recoverTries + 1} av 3, fra ${Math.round(pos)}s, app=${AppState.currentState}`);
    if (this.recoverTries++ >= 2) {
      logg('omstart', 'ga opp: «Fikk ikke startet avspillingen»');
      this.wantPlay = false;
      this.playlist?.pause();
      if (Platform.OS === 'ios') {
        this.queueOnly = true;
        this.playlist?.clear();
      }
      this.set({ playing: false, reconnecting: false, buffering: false });
      toast('Fikk ikke startet avspillingen. Trykk på spill for å prøve igjen.', 5000);
      return;
    }
    const gen = ++this.playGen;
    const old = this.playlist;
    if (Platform.OS === 'ios' && AppState.currentState !== 'active' && old &&
        index === this.state.index && this.recoverTries === 1 && !this.queueOnly) {
      // Behold AVQueuePlayer og lydøkten. En ny spiller kan bli stående på 0 i bakgrunnen.
      this.ventendeStart = pos === 0 ? { gen, index } : undefined;
      this.set({ playing: false, buffering: true, reconnecting: true });
      this.lastPos = pos;
      this.playingSince = 0;
      await this.rebuild(index, pos);
      return;
    }
    this.playlist = undefined;
    this.audioMode = null;
    old?.pause();
    old?.clear();
    old?.destroy();
    old?.release();
    this.set({ playing: false, buffering: true, reconnecting: true });
    const [pl] = await Promise.all([
      this.ensure(),
      Platform.OS === 'ios' ? api.pickAddress().catch(() => undefined) : undefined,
    ]);
    if (gen !== this.playGen || !this.wantPlay || this.state.output) return;
    pl.loop = this.state.repeat;
    pl.volume = this.state.volume;
    this.pinned = null;
    if (index !== this.state.index) this.onTrackChanged(this.state.index, index);
    this.lastPos = pos;
    this.playingSince = 0;
    await this.rebuild(index, pos);
  }
  /** Køen bygges på nytt: spor-byttet som følger, er ikke et ekte bytte. */
  private rebuilding: { index: number; until: number } | null = null;

  /** Har avspillingen stoppet på grunn av en feil (ikke fordi du trykket pause eller køen er slutt)? */
  private failed(s: AudioPlaylistStatus): boolean {
    if (!s.trackCount) return false;
    // Web: <audio>-elementet sier det selv (MEDIA_ERR_NETWORK når strømmen brytes og ikke kommer tilbake).
    // Android prøver på nytt i Media3, også når JS sover. Ikke bygg om køen ved vanlig bufring.
    if (Platform.OS !== 'web') return false;
    const media = (this.playlist as unknown as { _currentMedia?: { error: unknown } | null } | undefined)?._currentMedia;
    return media === undefined ? !s.isLoaded && !s.isBuffering && !s.playing : Boolean(media?.error);
  }

  /** Prøv igjen med samme sang fra samme sted, med økende pause (1 s, 2 s, 4 s … opptil 1 min). */
  private scheduleRecover() {
    if (this.recoverTimer || this.state.output || !this.current) return;
    const delay = RECOVER_DELAYS[this.recoverTries];
    logg('nett', delay === undefined ? 'ga opp: «Mistet kontakten med serveren»' : `strømmen feilet, prøver igjen om ${delay} ms (forsøk ${this.recoverTries + 1})`);
    if (delay === undefined) {
      this.wantPlay = false;
      this.set({ reconnecting: false, buffering: false });
      toast('Mistet kontakten med serveren. Trykk på spill for å prøve igjen.', 5000);
      return;
    }
    this.set({ reconnecting: true, buffering: true });
    this.recoverTimer = setTimeout(() => void this.tryRecover(), delay);
  }

  private async tryRecover() {
    this.recoverTimer = null;
    this.recoverTries++;
    const t = this.current;
    const st = this.playlist?.currentStatus;
    if (!this.wantPlay || this.state.output || !t || (st && !this.failed(st))) {
      this.set({ reconnecting: false });
      return;
    }
    // Svarer ikke serveren ennå (omstart etter oppdatering tar 5–30 s), venter vi litt til.
    const fromServer = !offline.localUri(t.id) && !t.url && !(this.viaYt.has(t.id) && ytDirekte.adresse(t.id));
    if (fromServer && !(await api.health())) return this.scheduleRecover();
    // En YouTube-sang som ikke vil spille (yt-dlp-feil), mens serveren svarer: hopp til neste i stedet for å prøve igjen.
    const next = this.state.index + 1;
    if (t.id.startsWith('youtube:') && !offline.localUri(t.id) && next < this.state.queue.length && (await api.health())) {
      toast(`Fikk ikke spilt «${t.title}» fra YouTube Music. Hopper til neste.`, 3000);
      this.recoverTries = 0;
      this.set({ reconnecting: false });
      return this.rebuild(next, 0);
    }
    await this.rebuild(this.state.index, this.lastPos || this.state.positionSec);
  }

  /** Bygg køen i spilleren på nytt og start sangen igjen fra `pos` (ny forbindelse og ferske adresser). */
  private async rebuild(index: number, pos: number) {
    const gen = this.playGen;
    const pl = await this.ensure();
    if (api.utenServer) await this.finnDirekte(this.state.queue[index]);
    if (gen !== this.playGen || !this.wantPlay || this.state.output) return;
    const queue = this.state.queue;
    if (!queue[index]) return;
    this.rebuilding = { index, until: Date.now() + 3000 };
    this.loadQueue(pl, queue, index, this.recoverTries);
    this.pendingSeek = pos > 0 ? pos : null;
    this.wantPlay = true;
    this.applyBookRate();
    pl.play();
    this.watchProgress();
    this.updateLockScreen();
  }

  get current(): Track | undefined {
    return this.state.queue[this.state.index];
  }

  settMiks(miks: number) { this.set({miks}); }
  private audioMode: Promise<unknown> | null = null;
  private async ensure(): Promise<AudioPlaylist> {
    // Alle kall venter på det samme oppsettet (før kunne et kall nr. 2 lage spilleren før lydøkta var satt).
    if (!this.audioMode) {
      this.audioMode = setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix', allowsRecording: false }).catch(() => undefined);
    }
    await this.audioMode;
    if (!this.playlist) {
      const pl = createAudioPlaylist({ updateInterval: 500 });
      let mixTick: (() => void) | undefined;
      pl.addListener('playlistStatusUpdate', (s) => { if (this.playlist === pl) { this.onStatus(s); mixTick?.(); } });
      pl.addListener('trackChanged', ({ previousIndex, currentIndex }) => {
        if (this.playlist !== pl || this.queueOnly) return;
        // Gamle iOS-hendelser kan ligge i kø etter flere raske sporbytter.
        if (Platform.OS === 'ios' && pl.currentStatus.currentIndex !== currentIndex) return;
        this.onTrackChanged(previousIndex, currentIndex);
      });
      if (Platform.OS === 'web') {
        mixTick = blandNett(pl, () => {
          const {queue,index,miks,output,karaoke} = this.state;
          return this.playlist !== pl || output || karaoke || api.demo ? 0 : overgang(miks ?? 0,queue[index],queue[index+1]);
        });
        pl.loop = this.state.repeat;
        (pl as unknown as { volume: number }).volume = this.state.volume;
      }
      this.playlist = pl;
    }
    return this.playlist;
  }

  private venterPåLyd(s: AudioPlaylistStatus) {
    const vent = this.ventendeStart;
    return vent && vent.gen === this.playGen && vent.index === this.state.index &&
      this.wantPlay && !this.queueOnly && !this.state.output && s.currentIndex === vent.index &&
      s.trackCount > 0 && s.isLoaded && !s.isBuffering && !s.playing && s.currentTime === 0;
  }

  fortsettStart() {
    const pl = this.playlist;
    if (!this.ventendeStart || !pl || AppState.currentState !== 'active' || !this.venterPåLyd(pl.currentStatus)) return;
    this.ventendeStart = undefined;
    logg('omstart', 'fortsetter ferdig lastet spor ved retur');
    pl.play();
    this.watchProgress();
  }

  // Ved sen autospillrespons kan iOS ha meldt køslutt før neste spor ble lagt til.
  // Les den faktiske spilleren først. Et vanlig sporbytte skal aldri gi et ekstra hopp.
  sjekkSangslutt() {
    const pl = this.playlist;
    if (Platform.OS !== 'ios' || !pl || !this.wantPlay || this.queueOnly || this.state.output) return;
    const s = pl.currentStatus;
    const { index, queue, sleepAt, repeat } = this.state;
    if (s.currentIndex !== index || s.playing || s.isBuffering || !s.isLoaded ||
        !(s.duration > 0 && s.currentTime >= s.duration - 0.25) || sleepAt === 'track' ||
        repeat === 'single' || !queue[index + 1] || s.trackCount <= index + 1) return;
    this.skipTo(index + 1);
    pl.play();
    this.watchProgress();
  }

  private sistLogget = '';
  private onStatus(s: AudioPlaylistStatus) {
    if (this.state.output) return; // en annen enhet spiller; telefonen er bare fjernkontroll
    // iOS sender status for første spor mens køen fylles, før skipTo er utført.
    if (Platform.OS === 'ios' && (this.queueOnly || !s.trackCount || s.currentIndex !== this.state.index)) return;
    const now = Date.now();
    const native = Platform.OS !== 'web';
    const error = (s as AudioPlaylistStatus & { error?: unknown }).error;
    const kode = (error as { code?: unknown })?.code;
    const kort = `${s.playing ? 'spiller' : 'står'}${s.isBuffering ? ', bufrer' : ''}${s.isLoaded ? '' : ', ikke lastet'}${s.didJustFinish ? ', ferdig' : ''}${error ? ', feil' : ''} · spor ${s.currentIndex + 1}`;
    if (kort !== this.sistLogget) {
      this.sistLogget = kort;
      logg('spiller', `${kort} · ${Math.round(s.currentTime)}s av ${Math.round(s.duration)}s${error ? ` · ${String((error as { message?: unknown })?.message ?? kode ?? error)}` : ''}`);
    }
    if (native && error && s.trackCount && this.wantPlay && s.currentIndex === this.state.index) {
      void this.restartNative(this.state.index, this.lastPos || this.state.positionSec);
      return;
    }
    if (s.playing && this.lastTick) this.listenedMs += Math.min(now - this.lastTick, 2000);
    this.lastTick = s.playing ? now : 0;
    const wasPlaying = this.state.playing;
    // Feilet strømmen mens musikken skulle spille? Da prøver vi igjen i stedet for å bare stoppe.
    const failed = s.trackCount > 0 && !s.playing && this.failed(s);
    if (s.trackCount > 0) {
      if (s.playing && !s.isBuffering) this.wantPlay = true;
      else if (!s.playing && wasPlaying && !failed && !this.recoverTimer) {
        const end = s.duration > 0 && s.currentTime >= s.duration - 0.25;
        const venterPåNeste = Platform.OS === 'ios' && s.didJustFinish && this.state.sleepAt !== 'track' &&
          (this.state.index + 1 < this.state.queue.length || this.venterPåMiks === this.playGen);
        if (!venterPåNeste && (!native || s.didJustFinish || (s.isLoaded && !s.isBuffering && !end))) {
          this.wantPlay = false;
          this.stopWatch();
        }
      }
    }
    if (s.playing || s.currentTime > 0 || !this.wantPlay) this.ventendeStart = undefined;
    const progressed = s.playing && s.currentTime > 0 && s.currentTime !== this.state.positionSec;
    if (s.playing && s.currentTime > 0) this.lastPos = s.currentTime;
    if (this.ytStart && progressed) {
      if (this.ytStart.id === this.current?.id) logg('youtube', `lyd ${((now - this.ytStart.t) / 1000).toFixed(1)} s etter ${this.ytStart.neste ? 'sporbyttet' : 'trykket'}, ${this.viaYt.has(this.ytStart.id) ? 'rett fra YouTube' : 'via serveren'}`);
      if (this.viaYt.has(this.ytStart.id)) ytDirekte.meldLyd();
      this.ytStart = null;
    }
    if (s.playing) {
      if (!this.playingSince) this.playingSince = now;
      if (progressed && now - this.playingSince > 10_000 && (this.recoverTries || this.state.reconnecting)) {
        this.recoverTries = 0;
        this.set({ reconnecting: false });
      }
    } else this.playingSince = 0;
    if (failed && this.wantPlay) {
      this.scheduleRecover();
      // Vis det som «laster», ikke som stoppet, mens vi prøver igjen.
      this.set({ playing: false, buffering: true, durationSec: velgVarighet(this.current, s.duration) });
      return;
    }
    this.set({ playing: s.playing, buffering: s.isBuffering, positionSec: s.currentTime, durationSec: velgVarighet(this.current, s.duration) });
    if (native && this.wantPlay && (progressed || !this.stallTimer)) this.watchProgress();
    const t = this.current;
    if (t && !t.podcast && !t.book && s.playing) this.maybeAutoplay(t);
    // «Fortsett der du slapp»: hopp til stedet når sangen har startet.
    if (this.pendingSeek && s.duration > 0) {
      const at = this.pendingSeek;
      this.pendingSeek = null;
      const grense = this.vokalSpoling ? s.duration : s.duration - 0.25;
      this.vokalSpoling = false;
      if (at < grense) this.seek(at);
    }
    // Husk køen og plassen på enheten (hvert 5. sekund mens det spilles, og når det stopper).
    if (t && ((s.playing && now - this.persistedAt > 5000) || (wasPlaying && !s.playing))) this.persist();
    // Husk plassen i lista (hvert 5. sekund mens det spilles).
    if (t && this.state.context && s.playing && now - this.sessionSaved > 5000) {
      this.sessionSaved = now;
      rememberSession(this.state.context, { trackId: t.id, title: t.title, positionSec: s.currentTime, at: now });
    }
    if (this.ventendeStart && !s.playing && s.isLoaded) this.fortsettStart();
    if (s.didJustFinish && !s.playing) this.sjekkSangslutt();
    if (t?.book) this.onBookStatus(t, s.currentTime, s.duration, wasPlaying, s.playing, now);
    if (t?.podcast) {
      this.podcastPos = s.currentTime;
      this.podcastPosFor = t.id;
      if ((wasPlaying && !s.playing) || (s.playing && now - this.podcastSaved > 15_000)) this.savePodcast(t);
      // Fortsett der du slapp (en gang per avspilling).
      const resume = t.podcast.resumeSec;
      if (resume && s.duration > 0 && s.currentTime < 2) {
        t.podcast.resumeSec = undefined;
        this.seek(resume);
      }
    }
  }

  /**
   * Autospill (som Spotify): når den siste sangen i køen spilles, legges det til mer i samme stil
   * (en miks fra sangen, artisten og sjangeren), så musikken ikke stopper.
   */
  private venterPåMiks: number | null = null;
  private autoplayFor: string | null = null;
  private sessionSaved = 0;
  private autoplayVent = 0;
  private maybeAutoplay(t: Track) {
    // Gjentar du køen, skal den begynne på nytt, ikke bli lengre.
    if (this.state.repeat !== 'none' || Date.now() < this.autoplayVent) return;
    if (t.radio || this.state.index !== this.state.queue.length - 1 || this.autoplayFor === t.id) return;
    this.autoplayFor = t.id;
    const gen = this.playGen;
    this.venterPåMiks = gen;
    void api.mix(t).then(({ tracks }) => {
      // Fortsatt siste sang i samme kø?
      if (gen !== this.playGen || this.current?.id !== t.id || this.state.index !== this.state.queue.length - 1 || this.state.output || this.state.repeat !== 'none') return;
      const have = new Set(this.state.queue.map((x) => x.id));
      const more = tracks.filter((x) => !have.has(x.id) && !x.podcast).slice(0, 25);
      if (!more.length) return;
      const pl = this.playlist;
      if (!pl) return;
      more.forEach((x) => pl.add(this.source(x)));
      this.set({ queue: [...this.state.queue, ...more] });
      this.originalOrder?.push(...more);
      this.warmAhead(this.state.index + 1);
      try { pl.setActiveForLockScreen(true, this.metadata(t), lockOpts(t)); } catch { /* låseskjermen: neste-knappen blir aktiv */ }
      this.sjekkSangslutt();
    }).catch(() => {
      if (gen === this.playGen) { this.autoplayFor = null; this.autoplayVent = Date.now() + 30_000; }
    }).finally(() => {
      if (this.venterPåMiks === gen) this.venterPåMiks = null;
    });
  }

  private sleepTimer: ReturnType<typeof setTimeout> | null = null;

  // ---------- lydbøker ----------
  private bookPos = 0;
  private bookSaved = 0;
  private bookSeek: { index: number; sec: number } | null = null;

  private onBookStatus(t: Track, sec: number, duration: number, wasPlaying: boolean, playing: boolean, now: number) {
    const b = t.book!;
    if (this.bookSeek && this.bookSeek.index === this.state.index && duration > 0) {
      const at = this.bookSeek.sec;
      this.bookSeek = null;
      if (at > 1) this.seek(at);
      return;
    }
    // Fortsett der du slapp (en gang per avspilling).
    if (b.resumeSec && duration > 0 && sec < 2) {
      const at = b.resumeSec;
      b.resumeSec = undefined;
      this.seek(at);
      return;
    }
    this.bookPos = b.startSec + sec;
    if ((wasPlaying && !playing) || (playing && now - this.bookSaved > 15_000)) this.saveBook(t);
    // Sovetimer: slutten av kapitlet.
    if (this.state.sleepAt === 'chapter' && playing && this.sleepChapterEnd != null && this.bookPos >= this.sleepChapterEnd - 0.5) {
      this.sleepChapterEnd = null;
      this.sovne();
    }
  }

  /** Sovetimeren er ute: stopp der musikken faktisk spiller, på telefonen eller i rommet. */
  private sovne() {
    this.sleepChapterEnd = null;
    this.set({ sleepAt: null });
    if (this.remote('pause', undefined, { playing: false })) return;
    this.wantPlay = false;
    this.playlist?.pause();
  }

  /** Hvor langt du har kommet i boka som spilles (sekunder fra starten av boka). */
  bookPosition(): number {
    const t = this.current;
    return t?.book ? t.book.startSec + this.state.positionSec : 0;
  }

  private saveBook(t: Track, ended = false) {
    if (!t.book) return;
    const last = ended && t.book.part === this.state.queue.length - 1;
    const part = (t.durationMs ?? 0) / 1000;
    const pos = last && part && this.bookPos >= t.book.startSec + part - 2 ? t.book.durationSec : this.bookPos;
    if (pos < 5) return;
    this.bookSaved = Date.now();
    api.bookProgress(t.book.id, { positionSec: pos, durationSec: t.book.durationSec }).catch(() => undefined);
  }

  /** Gå til et sted i boka (sekunder fra starten). Bytter fil hvis boka er delt opp. */
  seekBook(sec: number) {
    const t = this.current;
    if (!t?.book) return;
    let index = this.state.index;
    this.state.queue.forEach((q, i) => { if (q.book?.id === t.book!.id && q.book.startSec <= sec + 0.01) index = i; });
    const start = this.state.queue[index]?.book?.startSec ?? 0;
    const offset = Math.max(0, sec - start);
    if (index === this.state.index) return this.seek(offset);
    this.bookSeek = { index, sec: offset };
    this.skipTo(index);
  }

  private chapterIndex(): number {
    const t = this.current;
    if (!t?.book) return -1;
    const pos = this.bookPosition();
    let i = 0;
    t.book.chapters.forEach((c, j) => { if (c.startSec <= pos + 0.25) i = j; });
    return i;
  }

  /** Neste kapittel. */
  nextChapter() {
    const t = this.current;
    const i = this.chapterIndex();
    const next = t?.book?.chapters[i + 1];
    if (next) this.seekBook(next.startSec);
  }

  /** Forrige kapittel (eller starten av dette, når du er mer enn 3 sekunder inn). */
  previousChapter() {
    const t = this.current;
    const i = this.chapterIndex();
    const cur = t?.book?.chapters[i];
    if (!t?.book || !cur) return;
    const prev = this.bookPosition() - cur.startSec > 3 ? cur : t.book.chapters[Math.max(0, i - 1)]!;
    this.seekBook(prev.startSec);
  }

  /** Hastighet for lydbøker. Huskes på enheten. */
  setBookRate(r: number) {
    const rate = Math.max(0.5, Math.min(3, r));
    this.set({ bookRate: rate });
    void setItem('klang.bookRate', String(rate));
    this.applyBookRate();
  }

  /** Bruk lydbok-hastigheten når en bok spilles, ellers 1×. */
  applyBookRate() {
    const pl = this.playlist;
    if (!pl) return;
    const want = this.current?.book ? this.state.bookRate : 1;
    try {
      if (pl.playbackRate !== want) pl.playbackRate = want;
    } catch {
      // eldre plattform
    }
  }

  private sleepChapterEnd: number | null = null;

  /** Sovetimer: pause etter et antall minutter, ved slutten av sangen («track») eller kapitlet («chapter»), eller av (null). */
  setSleepTimer(v: number | 'track' | 'chapter' | null) {
    if (this.sleepTimer) clearTimeout(this.sleepTimer);
    this.sleepTimer = null;
    if (typeof v === 'number') {
      const at = Date.now() + v * 60_000;
      this.sleepTimer = setTimeout(() => this.sovne(), v * 60_000);
      this.set({ sleepAt: at });
    } else {
      if (v === 'chapter') {
        const t = this.current;
        const c = t?.book?.chapters[this.chapterIndex()];
        this.sleepChapterEnd = c ? c.endSec : null;
        if (!c) return this.set({ sleepAt: null });
      }
      this.set({ sleepAt: v });
    }
  }

  /** Rett etter at køen er byttet ut: sangen du trykket på, og til når vi passer på den. */
  private pinned: { index: number; until: number; fixed: boolean } | null = null;

  /** Slå opp de neste YouTube-sangene i køen på serveren, så de starter med en gang. */
  private warmAhead(from: number, tatt = 0) {
    const ids = this.state.queue.slice(from, from + 3)
      .filter((t) => t.id.startsWith('youtube:') && !offline.localUri(t.id))
      .map((t) => t.id.slice('youtube:'.length));
    if (!api.utenServer) api.ytWarm(ids);
    // Den neste: sjekk at den faktisk kan spilles (serveren laster den ned hvis strømmen avvises).
    // Går det ikke, tas den ut av køen, så spilleren går videre i stedet for å stoppe.
    const neste = this.state.queue[from];
    if (neste && !offline.localUri(neste.id) && !api.demo) {
      const uten = api.utenServer;
      void ytDirekte.finn(neste.id, uten).then((a) => {
        if (a) { if (!this.viaYt.has(neste.id)) this.byttKilde(neste.id); }
        // Uten server kan den ikke spilles: ta den ut og prøv den etter. Bare noen få, for uten nett er det ikke sangen som er feil.
        else if (uten && neste.id.startsWith('youtube:')) {
          if (tatt >= 3 || this.state.queue[from]?.id !== neste.id || this.state.index !== from - 1) return;
          this.dropUpcoming(neste.id);
          this.warmAhead(from, tatt + 1);
        }
        else this.sjekkNeste(neste);
      });
    }
  }

  /** Den neste sangen er slått opp på telefonen: bytt adressen i spilleren før den starter. */
  private byttKilde(id: string) {
    if (this.remoteId() || this.queueOnly || !this.playlist) return;
    const i = this.state.index + 1;
    const t = this.state.queue[i];
    if (t?.id !== id || this.playlist.currentStatus.currentIndex !== this.state.index) return;
    this.playlist.insert(this.source(t), i);
    this.playlist.remove(i + 1);
  }

  /** Sjekk at serveren kan spille den neste sangen. */
  private sjekkNeste(neste: Track) {
    if (neste?.id.startsWith('youtube:') && !offline.localUri(neste.id) && !this.ytSjekket.has(neste.id)) {
      this.ytSjekket.add(neste.id);
      api.ytPrepare(neste.id.slice('youtube:'.length)).catch(async () => {
        // Bare når serveren svarer: uten nett er det ikke sangen som er feil.
        if (await api.health()) this.dropUpcoming(neste.id);
        else this.ytSjekket.delete(neste.id);
      });
    }
  }
  private ytSjekket = new Set<string>();

  /** Ta en sang som ennå ikke spilles, ut av køen (bare når telefonen selv spiller). */
  private dropUpcoming(id: string) {
    if (this.remoteId() || !this.playlist) return;
    const i = this.state.queue.findIndex((t, n) => n > this.state.index && t.id === id);
    if (i < 0) return;
    this.playlist.remove(i);
    this.set({ queue: this.state.queue.filter((_, n) => n !== i) });
  }

  /** Kan køen sorteres og ryddes her? Bare når telefonen selv spiller (en annen enhet har sin egen kø). */
  canEditQueue(): boolean {
    return !this.remoteId() && Boolean(this.playlist);
  }

  /** Flytt en sang som ennå ikke spilles, til en ny plass etter den som spilles nå. */
  moveUpcoming(from: number, to: number) {
    const { queue, index } = this.state;
    const pl = this.playlist;
    if (!this.canEditQueue() || !pl || from === to) return;
    if (from <= index || to <= index || from >= queue.length || to >= queue.length) return;
    const t = queue[from];
    pl.remove(from);
    pl.insert(this.source(t), to);
    const next = [...queue];
    next.splice(from, 1);
    next.splice(to, 0, t);
    this.set({ queue: next });
    this.warmAhead(index + 1);
  }

  /** Ta en sang som ennå ikke spilles, ut av køen. */
  removeUpcoming(i: number) {
    const { queue, index } = this.state;
    const pl = this.playlist;
    if (!this.canEditQueue() || !pl || i <= index || i >= queue.length) return;
    const t = queue[i];
    pl.remove(i);
    // Slås tilfeldig av igjen, skal den ikke komme tilbake.
    if (this.originalOrder) this.originalOrder = this.originalOrder.filter((x) => x !== t);
    this.set({ queue: queue.filter((_, n) => n !== i) });
    this.warmAhead(index + 1);
  }

  private onTrackChanged(prev: number, next: number) {
    if (this.state.output || this.queueOnly) return;
    if (!this.state.queue[next]) return;
    if (prev !== next) this.ventendeStart = undefined;
    this.warmAhead(next + 1);
    this.lastPos = 0;
    const ny = this.state.queue[next];
    if (Platform.OS !== 'web' && ny.id.startsWith('youtube:') && !offline.localUri(ny.id) && this.ytStart?.id !== ny.id) this.ytStart = { id: ny.id, t: Date.now(), neste: true };
    // Køen ble bygget på nytt etter at strømmen falt ut: samme sang, ikke et ekte bytte.
    const rb = this.rebuilding;
    if (rb && Date.now() < rb.until && next === rb.index) {
      this.rebuilding = null;
      this.set({ index: next });
      this.updateLockScreen();
      return;
    }
    // Når køen byttes, kan iOS sende en forsinket «spor byttet» fra den gamle køen, så avspillingen
    // hopper én sang frem. Rett etter et trykk holder vi fast på sangen du valgte (én gang).
    const pin = this.pinned;
    if (pin && Date.now() < pin.until && next !== pin.index) {
      if (!pin.fixed) {
        pin.fixed = true;
        this.playlist?.skipTo(pin.index);
        this.playlist?.play();
        return;
      }
    }
    if (pin && Date.now() >= pin.until) this.pinned = null;
    if (this.state.sleepAt === 'track') this.sovne();
    this.flushPlay(this.state.queue[prev]);
    this.set({ index: next, positionSec: 0 });
    // Uten server kan en sang som nettopp ble lagt i køen, mangle adresse når den skal starte.
    if (this.wantPlay && this.maaSlaasOpp(next)) return this.spillFra(next);
    this.watchProgress();
    this.applyBookRate();
    this.updateLockScreen();
  }

  /** Send det som er hørt av forrige sang til serveren (for Recap og scrobbling). */
  private flushPlay(t: Track | undefined) {
    const ms = this.listenedMs;
    this.listenedMs = 0;
    if (t?.podcast) return this.savePodcast(t, true);
    if (t?.book) return this.saveBook(t, true);
    this.reportHeard(t, ms, null);
  }

  /** Meld en hørt sang (Recap, scrobbling og lyttekartet: rommet den spilte i, når det er slått på). */
  private reportHeard(t: Track | undefined, ms: number, output: Output | null) {
    if (!t || t.radio || t.podcast || t.book) return; // radio telles ikke i Recap
    // Uten server lærer radioen av det du hopper over, så korte avspillinger meldes til telefonens eget bibliotek.
    if (ms < (api.lokal ? 1000 : 5000)) return;
    void stedNa(output).catch(() => null).then((place) => api.reportPlay(t, ms, place)).catch(() => undefined);
  }

  /** Sangen som spilles på en annen enhet (Skjold/Squeezebox), og hvor lenge den har spilt. */
  private remoteHeard: { track: Track; ms: number; at: number; output: Output } | null = null;
  private flushRemote() {
    const h = this.remoteHeard;
    this.remoteHeard = null;
    if (h) this.reportHeard(h.track, h.ms, h.output);
  }

  /** Podkaster: husk hvor langt du har hørt (hvert 15. sekund, ved pause og når episoden byttes). */
  private podcastPos = 0;
  /** Hvilken episode podcastPos gjelder (ved bytte kan status for neste episode komme før «spor byttet»). */
  private podcastPosFor: string | null = null;
  private podcastSaved = 0;
  private savePodcast(t: Track, ended = false) {
    if (!t.podcast || this.podcastPosFor !== t.id) return;
    const dur = (this.current?.id === t.id ? this.state.durationSec : 0) || (t.durationMs ?? 0) / 1000 || undefined;
    const pos = ended && dur && this.podcastPos >= dur - 2 ? dur : this.podcastPos;
    if (pos < 5) return;
    this.podcastSaved = Date.now();
    saveEpisodeProgress({ guid: t.podcast.guid, feedUrl: t.podcast.feedUrl, positionSec: pos, durationSec: dur });
  }

  private metadata(t: Track) {
    return { title: t.title, artist: t.artist, albumTitle: t.album, artworkUrl: offline.localCover(t.coverId) ?? api.coverUrl(t.coverId, 600) };
  }

  private updateLockScreen() {
    const t = this.current;
    if (!t || !this.playlist) return;
    try {
      // Ny sang: sett hele låseskjerm-oppsettet på nytt, så forrige/neste blir aktive (avhenger av køen).
      try { this.playlist.setActiveForLockScreen(true, this.metadata(t), lockOpts(t)); } catch { this.playlist.updateLockScreenMetadata(this.metadata(t)); }
    } catch {
      // ikke støttet på denne plattformen
    }
  }

  private vokalValg = 0;
  private vokalSpoling = false;

  async settProfil(profil: string) {
    await this.settVokal(1,profil);
  }

  async settVokal(verdi: number, profil = '') {
    const t = this.current;
    const pl = this.playlist;
    if (!t || !kanSyngeHer(t, !!this.state.output)) return;
    if (!pl || this.queueOnly) return toast('Start sangen først.');
    const nivå = vokalnivå(verdi);
    const valg = ++this.vokalValg;
    const gen = this.playGen;
    const gjelder = () => valg === this.vokalValg && gen === this.playGen && this.current?.id === t.id && pl === this.playlist;
    this.set({ sjekkerVokal: undefined });
    const forrige = this.state.karaoke?.id === t.id ? this.state.karaoke.nivå : 100;
    if (nivå === forrige && (this.state.profil ?? "") === profil) return;
    if (!profil && !this.state.profil && telefonfilter(pl)) return this.vokalPaaTelefonen(pl, t, nivå, gjelder);
    if ((profil || nivå < 100) && forrige === 100) {
      this.set({ sjekkerVokal: t.id });
      const info = await api.sjekkKaraoke(t.id).catch(() => null);
      if (valg === this.vokalValg) this.set({ sjekkerVokal: undefined });
      if (!gjelder()) return;
      if (!info?.stereo) return toast('Karaoke krever en stereosang og kontakt med en oppdatert server.', 5000);
    }
    this.byttLyd(pl, { profil, karaoke: nivå === 100 && !profil ? undefined : { id: t.id, nivå } });
  }

  /** En vanlig lydfil for YouTube-sangen du synger til. Lydfilteret på iPhone virker ikke på HLS. */
  private karaokeFil: { id: string; uri: string; headers?: Record<string, string> } | null = null;

  /** iPhone demper vokalen selv, uten server. Nivået endres mens sangen går. */
  private async vokalPaaTelefonen(pl: AudioPlaylist, t: Track, nivå: number, gjelder: () => boolean) {
    const valg = { karaoke: nivå === 100 ? undefined : { id: t.id, nivå } };
    if (nivå < 100 && this.viaYt.has(t.id) && this.karaokeFil?.id !== t.id && ytDirekte.adresse(t.id)?.type !== 'm4a') {
      this.set({ sjekkerVokal: t.id });
      const fil = await ytDirekte.fil(t.id).catch(() => null);
      if (!gjelder()) return;
      this.set({ sjekkerVokal: undefined });
      if (!fil && api.utenServer) return toast('Fikk ikke en lydfil som kan dempes fra YouTube. Prøv igjen om litt.', 5000);
      this.karaokeFil = { id: t.id, ...(fil ?? { uri: t.url ? api.fresh(t.url) : api.streamUrl(t.id) }) };
      this.byttLyd(pl, valg);
    }
    if (!telefonfilter(pl)?.(nivå / 100)) {
      this.set({ karaoke: undefined });
      return toast('Karaoke krever en sang i stereo.', 5000);
    }
    this.set(valg);
  }

  /** Bytt bare lydkilde. Samme kø, posisjon, avspillingslogg og pausestatus. */
  private byttLyd(pl: AudioPlaylist, valg: Partial<PlayerState>) {
    const { index, queue, playing } = this.state;
    const positionSec = this.pendingSeek ?? this.state.positionSec;
    const fortsett = playing || this.wantPlay;
    if (this.recoverTimer) clearTimeout(this.recoverTimer);
    this.recoverTimer = null;
    this.recoverTries = 0;
    this.playGen++;
    // Vis at lyden lastes, ikke at sangen står: den nye lydkilden bruker et par sekunder.
    this.set(fortsett ? { ...valg, buffering: true } : valg);
    this.stopWatch();
    this.rebuilding = { index, until: Date.now() + 3000 };
    this.loadQueue(pl, queue, index);
    this.pendingSeek = positionSec || null;
    this.vokalSpoling = !!this.pendingSeek;
    this.lastPos = positionSec;
    this.wantPlay = fortsett;
    if (fortsett) {
      pl.play();
      this.watchProgress();
    } else pl.pause();
    this.updateLockScreen();
  }

  private loadQueue(pl: AudioPlaylist, queue: Track[], index: number, retry = 0) {
    if (retry && this.state.karaoke?.id === queue[index]?.id) {
      this.karaokeFil = null;
      this.set({ karaoke: undefined, profil:undefined });
      toast('Karaoke ble avbrutt. Prøver originalen.');
    }
    const native = pl as AudioPlaylist & { replaceTracks?: (sources: { uri: string; name: string; headers?: Record<string, string> }[], index: number) => void };
    if (Platform.OS !== 'web' && native.replaceTracks) {
      // Ett kall for hele køen. Android beholder lokale filer også ved nytt forsøk.
      const attempt = Platform.OS === 'ios' ? retry : 0;
      native.replaceTracks(queue.map((t, i) => this.source(t, i === index ? attempt : 0, i === index)), index);
      return;
    }
    pl.clear();
    queue.forEach((t, i) => pl.add(this.source(t, i === index && Platform.OS === 'ios' ? retry : 0, i === index)));
    pl.skipTo(index);
  }

  /** Uten server: slå opp sangen på telefonen. Sann når den kan spilles. */
  private async finnDirekte(t: Track | undefined): Promise<boolean> {
    if (!t) return false;
    return !t.id.startsWith('youtube:') || !!offline.localUri(t.id) || !!await ytDirekte.klar(t.id, 8000, true);
  }
  /** Uten server har sangen ingen adresse før telefonen har slått den opp. Da må køen startes fra den. */
  private maaSlaasOpp(i: number) {
    const t = this.state.queue[i];
    if (t && Platform.OS !== 'web' && !this.remoteId() && !offline.localUri(t.id) && api.maaFinneLyd(t.url)) return true;
    return !!t && api.utenServer && Platform.OS !== 'web' && !this.remoteId() && t.id.startsWith('youtube:') && !this.viaYt.has(t.id) && !offline.localUri(t.id);
  }

  /** Sangene spilleren sist fikk en adresse rett til YouTube for. */
  private viaYt = new Set<string>();
  /** Sangen som nettopp fikk ny adresse fra YouTube etter en feil. Den prøves før serveren. */
  private nyAdresse: string | null = null;
  private source(t: Track, attempt = 0, valgt = false) {
    if (this.karaokeFil?.id === t.id && !attempt && this.current?.id === t.id) {
      if (this.karaokeFil.headers) this.viaYt.add(t.id); else this.viaYt.delete(t.id);
      return { uri: this.karaokeFil.uri, name: t.title, headers: this.karaokeFil.headers };
    }
    if (this.state.karaoke?.id === t.id && kanSyngeHer(t, !!this.state.output) && (this.state.profil || !telefonfilter(this.playlist))) {
      if (this.state.profil) return {uri:api.profilUrl(t.id,this.state.profil),name:t.title};
      return { uri: api.karaokeUrl(t.id, this.state.karaoke.nivå), name: t.title };
    }
    // Etter feil prøver vi en fersk strøm, så MP3 for kilder som støtter omkoding.
    if (attempt && !t.url && !t.book && !t.podcast && !api.demo && !(api.utenServer && t.id.startsWith('youtube:')) && !(this.nyAdresse === t.id && ytDirekte.adresse(t.id))) {
      const uri = attempt === 1 ? api.streamUrl(t.id) : api.streamUrl(t.id, 192) + '&format=mp3';
      return { uri, name: t.title };
    }
    // YouTube rett til telefonen (prøve): bare når adressen alt er slått opp. Ellers går lyden via serveren.
    const direkte = offline.localUri(t.id) || api.demo ? null : ytDirekte.adresse(t.id);
    if (!direkte) this.viaYt.delete(t.id);
    else this.viaYt.add(t.id);
    if (direkte) return { uri: direkte.uri, name: t.title, headers: direkte.headers };
    // Nedlastet? Spill fra telefonen, så det virker uten nett og sparer data.
    // Lagrede adresser kan ha en gammel nøkkel eller peke på den andre adressen (lokal/ekstern): lag dem på nytt.
    const local = offline.localUri(t.id);
    const uri = local ?? (t.url ? api.fresh(t.url) : api.streamUrl(t.id));
    const song = valgt && Platform.OS === 'ios' && !local && !t.url && !t.book && !t.radio && !t.podcast && !api.demo && !t.id.startsWith('youtube:');
    return { uri: song ? mp3Start(uri, t.quality?.codec) : uri, name: t.title };
  }

  // ---------- spill på en annen enhet (Squeezebox, Skjold) ----------
  private poll: ReturnType<typeof setInterval> | null = null;
  private remoteId = () => this.state.output?.id;

  /** Hoppvakt for spillerne appen styrer selv (serveren har sin egen for sine). */
  private hoppVakt = new HoppVakt();
  private hoppSiden = 0;
  private sistFeilAt = 0;

  /** Enheten fikk ikke hentet sangene: stopp der, og si hvorfor (i stedet for å spole gjennom hele køen). */
  private visLydFeil(f: LydFeil) {
    if (f.at && f.at === this.sistFeilAt) return;
    this.sistFeilAt = f.at ?? Date.now();
    this.set({ playing: false, outputFeil: f });
    toast(`${f.melding}. ${f.årsak}`, 9000);
  }

  private overtatt?: Awaited<ReturnType<typeof hentSpilleko>>;

  // Følg køen som allerede spiller uten å sende telefonens gamle kø til rommet.
  async taOver(output: Output, flytt: boolean) {
    const gen = this.playGen;
    const forsok = this.outputAttempt;
    const ko = await hentSpilleko(output.id);
    if (gen !== this.playGen || forsok !== this.outputAttempt) throw Error('Spilleren ble endret. Prøv igjen.');
    if (flytt && !ko.flyttbar) throw Error('Kilden kan bare styres fra mobilen. Lyden fortsetter i rommet.');
    this.playGen++;
    this.outputAttempt++;
    this.flushRemote();
    this.queueOnly = false;
    this.flushPlay(this.current);
    this.playlist?.pause();
    this.playlist?.setActiveForLockScreen?.(false);
    this.wantPlay = false;
    this.outputBase = 0;
    this.lastPos = 0;
    this.overtatt = ko;
    this.originalOrder = null;
    this.set({ output, queue: ko.queue, index: ko.index, positionSec: ko.positionSec, durationSec: ko.durationSec,
      volume: ko.volume, playing: true, connecting: false, connectError: null, outputFeil: null,
      buffering: false, context: output.name, resumable: null, reconnecting: false });
    this.startPolling();
    if (flytt) await this.flyttHit(output, ko);
  }

  private async flyttHit(output: Output, ko: NonNullable<Player['overtatt']>) {
    if (!ko.flyttbar) throw Error('Kilden kan bare styres fra mobilen.');
    const { queue, index, positionSec } = this.state;
    const forsok = ++this.outputAttempt;
    await this.ensure();
    if (forsok !== this.outputAttempt || this.overtatt !== ko || this.state.index !== index) return;
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
    this.flushRemote();
    this.overtatt = undefined;
    this.set({ output: null, playing: false, buffering: true });
    const gen = this.playGen + 1;
    const fortsatt = () => gen === this.playGen && forsok === this.outputAttempt && this.state.index === index;
    try {
      await this.playList(queue, index, { keepOrder: true, startAt: positionSec });
      for (let i = 0; i < 80 && fortsatt(); i++) {
        if (this.state.playing && !this.state.buffering && this.state.positionSec > 0 && this.playlist?.currentStatus.currentIndex === index) {
          const st = await remoteOut.status(output.id);
          if (!fortsatt()) return;
          if (st.index !== index || st.koVersjon !== ko.versjon) throw Error();
          if (st.playing) await remoteOut.control(output.id, 'pause');
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 125));
      }
    } catch { /* Behold lyden i rommet hvis overføringen ikke kan bekreftes. */ }
    if (!fortsatt()) return;
    this.wantPlay = false;
    if (this.recoverTimer) clearTimeout(this.recoverTimer);
    this.recoverTimer = null;
    this.playlist?.pause();
    this.overtatt = ko;
    this.set({ output, playing: true, buffering: false, volume: ko.volume, context: output.name });
    this.startPolling();
    throw Error('Kunne ikke flytte lyden. Sjekk forbindelsen til spilleren.');
  }

  private startPolling() {
    if (this.poll) clearInterval(this.poll);
    this.hoppVakt = new HoppVakt();
    this.hoppSiden = Date.now();
    const tick = async () => {
      const id = this.remoteId();
      if (!id) return;
      const st = await remoteOut.status(id).catch(() => null);
      if (!st || this.remoteId() !== id) return;
      if (this.state.connecting) return; // ikke vis gammel status mens enheten starter
      if (st.feil) return this.visLydFeil(st.feil);
      if (this.overtatt && st.playing && (st.koVersjon !== this.overtatt.versjon || (st.antall != null && st.antall !== this.state.queue.length))) {
        const forrige = this.overtatt;
        const ko = await hentSpilleko(id).catch(() => null);
        if (!ko || this.overtatt !== forrige || this.remoteId() !== id) return;
        this.overtatt = ko;
        this.set({ queue: ko.queue, index: ko.index, positionSec: ko.positionSec, durationSec: ko.durationSec });
        return;
      }
      if (!this.overtatt && isLan(id) && this.hoppVakt.mat({ index: st.index, positionSec: st.positionSec })) {
        await remoteOut.control(id, 'stop').catch(() => undefined);
        const f = await api.lydfeil(this.hoppSiden).catch(() => null);
        return this.visLydFeil(f ?? { melding: 'Enheten fikk ikke hentet sangen fra Skjold Musikk', årsak: 'Flere sanger på rad ble hoppet over.', råd: 'Sjekk at enheten når Skjold Musikk, og prøv igjen.' });
      }
      const at = st.index + this.outputBase;
      const index = st.index >= 0 && at < this.state.queue.length ? at : this.state.index;
      const wasPlaying = this.state.playing;
      const prev = this.current;
      const byttet = index !== this.state.index;
      // Lytting på enheten telles også (Recap og lyttekartet), når sangen byttes.
      const cur = this.state.queue[index];
      const out = this.state.output;
      const now = Date.now();
      const h = this.remoteHeard;
      if (h && cur && h.track.id === cur.id) {
        if (st.playing) h.ms += Math.min(5000, now - h.at);
        h.at = now;
      } else {
        this.flushRemote();
        this.remoteHeard = cur && out ? { track: cur, ms: 0, at: now, output: out } : null;
      }
      this.set({ playing: st.playing, positionSec: st.positionSec, durationSec: velgVarighet(cur, st.durationSec) || (index === this.state.index ? this.state.durationSec : 0), index, volume: st.volume / 100, buffering: false });
      // Sovetimer i rommet: slutten av sangen eller kapitlet.
      const bok = this.current?.book;
      if (st.playing && ((this.state.sleepAt === 'track' && byttet)
        || (this.state.sleepAt === 'chapter' && bok && this.sleepChapterEnd != null && bok.startSec + st.positionSec >= this.sleepChapterEnd - 0.5))) this.sovne();
      if (Date.now() - this.persistedAt > 15_000 && st.playing) this.persist();
      // Podkaster på en annen enhet (Lyrion, Skjold): husk plassen her også, ellers lagres ingenting.
      if (prev?.podcast && prev.id !== this.current?.id) this.savePodcast(prev, true);
      const t = this.current;
      if (t?.podcast && st.positionSec > 0) {
        this.podcastPos = st.positionSec;
        this.podcastPosFor = t.id;
        if ((wasPlaying && !st.playing) || (st.playing && Date.now() - this.podcastSaved > 15_000)) this.savePodcast(t);
      }
    };
    void tick();
    this.poll = setInterval(tick, 2000);
  }

  /** Plassen i køen til enhetens første sang (enheten får bare køen fra sangen du stod på). */
  private outputBase = 0;
  private outputAttempt = 0;

  /** Avbryt casting: tilbake til denne enheten (også midt i tilkoblingen). */
  cancelOutput(): Promise<void> {
    return this.setOutput(null);
  }

  /** Bytt hvor musikken spilles. Køen og plassen i sangen følger med. */
  async setOutput(o: Output | null): Promise<void> {
    const prev = this.state.output;
    if (prev?.id === o?.id) return;
    // Volumet i rommet er ikke telefonens volum.
    if (o && !prev) this.eget = { volum: this.state.volume, spilte: this.state.playing };
    if (!o && prev && this.overtatt) {
      try { await this.flyttHit(prev, this.overtatt); }
      catch (e) { this.set({ connectError: (e as Error).message }); }
      return;
    }
    const fulgte = this.overtatt;
    this.overtatt = undefined;
    const { queue, index, positionSec, context, playing, connecting } = this.state;
    const attempt = ++this.outputAttempt;
    if (o) {
      this.queueOnly = false;
      this.playlist?.pause();
      this.set({ output: o, connecting: true, connectError: null, outputFeil: null });
      this.startPolling();
      if (queue.length && index >= 0) {
        try {
          // Fra ett rom til et annet: stopp det første, ellers spiller begge. Det gjøres før det nye starter, siden samme
          // høyttaler kan stå i lista to ganger. Google avslutter selv den gamle økta når du bytter Chromecast.
          if (prev && !fulgte) {
            this.flushRemote();
            if (!(isChromecast(prev.id) && isChromecast(o.id))) await remoteOut.disconnect(prev.id).catch(() => undefined);
            if (attempt !== this.outputAttempt) return;
          }
          const r = await remoteOut.play(o.id, queue, index, positionSec);
          if (attempt !== this.outputAttempt) return; // avbrutt
          this.outputBase = r.base ?? index;
        } catch (e) {
          if (attempt !== this.outputAttempt) return;
          // Fikk ikke startet: tilbake til telefonen, og si fra.
          this.set({ connecting: true, connectError: `${o.name}: ${(e as Error).message}` });
          return this.setOutput(null);
        }
      }
      if (attempt === this.outputAttempt) this.set({ connecting: false, playing: true });
    } else {
      if (this.poll) clearInterval(this.poll);
      this.poll = null;
      this.flushRemote();
      const eget = this.eget;
      this.eget = null;
      this.set({ output: null, connecting: false, playing: false, ...(eget ? { volume: eget.volum } : {}) });
      if (prev) await remoteOut.disconnect(prev.id).catch(() => undefined);
      if (attempt !== this.outputAttempt) return;
      if (queue.length && index >= 0) {
        // Fortsett bare hvis det spilte (eller aldri kom i gang i rommet, og telefonen spilte før).
        if (connecting ? eget?.spilte : playing) return this.playList(queue, index, { context: context ?? undefined, startAt: positionSec, keepOrder: true });
        this.queueOnly = true;
        this.lastPos = positionSec;
        this.persist();
      }
    }
  }

  /** Telefonens volum, og om den spilte, før et rom tok over. */
  private eget: { volum: number; spilte: boolean } | null = null;

  /** Spill en liste fra en gitt sang. Erstatter køen. */
  private pendingSeek: number | null = null;

  /** Øker for hver ny kø: trykker du raskt på flere sanger, er det bare det siste trykket som gjelder. */
  private playGen = 0;
  /** Måler tiden fra trykk til lyd for YouTube-sanger (vises i «Feilsøking»). */
  private ytStart: { id: string; t: number; neste?: boolean } | null = null;

  async playList(tracks: Track[], startIndex = 0, opts: { context?: string; startAt?: number; keepOrder?: boolean } = {}) {
    if (!tracks[startIndex]) return;
    this.vokalValg++;
    this.vokalSpoling = false;
    this.karaokeFil = null;
    if (this.state.karaoke || this.state.sjekkerVokal) this.set({ karaoke: undefined, profil: undefined, sjekkerVokal: undefined });
    this.overtatt = undefined;
    const trykket = Date.now();
    const gen = ++this.playGen;
    this.pendingSeek = opts.startAt && opts.startAt > (this.queueOnly ? 0 : 3) ? opts.startAt : null;
    // Ny kø: ingen «Fortsett» lenger, og ingen gamle forsøk på å få strømmen tilbake.
    if (this.recoverTimer) clearTimeout(this.recoverTimer);
    this.recoverTimer = null;
    this.recoverTries = 0;
    this.rebuilding = null;
    this.stopWatch();
    this.playingSince = 0;
    this.autoplayFor = null;
    this.autoplayVent = 0;
    this.lastPos = opts.startAt ?? 0;
    this.saved = null;
    this.queueOnly = false;
    this.set({ context: opts.context ?? null, resumable: null, reconnecting: false });
    // Tilfeldig: sangen du valgte først, resten stokket. Gjelder også i rom.
    if (!opts.keepOrder) {
      this.originalOrder = null;
      if (this.state.shuffle && !tracks[startIndex].book) {
        this.originalOrder = [...tracks];
        tracks = [tracks[startIndex], ...shuffled(tracks.filter((_, i) => i !== startIndex))];
        startIndex = 0;
      }
    }
    const out = this.remoteId();
    if (out) {
      this.flushPlay(this.current);
      // Podkaster fortsetter der du slapp også på en annen enhet.
      const first = tracks[startIndex]?.podcast;
      const resume = opts.startAt ?? first?.resumeSec ?? 0;
      if (first) first.resumeSec = undefined;
      this.set({ queue: tracks, index: startIndex, positionSec: resume, playing: true, outputFeil: null });
      this.hoppVakt = new HoppVakt();
      this.hoppSiden = Date.now();
      this.set({ connecting: true, connectError: null });
      try {
        const r = await remoteOut.play(out, tracks, startIndex, resume);
        if (gen === this.playGen && this.remoteId() === out) this.outputBase = r.base ?? startIndex;
      } catch (e) {
        if (gen === this.playGen && this.remoteId() === out) this.set({ playing: false, connectError: (e as Error).message });
      } finally {
        if (gen === this.playGen && this.remoteId() === out) this.set({ connecting: false });
      }
      return;
    }
    const pl = await this.ensure();
    if (gen !== this.playGen) return; // en nyere kø har tatt over mens vi ventet
    const forst = tracks[startIndex];
    if (api.maaFinneLyd(forst.url) && !offline.localUri(forst.id)) {
      try { await api.finnLyd(forst.url); } catch (e) { if (gen === this.playGen) toast((e as Error).message); return; }
      if (gen !== this.playGen) return;
    }
    const yt = Platform.OS !== 'web' && forst.id.startsWith('youtube:') && !offline.localUri(forst.id) && !api.demo;
    if (yt && api.utenServer) {
      // Telefonen må finne lyden selv. Går det ikke, prøves de neste i køen før vi sier fra.
      let i = startIndex;
      while (i < Math.min(tracks.length, startIndex + 4) && !await this.finnDirekte(tracks[i])) {
        if (gen !== this.playGen) return;
        i++;
      }
      if (gen !== this.playGen) return;
      if (!tracks[i] || i === startIndex + 4) {
        toast('Telefonen fikk ikke lyden fra YouTube. Prøv en annen sang eller vent litt.', 6000);
        this.watchProgress();
        return;
      }
      if (i !== startIndex) toast(`Fikk ikke spilt «${forst.title}». Spiller neste.`);
      startIndex = i;
    } else if (yt) {
      await ytDirekte.klar(forst.id);
      if (gen !== this.playGen) return;
    }
    this.ytStart = yt ? { id: tracks[startIndex].id, t: trykket } : null;
    this.flushPlay(this.current);
    const queue = tracks;
    const index = startIndex;
    this.bookSeek = null;
    this.loadQueue(pl, queue, index);
    this.pinned = { index, until: Date.now() + 1500, fixed: false };
    this.wantPlay = true;
    this.set({ queue, index, positionSec: this.pendingSeek ?? 0, playing: false, buffering: true, visPause: true });
    this.warmAhead(index + 1);
    this.applyBookRate();
    pl.play();
    this.watchProgress();
    try {
      pl.setActiveForLockScreen(true, this.metadata(queue[index]), lockOpts(queue[index]));
    } catch {
      // web/eldre plattform
    }
  }

  /** Legg flere sanger i køen, i rekkefølge. Er køen tom, spilles de. */
  async addMany(tracks: Track[], next = false) {
    if (!tracks.length) return;
    if (this.state.index < 0) return this.playList(tracks);
    for (const t of next ? [...tracks].reverse() : tracks) await (next ? this.playNext(t) : this.addToQueue(t));
  }

  async playNext(t: Track) {
    if (this.state.index < 0) return this.playList([t]);
    if (this.originalOrder) {
      const cur = this.current;
      this.originalOrder.splice(this.originalOrder.findIndex((x) => x.id === cur?.id) + 1, 0, t);
    }
    const out = this.remoteId();
    if (out) {
      const queue = [...this.state.queue];
      queue.splice(this.state.index + 1, 0, t);
      this.set({ queue });
      return void (await remoteOut.add(out, t, true).catch(() => undefined));
    }
    const pl = this.queueOnly ? null : await this.ensure();
    const at = this.state.index + 1;
    pl?.insert(this.source(t), at);
    const queue = [...this.state.queue];
    queue.splice(at, 0, t);
    this.set({ queue });
    if (pl && api.utenServer) this.warmAhead(at);
  }

  async addToQueue(t: Track) {
    if (this.state.index < 0) return this.playList([t]);
    this.originalOrder?.push(t);
    const out = this.remoteId();
    if (out) {
      this.set({ queue: [...this.state.queue, t] });
      return void (await remoteOut.add(out, t, false).catch(() => undefined));
    }
    const pl = this.queueOnly ? null : await this.ensure();
    pl?.add(this.source(t));
    this.set({ queue: [...this.state.queue, t] });
    if (pl && api.utenServer && this.state.index === this.state.queue.length - 2) this.warmAhead(this.state.index + 1);
  }

  /** Send en handling til enheten som spiller, og oppdater visningen med en gang. */
  private remote(action: string, value?: number, patch: Partial<PlayerState> = {}) {
    const out = this.remoteId();
    if (!out) return false;
    // Du hoppet selv: ikke en feil.
    if (action === 'next' || action === 'previous' || action === 'index' || action === 'seek') this.hoppVakt.manuell();
    this.set(patch);
    remoteOut.control(out, action, value).catch(() => undefined);
    return true;
  }

  toggle() {
    if (this.remote(this.state.playing ? 'pause' : 'play', undefined, { playing: !this.state.playing })) return;
    if (this.queueOnly) {
      const { queue, index, context, positionSec } = this.state;
      return void this.playList(queue, index, { context: context ?? undefined, startAt: positionSec, keepOrder: true });
    }
    const pl = this.playlist;
    // Ingenting lastet ennå (ny sideinnlasting): fortsett køen fra forrige gang.
    if (!pl || !this.state.queue.length) return void this.resume();
    if (this.recoverTimer) clearTimeout(this.recoverTimer);
    this.recoverTimer = null;
    this.recoverTries = 0;
    if (this.state.visPause) {
      this.wantPlay = false;
      this.set({ reconnecting: false, buffering: false });
      this.stopWatch();
      pl.pause();
      this.persist();
    } else {
      void this.refreshLockScreen();
      const laster = this.wantPlay && !!this.stallTimer;
      this.wantPlay = true;
      // Strømmen falt ut (vi prøver igjen, eller har gitt opp): start sangen på nytt fra samme sted med en gang.
      // Sangen laster alt, og vakthunden følger med: da skal et trykk ikke starte alt på nytt (det avbrøt karaoke).
      if (Platform.OS !== 'web' && laster && !this.state.reconnecting && !pl.currentStatus.isLoaded) {
        pl.play();
        return;
      }
      if (Platform.OS !== 'web' && (this.state.reconnecting || !pl.currentStatus.isLoaded)) {
        void this.restartNative(this.state.index, this.lastPos || this.state.positionSec);
        return;
      }
      if (this.state.reconnecting || this.failed(pl.currentStatus)) {
        this.recoverTries = 0;
        void this.rebuild(this.state.index, this.lastPos || this.state.positionSec);
        return;
      }
      if (Platform.OS !== 'web') this.set({ visPause: true });
      pl.play();
      this.watchProgress();
    }
  }

  /**
   * Ta tilbake låseskjermen og Dynamic Island. Video (expo-video) og Recap-musikken lager egne spillere;
   * når de lukkes tømmer iOS «Spilles nå» og lar lydøkta blande seg med andre, så spilleren vår forsvinner
   * fra låseskjermen. Da setter vi lydøkta og låseskjerm-infoen på nytt.
   */
  async refreshLockScreen() {
    if (Platform.OS === 'web') return;
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix', allowsRecording: false }).catch(() => undefined);
    const t = this.current;
    if (!this.playlist || !t) return;
    try {
      this.playlist.setActiveForLockScreen(true, this.metadata(t), lockOpts(t));
    } catch {
      // eldre plattform
    }
  }

  next() {
    this.pinned = null;
    this.pendingSeek = null; // «Fortsett»-plassen gjaldt sangen du går fra
    if (this.remote('next', undefined, { index: Math.min(this.state.index + 1, this.state.queue.length - 1), positionSec: 0 })) return;
    if (this.queueOnly || this.maaSlaasOpp(this.state.index + 1)) return this.skipTo(this.state.index + 1);
    this.playlist?.next();
  }

  previous() {
    this.pinned = null;
    this.pendingSeek = null;
    // Som i andre spillere: mer enn 3 sekunder inn betyr «start sangen på nytt».
    if (this.state.positionSec > 3) this.seek(0);
    else if (this.queueOnly || this.maaSlaasOpp(this.state.index - 1)) this.skipTo(this.state.index - 1);
    else if (this.remoteId() && this.state.index > 0 && this.state.index <= this.outputBase) this.spillFra(this.state.index - 1); // før enhetens kø
    else if (!this.remote('previous', undefined, { index: Math.max(0, this.state.index - 1), positionSec: 0 })) this.playlist?.previous();
  }

  /** Send køen på nytt fra en sang rommet ikke har fått. */
  private spillFra(i: number) {
    void this.playList(this.state.queue, i, { context: this.state.context ?? undefined, keepOrder: true });
  }

  skipTo(i: number) {
    this.pinned = null;
    this.pendingSeek = null;
    if (this.queueOnly) {
      const t = this.state.queue[i];
      if (!t || i === this.state.index) return;
      this.lastPos = 0;
      this.set({ index: i, positionSec: 0, durationSec: velgVarighet(t, 0) });
      return;
    }
    const out = this.remoteId();
    // Rommet får bare en del av en lang kø (Chromecast 100 sanger, andre 300).
    if (out && !this.overtatt && (i < this.outputBase || i >= this.outputBase + (isChromecast(out) ? 100 : 300))) return this.spillFra(i);
    if (this.remote('index', i - this.outputBase, { index: i, positionSec: 0 })) return;
    if (this.maaSlaasOpp(i)) return this.spillFra(i);
    this.playlist?.skipTo(i);
  }

  seek(sec: number) {
    if (this.remote('seek', sec, { positionSec: sec })) return;
    this.playlist?.seekTo(sec).catch(() => undefined);
    this.lastPos = sec;
    this.set({ positionSec: sec });
  }

  private volTimer: ReturnType<typeof setTimeout> | null = null;
  private volLast = 0;
  setVolume(v: number) {
    const volume = Math.max(0, Math.min(1, v));
    if (this.remoteId()) {
      // Mens du drar: vis med en gang, send til enheten høyst hvert 120. ms (og alltid den siste verdien).
      this.set({ volume });
      const send = () => { this.volLast = Date.now(); this.remote('volume', Math.round(this.state.volume * 100), {}); };
      if (this.volTimer) clearTimeout(this.volTimer);
      const wait = 120 - (Date.now() - this.volLast);
      if (wait <= 0) send();
      else this.volTimer = setTimeout(send, wait);
      return;
    }
    if (this.playlist) (this.playlist as unknown as { volume: number }).volume = volume;
    this.set({ volume });
  }

  setRepeat(mode: PlayerState['repeat']) {
    if (this.playlist) this.playlist.loop = mode;
    this.set({ repeat: mode });
  }

  cycleRepeat() {
    if (this.remoteId()) return toast('Gjenta virker bare når denne enheten spiller');
    const order: PlayerState['repeat'][] = ['none', 'all', 'single'];
    this.setRepeat(order[(order.indexOf(this.state.repeat) + 1) % order.length]);
  }

  async toggleShuffle() {
    const on = !this.state.shuffle;
    this.set({ shuffle: on });
    const cur = this.current;
    const rom = this.remoteId();
    if (!cur || (!rom && !this.queueOnly && !this.playlist)) return;
    // Rommet har sin egen kø. Står den på pause, eller startet et annet sted, gjelder valget fra neste kø.
    if (rom && (!this.state.playing || this.overtatt)) return;
    // Bygg resten av køen på nytt, men la sangen som spiller fortsette.
    const pl = this.playlist;
    const rest = on
      ? shuffled(this.state.queue.filter((_, i) => i !== this.state.index))
      : etterDenne(this.originalOrder ?? this.state.queue, cur.id);
    this.originalOrder = on ? [...this.state.queue] : null;
    if (rom) return this.playList([cur, ...rest], 0, { context: this.state.context ?? undefined, startAt: this.state.positionSec, keepOrder: true });
    if (pl && !this.queueOnly) {
      for (let i = pl.trackCount - 1; i > this.state.index; i--) pl.remove(i);
      for (let i = this.state.index - 1; i >= 0; i--) pl.remove(i);
      rest.forEach((t) => pl.add(this.source(t)));
    }
    this.set({ queue: [cur, ...rest], index: 0 });
  }

  /** Utlogget: stopp avspillingen og glem køen (også den som er lagret på enheten). */
  stopForLogout() {
    this.resetPlayback();
  }

  dismissMiniPlayer() {
    const id = this.remoteId();
    this.flushPlay(this.current);
    this.flushRemote();
    this.resetPlayback();
    if (id) void remoteOut.disconnect(id).catch(() => toast('Kunne ikke koble fra spilleren'));
  }

  private resetPlayback() {
    this.stopWatch();
    this.originalOrder = null;
    this.bookSeek = null;
    this.listenedMs = 0;
    this.overtatt = undefined;
    this.outputAttempt++;
    this.playGen++;
    if (this.recoverTimer) clearTimeout(this.recoverTimer);
    this.recoverTimer = null;
    if (this.sleepTimer) clearTimeout(this.sleepTimer);
    this.sleepTimer = null;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = null;
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
    this.wantPlay = false;
    this.saved = null;
    this.queueOnly = false;
    this.pendingSeek = null;
    this.lastPos = 0;
    this.remoteHeard = null;
    try {
      this.playlist?.pause();
      this.playlist?.clear();
      (this.playlist as unknown as { setActiveForLockScreen?: (on: boolean) => void } | undefined)?.setActiveForLockScreen?.(false);
    } catch {
      // eldre plattform
    }
    clearSavedPlayer();
    this.set({ ...initial, connecting: false, reconnecting: false, outputFeil: null, connectError: null, shuffle: this.state.shuffle, repeat: this.state.repeat, volume: this.state.volume, bookRate: this.state.bookRate, resumable: null });
  }

  setStarred(id: string, on: boolean) {
    this.set({ queue: this.state.queue.map((t) => (t.id === id ? { ...t, starred: on } : t)) });
  }
}

/** Køen i vanlig rekkefølge etter sangen som spiller. De før den kommer til slutt. */
function etterDenne(ko: Track[], id: string): Track[] {
  const i = ko.findIndex((t) => t.id === id);
  return [...ko.slice(i + 1), ...ko.slice(0, Math.max(0, i))];
}

/** Tilfeldig rekkefølge. Sanger av samme artist spres utover køen. */
const shuffled = (arr: Track[]): Track[] => spredtStokk(arr);

/** Så lenge venter en omstart på ny adresse fra YouTube før serveren brukes. */
const VENT_NY_ADRESSE = 3000;

export const player = new Player();
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', state => {
    if (state === 'background') player.persist();
    if (Platform.OS === 'ios' && state === 'active') {
      player.fortsettStart();
      player.sjekkSangslutt();
    }
  });
}
// «Fortsett der du slapp»: køen fra forrige gang leses når innloggingen er klar (og på nytt ved ny innlogging).
let varInnlogget = api.loggedIn;
api.subscribe(() => {
  // Logget ut (selv eller fordi serveren avviste nøkkelen): ingenting skal spille videre eller ligge igjen.
  if (varInnlogget && !api.loggedIn) player.stopForLogout();
  varInnlogget = api.loggedIn;
  player.loadSaved();
});
player.loadSaved();
// Nettleseren: lagre plassen før fanen lukkes, lastes på nytt eller legges bort (Chrome kan kaste ut faner i
// bakgrunnen for å spare minne, og laster dem på nytt når du kommer tilbake).
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => player.persist());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') player.persist();
  });
}
// Hastigheten for lydbøker huskes mellom gangene appen åpnes.
void getItem('klang.bookRate').then((v) => {
  const r = Number(v);
  if (r >= 0.5 && r <= 3) player.setBookRate(r);
}).catch(() => undefined);

export function usePlayer(): PlayerState {
  return useSyncExternalStore(player.subscribe, player.get, player.get);
}

/**
 * Bare én verdi fra spilleren. Komponenten tegnes på nytt bare når verdien endrer seg, ikke for hver
 * tidsoppdatering (to ganger i sekundet). Viktig i lange lister: 224 rader × 2 Hz låste appen.
 */
export function usePlayerValue<T>(select: (s: PlayerState) => T): T {
  const get = () => select(player.state);
  return useSyncExternalStore(player.subscribe, get, get);
}

/** Id-en til sangen som spilles nå. */
export const useCurrentId = () => usePlayerValue((s) => s.queue[s.index]?.id);

export const isWeb = Platform.OS === 'web';
