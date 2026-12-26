import { innlogging } from '../src/innlogging/lag';
import { oppdateringsside } from '../../../drive/app/src/core/oppdatering';
import { Alert, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { visAlleNyheter } from '../src/components/NyheterArk';
import { api } from '../src/api';
import { Kort, Seksjon, Side } from '../src/komponenter';
import { velgFraTelefonen } from '../src/velg';
import { RundGlass } from '../src/redigering/glass';
import { Initialer, Ikon, T, type Ikonnavn } from '../src/ui';
import { colors } from '../src/theme';
import { VARIANT } from '../src/variant';

const enhet = Platform.OS === 'ios' && Platform.isPad ? 'iPad-en' : Platform.OS === 'web' ? 'enheten' : 'telefonen';

/** Én rad med ikon, som i innstillingene på iPhone. `ut`: åpnes i nettleseren. */
function Rad({ ikon, tittel, under, onPress, sist, farge, ut }: { ikon: Ikonnavn; tittel: string; under?: string; onPress: () => void; sist?: boolean; farge?: string; ut?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole={ut ? 'link' : 'button'} accessibilityLabel={tittel} accessibilityHint={under}
      style={(p) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, minHeight: 56 },
        !sist && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }, p.pressed && { backgroundColor: colors.card3 }]}>
      <Ikon navn={ikon} size={22} color={farge ?? colors.accent} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={15.5} weight="medium" color={farge ?? colors.text}>{tittel}</T>
        {under ? <T size={13} color={colors.dim} style={{ marginTop: 2, lineHeight: 18 }}>{under}</T> : null}
      </View>
      {farge ? null : <Ikon navn="pil" size={18} color={colors.faint} />}
    </Pressable>
  );
}

/** Kontoen (bak profilbildet på Hjem, Ny og Søk): serveren, filer fra enheten, hjelp og logg ut. */
export default function Meg() {
  const u = api.user;
  const navn = u?.name || u?.username || '';
  const versjon = Constants.expoConfig?.version;
  return (
    <Side ark tittel={<T size={28} weight="bold" accessibilityRole="header" style={{ letterSpacing: -0.8 }}>Meg</T>}
      høyre={<RundGlass ikon="lukk" etikett="Lukk" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}>
      <View style={{ width: '100%', maxWidth: 680, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 20 }}>
          <Initialer navn={navn || '?'} size={64} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={20} weight="semibold" numberOfLines={1}>{navn || 'Konto'}</T>
            {u?.email ? <T size={14} color={colors.dim} numberOfLines={1} style={{ marginTop: 2 }}>{u.email}</T> : null}
            <T size={12.5} mono color={colors.dim} numberOfLines={1} style={{ marginTop: 2 }}>{api.demo ? 'Demo uten server' : api.serverUrl.replace(/^https?:\/\//, '')}</T>
          </View>
        </View>
        <Seksjon tittel="Filer">
          <Kort>
            <Rad ikon="mappe" tittel={`Åpne en fil fra ${enhet}`} under={`Legg den i Drive, eller rediger og lagre den tilbake på ${enhet}`} onPress={() => void velgFraTelefonen()} sist={!!api.demo} />
            {api.demo ? null : <Rad ut ikon="delt" tittel="Åpne Drive i nettleseren" onPress={() => void Linking.openURL(api.serverUrl)} sist />}
          </Kort>
          <T size={13} color={colors.dim} style={{ marginTop: 10, marginHorizontal: 4, lineHeight: 19 }}>
            Du kan også trykke «Åpne i {VARIANT.navn}» (eller dele til appen) fra Filer, e-post og andre apper.
          </T>
        </Seksjon>
        <Seksjon tittel={VARIANT.navn}>
          <Kort>
            {/* Arket legger seg over appen, så Meg-arket lukkes først. */}
            <Rad ikon="stjerne" tittel="Hva er nytt" under={versjon ? `Versjon ${versjon}` : undefined} onPress={() => { router.back(); setTimeout(visAlleNyheter, 450); }} sist={!!api.demo} />
            {api.demo ? null : <Rad ut ikon="server" tittel="Oppdater Kontor-serveren" under="Bekreft i Skjoldlab" onPress={() => {
              void oppdateringsside(api.client, 'kontor').then(url => Linking.openURL(url)).catch(() => Alert.alert('Kunne ikke åpne Skjoldlab', 'Sjekk tilkoblingen i Skjold Cloud.'));
            }} sist />}
          </Kort>
          <T size={13} color={colors.dim} style={{ marginTop: 10, marginHorizontal: 4, lineHeight: 19 }}>
            Redigeringen skjer på serveren din, så appen trenger nett. Hver lagring i Skjold Drive blir en egen versjon. Vil du
            ikke lagre fortløpende, slår du av «Lagre i Skjold Drive» i «…» når filen er åpen.
          </T>
          <T size={13} color={colors.dim} style={{ marginTop: 8, marginHorizontal: 4, lineHeight: 19 }}>
            {VARIANT.navn} bygger på Collabora Online og LibreOffice (MPL-2.0).
          </T>
        </Seksjon>
        <View style={{ marginTop: 28 }}>
          <Kort>
            <Rad ikon="ut" tittel={api.demo ? 'Avslutt demo' : 'Logg ut'} farge={colors.danger} onPress={() => void innlogging.loggUt()} sist />
          </Kort>
        </View>
      </View>
    </Side>
  );
}
