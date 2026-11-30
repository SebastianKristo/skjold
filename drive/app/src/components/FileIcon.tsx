import { useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';
import { api } from '../api';
import { KIND_COLOR, kindOf, type Kind } from '../core/filetype';
import { extension } from '../core/paths';
import type { Entry } from '../core/types';
import { colors, fonts } from '../theme';
import { Icon } from './Icon';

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

/** Mappe: i mappens farge (v1.2) når den har en, ellers Skjold-gull. */
export function FolderGlyph({ size, shared, color }: { size: number; shared?: boolean; color?: string | null }) {
  const c = color ?? colors.accent;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={shared ? 'users' : 'folder'} size={size * 0.82} color={c} fill={shared ? undefined : color ? `${color}55` : 'rgba(240,196,106,0.16)'} />
    </View>
  );
}

export function FileIcon({ entry, size = 40, thumbSize = 256, rounded = 8, fill = false }: { entry: Entry; size?: number; thumbSize?: 256 | 1024; rounded?: number; /** Fyll hele flaten (rutenett). */ fill?: boolean }) {
  const [failed, setFailed] = useState(false);
  const kind = kindOf(entry);
  if (kind === 'folder') return <FolderGlyph size={size} shared={entry.shared && Boolean(entry.owner)} color={entry.color} />;
  if (entry.has_thumb && !failed) {
    return (
      <Image
        source={api.thumb({ id: entry.id }, thumbSize)}
        style={{ width: fill ? '100%' : size, height: fill ? '100%' : size, borderRadius: rounded, backgroundColor: colors.card3 }}
        contentFit="cover"
        recyclingKey={`${entry.id}:${entry.etag}`}
        cachePolicy="memory-disk"
        transition={120}
        onError={() => setFailed(true)}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return <Sheet kind={kind} ext={extension(entry.name)} size={size} />;
}
