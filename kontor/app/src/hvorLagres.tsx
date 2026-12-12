import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Pressable } from './components/Trykk';
import { getJson, setJson } from './storage';
import { colors } from './theme';
import { T } from './ui';
import { Glass } from './redigering/glass';

// Hvor en ny fil (eller en fil fra enheten) skal lagres: i Skjold Drive, eller bare på denne enheten. «Bare på denne
// enheten» betyr en midlertidig fil på serveren mens du redigerer (motoren trenger serveren), som slettes når du har
// lagret den på enheten. Valget huskes.

export type HvorLagres = 'drive' | 'enhet';
const NØKKEL = 'kontor.hvorLagres';

export function useHvorLagres(): [HvorLagres, (v: HvorLagres) => void] {
  const [v, setV] = useState<HvorLagres>('drive');
  useEffect(() => { void getJson<HvorLagres>(NØKKEL, 'drive').then((x) => setV(x === 'enhet' ? 'enhet' : 'drive')); }, []);
  return [v, (x) => { setV(x); void setJson(NØKKEL, x); }];
}

export const HVOR_TEKST: Record<HvorLagres, string> = {
  drive: 'Lagres i Skjold Drive, og hver lagring blir en versjon.',
  enhet: 'Lagres på enheten når du lukker. Mens du redigerer, ligger filen midlertidig på serveren, og så slettes den der.',
};

/** To små valg i én kapsel: «Skjold Drive» og «Bare på denne enheten», med en kort forklaring under. */
export function HvorLagresValg({ verdi, onEndre, forklaring = true }: { verdi: HvorLagres; onEndre: (v: HvorLagres) => void; forklaring?: boolean }) {
  const valg: { id: HvorLagres; tittel: string }[] = [{ id: 'drive', tittel: 'Skjold Drive' }, { id: 'enhet', tittel: 'Bare på denne enheten' }];
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <T size={13} weight="semibold" color={colors.dim}>Lagres i</T>
        <Glass interaktiv rund={19} style={{ flexDirection: 'row', padding: 3, flexShrink: 1 }}>
          {valg.map((x) => {
            const på = x.id === verdi;
            return (
              <Pressable key={x.id} onPress={() => onEndre(x.id)} accessibilityRole="radio" accessibilityState={{ checked: på }} accessibilityLabel={`Lagres i ${x.tittel}`}
                style={(s) => [{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center' }, på && { backgroundColor: colors.accentSoft }, s.pressed && { opacity: 0.7 }]}>
                <T size={13} weight={på ? 'semibold' : 'medium'} color={på ? colors.accent : colors.dim} numberOfLines={1}>{x.tittel}</T>
              </Pressable>
            );
          })}
        </Glass>
      </View>
      {forklaring ? <T size={12.5} color={colors.dim} style={{ lineHeight: 18 }}>{HVOR_TEKST[verdi]}</T> : null}
    </View>
  );
}
