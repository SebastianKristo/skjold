import { lagStil, useFarger } from '../tema';
import { StyleSheet, View } from 'react-native';
import { Produktbilde } from './Produktbilde';
import { T } from '../components/ui';
import { fonts } from '../theme';

export function Versjonskort({ versjon, modell, status }: { versjon: string; modell: string; status: string }) {
  const s = useStil();
  const colors = useFarger();
  return <View style={s.kort}>
    <Produktbilde produkt={modell} bredde={256} hoyde={150} />
    <T weight="bold" size={32} adjustsFontSizeToFit numberOfLines={1} style={s.tall}>{versjon.replace(/^(skjold-)?v(?=\d)/i, '')}</T>
    <T size={16} weight="semibold" style={{ textAlign: 'center' }}>{modell}</T>
    <View style={s.status}>
      <T size={13} weight="semibold" color={colors.text} style={{ textAlign: 'center' }}>{status}</T>
    </View>
  </View>;
}

const useStil = lagStil(colors => StyleSheet.create({
  kort: { borderRadius: 28, padding: 22, minHeight: 240, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.surface2 },
  tall: { fontFamily: fonts.bold, letterSpacing: -2, marginTop: 16, textAlign: 'center', width: '100%' },
  status: { marginTop: 12, paddingHorizontal: 15, paddingVertical: 9, borderRadius: 22, backgroundColor: colors.bgDeep + 'BA' },
}));
