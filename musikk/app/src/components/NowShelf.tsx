import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable } from './Trykk';
import { go } from '../nav';
import { player, useCurrentId } from '../player';
import { colors } from '../theme';
import type { NowList, NowResponse } from '../types';
import { Icon, type IconName } from './Icon';
import { useFarger } from '../tema';
import { formatDuration } from '../hooks';
import { spillFraHjem } from '../hjemSpill';
import { naaLayout } from '../naaLayout';
import { menuProps } from './media';
import { Chip, Cover, T } from './ui';

// «Akkurat nå» på Hjem: lister etter været og tiden på døgnet («Regnværsmorgen», «Rolig kveld»,
// «Fredagskveld»), med forklaringen under («Regn og 6° – rolige sanger»). Lagd på nytt hver time.

/** Farger og ikon per liste: kaldt og blått i regnvær, gull i sol, rosa og fiolett på festkveld. */
export function nowLook(id: string): { colors: [string, string]; icon: IconName } {
  if (id.startsWith('regn')) return { colors: ['#2F4C8F', '#171327'], icon: 'rain' };
  if (id === 'sno') return { colors: ['#6F86A8', '#171327'], icon: 'snow' };
  if (id === 'torden') return { colors: ['#4B3A78', '#0E0B14'], icon: 'rain' };
  if (id === 'take' || id.startsWith('graa')) return { colors: ['#4A4558', '#171327'], icon: 'cloud' };
  if (id.startsWith('sol') || id === 'sommer') return { colors: [colors.gold, '#B3471F'], icon: 'sun' };
  if (id === 'gyllenkveld') return { colors: ['#D9822B', '#4A1F3D'], icon: 'sun' };
  if (id === 'fredagskveld') return { colors: [colors.pink, colors.violet], icon: 'sparkle' };
  if (id === 'helgemorgen' || id === 'roligmorgen') return { colors: ['#C9794F', '#3B2340'], icon: 'sun' };
  if (id === 'fokus' || id === 'ettermiddag') return { colors: [colors.teal, '#1F3B57'], icon: 'headphones' };
  return { colors: ['#3B3290', '#120E1D'], icon: 'moon' };
}

