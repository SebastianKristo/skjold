// Skjold Musikk: bla i biblioteket og podkastene (Skjold Touch og web-appen på enheten). Data og avspilling i
// lib/musikk.ts (alt via Skjold-enheten). Store trykkflater (48 px knapper, 56–64 px rader) så det fungerer på
// 800 × 480 og 1024 × 600 med fingeren. Ikonene er tegnet for Skjold.
import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  artisterFra, hentMusikkStatus, leggIKo, muAlbum, muAlbumListe, muArtist, muFavoritter, muFeed, muHjem, muKoblet, MUSIKK_LOGO, muOmslag,
  muPodkaster, muSok, muSpilleliste, muSpillelister, muStatus, somSang, spillEpisode, spillMusikk, spillNeste,
  type MuAlbum, type MuArtist, type MuEpisode, type MuHjem, type MuListe, type MuSang, type MuShow,
} from '../lib/musikk';
import type { NdSong } from '../lib/navidrome';

const MONO = "'IBM Plex Mono', ui-monospace, monospace";
const GULL = '#d9a441';

/** Det som er åpnet: album, spilleliste, artist, podkast eller likte sanger. null = fanene. */
export type MuVis = { k: 'album' | 'liste' | 'artist' | 'show' | 'fav'; id: string; navn: string; cover?: string; under?: string } | null;
export const muVis = signal<MuVis>(null);
export const muFane = signal(0);
export const MU_FANER = ['Hjem', 'Spillelister', 'Album', 'Artister', 'Sanger', 'Podkaster'];
/** Tilbake fra et åpnet album o.l. Gir false når det ikke var noe å lukke. */
export function muTilbake(): boolean { if (muVis.value) { muVis.value = null; return true; } return false; }

