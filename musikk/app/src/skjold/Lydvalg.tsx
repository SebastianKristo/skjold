import { lagStil, useFarger } from '../tema';
import { DraArk } from './DraArk';
import { useState, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../components/Icon';
import { IconButton, T } from '../components/ui';
import { Pressable } from '../components/Trykk';

const ikoner: Record<string, IconName> = {
  radio: 'radio', airplay: 'airplay', air: 'airplay', bt: 'bluetooth', aux: 'jack', aux2: 'jack',
  hp: 'headphones', usb: 'usb', spotify: 'waves', plex: 'play',
};
export const kildeIkon = (id: string) => ikoner[id] ?? 'devices';

type Valg = { id: string; navn: string; ikon?: IconName; velg: () => void };
export function Lydvalg({ tittel, aktiv, valg, children, info, kompakt }: {
  tittel: string; aktiv: string; valg: Valg[]; children?: ReactNode; info?: string; kompakt?: boolean;
}) {
  const s = useStil();
  const colors = useFarger();
  const [apen, vis] = useState(false);
  const { top, bottom } = useSafeAreaInsets();
  const navn = valg.find(v => v.id === aktiv)?.navn ?? 'Egendefinert';
  const lukk = () => vis(false);
  return <>
    <Pressable style={children ? s.flis : kompakt ? s.kompakt : s.valg} disabled={!valg.length} accessibilityRole="button"
      accessibilityLabel={tittel + ', ' + navn} accessibilityState={{ expanded: apen }} onPress={() => vis(true)}>
      {kompakt ? <>
        <T size={13} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{navn}</T>
        <Icon name="chevronDown" size={14} color={colors.gold} />
      </> : children ?? <>
        <View style={s.rad}>
          <T size={11} weight="medium" color={colors.textDim} style={{ flex: 1 }}>{tittel}</T>
          <Icon name="chevronDown" size={15} color={colors.gold} />
        </View>
        <View style={s.rad}>
          <T size={14} weight="semibold" style={{ flex: 1 }}>{navn}</T>
        </View>
      </>}
    </Pressable>
    {apen && <Modal transparent animationType="fade" onRequestClose={lukk}>
      <View style={[s.bak, { paddingTop: top + 16 }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={lukk} accessible={false} />
        <DraArk lukk={lukk} style={[s.ark, { paddingBottom: Math.max(20, bottom) }]}>
          <View style={[s.rad, { marginBottom: 2 }]}>
            <View style={{ flex: 1, gap: 4 }}>
              <T accessibilityRole="header" weight="bold" size={22}>{tittel}</T>
              {info && <T size={13} color={colors.textDim}>{info}</T>}
            </View>
            <IconButton icon="close" label="Lukk" onPress={lukk} style={{ borderRadius: 22, backgroundColor: colors.surface3 }} />
          </View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
            {valg.map(v => {
              const valgt = v.id === aktiv;
              return <Pressable key={v.id} accessibilityRole="button" accessibilityState={{ selected: valgt }}
                style={[s.rad, s.linje, valgt && s.valgt]} onPress={() => { lukk(); v.velg(); }}>
                {v.ikon && <View style={[s.ikon, valgt && { backgroundColor: colors.gold }]}>
                  <Icon name={v.ikon} size={19} color={valgt ? colors.bgDeep : colors.text} />
                </View>}
                <T weight="semibold" size={15} style={{ flex: 1 }} color={valgt ? colors.gold : colors.text}>{v.navn}</T>
                {valgt && <Icon name="check" size={20} color={colors.gold} />}
              </Pressable>;
            })}
          </ScrollView>
        </DraArk>
      </View>
    </Modal>}
  </>;
}

const useStil = lagStil(colors => StyleSheet.create({
  kompakt: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 40, paddingHorizontal: 12, backgroundColor: colors.surface2, borderRadius: 20, maxWidth: '44%' },
  flis: { flex: 1, padding: 14, gap: 12, borderRadius: 20, backgroundColor: colors.surface3 },
  valg: { flex: 1, minWidth: 112, padding: 12, gap: 6, backgroundColor: colors.surface2, borderRadius: 16 },
  bak: { flex: 1, backgroundColor: '#0009', justifyContent: 'flex-end', alignItems: 'center' },
  ark: { backgroundColor: colors.surface, borderTopLeftRadius: 30, borderTopRightRadius: 30, width: '100%', maxWidth: 600, maxHeight: '95%', padding: 20, paddingTop: 9, gap: 12 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  linje: { minHeight: 52, borderRadius: 18, backgroundColor: colors.surface2, paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1, borderColor: 'transparent' },
  valgt: { backgroundColor: colors.gold + '14', borderColor: colors.gold + '66' },
  ikon: { flexShrink: 0, backgroundColor: colors.surface3, width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
}));
