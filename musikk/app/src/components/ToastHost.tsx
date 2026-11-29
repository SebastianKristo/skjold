import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToast } from '../toast';
import { colors } from '../theme';
import { T } from './ui';

export function ToastHost() {
  const t = useToast();
  const insets = useSafeAreaInsets();
  if (!t) return null;
  return (
    <View pointerEvents="none" style={[s.wrap, { bottom: insets.bottom + 110 }]}>
      <View style={s.toast}><T size={14} weight="semibold" color={colors.bgDeep} numberOfLines={2}>{t.text}</T></View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1000 },
  toast: { maxWidth: 420, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 10, backgroundColor: '#F2F0F5', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
});
