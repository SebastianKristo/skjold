import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { api, ApiError } from '../../src/api';
import { FjordBakgrunn } from '../../src/components/Fjord';
import { Pressable } from '../../src/components/Trykk';
import { Icon } from '../../src/components/Icon';
import { success, tap, warn } from '../../src/haptics';

export default function SkyQr() {
  const { qr } = useLocalSearchParams<{qr?: string | string[]}>();
  // Ny skanning skal aldri arve informasjon eller sifre fra forrige forespørsel.
  const id = typeof qr === 'string' && /^[A-Za-z0-9_-]{32}$/.test(qr) ? qr : '';
  return <Bekreft key={id} id={id} />;
}

function Bekreft({ id }: {id: string}) {
  const inn = useSafeAreaInsets();
  const [enhet, settEnhet] = useState<{navn: string; sted?: string; valg?: string[]}>();
  const [kode, settKode] = useState('');
  const [melding, settMelding] = useState('');
  const [ferdig, settFerdig] = useState('');
  const [venter, settVenter] = useState(false);
  const opptatt = useRef(false);
  const okt = useRef(api.godkjennOkt).current;
  const lukk = () => router.canGoBack() ? router.back() : router.replace('/');
  useEffect(() => {
    if (!id) { settFerdig('Ugyldig QR-kode. Skann på nytt.'); return; }
    if (!api.kanGodkjenne) { settFerdig('Logg inn med Skjold over HTTPS i Musikk og skann på nytt.'); return; }
    let avbrutt = false;
    api.godkjenn({qr: {id, handling:'info'}}).then(r => {
      if (avbrutt) return;
      const valg = Array.isArray(r.valg) && new Set(r.valg).size === 3 && r.valg.length === 3 &&
        r.valg.every(v => typeof v === 'string' && /^\d{6}$/.test(v)) ? r.valg : undefined;
      if (r.navn) settEnhet({navn:r.navn, sted:r.sted, valg});
      else settFerdig('Oppdater Musikk-serveren og skann på nytt.');
    }).catch(e => {
      if (!avbrutt) settFerdig(e instanceof ApiError && e.status === 410 ? 'Koden er utløpt. Skann på nytt.' : 'Kunne ikke hente innloggingen. Logg inn med Skjold på nytt.');
    });
    return () => { avbrutt = true; };
  }, [id]);
  async function svar(handling: 'godkjenn' | 'avvis', valgt = kode) {
    if (!enhet || opptatt.current || (handling === 'godkjenn' && valgt.length !== 6)) return;
    if (api.godkjennOkt !== okt || !api.kanGodkjenne) { settFerdig('Kontoen er endret. Skann på nytt.'); return; }
    opptatt.current = true;
    tap(); settVenter(true); settMelding('');
    try {
      const r = await api.godkjenn({qr:{ id, handling, kode: handling === 'godkjenn' ? valgt : undefined }});
      if (!r.ok) { settFerdig('Kunne ikke bekrefte svaret. Skann på nytt.'); return; }
      if (handling === 'godkjenn') success();
      settFerdig(handling === 'godkjenn' ? 'Innlogging godkjent. Fortsett på den andre skjermen.' : 'Innlogging avvist.');
    } catch (e) {
      warn();
      if (enhet.valg && e instanceof ApiError && e.status === 400) settFerdig('Feil kode. Hent en ny QR-kode på den andre skjermen.');
      else if (e instanceof ApiError && e.status === 410) settFerdig('Koden er utløpt. Skann på nytt.');
      else settMelding(e instanceof ApiError && e.status === 400 ? 'Sjekk de seks sifrene og prøv igjen.' : 'Kunne ikke sende svaret. Prøv igjen.');
    } finally {
      opptatt.current = false; settKode(''); settVenter(false);
    }
  }
  return <View style={{flex:1, backgroundColor:'#021316'}}>
    <FjordBakgrunn/>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow:1, justifyContent:'center', paddingHorizontal:20, paddingTop:inn.top+16, paddingBottom:inn.bottom+16}}>
        <View style={s.kort}>
          <Icon name="globe" size={30} color="#F0C46A"/>
          <Text accessibilityRole="header" style={s.tittel}>{ferdig ? 'Skjold Musikk'  : enhet?.valg ? 'Hvilken kode ser du?' : 'Godkjenn innlogging?'}</Text>
          {ferdig ? <>
            <Text accessibilityLiveRegion="polite" style={s.tekst}>{ferdig}</Text>
            <Pressable accessibilityRole="button" style={s.knapp} onPress={lukk}><Text style={s.knappTekst}>Lukk</Text></Pressable>
          </> : !enhet ? <ActivityIndicator color="#F0C46A"/> : <>
            <Text style={[s.tekst,{fontWeight:'700'}]}>{[enhet.navn, enhet.sted].filter(Boolean).join(' · ')}</Text>
            {enhet.valg ? <>
              <Text style={s.tekst}>Trykk på koden fra den andre skjermen for å godkjenne. Avvis hvis du ikke startet innloggingen.</Text>
              {enhet.valg.map(v => (
                <Pressable key={v} accessibilityRole="button" accessibilityLabel={'Godkjenn med ' + v.split('').join(' ')}
                  disabled={venter} onPress={() => void svar('godkjenn', v)} style={s.valg}>
                  <Text style={s.tall}>{v.slice(0, 3)} {v.slice(3)}</Text>
                </Pressable>
              ))}
            </> : <>
            <Text style={s.tekst}>Godkjenn bare hvis du selv startet innloggingen. Skriv de seks sifrene fra den andre skjermen.</Text>
            <TextInput accessibilityLabel="Sekssifret kode" style={s.felt} value={kode} editable={!venter} keyboardType="number-pad" autoComplete="off"
              onChangeText={v=>settKode(v.replace(/\D/g,'').slice(0,6))} placeholder="000000" placeholderTextColor="#879899"/>
            {!!melding && <Text accessibilityRole="alert" style={[s.tekst,{color:'#ffb6ae'}]}>{melding}</Text>}
            <Pressable accessibilityRole="button" disabled={venter || kode.length!==6} onPress={()=>void svar('godkjenn')} style={[s.knapp,(venter || kode.length!==6) && {opacity:0.55}]}>
              <Text style={s.knappTekst}>Godkjenn innlogging</Text></Pressable>
            </>}
            {venter && <ActivityIndicator color="#F0C46A"/>}
            {enhet.valg && !!melding && <Text accessibilityRole="alert" style={s.tekst}>{melding}</Text>}
            <Pressable accessibilityRole="button" disabled={venter} onPress={()=>void svar('avvis')} style={[s.knapp,{backgroundColor:'#ffffff12'}]}>
              <Text style={[s.knappTekst,{color:'#ffb6ae'}]}>Avvis</Text></Pressable>
          </>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </View>;
}
const s = StyleSheet.create({
  kort:{alignSelf:'center',width:'100%',maxWidth:440,borderRadius:30,padding:22,gap:16,backgroundColor:'#07191ded',borderWidth:1,borderColor:'#ffffff2b'},
  tittel:{fontSize:27,fontWeight:'800',color:'white'}, tekst:{color:'#d5dfe0',fontSize:16,lineHeight:23},
  valg:{borderRadius:18,minHeight:58,justifyContent:'center',alignItems:'center',backgroundColor:'#f0c46a14',borderColor:'#f0c46a66',borderWidth:1},
  tall:{fontSize:24,letterSpacing:2,fontWeight:'700',color:'#f0c46a',fontVariant:['tabular-nums']},
  felt:{color:'white',fontSize:26,letterSpacing:6,textAlign:'center',backgroundColor:'#ffffff10',borderColor:'#ffffff40',borderWidth:1,borderRadius:16,minHeight:58},
  knapp:{borderRadius:28,minHeight:52,justifyContent:'center',alignItems:'center',backgroundColor:'#fff'},
  knappTekst:{fontWeight:'700',fontSize:16,color:'#101114'},
});
