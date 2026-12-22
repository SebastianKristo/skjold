import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';
import { api } from '../api';
import { KIND_COLOR, kindOf, type Kind } from '../core/filetype';
import { extension } from '../core/paths';
import type { Entry } from '../core/types';
import { colors, fonts } from '../theme';
import { FolderMini } from './Art';
import { folderColor } from '../core/color';
import { SNARVEI, snarveiApp, type SnarveiApp } from '../core/snarvei';

// Ikonet til en fil: miniatyr fra serveren når den finnes (/api/thumb), ellers et eget ark med typefargen.

const GLYPH: Partial<Record<Kind, string>> = {
  image: 'M8 30l7-8 5 5 4-4 8 7M22 15h.01',
  video: 'M15 13.5v13l11-6.5z',
  audio: 'M16 28V14l12-2.5v13M16 28a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM28 24.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  code: 'M15 16l-5 5 5 5M25 16l5 5-5 5',
  text: 'M11 15h18M11 20h18M11 25h12',
  doc: 'M11 15h18M11 20h18M11 25h12',
  sheet: 'M10 14h20v14H10zM10 21h20M17 14v14M23 14v14',
  slides: 'M10 14h20v12H10zM20 26v4M15 30h10',
  archive: 'M18 9v2M22 11v2M18 13v2M22 15v2M18 17v2M17 21h6v5h-6z',
};

/** Arket: brettet hjørne og et lite merke med filendelsen. */
function Sheet({ kind, ext, size }: { kind: Kind; ext: string; size: number }) {
  const c = KIND_COLOR[kind];
  const label = (kind === 'pdf' ? 'PDF' : ext.slice(0, 4).toUpperCase()) || '';
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" accessibilityIgnoresInvertColors>
      <Path d="M8 3h17l8 8v24a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" fill={colors.card3} stroke={colors.lineStrong} strokeWidth={1} />
      <Path d="M25 3v6a2 2 0 0 0 2 2h6" fill="none" stroke={colors.lineStrong} strokeWidth={1} />
      {GLYPH[kind] ? <Path d={GLYPH[kind]} stroke={c} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill={kind === 'video' ? c : 'none'} /> : null}
      {label && (kind === 'pdf' || !GLYPH[kind]) ? (
        <>
          <Rect x={8} y={22} width={Math.max(16, label.length * 5.6 + 6)} height={10} rx={3} fill={c} />
          <SvgText x={11} y={29.6} fontSize={7.4} fontWeight="bold" fill={colors.bgDeep} fontFamily={fonts.monoMedium}>{label}</SvgText>
        </>
      ) : null}
    </Svg>
  );
}

const APP_GLYPH: Record<SnarveiApp, string> = {
  skriv: 'M11 29l3-9 12-12 6 6-12 12zM23 11l6 6M11 29l6-3',
  notat: 'M11 8h18v24H11zM15 14h10M15 19h10M15 24h6',
};

/** Snarvei til Skriv eller Notat: appens flis (avrundet, med appens farge og tegn), som i Drive på nettet. */
export function SnarveiGlyph({ app, size }: { app: SnarveiApp; size: number }) {
  const c = SNARVEI[app].farge;
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" accessibilityLabel={`Åpnes i ${SNARVEI[app].produkt}`}>
      <Rect x={1} y={1} width={38} height={38} rx={11} fill={colors.card3} stroke={c} strokeOpacity={0.5} strokeWidth={1} />
      <Path d={APP_GLYPH[app]} stroke={c} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/** Mappe: mappetegningen i mappens farge (v1.2), grå når den ikke har en (som i web-appen). */
export function FolderGlyph({ size, shared, color, locked }: { size: number; shared?: boolean; color?: string | null; locked?: boolean }) {
  return <FolderMini size={size} color={folderColor({ color })} shared={shared} locked={locked} />;
}

/** Dokumenter og PDF: miniatyren er første side (lages i bakgrunnen på serveren etter lagring). */
const SIDE: ReadonlySet<Kind> = new Set<Kind>(['pdf', 'doc', 'sheet', 'slides', 'text', 'code']);

type FileIconProps = { entry: Entry; size?: number; thumbSize?: 256 | 1024; rounded?: number; /** Fyll hele flaten (rutenett). */ fill?: boolean };

/**
 * Tilstanden (feilet, nytt forsøk) hører til én versjon av fila: nøkkelen er id + etag, så en ny versjon gir en ny
 * komponent. Før ble den nullstilt i en effekt, og en feil som kom før effekten ble glemt (tom flate i stedet for arket).
 */
export function FileIcon(p: FileIconProps) {
  return <FileIconVersjon key={`${p.entry.id}:${p.entry.etag}`} {...p} />;
}

function FileIconVersjon({ entry, size = 40, thumbSize = 256, rounded = 8, fill = false }: FileIconProps) {
  const [failed, setFailed] = useState(false);
  const [forsøk, setForsøk] = useState(0);
  const [stående, settStående] = useState(false);
  const kind = kindOf(entry);
  const side = SIDE.has(kind);
  const dokumentkort = fill && kind === 'doc';
  // Første side av et dokument lages i bakgrunnen: finnes den ikke ennå (404), prøv én gang til litt senere.
  useEffect(() => {
    if (!failed || forsøk > 0 || !side) return;
    const t = setTimeout(() => {
      setForsøk(1);
      setFailed(false);
    }, 6000);
    return () => clearTimeout(t);
  }, [failed, forsøk, side]);
  if (kind === 'folder') return <FolderGlyph size={size} shared={entry.shared && Boolean(entry.owner)} color={entry.color} locked={entry.locked} />;
  const app = snarveiApp(entry);
  if (app) return <SnarveiGlyph app={app} size={fill ? Math.min(size, 96) : size} />;
  // Sider (PDF og dokumenter) er stort sett hvite: i små ikoner sier typeikonet mer enn miniatyren.
  if (!(side && entry.size === 0) && entry.has_thumb && !failed && (fill || !side || size >= 72)) {
    const v = `${side ? 's3-' : ''}${(entry.etag || '').slice(0, 8)}${forsøk ? `-${forsøk}` : ''}`;
    return (
      <Image
        source={api.thumb({ id: entry.id }, thumbSize, v)}
        style={{ width: fill ? '100%' : size, height: fill ? '100%' : size, borderRadius: rounded, backgroundColor: side ? '#ffffff' : colors.card3 }}
        onLoad={dokumentkort ? ({ source }) => settStående(source.height > source.width) : undefined}
        contentFit={side && !(dokumentkort && stående) ? 'contain' : 'cover'}
        contentPosition={dokumentkort && stående ? 'top' : 'center'}
        recyclingKey={`${entry.id}:${entry.etag}:${forsøk}`}
        cachePolicy="memory-disk"
        transition={160}
        onError={() => setFailed(true)}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return <Sheet kind={kind} ext={extension(entry.name)} size={size} />;
}