// ---------- ikoner (egne) ----------
const IK = {
  spill: 'M8 5.2v13.6a1 1 0 0 0 1.52.85l10.6-6.8a1 1 0 0 0 0-1.7L9.52 4.35A1 1 0 0 0 8 5.2z',
  bland: 'M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 4.8c1.1 1.6 2.3 2.6 4.3 2.6H21M3 17h3.5c1.4 0 2.4-.5 3.2-1.3M13.3 8.3c.8-.8 1.8-1.3 3.2-1.3H21M18 4l3 3-3 3M18 14l3 3-3 3',
  neste: 'M4 6h11M4 11h11M4 16h6M15 14l5 3-5 3z',
  ko: 'M4 6h12M4 11h12M4 16h8M18 13v6M15 16h6',
  mer: 'M6 12h.01M12 12h.01M18 12h.01',
  tilbake: 'M15 5l-7 7 7 7',
  sok: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5',
  hjerte: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
};
function Ik({ d, s = 20, fyll = false }: { d: string; s?: number; fyll?: boolean }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill={fyll ? 'currentColor' : 'none'} stroke={fyll ? 'none' : 'currentColor'} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

// ---------- hjelpere ----------
const PAL = [['#d9a441', '#4a2f08'], ['#2563eb', '#0b1640'], ['#16a34a', '#062a14'], ['#7c3aed', '#1c0b3a'], ['#db2777', '#3a0a24'], ['#0f5a6b', '#08202c'], ['#c2410c', '#3b0d0d']] as const;
function grad(key: string): string { let h = 0; for (const c of key) h = (h * 31 + c.charCodeAt(0)) | 0; const p = PAL[Math.abs(h) % PAL.length]!; return `linear-gradient(135deg, ${p[0]}, ${p[1]})`; }
const bg = (url: string, key: string) => (url ? `url("${url.replace(/"/g, '')}") center / cover no-repeat, ${grad(key)}` : grad(key));
const varighet = (ms = 0) => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const min = (s = 0) => (s >= 3600 ? Math.floor(s / 3600) + ' t ' : '') + Math.round((s % 3600) / 60) + ' min';
const cache = new Map<string, unknown>();
/** Henter og husker (fanene vises med en gang neste gang). */
function useHent<T>(nokkel: string, f: () => Promise<T>, på = true): { d: T | null; feil: string; igjen: () => void } {
  const [d, setD] = useState<T | null>((cache.get(nokkel) as T | undefined) ?? null), [feil, setFeil] = useState(''), [n, setN] = useState(0);
  useEffect(() => {
    if (!på) return undefined;
    let levende = true;
    setFeil(''); setD((cache.get(nokkel) as T | undefined) ?? null);
    f().then((r) => { cache.set(nokkel, r); if (levende) setD(r); }).catch((e: unknown) => { if (levende) { setFeil(e instanceof Error ? e.message : String(e)); if (!cache.has(nokkel)) setD(null); } });
    return () => { levende = false; };
  }, [nokkel, n, på]);
  return { d, feil, igjen: () => { cache.delete(nokkel); setN((x) => x + 1); } };
}

interface Props {
  /** Skjold Touch: skjermen har sitt eget søk (med skjermtastaturet), så søkeknappen her vises ikke. Uten: søkefelt her. */
  sok?: () => void;
  /** Kalles når noe begynner å spille (Touch går til «Spilles nå»). */
  spilt?: () => void;
  /** «Koble til Skjold Musikk» når enheten ikke har funnet Musikk. */
  kobleTil?: () => void;
  /** Smalere oppsett (telefon). */
  smal?: boolean;
}

const kort = 'min-width:0;border:none;background:none;padding:0;text-align:left;display:flex;flex-direction:column;gap:8px;color:inherit;cursor:pointer';
const pille = (på: boolean) => `height:44px;padding:0 16px;border-radius:22px;border:1px solid ${på ? '#f2f2ee' : '#2e2e30'};background:${på ? '#f2f2ee' : '#161617'};color:${på ? '#0b0b0c' : '#f2f2ee'};font-size:13px;font-weight:600;white-space:nowrap;flex-shrink:0;cursor:pointer`;
const knapp = (gull = false) => `height:48px;padding:0 18px;border-radius:24px;border:1px solid ${gull ? GULL : '#2e2e30'};background:${gull ? GULL : '#161617'};color:${gull ? '#0b0b0c' : '#f2f2ee'};font-size:14px;font-weight:600;display:inline-flex;align-items:center;gap:8px;cursor:pointer;flex-shrink:0`;
const kicker = `font-family:${MONO};font-size:10.5px;letter-spacing:.14em;color:#8b8b86;text-transform:uppercase`;
const rull = 'flex:1;min-height:0;overflow-y:auto;scrollbar-width:none;touch-action:pan-y;padding-bottom:14px';

// ---------- byggeklosser ----------
function Kort({ tittel, under, bilde, rund, onClick }: { tittel: string; under?: string | undefined; bilde: string; rund?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} style={kort}>
      <div style={`width:100%;aspect-ratio:1;border-radius:${rund ? '50%' : '12px'};background:${bg(bilde, tittel)}`} />
      <span style={`display:flex;flex-direction:column;gap:2px;min-width:0;${rund ? 'align-items:center;text-align:center' : ''}`}>
        <span style="font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">{tittel}</span>
        {under && <span style="font-size:12px;color:#8b8b86;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">{under}</span>}
      </span>
    </button>
  );
}
function Rutenett({ children }: { children: preact.ComponentChildren }) {
  return <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:16px 14px;align-content:start">{children}</div>;
}
/** En vannrett rad med kort (Hjem). */
function Hylle({ tittel, children }: { tittel: string; children: preact.ComponentChildren }) {
  return (
    <section style="display:flex;flex-direction:column;gap:10px;min-width:0">
      <span style={kicker}>{tittel}</span>
      <div style="display:grid;grid-auto-flow:column;grid-auto-columns:132px;gap:14px;overflow-x:auto;scrollbar-width:none;touch-action:pan-x pan-y;padding-bottom:2px">{children}</div>
    </section>
  );
}
const åpneAlbum = (a: MuAlbum) => { muVis.value = { k: 'album', id: a.id, navn: a.title, cover: a.coverId, under: a.artist }; };
const åpneListe = (p: MuListe) => { muVis.value = { k: 'liste', id: p.id, navn: p.name, cover: p.coverId, under: p.trackCount ? p.trackCount + ' sanger' : 'Spilleliste' }; };
const åpneArtist = (a: MuArtist) => { muVis.value = { k: 'artist', id: a.id, navn: a.name, cover: a.coverId, under: 'Artist' }; };
const åpneShow = (s: MuShow) => { muVis.value = { k: 'show', id: s.feedUrl, navn: s.title, cover: s.image, under: s.author || 'Podkast' }; };