export function NowShelf({ data, wide, width, loading }: {
  data?: NowResponse | null; wide: boolean; width: number; loading: boolean;
}) {
  const [valgt, velg] = useState('');
  const c = useFarger();
  const aktiv = useCurrentId();
  const lister = data?.lister.filter(l => l.tracks.length) ?? [];
  const liste = lister.find(l => l.id === valgt) ?? lister[0];
  if (!liste && !loading) return null;
  const { stablet, kort, kolonner, rader, høyde } = naaLayout(width, liste?.tracks.length ?? 18);
  const kicker = data?.vaer ? `${data.vaer.tekst}${data.sted ? ' i ' + data.sted : ''}` : 'Etter tiden på døgnet';
  const åpne = () => go('/naa/' + encodeURIComponent(liste.id));
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: wide ? 26 : 24, gap: 14 }}>
      <View style={s.rad}>
        <View style={{ flex: 1 }}>
          <T numberOfLines={1} size={wide ? 13 : 12} weight="semibold" color={c.textDim}>{wide ? kicker.toUpperCase() : kicker}</T>
          <T size={wide ? 34 : 20} weight="extrabold" style={{ letterSpacing: wide ? -1 : -0.4 }}>Akkurat nå</T>
        </View>
        {liste ? <Pressable accessibilityRole="button" accessibilityLabel={'Vis hele miksen ' + liste.tittel} onPress={åpne} style={[s.rad, { gap: 5, minHeight: 44 }]}>
          <T size={14} weight="semibold">Vis alle</T><Icon name="chevronRight" size={16} />
        </Pressable> : null}
      </View>
      {lister.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {lister.map(l => <Chip key={l.id} active={l === liste} label={l.tittel} onPress={() => velg(l.id)} />)}
        </ScrollView>
      ) : null}
      <View style={{ flexDirection: stablet ? 'column' : 'row', gap: stablet ? 6 : 24 }}>
        {liste ? <Miks list={liste} height={høyde} width={kort} open={åpne} /> :
          <View style={{ width: kort, height: høyde, borderRadius: 16, backgroundColor: c.surface2 }} />}
        {Array.from({length:kolonner}, (_, k) => (
          <View key={k} style={{ flex: stablet ? undefined : 1, minWidth: 0, justifyContent: 'center' }}>
            {Array.from({length:rader}, (_, r) => {
              const i = k * rader + r;
              const t = liste?.tracks[i];
              if (!t) return <View key={i} style={[s.rad, {height:64}]}>
                {loading ? <><View style={{width:48,height:48,borderRadius:7,backgroundColor:c.surface2}}/><View style={{width:'48%',height:12,borderRadius:6,backgroundColor:c.surface2}}/></> : null}
              </View>;
              return <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Spill ${t.title} av ${t.artist}`}
                {...menuProps(t)} onPress={() => spillFraHjem(liste.tracks, i)}
                style={(state) => [s.rad, s.spor, (state.pressed || ('hovered' in state && state.hovered === true)) && {backgroundColor:c.surface2}]}>
                <Cover coverId={t.coverId} seed={t.albumId ?? t.id} size={48} rounded={7} />
                <View style={{flex:1, minWidth:0, gap:2}}>
                  <T numberOfLines={1} weight="bold" size={15} color={aktiv === t.id ? c.accent : c.text}>{t.title}</T>
                  <T numberOfLines={1} size={13} color={c.textDim}>{t.artist}</T>
                </View>
                <T size={13} color={c.textDim}>{formatDuration(t.durationMs)}</T>
              </Pressable>;
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

function Miks({ list, width, height, open }: { list: NowList; width: number; height: number; open: () => void }) {
  const look = nowLook(list.id);
  const covers = [...new Set(list.tracks.map(t => t.coverId).filter(Boolean))].slice(0,3);
  const size = Math.max(0, Math.min(height - 48, Math.round(width * 0.28), Math.floor((width - 202) / 1.5)));
  return (
    <LinearGradient colors={[look.colors[1], look.colors[0]]} start={{x:0,y:1}} end={{x:1,y:0}}
      style={{width, minHeight:height, borderRadius:16, overflow:'hidden'}}>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={list.tittel + '. ' + list.forklaring}
        style={{flexGrow:1, justifyContent:'center', padding:16, paddingBottom:68}}>
        <View style={{position:'absolute',right:16,top:0,bottom:0,justifyContent:'center'}} pointerEvents="none">
          {covers.map((id,i) => <View key={id} style={[s.omslag,{right:i*size*0.15,zIndex:3-i,transform:[{rotate:`${7-i*9}deg`}]}]}>
            <Cover coverId={id} size={size} rounded={9} />
          </View>)}
        </View>
        <View style={{paddingRight:covers.length ? size*1.5 : 0,gap:4}}>
          <T weight="extrabold" size={width < 400 ? 18 : 21} color="#fff" style={{letterSpacing:-0.5}}>{list.tittel}</T>
          <T size={13} color="#fff">{list.forklaring}</T>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={'Spill ' + list.tittel}
        onPress={() => player.playList(list.tracks,0,{context:'naa:'+list.id})} style={[s.rad,s.play]}>
        <Icon name="play" size={15} color="#121212"/><T size={14} weight="bold" color="#121212">Spill miks</T>
      </Pressable>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  rad:{flexDirection:'row',alignItems:'center',gap:12},
  spor:{minHeight:64,borderRadius:10,paddingHorizontal:6,marginHorizontal:-6},
  play:{position:'absolute',bottom:14,left:16,borderRadius:22,backgroundColor:'#fff',paddingHorizontal:15,height:40,gap:7},
  omslag:{position:'absolute',borderRadius:9,shadowColor:'#000',shadowOpacity:0.32,shadowRadius:8,shadowOffset:{width:0,height:4},elevation:3},
});
