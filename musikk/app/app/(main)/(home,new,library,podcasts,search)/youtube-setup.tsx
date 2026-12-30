import { lagStil, useFarger } from '../../../src/tema';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, TextInput, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router } from 'expo-router';
import { api } from '../../../src/api';
import { Screen } from '../../../src/components/Screen';
import { Icon, type IconName } from '../../../src/components/Icon';
import { Button, T } from '../../../src/components/ui';
import { fonts } from '../../../src/theme';

// Veiviser: koble YouTube Music (Premium) til Skjold Musikk, så sanger du ikke har spilles
// uten reklame og i 256 kbps. Forklarer hva cookies er, hvordan de hentes, og tester til slutt.

const CHROME_EXT = 'https://chromewebstore.google.com/search/Get%20cookies.txt%20LOCALLY';
const FIREFOX_EXT = 'https://addons.mozilla.org/firefox/search/?q=cookies.txt';

function Step({ n, icon, title, children, done }: { n: number; icon: IconName; title: string; children: React.ReactNode; done?: boolean }) {
  const s = useStil();
  const colors = useFarger();
  return (
    <View style={s.step}>
      <View style={[s.num, done && { backgroundColor: colors.ok }]}>
        {done ? <Icon name="check" size={16} color={colors.bgDeep} strokeWidth={3} /> : <T weight="extrabold" size={15} color={colors.bgDeep}>{n}</T>}
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name={icon} size={18} color={colors.gold} />
          <T weight="extrabold" size={17}>{title}</T>
        </View>
        {children}
      </View>
    </View>
  );
}

const P = ({ children }: { children: React.ReactNode }) => {
  const colors = useFarger();
  return  <T size={15} color={colors.textDim} style={{ lineHeight: 22 }}>{children}</T>;
};

