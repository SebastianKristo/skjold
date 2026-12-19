import { Image, View, type ImageSourcePropType } from 'react-native';
import { Icon } from '../components/Icon';
import { colors } from '../theme';
import { skjoldModell, spillerModell } from './modell';

const romfarger = { s1: '#303033', touch: '#25333E', rost: '#35302A', node: '#303230', generisk: '#2A2A30' };
export const romfarge = (produkt?: string) => {
  const modell = skjoldModell(produkt);
  return modell ? romfarger[modell] : colors.surface;
};

const bilder = {
  argon: require('../../assets/spillere/argon.png'),
  symfoniskLampe: require('../../assets/spillere/symfonisk-lampe.png'),
  rn602: require('../../assets/spillere/yamaha-rn602.png'),
  s1: require('../../assets/spillere/s1.png'),
  touch: require('../../assets/spillere/touch.png'),
  rost: require('../../assets/spillere/rost.png'),
  node: require('../../assets/spillere/node.png'),
  sbTouch: require('../../assets/spillere/sb-touch.png'),
  sbRadio: require('../../assets/spillere/sb-radio.png'),
  sbBoom: require('../../assets/spillere/sb-boom.png'),
  receiver: require('../../assets/spillere/receiver.png'),
  hoyttaler: require('../../assets/spillere/hoyttaler.png'),
} satisfies Record<string, ImageSourcePropType>;

export function Produktbilde({ produkt, type, navn, bredde, hoyde }: {
  produkt?: string; type?: string; navn?: string; bredde: number; hoyde: number;
}) {
  const modell = type ? spillerModell(type, produkt, navn) : skjoldModell(produkt);
  if (modell === 'argon' || modell === 'symfoniskLampe' || modell === 'rn602') {
    const forhold = modell === 'rn602' ? 640 / 238 : 1;
    return <Image accessible={false} resizeMode="contain" source={bilder[modell]}
      style={{ width: Math.min(bredde, hoyde * forhold), aspectRatio: forhold, maxWidth: '100%',
        borderRadius: 10, alignSelf: 'center', flexShrink: 1 }} />;
  }
  if (modell === 'generisk') {
    const side = Math.min(bredde, hoyde * 0.88);
    return <View style={{ height: hoyde, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: side, height: side, borderRadius: side * 0.27, borderWidth: 1, borderColor: colors.line,
        backgroundColor: colors.bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: side * 0.065 }}>
        {[0.2, 0.41, 0.65, 0.48, 0.23].map((andel, i) => <View key={i} style={{
          height: side * andel, width: side * 0.075, borderRadius: side * 0.04, backgroundColor: i === 2 ? colors.gold : colors.text,
        }} />)}
      </View>
    </View>;
  }
  if (!modell && /^(?:skjold )?hub$/i.test(produkt ?? '')) {
    return <Icon name="server" color={colors.gold} size={Math.min(72, hoyde)} />;
  }
  return <Image accessible={false} resizeMode="contain" source={bilder[modell ?? 'hoyttaler']}
    style={{ width: bredde, height: hoyde, maxWidth: '100%', flexShrink: 1, alignSelf: 'center' }} />;
}