/** Sangrad: trykk spiller fra denne sangen. «⋯» viser Spill neste og Legg i kø. */
function Sangrad({ s, i, liste, spilt, nr, bilde = true }: { s: MuSang; i: number; liste: NdSong[]; spilt?: (() => void) | undefined; nr?: number; bilde?: boolean }) {
  const [meny, setMeny] = useState(false);
  const en = liste[i]!;
  return (
    <div style="display:flex;flex-direction:column;flex-shrink:0">
      <div style="display:grid;grid-template-columns:minmax(0,1fr) 48px;align-items:center;gap:4px">
        <button onClick={() => void spillMusikk(liste, i).then((ok) => { if (ok) spilt?.(); })} style={`min-height:56px;border:none;border-radius:10px;background:transparent;display:grid;grid-template-columns:${bilde ? '44px' : '28px'} minmax(0,1fr) auto;gap:12px;align-items:center;padding:4px 8px;text-align:left;color:inherit;cursor:pointer`}>
          {bilde ? <div style={`width:44px;height:44px;border-radius:8px;background:${bg(muOmslag(s.coverId, 120), s.album || s.title)}`} /> : <span style={`font-family:${MONO};font-size:12px;color:#6b6b67;text-align:right`}>{nr ?? i + 1}</span>}
          <span style="display:flex;flex-direction:column;gap:2px;min-width:0">
            <span style="font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{s.title}</span>
            <span style="font-size:12px;color:#8b8b86;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{[s.artist, bilde ? s.album : ''].filter(Boolean).join(' · ')}</span>
          </span>
          <span style={`font-family:${MONO};font-size:11.5px;color:#6b6b67`}>{s.durationMs ? varighet(s.durationMs) : ''}</span>
        </button>
        <button onClick={() => setMeny(!meny)} aria-label={'Mer for ' + s.title} aria-expanded={meny} style={`width:48px;height:48px;border-radius:24px;border:none;background:${meny ? '#1f1f21' : 'transparent'};color:#c9c9c4;display:flex;align-items:center;justify-content:center;cursor:pointer`}><Ik d={IK.mer} s={22} /></button>
      </div>
      {meny && (
        <div style="display:flex;gap:8px;padding:2px 8px 8px 64px;flex-wrap:wrap">
          <button onClick={() => { setMeny(false); void spillNeste([en]); }} style={knapp()}><Ik d={IK.neste} />Spill neste</button>
          <button onClick={() => { setMeny(false); void leggIKo([en]); }} style={knapp()}><Ik d={IK.ko} />Legg i kø</button>
        </div>
      )}
    </div>
  );
}
function Sangliste({ sanger, spilt, bilde = true }: { sanger: MuSang[]; spilt?: (() => void) | undefined; bilde?: boolean }) {
  const liste = sanger.map(somSang);
  return <div style="display:flex;flex-direction:column;gap:2px">{sanger.map((s, i) => <Sangrad key={s.id + i} s={s} i={i} liste={liste} spilt={spilt} bilde={bilde} />)}</div>;
}
/** Spill · Tilfeldig · Spill neste · Legg i kø for en hel liste. */
function Handlinger({ sanger, spilt }: { sanger: MuSang[]; spilt?: (() => void) | undefined }) {
  const l = () => sanger.map(somSang), tom = !sanger.length;
  return (
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button disabled={tom} onClick={() => void spillMusikk(l(), 0).then((ok) => { if (ok) spilt?.(); })} style={knapp(true)}><Ik d={IK.spill} fyll />Spill</button>
      <button disabled={tom} onClick={() => void spillMusikk(l(), 0, true).then((ok) => { if (ok) spilt?.(); })} style={knapp()}><Ik d={IK.bland} />Tilfeldig</button>
      <button disabled={tom} onClick={() => void spillNeste(l())} aria-label="Spill neste" style={knapp()}><Ik d={IK.neste} /></button>
      <button disabled={tom} onClick={() => void leggIKo(l())} aria-label="Legg i kø" style={knapp()}><Ik d={IK.ko} /></button>
    </div>
  );
}
function Melding({ t, igjen }: { t: string; igjen?: () => void }) {
  return <div style="display:flex;flex-direction:column;gap:10px;align-items:flex-start;padding:6px 2px"><span style="font-size:14px;color:#ff8a7a">{t}</span>{igjen && <button onClick={igjen} style={knapp()}>Prøv igjen</button>}</div>;
}
const Henter = () => <span style={kicker}>Henter …</span>;

