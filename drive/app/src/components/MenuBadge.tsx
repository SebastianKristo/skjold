import { View } from 'react-native';
import { colors, currentScheme, material, tint } from '../theme';
import { Icon, type IconName } from './Icon';

/** Samme farge for en handling i konto, hurtigmeny og dialog. */
export function menuColor(icon: IconName) {
  const light = currentScheme() === 'light';
  if (['folder','folderPlus','project','star','starFilled','tag'].includes(icon)) return colors.goldDeep;
  if (['camera','share','offline','offlineOn','lock','check','download'].includes(icon)) return light ? '#217967' : '#68c4ae';
  if (['image','users','person'].includes(icon)) return light ? '#9b437e' : '#e58fc3';
  if (['link','laptop','settings','doc','scan','globe'].includes(icon)) return light ? '#465bc0' : '#99aaff';
  return colors.accentText;
}

export function MenuBadge({ icon, danger, color, size = 36 }: { icon: IconName; danger?: boolean; color?: string; size?: number }) {
  const tone = danger ? colors.danger : color ?? menuColor(icon);
  return <View style={{ width: size, height: size, backgroundColor: tint(tone, 0.13),
    borderRadius: material ? size / 2 : size * 0.32, alignItems: 'center', justifyContent: 'center' }}>
    <Icon name={icon} size={size * 0.54} color={tone} />
  </View>;
}
