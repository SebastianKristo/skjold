'use no memo';
import { widgetLayout } from './widgetLayout';
import type { ReactElement } from 'react';
import { FlexWidget, ImageWidget, SvgWidget, type WidgetInfo, TextWidget, requestWidgetUpdate, type WidgetTaskHandler } from 'react-native-android-widget';
import type { WidgetData, WidgetItem } from './widgets';
import { getItem } from './storage';

// Android og Samsung: widgetene tegnes med react-native-android-widget (Material You-farger der det går).
// «Spilles nå» (stor/medium) og «Hør på nytt» (rutenett med omslag). Trykk åpner appen på riktig sted.

const BG = '#1B1724';
const TEXT = '#F2F0F5';
const DIM = '#A9A3B6';
const ACCENT = '#FF7A59';

const open = (uri: string) => ({ clickAction: 'OPEN_URI' as const, clickActionData: { uri } });
const pathOf = (x: WidgetItem) => `skjoldklang://${x.kind === 'track' ? 'player' : `${x.kind}/${encodeURIComponent(x.id)}`}`;
type Img = `https:${string}` | `http:${string}`;
const img = (u?: string) => (u && /^https?:/.test(u) ? (u as Img) : null);

export function NowPlayingWidget({ data }: { data: WidgetData }) {
  const n = data.nowPlaying;
  return (
    <FlexWidget style={{ height: 'match_parent', width: 'match_parent', backgroundColor: BG, borderRadius: 24, padding: 12, flexDirection: 'row', alignItems: 'center' }} {...open('skjoldklang://player')}>
      {img(n?.cover) ? (
        <ImageWidget image={img(n?.cover)!} imageWidth={84} imageHeight={84} radius={14} />
      ) : (
        <FlexWidget style={{ width: 84, height: 84, borderRadius: 14, backgroundColor: '#2C2638' }} />
      )}
      <FlexWidget style={{ flex: 1, marginLeft: 12, flexDirection: 'column', justifyContent: 'center' }}>
        <TextWidget text={n ? (n.playing ? 'SPILLES NÅ' : 'PAUSET') : 'SKJOLD MUSIKK'} style={{ fontSize: 11, color: ACCENT, fontWeight: '700', letterSpacing: 0.08 }} />
        <TextWidget text={n?.title ?? 'Ingenting spilles'} style={{ fontSize: 17, color: TEXT, fontWeight: '700' }} maxLines={2} truncate="END" />
        <TextWidget text={n?.artist ?? 'Trykk for å åpne appen'} style={{ fontSize: 13, color: DIM }} maxLines={1} truncate="END" />
      </FlexWidget>
      {n ? (
        <FlexWidget style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: TEXT, justifyContent: 'center', alignItems: 'center', marginLeft: 8 }} clickAction="TOGGLE">
          <TextWidget text={n.playing ? '❚❚' : '▶'} style={{ fontSize: 16, color: BG, fontWeight: '700' }} />
        </FlexWidget>
      ) : null}
    </FlexWidget>
  );
}

type Style = 'Google' | 'Samsung';
type Size = Pick<WidgetInfo, 'width' | 'height'>;
const base = { height: 'match_parent', width: 'match_parent', flexDirection: 'column' } as const;
const play = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#221725" d="M7 4v16l13-8z"/></svg>';

function art(url: string | undefined, side: number, radius: number) {
  const uri = img(url);
  return uri ? <ImageWidget image={uri} imageWidth={side} imageHeight={side} radius={radius} /> :
    <FlexWidget style={{ width: side, height: side, backgroundColor: '#453948', borderRadius: radius, alignItems: 'center', justifyContent: 'center' }}>
      <TextWidget text="♫" style={{ fontSize: Math.round(side / 3), color: '#FFDAD4' }} />
    </FlexWidget>;
}

function music(data: WidgetData, info: Size, style: Style) {
  const samsung = style === 'Samsung';
  const { padding, cover, wide, tile, hero, rows } = widgetLayout(info.width, info.height, samsung);
  const [item, ...rest] = data.recent;
  const target = item?.kind === 'album' ? 'skjoldklang://widget-play?album=' + encodeURIComponent(item.id) : item ? pathOf(item) : 'skjoldklang://';
  const colors = samsung ? { backgroundColor: '#191A1E' } as const :
    { backgroundGradient: { from: '#633631', to: '#281D23', orientation: 'TL_BR' } } as const;
  const title = <FlexWidget style={{ flexDirection: 'column', flex: 1, justifyContent: 'center', marginLeft: wide ? 14 : 0 }}>
    {wide && hero >= 84 ? <TextWidget text={samsung ? 'Sist spilt' : 'HØR PÅ NYTT'} style={{ color: samsung ? '#BFC1C8' : '#FFB4AA', fontWeight: '600', fontSize: 12, marginBottom: 5 }} /> : null}
    <TextWidget text={item?.title ?? 'Hør på nytt'} maxLines={wide && hero >= 114 ? 2 : 1} truncate="END" style={{ fontSize: wide ? 17 : 14, fontWeight: '700', color: '#FFFFFF' }} />
    <TextWidget text={item?.subtitle || (item ? 'Album' : 'Åpne Musikk')} maxLines={1} truncate="END" style={{ fontSize: 12, color: '#DDD6D7', marginTop: 2 }} />
  </FlexWidget>;
  const action = <FlexWidget style={{ width: 28, height: 28, borderRadius: samsung ? 14 : 9, backgroundColor: samsung ? '#FFFFFF' : '#FFB4AA', alignItems: 'center', justifyContent: 'center' }}>
    <SvgWidget svg={play} style={{ width: 18, height: 18 }} />
  </FlexWidget>;
  return <FlexWidget style={{ ...base, ...colors, padding, borderRadius: samsung ? 24 : 30 }} {...open(target)}>
    <FlexWidget style={{ width: 'match_parent', height: hero, flexDirection: wide ? 'row' : 'column', justifyContent: 'center' }}>
      <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: wide ? cover : 'match_parent' }}>
        {art(item?.cover, cover, samsung ? 10 : Math.round(cover * 0.24))}
        {!wide && item ? action : null}
      </FlexWidget>
      {title}
      {wide && item && info.width >= 300 ? action : null}
    </FlexWidget>
    {Array.from({ length: rows }, (_, row) => rest.slice(row * 4, row * 4 + 4)).filter(group => group.length).map((group, row) =>
      <FlexWidget key={row} style={{ width: 'match_parent', flexDirection: 'row', marginTop: 8, justifyContent: 'space-between' }}>
        {group.map(x => <FlexWidget key={x.id} {...open(pathOf(x))}>{art(x.cover, tile, samsung ? 8 : 16)}</FlexWidget>)}
      </FlexWidget>)}
  </FlexWidget>;
}