// ---------- fanene ----------
function Hjem({ spilt }: { spilt?: (() => void) | undefined }) {
  const { d, feil, igjen } = useHent<MuHjem>('hjem', muHjem);
  if (!d) return feil ? <Melding t={feil} igjen={igjen} /> : <Henter />;
  const hurtig = d.quickTracks ?? [], hl = hurtig.map(somSang);
  const albumHylle = (t: string, l?: MuAlbum[]) => (l?.length ? <Hylle tittel={t}>{l.map((a) => <Kort key={a.id} tittel={a.title} under={a.artist} bilde={muOmslag(a.coverId)} onClick={() => åpneAlbum(a)} />)}</Hylle> : null);
  return (
    <div style="display:flex;flex-direction:column;gap:22px">
      {!!hurtig.length && (
        <section style="display:flex;flex-direction:column;gap:10px">
          <span style={kicker}>Til deg nå</span>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px">
            {hurtig.slice(0, 9).map((s, i) => (
              <button key={s.id} onClick={() => void spillMusikk(hl, i).then((ok) => { if (ok) spilt?.(); })} style="height:60px;border-radius:12px;border:1px solid #242426;background:#141415;display:grid;grid-template-columns:60px minmax(0,1fr);gap:12px;align-items:center;padding:0 12px 0 0;overflow:hidden;text-align:left;color:inherit;cursor:pointer">
                <div style={`width:60px;height:60px;background:${bg(muOmslag(s.coverId, 120), s.album || s.title)}`} />
                <span style="display:flex;flex-direction:column;gap:2px;min-width:0"><span style="font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{s.title}</span><span style="font-size:12px;color:#8b8b86;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{s.artist}</span></span>
              </button>
            ))}
          </div>
        </section>
      )}
      {albumHylle('Hopp inn igjen', d.jumpBackIn)}
      {!!d.playlists?.length && <Hylle tittel="Spillelister">{d.playlists.map((p) => <Kort key={p.id} tittel={p.name} under={p.trackCount ? p.trackCount + ' sanger' : 'Spilleliste'} bilde={muOmslag(p.coverId)} onClick={() => åpneListe(p)} />)}</Hylle>}
      {albumHylle('Nylig lagt til', d.recentlyAdded)}
      {!!d.favoriteArtists?.length && <Hylle tittel="Artistene dine">{d.favoriteArtists.map((a) => <Kort key={a.id} rund tittel={a.name} bilde={muOmslag(a.coverId)} onClick={() => åpneArtist(a)} />)}</Hylle>}
      {albumHylle('Mest spilt', d.mostPlayed)}
      {albumHylle('Album du liker', d.likedAlbums)}
      {albumHylle('Tilfeldig fra biblioteket', d.random)}
      {!hurtig.length && !d.recentlyAdded?.length && !d.playlists?.length && <span style="font-size:14px;color:#8b8b86">Biblioteket i Skjold Musikk er tomt. Legg til en kilde (Navidrome, Jellyfin eller Plex) i Skjold Musikk.</span>}
    </div>
  );
}
function Spillelister() {
  const { d, feil, igjen } = useHent('lister', muSpillelister);
  if (!d) return feil ? <Melding t={feil} igjen={igjen} /> : <Henter />;
  if (!d.length) return <span style="font-size:14px;color:#8b8b86">Ingen spillelister ennå. Lag dem i Skjold Musikk-appen.</span>;
  return <Rutenett>{d.map((p) => <Kort key={p.id} tittel={p.name} under={p.trackCount ? p.trackCount + ' sanger' : 'Spilleliste'} bilde={muOmslag(p.coverId)} onClick={() => åpneListe(p)} />)}</Rutenett>;
}
function Albumfane() {
  const { d, feil, igjen } = useHent('album', () => muAlbumListe(240));
  if (!d) return feil ? <Melding t={feil} igjen={igjen} /> : <Henter />;
  return <Rutenett>{d.map((a) => <Kort key={a.id} tittel={a.title} under={a.artist + (a.year ? ' · ' + a.year : '')} bilde={muOmslag(a.coverId)} onClick={() => åpneAlbum(a)} />)}</Rutenett>;
}
function Artister() {
  const { d, feil, igjen } = useHent('artister', async () => { const [al, h] = await Promise.all([muAlbumListe(500), muHjem().catch(() => ({} as MuHjem))]); return artisterFra(al, h.favoriteArtists ?? []); });
  if (!d) return feil ? <Melding t={feil} igjen={igjen} /> : <Henter />;
  return <Rutenett>{d.map((a) => <Kort key={a.id} rund tittel={a.name} bilde={muOmslag(a.coverId)} onClick={() => åpneArtist(a)} />)}</Rutenett>;
}
function Sanger({ spilt }: { spilt?: (() => void) | undefined }) {
  const { d, feil, igjen } = useHent('fav', muFavoritter);
  if (!d) return feil ? <Melding t={feil} igjen={igjen} /> : <Henter />;
  if (!d.length) return <span style="font-size:14px;color:#8b8b86">Ingen likte sanger ennå. Trykk på hjertet i Skjold Musikk, så havner de her.</span>;
  return <div style="display:flex;flex-direction:column;gap:12px"><div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><span style={kicker}>Likte sanger · {d.length}</span><div style="flex:1" /><Handlinger sanger={d} spilt={spilt} /></div><Sangliste sanger={d} spilt={spilt} /></div>;
}
function Episoderad({ e, spilt }: { e: MuEpisode; spilt?: (() => void) | undefined }) {
  const pos = e.progress?.positionSec ?? 0, dur = e.durationSec ?? 0, hørt = !!e.progress?.completed;
  return (
    <button onClick={() => void spillEpisode(e).then((ok) => { if (ok) spilt?.(); })} style="min-height:64px;border-radius:12px;border:1px solid #242426;background:#141415;padding:10px 14px;text-align:left;display:grid;grid-template-columns:44px minmax(0,1fr);gap:12px;align-items:center;flex-shrink:0;color:inherit;cursor:pointer">
      <div style={`width:44px;height:44px;border-radius:8px;background:${bg(e.image ? muOmslag(e.image, 120) : '', e.show || e.title)}`} />
      <span style="display:flex;flex-direction:column;gap:4px;min-width:0">
        <span style={`font-size:15px;font-weight:600;color:${hørt ? '#8b8b86' : '#f2f2ee'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis`}>{e.title}</span>
        <span style="font-size:12px;color:#8b8b86;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{[e.show, e.publishedAt ? new Date(e.publishedAt).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }) : '', dur ? min(dur) : '', hørt ? 'Hørt' : pos > 30 ? 'Fortsett der du slapp' : ''].filter(Boolean).join(' · ')}</span>
        {pos > 30 && dur > 0 && !hørt && <div style="height:3px;border-radius:2px;background:#2e2e30;overflow:hidden"><i style={`display:block;height:100%;width:${Math.min(100, (pos / dur) * 100)}%;background:${GULL}`} /></div>}
      </span>
    </button>
  );
}
function Podkaster({ spilt }: { spilt?: (() => void) | undefined }) {
  const { d, feil, igjen } = useHent('pod', muPodkaster);
  if (!d) return feil ? <Melding t={feil} igjen={igjen} /> : <Henter />;
  const shows = d.shows ?? [], påbegynt = d.inProgress ?? [], nye = d.latest ?? [];
  if (!shows.length) return <span style="font-size:14px;color:#8b8b86">Du abonnerer ikke på noen podkaster i Skjold Musikk ennå.</span>;
  return (
    <div style="display:flex;flex-direction:column;gap:22px">
      {!!påbegynt.length && <section style="display:flex;flex-direction:column;gap:8px"><span style={kicker}>Fortsett å lytte</span>{påbegynt.slice(0, 4).map((e) => <Episoderad key={e.guid} e={e} spilt={spilt} />)}</section>}
      <section style="display:flex;flex-direction:column;gap:10px"><span style={kicker}>Podkastene dine</span>
        <Rutenett>{shows.map((s) => <Kort key={s.feedUrl} tittel={s.title} under={s.unplayed ? s.unplayed + ' nye' : s.author} bilde={s.image ? muOmslag(s.image) : ''} onClick={() => åpneShow(s)} />)}</Rutenett>
      </section>
      {!!nye.length && <section style="display:flex;flex-direction:column;gap:8px"><span style={kicker}>Nye episoder</span>{nye.slice(0, 8).map((e) => <Episoderad key={e.guid} e={e} spilt={spilt} />)}</section>}
    </div>
  );
}

