import { lagStil } from '../tema';
import { StyleSheet } from 'react-native';

// Felles utforming for «Spill sammen» og «Ta over musikken».
export const useRomarkStil = lagStil(colors => StyleSheet.create({
  skille: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.text + '38', paddingTop: 10, marginTop: 8 },
  bakgrunn: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: colors.bgDeep + '99' },
  ark: { backgroundColor: colors.surface, borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 20, paddingBottom: 40, gap: 12, width: '100%', maxWidth: 600, height: '88%', paddingTop: 9 },
  bruk: { backgroundColor: colors.text, borderRadius: 28, padding: 16, alignItems: 'center' },
  grep: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', backgroundColor: colors.textFaint },
  alle: { backgroundColor: colors.surface3, borderRadius: 22, paddingHorizontal: 15, minHeight: 44, justifyContent: 'center' },
  cover: { width: 46, height: 46, borderRadius: 11, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
  mini: { width: 68, height: 68, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  valg: { paddingVertical: 10, gap: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  ring: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.textFaint },
}));
