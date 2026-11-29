import type { ReactElement } from 'react';
import { FlexWidget, ImageWidget, TextWidget, requestWidgetUpdate, type WidgetTaskHandler } from 'react-native-android-widget';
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

export function RecentWidget({ data }: { data: WidgetData }) {
  const items = data.recent.slice(0, 4);
  return (
    <FlexWidget style={{ height: 'match_parent', width: 'match_parent', backgroundColor: BG, borderRadius: 24, padding: 12, flexDirection: 'column' }} {...open('skjoldklang://')}>
      <TextWidget text="Hør på nytt" style={{ fontSize: 15, color: TEXT, fontWeight: '700', marginBottom: 8 }} />
      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', justifyContent: 'space-between' }}>
        {items.length ? items.map((x) => (
          <FlexWidget key={x.id} style={{ flexDirection: 'column', width: 72 }} {...open(pathOf(x))}>
            {img(x.cover) ? <ImageWidget image={img(x.cover)!} imageWidth={72} imageHeight={72} radius={10} /> : <FlexWidget style={{ width: 72, height: 72, borderRadius: 10, backgroundColor: '#2C2638' }} />}
            <TextWidget text={x.title} style={{ fontSize: 11, color: DIM, marginTop: 4 }} maxLines={1} truncate="END" />
          </FlexWidget>
        )) : <TextWidget text="Spill noe i appen, så dukker det opp her." style={{ fontSize: 13, color: DIM }} />}
      </FlexWidget>
    </FlexWidget>
  );
}

const WIDGETS: Record<string, (d: WidgetData) => ReactElement> = {
  NowPlaying: (d) => <NowPlayingWidget data={d} />,
  Recent: (d) => <RecentWidget data={d} />,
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
  await Promise.all(Object.entries(WIDGETS).map(([widgetName, render]) => requestWidgetUpdate({ widgetName, renderWidget: () => render(data) }).catch(() => undefined)));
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
  renderWidget(render(await stored()));
};