// ---------- åpnet: album, spilleliste, artist, podkast ----------
function Detalj({ v, spilt, smal }: { v: NonNullable<MuVis>; spilt?: (() => void) | undefined; smal?: boolean | undefined }) {
  const hent = (): Promise<{ sanger?: MuSang[]; album?: MuAlbum[]; episoder?: MuEpisode[]; under?: string; cover?: string }> => {
    if (v.k === 'album') return muAlbum(v.id).then((r) => ({ sanger: r.sanger, under: [r.album.artist, r.album.year].filter(Boolean).join(' · '), ...(r.album.coverId ? { cover: r.album.coverId } : {}) }));
    if (v.k === 'liste') return muSpilleliste(v.id).then((r) => ({ sanger: r.sanger, under: r.sanger.length + ' sanger', ...(r.liste.coverId ? { cover: r.liste.coverId } : {}) }));
    if (v.k === 'artist') return muArtist(v.id).then((r) => ({ album: r.album, under: r.album.length + ' album', ...(r.artist.coverId ? { cover: r.artist.coverId } : {}) }));
    if (v.k === 'show') return muFeed(v.id).then((r) => ({ episoder: r.episoder, under: r.show.author ?? '' }));
    return muFavoritter().then((s) => ({ sanger: s }));
  };
  const { d, feil, igjen } = useHent(v.k + ':' + v.id, hent);
  const cover = d?.cover ?? v.cover, bilde = cover ? muOmslag(cover, 600) : '';
  // Artist: alle sangene fra albumene (til Spill/Tilfeldig), hentes når du trykker.
  const [artSanger, setArtSanger] = useState<MuSang[] | null>(null);
  useEffect(() => { setArtSanger(null); }, [v.id]);
  const artistSanger = async (): Promise<MuSang[]> => {
    if (artSanger) return artSanger;
    const alle = (await Promise.all((d?.album ?? []).slice(0, 20).map((a) => muAlbum(a.id).then((r) => r.sanger).catch(() => [])))).flat();
    setArtSanger(alle); return alle;
  };
  return (
    <div style={`flex:1;min-height:0;display:grid;grid-template-columns:${smal ? 'minmax(0,1fr)' : '170px minmax(0,1fr)'};gap:20px`}>
      <div style={`display:flex;flex-direction:${smal ? 'row' : 'column'};gap:10px;min-width:0;${smal ? 'align-items:center' : ''}`}>
        <button onClick={() => { muVis.value = null; }} style={knapp() + ';align-self:flex-start'}><Ik d={IK.tilbake} s={18} />Tilbake</button>
        <div style={`width:${smal ? 72 : 170}px;height:${smal ? 72 : 170}px;flex-shrink:0;border-radius:${v.k === 'artist' ? '50%' : '12px'};background:${bg(bilde, v.navn)}`} />
        <span style="display:flex;flex-direction:column;gap:3px;min-width:0">
          <span style="font-size:17px;font-weight:600;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">{v.navn}</span>
          <span style="font-size:12.5px;color:#8b8b86;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{d?.under || v.under}</span>
        </span>
      </div>
      <div style={rull + ';display:flex;flex-direction:column;gap:12px'}>
        {!d && (feil ? <Melding t={feil} igjen={igjen} /> : <Henter />)}
        {d?.sanger && <><Handlinger sanger={d.sanger} spilt={spilt} /><Sangliste sanger={d.sanger} spilt={spilt} bilde={v.k !== 'album'} /></>}
        {d?.album && <>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button onClick={() => void artistSanger().then((l) => spillMusikk(l.map(somSang), 0)).then((ok) => { if (ok) spilt?.(); })} style={knapp(true)}><Ik d={IK.spill} fyll />Spill</button>
            <button onClick={() => void artistSanger().then((l) => spillMusikk(l.map(somSang), 0, true)).then((ok) => { if (ok) spilt?.(); })} style={knapp()}><Ik d={IK.bland} />Tilfeldig</button>
          </div>
          <Rutenett>{d.album.map((a) => <Kort key={a.id} tittel={a.title} under={a.year ? String(a.year) : a.artist} bilde={muOmslag(a.coverId)} onClick={() => åpneAlbum(a)} />)}</Rutenett>
        </>}
        {d?.episoder && (d.episoder.length ? d.episoder.slice(0, 80).map((e) => <Episoderad key={e.guid} e={e} spilt={spilt} />) : <span style="font-size:14px;color:#8b8b86">Ingen episoder.</span>)}
      </div>
    </div>
  );
}

