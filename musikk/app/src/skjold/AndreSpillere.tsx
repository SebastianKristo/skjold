import { useFocusEffect } from 'expo-router';
import { useState, useCallback } from 'react';
import { View } from 'react-native';
import { api } from '../api';
import { finnPaNettet, LAN_SOK } from '../cast/lan';
import { delOpp } from '../cast/lanLogikk';
import { Icon } from '../components/Icon';
import { Pressable } from '../components/Trykk';
import { T } from '../components/ui';
import { useQuery } from '../hooks';
import { player, usePlayerValue } from '../player';
import { colors } from '../theme';

export function AndreSpillere({ oppdatert }: { oppdatert?: unknown }) {
  const [synlig, settSynlig] = useState(false);
  useFocusEffect(useCallback(() => {
    settSynlig(true);
    return () => settSynlig(false);
  }, []));
  const server = useQuery(() => api.outputs(), [oppdatert], synlig && api.loggedIn);
  const lokal = useQuery(finnPaNettet, [oppdatert], synlig && LAN_SOK);
  const valgt = usePlayerValue(s => s.output?.id);
  const kobler = usePlayerValue(s => s.connecting);
  const feil = usePlayerValue(s => s.connectError);
  const delt = delOpp(api.loggedIn ? server.data?.outputs ?? [] : [], lokal.data ?? []);
  const andre = [...delt.lokale, ...delt.hjemme].filter(o => o.kind === 'squeezebox' || o.kind === 'dlna');
  if (!andre.length && !api.loggedIn) return null;
  return <View style={{ margin: 16, gap: 10 }}>
    <T weight="bold" size={20}>Andre høyttalere</T>
    {!andre.length && <T color={colors.textDim} size={14}>{server.loading || lokal.loading ? 'Ser etter Lyrion og UPnP/DLNA …' :
      server.error ? 'Kunne ikke hente høyttalere fra serveren.' : 'Fant ingen Lyrion- eller UPnP/DLNA-spillere.'}</T>}
    {andre.map(o => {
      const aktiv = valgt === o.id;
      const av = !aktiv && (!o.connected || o.tilgjengelig === false || !api.loggedIn);
      const status = aktiv ? kobler ? 'Kobler til …' : 'Valgt' : !api.loggedIn ? 'Logg inn for å spille' : av ? 'Frakoblet' : o.playing ? 'Spiller' : 'Velg';
      return <Pressable key={o.id} accessibilityRole="button" disabled={av || !!kobler}
        accessibilityState={{ selected: aktiv, disabled: av || !!kobler }}
        accessibilityLabel={(aktiv ? 'Koble fra ' : 'Spill på ') + o.name + ', ' + status}
        onPress={() => aktiv ? void player.cancelOutput() : void player.setOutput(o)}
        style={{ flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12, borderRadius: 22, backgroundColor: colors.surface2 }}>
        <Icon name={aktiv ? 'waves' : 'speaker'} size={23} color={aktiv ? colors.gold : colors.textDim} />
        <View style={{ flex: 1, gap: 4 }}>
          <T weight="semibold">{o.name}</T>
          <T size={12} color={colors.textDim}>{o.kind === 'dlna' ? 'UPnP / DLNA' : 'Lyrion'} · {o.lan ? 'Dette nettet' : o.server?.navn || 'Server'}</T>
        </View>
        <T size={13} color={av ? colors.textDim : colors.gold} style={{ maxWidth: '36%' }}>{status}</T>
      </Pressable>;
    })}
    {feil && <T size={13}>{feil}</T>}
  </View>;
}
