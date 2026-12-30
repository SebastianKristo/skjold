import { useFarger } from '../tema';
import { useState } from 'react';
import { Modal, Pressable, TextInput, View } from 'react-native';
import { api } from '../api';
import { T } from './ui';

const KEY = 'skjold-enhetskobling';
// Bare ID-en overlever omdirigeringen til Skjold. Koden står på enheten.
function foresporsel() {
  if (typeof window === 'undefined' || window.top !== window.self) return '';
  try {
    const id = new URLSearchParams(location.search).get('enhet');
    if (id && /^[\w-]{24}$/.test(id)) sessionStorage.setItem(KEY, JSON.stringify({ id, ut: Date.now() + 300000 }));
    const lagret = JSON.parse(sessionStorage.getItem(KEY) || '{}');
    return lagret.ut > Date.now() ? String(lagret.id) : '';
  } catch { return ''; }
}

export function Enhetskobling({ innlogget }: { innlogget: boolean }) {
  const colors = useFarger();
  const [id, setId] = useState(foresporsel);
  const [kode, sett] = useState(''), [feil, meld] = useState('');
  const [venter, vent] = useState(false), [ferdig, fullfor] = useState(false);
  if (!id || !innlogget) return null;
  const lukk = () => { sessionStorage.removeItem(KEY); setId(''); window.close(); };
  const koble = async () => {
    vent(true);
    try {
      await api.godkjennEnhet(id, kode);
      sessionStorage.removeItem(KEY);
      fullfor(true);
    } catch (e) { meld(e instanceof Error ? e.message : 'Kunne ikke koble til'); }
    finally { vent(false); }
  };
  return <Modal transparent onRequestClose={lukk}>
    <View style={{ flex: 1, backgroundColor: '#000b', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
      <View style={{ width: '100%', maxWidth: 430, padding: 24, borderRadius: 22, gap: 16, backgroundColor: colors.surface }}>
        <T size={22} weight="bold">{ferdig ? 'Godkjent. Gå tilbake til enheten.' : 'Koble til Skjold Musikk'}</T>
        {!ferdig && <>
          <T>Gi Skjold-enheten og enheter du deler innlogging med, tilgang til kontoen {api.user?.username}. Skriv inn de seks sifrene fra din egen enhet.</T>
          <TextInput value={kode} onChangeText={v => sett(v.replace(/\D/g, ''))} maxLength={6} keyboardType="number-pad" accessibilityLabel="Enhetskode" placeholder="Kode fra enheten" placeholderTextColor={colors.textDim} style={{ color: colors.text, backgroundColor: colors.bg, fontSize: 20, padding: 14, borderRadius: 10 }} />
          {!!feil && <T color={colors.accent}>{feil}</T>}
          <Pressable disabled={venter || kode.length !== 6} onPress={koble} style={{ padding: 14, alignItems: 'center', borderRadius: 24, backgroundColor: colors.gold, opacity: kode.length === 6 ? 1 : 0.5 }}>
            <T weight="bold" color={colors.bg}>{venter ? 'Kobler til …' : 'Gi tilgang'}</T>
          </Pressable>
        </>}
        <Pressable onPress={lukk} style={{ padding: 12, alignItems: 'center' }}><T>{ferdig ? 'Lukk' : 'Avbryt'}</T></Pressable>
      </View>
    </View>
  </Modal>;
}
