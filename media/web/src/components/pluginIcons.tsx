// Skjolds egne ikoner for Jellyfin-plugins (Innstillinger › Metadata og plugins). Enkle glyfer tegnet her –
// ingen merkelogoer fra TMDB, IMDb, Trakt, Plex, Jellyfin eller Silo. Oppslag og farger i pluginCatalog.ts.
import type { ReactNode } from 'react';
import { pluginVisual, type PluginGlyph } from './pluginCatalog';

/** Firtagget gnist (anime-pluginene): konkave sider mellom fire spisser. */
const sparkle = (x: number, y: number, r: number) => `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`;
/** Femtagget stjerne (karakterer). */
const star = (cx: number, cy: number, r: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    return `${i ? 'L' : 'M'}${(cx + rr * Math.cos(a)).toFixed(2)} ${(cy + rr * Math.sin(a)).toFixed(2)}`;
  }).join('') + 'Z';

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const F = { fill: 'currentColor', stroke: 'none' };

const GLYPHS: Record<PluginGlyph, ReactNode> = {
  // Filmremse med «db»
  tmdb: (
    <>
      <rect x="2.8" y="4.5" width="18.4" height="15" rx="2.6" {...S} />
      <path d="M2.8 8h18.4M2.8 16h18.4" {...S} strokeWidth={1.2} />
      <path d="M5.4 5.6v1.3M9.1 5.6v1.3M12.8 5.6v1.3M16.5 5.6v1.3M5.4 17.1v1.3M9.1 17.1v1.3M12.8 17.1v1.3M16.5 17.1v1.3" {...S} strokeWidth={1.3} />
      <text x="12" y="14.25" textAnchor="middle" fontFamily="'IBM Plex Mono', ui-monospace, monospace" fontWeight="700" fontSize="6.4" letterSpacing="-0.2" {...F}>
        db
      </text>
    </>
  ),
  // Databasesylinder med en karakterstjerne
  omdb: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="2.5" {...S} />
      <path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6" {...S} />
      <path d="M5 10.6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" {...S} strokeWidth={1.2} opacity={0.6} />
      <path d={star(12, 16.2, 2.7)} {...F} />
    </>
  ),
  // TV med sjakkrutet flagg
  tvdb: (
    <>
      <rect x="2.8" y="6.2" width="18.4" height="13" rx="2.4" {...S} />
      <path d="M8.5 2.8l3.5 3.4 3.5-3.4" {...S} />
      <path d="M6 9.4h3v3H6zM12 9.4h3v3h-3zM9 12.4h3v3H9zM15 12.4h3v3h-3z" {...F} />
      <path d="M6 9.4h12v6H6z" {...S} strokeWidth={0.9} opacity={0.55} />
    </>
  ),
  // Stor og liten gnist
  anidb: (
    <>
      <path d={sparkle(10.5, 13, 7.5)} {...F} />
      <path d={sparkle(18.2, 5.6, 3)} {...F} />
      <circle cx="18.6" cy="17.6" r="1.3" {...F} />
    </>
  ),
  // Liste med gnist
  anilist: (
    <>
      <path d="M3.8 7h8.5M3.8 12h6.5M3.8 17h8.5" {...S} />
      <path d={sparkle(17.2, 12, 5)} {...F} />
    </>
  ),
  // Notelinjer med en note
  musicbrainz: (
    <>
      <path d="M2.8 6.5h18.4M2.8 9.5h18.4M2.8 12.5h18.4M2.8 15.5h18.4M2.8 18.5h18.4" {...S} strokeWidth={1} opacity={0.5} />
      <ellipse cx="9.2" cy="16.4" rx="2.6" ry="2" transform="rotate(-22 9.2 16.4)" {...F} />
      <path d="M11.6 15.6V4.6c1.6 1.6 4.8 2 4.8 4.8" {...S} strokeWidth={1.8} />
    </>
  ),
  // Plate med riller
  audiodb: (
    <>
      <circle cx="12" cy="12" r="8.6" {...S} />
      <circle cx="12" cy="12" r="2.4" {...F} />
      <path d="M12 6.4a5.6 5.6 0 0 1 5.6 5.6M6.4 12a5.6 5.6 0 0 0 5.6 5.6" {...S} strokeWidth={1.3} opacity={0.75} />
    </>
  ),
  // Bilderamme
  studio: (
    <>
      <rect x="3" y="3.8" width="18" height="16.4" rx="2.2" {...S} />
      <rect x="6" y="6.8" width="12" height="10.4" rx="1" {...S} strokeWidth={1.2} />
      <path d="M6.6 16.6l3.6-4 2.6 2.6 1.8-1.8 2.8 3.2" {...S} strokeWidth={1.3} />
      <circle cx="14.6" cy="9.7" r="1.2" {...F} />
    </>
  ),
  // Malerpalett
  fanart: (
    <>
      <path d="M12 3.4a8.6 8.6 0 1 0 0 17.2c1.5 0 2.1-1 1.6-2.1-.6-1.3.3-2.6 1.8-2.6H18a3.1 3.1 0 0 0 3.1-3.1c0-5.3-4.1-9.4-9.1-9.4z" {...S} />
      <circle cx="7.6" cy="11.4" r="1.35" {...F} />
      <circle cx="9.8" cy="7.4" r="1.35" {...F} />
      <circle cx="14.3" cy="7.2" r="1.35" {...F} />
      <circle cx="17.2" cy="10.6" r="1.35" {...F} />
    </>
  ),
  // Snakkeboble med tekstlinjer
  opensubtitles: (
    <>
      <path d="M5 4.6h14a2.2 2.2 0 0 1 2.2 2.2v8.2a2.2 2.2 0 0 1-2.2 2.2h-6.2l-4.3 3.4V17.2H5A2.2 2.2 0 0 1 2.8 15V6.8A2.2 2.2 0 0 1 5 4.6z" {...S} />
      <path d="M7 9.4h10M7 12.6h6.4" {...S} />
    </>
  ),
  // Synk-piler rundt en avspillingstrekant
  trakt: (
    <>
      <path d="M19.2 9.2A7.6 7.6 0 0 0 5.6 7.4M4.8 14.8a7.6 7.6 0 0 0 13.6 1.8" {...S} />
      <path d="M5 3.6v4h4M19 20.4v-4h-4" {...S} />
      <path d="M10.4 9.3v5.4l4.4-2.7z" {...F} />
    </>
  ),
  // Hopp fremover
  introskipper: (
    <>
      <path d="M3.6 6.6v10.8l7-5.4zM11 6.6v10.8l7-5.4z" {...F} />
      <path d="M20.4 6.4v11.2" {...S} strokeWidth={2} />
    </>
  ),
  // Søylediagram
  playback: (
    <>
      <path d="M3.6 20h16.8" {...S} strokeWidth={1.3} opacity={0.6} />
      <path d="M6.4 17v-5M10.2 17V7.6M14 17v-7M17.8 17V4.6" {...S} strokeWidth={2.4} />
    </>
  ),
  // To spor som blir ett
  merge: (
    <>
      <path d="M6.5 4.5v3c0 3.3 5.5 4.2 5.5 7.6v4.4M17.5 4.5v3c0 3.3-5.5 4.2-5.5 7.6" {...S} />
      <path d="M9 17.4l3 3 3-3" {...S} />
      <circle cx="6.5" cy="3.6" r="1.4" {...F} />
      <circle cx="17.5" cy="3.6" r="1.4" {...F} />
    </>
  ),
  // Kø med synk-pil
  kodi: (
    <>
      <rect x="3.2" y="4.4" width="11.6" height="3.4" rx="1.2" {...S} strokeWidth={1.4} />
      <rect x="3.2" y="10.3" width="11.6" height="3.4" rx="1.2" {...S} strokeWidth={1.4} />
      <rect x="3.2" y="16.2" width="7.4" height="3.4" rx="1.2" {...S} strokeWidth={1.4} />
      <path d="M20.6 15.6a3.6 3.6 0 1 1-1.2-4.1" {...S} />
      <path d="M20 9.2v2.6h-2.6" {...S} />
    </>
  ),
  // To noter med bjelke
  themesongs: (
    <>
      <path d="M9.2 17V6.4l10-2.2v10.6" {...S} />
      <path d="M9.2 9.2l10-2.2" {...S} strokeWidth={1.3} />
      <circle cx="6.9" cy="17.2" r="2.4" {...F} />
      <circle cx="16.9" cy="15" r="2.4" {...F} />
    </>
  ),
  // Kategoriene
  'cat-metadata': (
    <>
      <path d="M3.4 12.3V5a1.6 1.6 0 0 1 1.6-1.6h7.3l8.4 8.4a1.6 1.6 0 0 1 0 2.3l-7 7a1.6 1.6 0 0 1-2.3 0z" {...S} />
      <circle cx="8" cy="8" r="1.6" {...F} />
    </>
  ),
  'cat-bilder': (
    <>
      <rect x="3" y="4.4" width="18" height="15.2" rx="2.4" {...S} />
      <path d="M3.6 17.4l5-5.4 3.6 3.6 2.4-2.4 5.6 5.6" {...S} />
      <circle cx="15.6" cy="9" r="1.7" {...F} />
    </>
  ),
  'cat-undertekster': (
    <>
      <rect x="2.8" y="5" width="18.4" height="14" rx="2.6" {...S} />
      <path d="M6.4 11h6.4M15.2 11h2.4M6.4 14.6h3.6M12.4 14.6h5.2" {...S} />
    </>
  ),
  'cat-musikk': (
    <>
      <path d="M12.4 16.2V4.4c2 1.6 5.4 2 5.4 5.4" {...S} strokeWidth={1.9} />
      <ellipse cx="9.4" cy="16.6" rx="3" ry="2.3" transform="rotate(-22 9.4 16.6)" {...F} />
    </>
  ),
  'cat-statistikk': (
    <>
      <path d="M3.8 3.8v16.4h16.4" {...S} strokeWidth={1.3} opacity={0.6} />
      <path d="M6.8 15.6l4-4.6 3.4 2.8 5.4-6.6" {...S} strokeWidth={1.9} />
      <circle cx="19.6" cy="7.2" r="1.4" {...F} />
    </>
  ),
  'cat-verktoy': (
    <path d="M9.2 4.6a2.4 2.4 0 0 1 4.8 0V6h3.6a1 1 0 0 1 1 1v3.6h-1.4a2.4 2.4 0 0 0 0 4.8h1.4V19a1 1 0 0 1-1 1H6.4a1 1 0 0 1-1-1v-3.6h1.4a2.4 2.4 0 0 0 0-4.8H5.4V7a1 1 0 0 1 1-1h2.8z" {...S} />
  ),
};

export function PluginGlyphSvg({ glyph, size = 24 }: { glyph: PluginGlyph; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
      {GLYPHS[glyph]}
    </svg>
  );
}

/** Ikonet på plugin-kortene, i katalogen og øverst i innstillingsarket. */
export function PluginIcon({ name, id, description, category, size = 40 }: { name: string; id?: string | null; description?: string | null; category?: string | null; size?: number }) {
  const v = pluginVisual({ name, id, description, category });
  return (
    <span className="a-plugicon" data-glyph={v.glyph} style={{ width: size, height: size, background: v.bg, color: v.fg, borderRadius: Math.round(size * 0.28) }} title={v.known ? undefined : `Kategori: ${v.category === 'verktoy' ? 'verktøy' : v.category}`}>
      <PluginGlyphSvg glyph={v.glyph} size={Math.round(size * 0.6)} />
    </span>
  );
}