// ---------- søk (web: her; Touch: i skjermens eget søk, se MusikkTreff) ----------
export interface MuTreff { sanger: MuSang[]; album: MuAlbum[]; artister: MuArtist[] }
/** Treffene i en liste (også brukt av Skjold Touch-søket). Album og artister åpnes i Skjold Musikk-fanen. */
export function MusikkTreff({ r, spilt, åpnet }: { r: MuTreff; spilt?: (() => void) | undefined; åpnet?: () => void }) {
  return (
    <div style="display:flex;flex-direction:column;gap:16px">
      {!!r.artister.length && <Hylle tittel="Artister">{r.artister.slice(0, 12).map((a) => <Kort key={a.id} rund tittel={a.name} bilde={muOmslag(a.coverId)} onClick={() => { åpneArtist(a); åpnet?.(); }} />)}</Hylle>}
      {!!r.album.length && <Hylle tittel="Album">{r.album.slice(0, 16).map((a) => <Kort key={a.id} tittel={a.title} under={a.artist} bilde={muOmslag(a.coverId)} onClick={() => { åpneAlbum(a); åpnet?.(); }} />)}</Hylle>}
      {!!r.sanger.length && <section style="display:flex;flex-direction:column;gap:6px"><span style={kicker}>Sanger</span><Sangliste sanger={r.sanger.slice(0, 30)} spilt={spilt} /></section>}
    </div>
  );
}
function Sok({ spilt }: { spilt?: (() => void) | undefined }) {
  const [t, setT] = useState(''), [r, setR] = useState<MuTreff | null>(null), [feil, setFeil] = useState(''), [opptatt, setOpptatt] = useState(false);
  const nr = useRef(0);
  useEffect(() => {
    const q = t.trim(), n = ++nr.current;
    if (q.length < 2) { setR(null); setFeil(''); return undefined; }
    setOpptatt(true);
    const id = window.setTimeout(() => {
      muSok(q).then((x) => { if (n === nr.current) { setR(x); setFeil(''); } }).catch((e: unknown) => { if (n === nr.current) setFeil(e instanceof Error ? e.message : String(e)); }).finally(() => { if (n === nr.current) setOpptatt(false); });
    }, 350);
    return () => clearTimeout(id);
  }, [t]);
  return (
    <div style="display:flex;flex-direction:column;gap:14px">
      <label style="height:48px;border-radius:24px;border:1px solid #2e2e30;background:#141415;display:flex;align-items:center;gap:10px;padding:0 16px;color:#8b8b86">
        <Ik d={IK.sok} s={18} />
        <input value={t} maxLength={120} onInput={(e) => setT(e.currentTarget.value)} placeholder="Søk i Skjold Musikk" aria-label="Søk i Skjold Musikk" style="flex:1;min-width:0;height:100%;border:none;outline:none;background:transparent;color:#f2f2ee;font-size:15px" />
      </label>
      {feil && <Melding t={feil} />}
      {opptatt && !r && <span style={kicker}>Søker …</span>}
      {r && (r.sanger.length || r.album.length || r.artister.length ? <MusikkTreff r={r} spilt={spilt} åpnet={() => setT('')} /> : <span style="font-size:14px;color:#8b8b86">Fant ingenting for «{t.trim()}».</span>)}
    </div>
  );
}