function podcast(data: WidgetData, info: Size, style: Style) {
  const e = data.episode;
  const samsung = style === 'Samsung';
  const { padding, wide, hero } = widgetLayout(info.width, info.height, samsung);
  const h = info.height - 2 * padding;
  const size = wide ? Math.min(h, 110, Math.floor(info.width * 0.35)) : Math.min(56, Math.max(28, h - 90));
  const tint = samsung ? '#E5D5FF' : '#E3B7FF';
  return <FlexWidget style={{ ...base, padding, flexDirection: wide ? 'row' : 'column', backgroundColor: samsung ? '#1D1D21' : '#352043', borderRadius: samsung ? 24 : 30 }}
    {...open(e ? 'skjoldklang://widget-play?episode=' + e.id : 'skjoldklang://podcasts')}>
    {art(e?.cover, size, samsung ? 9 : Math.round(size / 3))}
    <FlexWidget style={{ flex: 1, flexDirection: 'column', justifyContent: 'center', marginLeft: wide ? 14 : 0 }}>
      <TextWidget text={e ? (e.resume ? 'Fortsett' : 'Ny episode') : 'Podkaster'} style={{ fontSize: 11, color: tint, fontWeight: '700' }} />
      <TextWidget text={e?.title ?? 'Finn podkaster'} style={{ fontSize: wide ? 16 : 14, fontWeight: '700', color: '#FFFFFF' }} maxLines={h >= 124 ? 2 : 1} truncate="END" />
      {wide && hero > 110 && e?.show ? <TextWidget text={e.show} maxLines={1} truncate="END" style={{ color: DIM, fontSize: 12 }} /> : null}
      {e ? <FlexWidget style={{ flexDirection: 'row', backgroundColor: tint, borderRadius: samsung ? 16 : 10, width: 88, height: 28, alignItems: 'center', justifyContent: 'center', marginTop: 5 }}>
        <SvgWidget svg={play} style={{ width: 16, height: 16 }} />
        <TextWidget text={e.minutes ? e.minutes + ' min' : 'Spill'} style={{ fontSize: 12, fontWeight: '700', color: '#221725' }} />
      </FlexWidget> : null}
    </FlexWidget>
  </FlexWidget>;
}

const WIDGETS: Record<string, (d: WidgetData, info: Size) => ReactElement> = {
  NowPlaying: d => <NowPlayingWidget data={d} />,
  Recent: (d, i) => music(d, i, 'Google'),
  SamsungRecent: (d, i) => music(d, i, 'Samsung'),
  Podcast: (d, i) => podcast(d, i, 'Google'),
  SamsungPodcast: (d, i) => podcast(d, i, 'Samsung'),
};

async function stored(): Promise<WidgetData> {
  try {
    return JSON.parse((await getItem('klang.widget')) ?? '') as WidgetData;
  } catch {
    return { nowPlaying: null, recent: [], updatedAt: 0 };
  }
}

/** Kalles fra appen når det som spilles endrer seg. */
export async function refreshAndroidWidgets(data: WidgetData) {
  await Promise.all(Object.entries(WIDGETS).map(([widgetName, render]) => requestWidgetUpdate({ widgetName, renderWidget: info => render(data, info) }).catch(() => undefined)));
}

/** Android sin bakgrunnsoppgave for widgetene (lagt til, oppdatert, størrelse endret, trykk). */
export const widgetTaskHandler: WidgetTaskHandler = async ({ widgetInfo, widgetAction, clickAction, renderWidget }) => {
  const render = WIDGETS[widgetInfo.widgetName];
  if (!render) return;
  if (widgetAction === 'WIDGET_CLICK' && clickAction === 'TOGGLE') {
    // Appen kjører (spilleren lever i samme prosess): pause/spill.
    const { player } = await import('./player');
    if (player.state.queue.length) player.toggle();
  }
  if (widgetAction === 'WIDGET_DELETED') return;
  renderWidget(render(await stored(), widgetInfo));
};
