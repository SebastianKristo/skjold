import { Platform, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { usePalett } from '../Palett';
import { Pressable } from './Trykk';
import { Icon } from './Icon';
import { Row as StandardRow, Toggle as StandardToggle, T } from './ui';

export const android = Platform.OS === 'android';
export const gruppe = { gap: 3, overflow: 'hidden', borderRadius: 24, backgroundColor: 'transparent', borderWidth: 0 } as const;
export const flate = { borderRadius: 5, backgroundColor: '#2a282b' } as const;

export function Toggle(props: Parameters<typeof StandardToggle>[0]) {
  const { aktiv, farger } = usePalett();
  if (!android) return <StandardToggle {...props} />;
  const { value, label, onChange } = props;
  const farge = aktiv ? farger.accentLight : '#ffb4a3';
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label}
      onPress={() => onChange(!value)} hitSlop={8}
      style={{ width: 48, height: 30, borderRadius: 16, paddingHorizontal: 4, justifyContent: 'center',
        alignItems: value ? 'flex-end' : 'flex-start', borderWidth: value ? 0 : 2,
        borderColor: '#aaa1a4', backgroundColor: value ? farge : '#383639' }}>
      <View style={{ width: value ? 22 : 16, height: value ? 22 : 16, borderRadius: 12,
        backgroundColor: value ? '#321d19' : '#c5bbbd', alignItems: 'center', justifyContent: 'center' }}>
        {value && <SymbolView name={{ android: 'check' }} tintColor={farge} size={16} />}
      </View>
    </Pressable>
  );
}

export function Row(props: Parameters<typeof StandardRow>[0]) {
  const { farger } = usePalett();
  if (!android) return <StandardRow {...props} />;
  const { icon, left, onPress, right, title, subtitle, danger } = props;
  const rad = <>
    {icon ? <Icon name={icon} size={21} color={danger ? '#ffb4ad' : farger.accentLight} /> : left}
    <View style={{ flex: 1, gap: 3 }}>
      <T size={13.5} weight="semibold" color={danger ? '#ffb4ad' : farger.text}>{title}</T>
      {subtitle ? <T size={12} color="#cdc5c4">{subtitle}</T> : null}
    </View>
    {right ?? (onPress ? <Icon name="chevronRight" size={18} color="#cdc5c4" /> : null)}
  </>;
  const style = [flate, { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 56, paddingHorizontal: 14, paddingVertical: 12 } as const];
  return onPress ? <Pressable onPress={onPress} accessibilityRole="button" style={style}>{rad}</Pressable> : <View style={style}>{rad}</View>;
}