// ---------- hele tjenesten ----------
/** Ikke funnet: forklaring og «Koble til Skjold Musikk». */
function IkkeKoblet({ kobleTil }: { kobleTil?: (() => void) | undefined }) {
  const m = muStatus.value;
  const [leter, setLeter] = useState(false);
  return (
    <div style="display:flex;gap:20px;align-items:center;padding:18px;border-radius:16px;border:1px solid #242426;background:#141415;max-width:640px">
      <img src={MUSIKK_LOGO} alt="" width={72} height={72} style="border-radius:16px;flex-shrink:0" />
      <div style="display:flex;flex-direction:column;gap:8px;min-width:0">
        <span style="font-size:19px;font-weight:600">Skjold Musikk er ikke koblet til</span>
        <span style="font-size:13.5px;color:#a9a9a3;line-height:1.45">{m?.feil || (m?.i_hjem ? 'Skjold Cloud fant ingen Skjold Musikk på kontoen. Koble Musikk til Skjold Cloud, eller koble til med adresse og innlogging.' : 'Enheten finner Skjold Musikk selv når den er i et hjem i Skjold Cloud. Du kan også koble til med adresse og innlogging.')}</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">
          {kobleTil && <button onClick={kobleTil} style={knapp(true)}>Koble til Skjold Musikk</button>}
          <button onClick={() => { setLeter(true); void hentMusikkStatus(true).finally(() => setLeter(false)); }} style={knapp()}>{leter ? 'Leter …' : 'Let etter Musikk'}</button>
        </div>
      </div>
    </div>
  );
}