export default function YouTubeSetup() {
  const s = useStil();
  const colors = useFarger();
  const [st, setSt] = useState<{ ytdlp: string | null; cookies: boolean } | null>(null);
  const [stFeil, setStFeil] = useState('');
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  useEffect(() => { api.ytStatus().then(setSt).catch((e: Error) => setStFeil(e.message)); }, []);

  const looksRight = /youtube\.com/.test(text) && /\t/.test(text);
  const save = async () => {
    setSaving(true);
    setSaved(null);
    try {
      await api.setYtCookies(text);
      setSaved('Lagret på serveren.');
      setText('');
      setSt((x) => (x ? { ...x, cookies: true } : x));
      await runTest();
    } catch (e) {
      setSaved((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      const r = await api.ytTest();
      setTest(r.ok
        ? { ok: true, text: `Det virker! ${r.abr ? `Lyden kommer i ${Math.round(r.abr)} kbps` : 'Lyden kommer fram'}${r.via === 'download' ? ' (via nedlasting på serveren)' : ''}.${r.ms != null ? ` Serveren var klar på ${(r.ms / 1000).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} sekunder.` : ''}` }
        : { ok: false, text: r.error ?? 'Fikk ikke spilt testsangen.' });
    } catch (e) {
      setTest({ ok: false, text: (e as Error).message });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Screen title="YouTube Music" back>
      <View style={{ paddingHorizontal: 16, gap: 18, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={s.hero}>
          <View style={s.heroIcon}><Icon name="play" size={28} color="#fff" /></View>
          <T weight="extrabold" size={22} style={{ textAlign: 'center' }}>Spill det du ikke har, fra YouTube Music</T>
          <P>
            Søker du etter en sang du ikke har i Navidrome, Jellyfin eller Plex, kan Skjold Musikk spille den rett fra YouTube Music,
            og Yubal laster den ned samtidig. Med YouTube Premium blir det uten reklame og i beste kvalitet (256 kbps).
          </P>
        </View>

        <View style={s.status}>
          {!st ? <T size={13} color={stFeil ? colors.danger : colors.textDim}>{stFeil || 'Sjekker serveren …'}</T> : <>
          <Status ok={Boolean(st?.ytdlp)} label={st?.ytdlp ? `yt-dlp ${st.ytdlp} er klar på serveren` : 'yt-dlp mangler på serveren (oppdater serveren)'} />
          <Status ok={Boolean(st?.cookies)} label={st?.cookies ? 'Premium-kontoen er koblet til' : 'Premium-kontoen er ikke koblet til ennå'} />
          </>}
        </View>

        <View style={s.box}>
          <T weight="bold" size={15}>Hva er cookies, og hvorfor trengs de?</T>
          <P>
            Cookies er små lapper nettleseren bruker for å huske at du er logget inn. Serveren bruker dine YouTube-cookies for å spille
            som deg, med Premium. De lagres bare på din egen server (ikke i appen eller hos oss), og du kan fjerne dem når du vil.
          </P>
        </View>

        <Step n={1} icon="globe" title="Bruk en datamaskin">
          <P>Dette gjøres i Chrome, Edge eller Firefox på Mac eller PC. Det går ikke å hente cookies fra iPhone eller iPad.</P>
        </Step>

        <Step n={2} icon="download" title="Installer en cookies.txt-utvidelse">
          <P>Chrome og Edge: «Get cookies.txt LOCALLY». Firefox: «cookies.txt». Begge lagrer bare lokalt og sender ingenting videre.</P>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Button title="Chrome / Edge" variant="secondary" onPress={() => Linking.openURL(CHROME_EXT)} />
            <Button title="Firefox" variant="secondary" onPress={() => Linking.openURL(FIREFOX_EXT)} />
          </View>
        </Step>

        <Step n={3} icon="lock" title="Logg inn i et privat vindu">
          <P>
            Åpne et nytt privat/inkognito-vindu (⇧⌘N), og tillat utvidelsen der (i innstillingene for utvidelsen: «Tillat i inkognito»).
            Gå til music.youtube.com og logg inn med kontoen som har Premium.
          </P>
          <P>Hvorfor privat vindu? Da blir ikke cookiene byttet ut når du bruker YouTube vanlig i nettleseren, så de varer mye lenger.</P>
          <Button title="Åpne music.youtube.com" variant="ghost" onPress={() => Linking.openURL('https://music.youtube.com')} />
        </Step>

        <Step n={4} icon="share" title="Eksporter cookies">
          <P>
            Mens du står på music.youtube.com: trykk på utvidelsen og velg «Export» / «Copy» i Netscape-format. Teksten starter med
            «# Netscape HTTP Cookie File». Lukk så det private vinduet (ikke logg ut).
          </P>
        </Step>

        <Step n={5} icon="plus" title="Lim inn her" done={Boolean(st?.cookies) && !text}>
          {Platform.OS !== 'web' ? <P>Tips: åpne Skjold Musikk i nettleseren på datamaskinen og gjør dette steget der, så slipper du å flytte teksten til telefonen.</P> : null}
          <TextInput
            keyboardAppearance={colors.lys ? 'light' : 'dark'}
            value={text}
            onChangeText={setText}
            multiline
            placeholder={'# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t…'}
            placeholderTextColor={colors.textFaint}
            style={s.input}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Cookies fra YouTube"
          />
          {text && !looksRight ? <T size={13} color={colors.gold}>Dette ligner ikke en cookies.txt fra youtube.com. Sjekk at du eksporterte i Netscape-format fra music.youtube.com.</T> : null}
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Button title="Lagre og test" onPress={save} loading={saving} disabled={!text.trim()} />
            {saved ? <T size={13} color={colors.textDim}>{saved}</T> : null}
          </View>
        </Step>

        <Step n={6} icon="check" title="Test" done={test?.ok}>
          <P>Serveren prøver å spille en kjent sang fra YouTube Music.</P>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Button title="Test nå" variant="secondary" onPress={runTest} disabled={testing} />
            {testing ? <ActivityIndicator color={colors.textDim} /> : null}
          </View>
          {test ? <T size={14} color={test.ok ? colors.ok : colors.danger}>{test.text}</T> : null}
          {test && !test.ok ? (
            <P>
              Vanlige årsaker: cookiene er fra et vindu du har logget ut av (gjør steg 3–5 på nytt), eksporten er fra youtube.com i stedet for
              music.youtube.com, eller yt-dlp på serveren er gammel (oppdater serveren, den oppdaterer yt-dlp selv hver natt).
            </P>
          ) : null}
        </Step>

        <View style={s.box}>
          <T weight="bold" size={15}>Godt å vite</T>
          <P>• Cookies varer vanligvis i flere måneder. Slutter YouTube å spille, gjør steg 3–5 på nytt.</P>
          <P>• Uten Premium virker det også, men med vanlig kvalitet.</P>
          <P>• Sanger du spiller, lastes ned med Yubal (hvis det er satt opp), og neste gang spilles din egen kopi.</P>
        </View>
        <Button title="Ferdig" variant="ghost" onPress={() => router.back()} style={{ alignSelf: 'center', marginBottom: 20 }} />
      </View>
    </Screen>
  );
}

function Status({ ok, label }: { ok: boolean; label: string }) {
  const colors = useFarger();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ok ? colors.ok : colors.gold }} />
      <T size={14}>{label}</T>
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  hero: { alignItems: 'center', gap: 10, paddingTop: 8 },
  heroIcon: { width: 60, height: 60, borderRadius: 18, backgroundColor: '#E5322D', alignItems: 'center', justifyContent: 'center' },
  status: { gap: 10, padding: 16, borderRadius: 16, backgroundColor: colors.surface },
  box: { gap: 6, padding: 16, borderRadius: 16, backgroundColor: `rgba(${colors.blekk},0.05)` },
  step: { flexDirection: 'row', gap: 14 },
  num: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  input: { minHeight: 130, borderRadius: 12, backgroundColor: `rgba(${colors.blekk},0.08)`, color: colors.text, padding: 12, fontFamily: fonts.mono ?? fonts.regular, fontSize: 12, textAlignVertical: 'top' },
}));
