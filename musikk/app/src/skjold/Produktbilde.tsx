import { useFarger } from '../tema';
import { useId } from 'react';
import Svg, { ClipPath, Defs, Image as SvgImage, Path } from 'react-native-svg';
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
  nestHub: require('../../assets/spillere/nest-hub.jpg'),
  airport: require('../../assets/spillere/airport-express.png'),
  castTV: require('../../assets/spillere/chromecast.jpg'),
  cast: require('../../assets/spillere/chromecast.jpg'),
  castAudio: require('../../assets/spillere/chromecast.jpg'),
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

// Utsnitt i originalbildenes koordinater. Behold hvite detaljer på selve enheten.
const utsnitt = {
  airport: { w: 500, h: 500, ramme: '0 133 500 222', kant: 'M0 0H500V500H0Z' },
  nestHub: { w: 480, h: 384, ramme: '164 115 262 184',
    kant: 'M183 116H406Q423 116 423 135L425 264Q425 279 407 279H393Q393 297 373 297H216Q196 297 196 279H179Q165 279 165 263L167 133Q167 116 183 116Z' },
  castTV: { w: 960, h: 839, ramme: '220 295 355 277',
    kant: 'M224 322L243 298L260 310L265 307L306 337L302 344L408 419C438 390 481 392 514 416L544 440C630 511 511 615 442 549L417 530Q373 496 394 440L284 365L280 370L239 341L242 335Z' },
  cast: { w: 960, h: 839, ramme: '598 389 280 359',
    kant: 'M708 607L805 465L799 459L822 423L829 427L850 391L875 408L853 442L861 448L836 485L829 481L723 619A73 73 0 1 1 708 607Z' },
  castAudio: { w: 960, h: 839, ramme: '181 445 133 133',
    kant: 'M183 511a64 64 0 1 0 128 0a64 64 0 1 0 -128 0' },
  rn602: {
    w: 640, h: 238, ramme: '0 0 640 238',
    kant: 'M2 57 L187 5 192 2 634 50 635 198 581 201 581 219 516 218 515 201 402 204 401 212 354 214 347 206 255 208 254 232 222 236 171 234 169 209 108 205 106 219 81 224 40 220 39 202 3 199 Z',
  },
  symfoniskLampe: {
    w: 2000, h: 2000, ramme: '280 0 1050 2000',
    kant: 'M572 108 L572 74 C572 33 986 33 989 74 L989 111 Q1147 125 1160 157 C1302 211 1280 324 1293 815 Q1312 1037 1109 1109 Q1175 1192 1175 1270 L1173 1730 Q1176 1940 819 1940 Q465 1935 468 1723 L458 1270 Q460 1180 520 1109 Q317 1041 317 862 C309 670 320 367 341 289 Q354 201 445 158 Q450 127 572 108 Z',
  },
  argon: {
    w: 1080, h: 1080, ramme: '130 252 810 585',
    kant: 'M146 398 Q149 350 193 332 L298 275 Q311 267 330 268 L861 327 Q919 333 923 394 L928 717 Q928 775 872 783 L335 823 Q304 825 277 815 L184 779 Q148 765 146 722 Z',
  },
};

function erUtsnitt(modell: string): modell is keyof typeof utsnitt { return Object.hasOwn(utsnitt, modell); }

function Spillerikon({ modell, bredde, hoyde }: {
  modell: keyof typeof utsnitt; bredde: number; hoyde: number;
}) {
  const id = 'spiller' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const { w, h, ramme, kant } = utsnitt[modell];
  const maks = bredde;
  return <View accessible={false} style={{ width: maks, maxWidth: '100%', flexShrink: 1,
    height: hoyde, alignSelf: 'center' }}>
    <Svg width="100%" height="100%" viewBox={ramme}>
      <Defs><ClipPath id={id}><Path d={kant} /></ClipPath></Defs>
      <SvgImage href={bilder[modell]} width={w} height={h} clipPath={'url(#' + id + ')'} />
    </Svg>
  </View>;
}

export function Produktbilde({ produkt, type, navn, bredde, hoyde }: {
  produkt?: string; type?: string; navn?: string; bredde: number; hoyde: number;
}) {
  const colors = useFarger();
  const modell = type ? spillerModell(type, produkt, navn) : skjoldModell(produkt);
  if (modell && erUtsnitt(modell)) {
    return <Spillerikon modell={modell} bredde={bredde} hoyde={hoyde} />;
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
