import { lagStil, useFarger } from '../tema';
import { useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { innlogging } from '../innlogging';
import { feiltekst } from '../inngang';
import { T } from './ui';

/**
 * Logg inn i nettleseren ved å skanne en QR-kode med mobilen (som WhatsApp Web): kameraet åpner Skjold-appen,
 * du godkjenner der, og nettleseren blir logget inn av seg selv. Koden fornyes før den går ut.
 */
export function QrLogin({ serverUrl, size = 168 }: { serverUrl: string; size?: number }) {
  const s = useStil();
  const { width, fontScale } = useWindowDimensions();
  const smal = width < 380 || fontScale > 1.3;
  const colors = useFarger();
  const [qr, setQr] = useState<{ id: string; k: string; svg: string } | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  useEffect(() => {
    let alive = true;
    let poll: ReturnType<typeof setTimeout> | undefined;
    setQr(null);
    innlogging.qrStart(serverUrl).then((q) => {
      if (!alive) return;
      setQr(q);
      setError('');
      const sjekk = async () => {
        const status = await innlogging.qrVent(serverUrl, q.id, q.k).catch(() => 'pending');
        if (!alive || status === 'approved') return;
        if (status === 'expired') setRound(n => n + 1);
        else poll = setTimeout(sjekk, 2000);
      };
      poll = setTimeout(sjekk, 2000);
    }).catch((e: Error) => alive && setError(feiltekst(e)));
    // Ny kode etter 4,5 minutter (den gamle utløper etter 5).
    const renew = setTimeout(() => alive && setRound((n) => n + 1), 270_000);
    return () => { alive = false; if (poll) clearTimeout(poll); clearTimeout(renew); };
  }, [serverUrl, round]);

  return (
    <View style={[s.card, smal && { flexDirection: 'column', gap: 8, padding: 8 }]}>
      <View style={[s.code, { width: size + 16, height: size + 16 }]}>
        {qr ? <SvgXml xml={qr.svg} width={size} height={size} /> : null}
      </View>
      <View style={{ flex: smal ? undefined : 1, minWidth: 0, gap: 4 }}>
        {!smal && <T weight="bold" size={15}>Logg inn med mobilen</T>}
        <T size={13} color={colors.textDim} style={{ lineHeight: 18 }}>
          {error || (smal ? 'Skann med mobilen og godkjenn i Skjold-appen.' : 'Skann koden med kameraet på mobilen. Skjold-appen åpnes, og du godkjenner der.')}
        </T>
      </View>
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 14, borderRadius: 18, backgroundColor: `rgba(${colors.blekk},0.06)` },
  code: { borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
}));
