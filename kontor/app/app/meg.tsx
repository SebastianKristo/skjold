import { innlogging } from '../src/innlogging/lag';
import { oppdateringsside } from '../../../drive/app/src/core/oppdatering';
import { Alert } from 'react-native';
import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { visAlleNyheter } from '../src/components/NyheterArk';
import { api } from '../src/api';
import { FilRad, Kort, Seksjon, Side } from '../src/komponenter';
import { velgFraTelefonen } from '../src/velg';
import { Initialer, Knapp, Ikon, T } from '../src/ui';
import { colors } from '../src/theme';
import { VARIANT } from '../src/variant';

/** Kontoen (bak profilbildet på Hjem, Ny og Søk): serveren, «Åpne fil fra telefonen» og logg ut. */
export default function Meg() {
  const u = api.user;
  return (
    <Side ark tittel={<T size={24} weight="bold" style={{ letterSpacing: -0.6 }}>Meg</T>}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 18 }}>
        <Initialer navn={u?.name || u?.username || '?'} size={56} />
        <View style={{ flex: 1 }}>
          <T size={18} weight="semibold">{u?.name || u?.username}</T>
          <T size={12.5} mono color={colors.dim} numberOfLines={1}>{api.serverUrl.replace(/^https?:\/\//, '')}</T>
        </View>
      </View>
      <Kort>
        <FilRad navn="Oppdater Kontor-serveren" under="Bekreft i Skjoldlab" onPress={() => {
          void oppdateringsside(api.client, 'kontor').then(url => Linking.openURL(url)).catch(() => Alert.alert('Kunne ikke åpne Skjoldlab', 'Sjekk tilkoblingen i Skjold Cloud.'));
        }} sist />
      </Kort>
      <Seksjon tittel="Filer">
        <Kort>
          <FilRad navn="Åpne en fil fra telefonen" under="Legg den i Drive, eller rediger og lagre den tilbake på telefonen" onPress={() => void velgFraTelefonen()} sist />
        </Kort>
        <T size={12.5} color={colors.dim} style={{ marginTop: 10, lineHeight: 18 }}>
          Du kan også trykke «Åpne i {VARIANT.navn}» (eller dele til appen) fra Filer, e-post og andre apper.
        </T>
      </Seksjon>
      <Seksjon tittel={`Om ${VARIANT.navn}`}>
        <T size={13.5} color={colors.dim} style={{ lineHeight: 20 }}>
          Redigeringen skjer i Skjold Kontor på serveren, så appen trenger nett. Uten nett kan du ikke redigere. Det du lagrer i
          Skjold Drive, blir en versjon for hver lagring. «Lagre i Skjold Drive» i «…» slår den fortløpende lagringen av og på
          for hver fil, og «Lagre en kopi på enheten» legger filen der du vil på enheten. {VARIANT.navn} bygger på Skjold Kontor, som bygger på Collabora Online og LibreOffice (MPL-2.0).
        </T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <T size={13.5} weight="semibold" color={colors.accent} onPress={() => void Linking.openURL(api.serverUrl)}>Åpne Drive i nettleseren</T>
          <Ikon navn="pil" size={16} color={colors.accent} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          {/* Arket legger seg over appen, så Meg-arket lukkes først. */}
          <T size={13.5} weight="semibold" color={colors.accent} accessibilityRole="button" onPress={() => { router.back(); setTimeout(visAlleNyheter, 450); }}>Hva er nytt</T>
          <Ikon navn="pil" size={16} color={colors.accent} />
        </View>
      </Seksjon>
      <View style={{ marginTop: 32 }}>
        <Knapp variant="flate" tittel="Logg ut" ikon={<Ikon navn="ut" size={18} color={colors.danger} />} onPress={() => void innlogging.loggUt()} />
      </View>
    </Side>
  );
}
