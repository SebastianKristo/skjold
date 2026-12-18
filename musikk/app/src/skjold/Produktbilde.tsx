import { Image, type ImageSourcePropType } from 'react-native';
import { Icon } from '../components/Icon';
import { colors } from '../theme';
import { skjoldModell, spillerModell } from './modell';

const bilder = {
  s1: require('../../assets/spillere/s1.png'),
  touch: require('../../assets/spillere/touch.png'),
  rost: require('../../assets/spillere/rost.png'),
  node: require('../../assets/spillere/node.png'),
  generisk: require('../../assets/spillere/generisk.png'),
  sbTouch: require('../../assets/spillere/sb-touch.png'),
  sbRadio: require('../../assets/spillere/sb-radio.png'),
  sbBoom: require('../../assets/spillere/sb-boom.png'),
  receiver: require('../../assets/spillere/receiver.png'),
  hoyttaler: require('../../assets/spillere/hoyttaler.png'),
} satisfies Record<string, ImageSourcePropType>;

export function Produktbilde({ produkt, type, bredde, hoyde }: {
  produkt?: string; type?: string; bredde: number; hoyde: number;
}) {
  const modell = type ? spillerModell(type, produkt) : skjoldModell(produkt);
  if (!modell && /^(?:skjold )?(core|hub)$/i.test(produkt ?? '')) {
    return <Icon name="server" color={colors.gold} size={Math.min(72, hoyde)} />;
  }
  return <Image accessible={false} resizeMode="contain" source={bilder[modell ?? 'hoyttaler']}
    style={{ width: bredde, height: hoyde, maxWidth: '100%', flexShrink: 1, alignSelf: 'center' }} />;
}