export function MusikkBla({ sok, spilt, kobleTil, smal }: Props) {
  useEffect(() => { void hentMusikkStatus(); }, []);
  const m = muStatus.value, v = muVis.value, fane = muFane.value;
  const [sokÅpen, setSokÅpen] = useState(false);
  if (!m) return <Henter />;
  if (!muKoblet()) return <IkkeKoblet kobleTil={kobleTil} />;
  return (
    <div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:12px">
      {v ? <Detalj v={v} spilt={spilt} smal={smal} /> : <>
        <div style="display:flex;gap:8px;align-items:center;min-width:0">
          <img src={MUSIKK_LOGO} alt="Skjold Musikk" width={36} height={36} style="border-radius:9px;flex-shrink:0" />
          <div style="display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;touch-action:pan-x;min-width:0;flex:1">
            {MU_FANER.map((n, i) => <button key={n} onClick={() => { muFane.value = i; setSokÅpen(false); }} style={pille(!sokÅpen && fane === i)}>{n}</button>)}
          </div>
          {!sok && <button onClick={() => setSokÅpen(!sokÅpen)} aria-label="Søk i Skjold Musikk" style={pille(sokÅpen) + ';display:flex;align-items:center;gap:8px'}><Ik d={IK.sok} s={16} />{smal ? '' : 'Søk'}</button>}
        </div>
        <div style={rull}>
          {sokÅpen ? <Sok spilt={spilt} />
            : fane === 0 ? <Hjem spilt={spilt} /> : fane === 1 ? <Spillelister /> : fane === 2 ? <Albumfane /> : fane === 3 ? <Artister /> : fane === 4 ? <Sanger spilt={spilt} /> : <Podkaster spilt={spilt} />}
        </div>
      </>}
    </div>
  );
}
