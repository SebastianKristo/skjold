import { useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import { HOLD_APEN, kodeProblem, type KodeType } from '../avlukketLogikk';
import { Haptics } from '../haptikk';
import { colors, fonts, radius } from '../theme';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { Button, T } from './ui';

// Arket for låste mapper: lås opp, lag en ny låst mappe, og endre koden. Vises av DialogHost (Dialog.tsx, slaget
// «kode»), så det virker over bildevisningen på iOS også. Felt med ikon foran, rød ramme og rød feillinje med ⓘ ved
// feil, skjoldet med nøkkelhull øverst, Sora i tekst og IBM Plex Mono i små etiketter, gull på hovedknappen.

export type KodeFelt = 'navn' | 'gammel' | 'kode' | 'gjenta';

export interface KodeSvar {
  navn?: string;
  /** Koden som er skrevet (tom når Face ID brukes). */
  kode: string;
  /** Hva koden er: PIN-kode, passord for mappa, eller passordet til kontoen. */
  type: KodeType | 'konto';
  /** Gjeldende kode ved endring. */
  gammel?: string;
  /** «Hold åpen» i minutter (opplåsing). */
  minutter?: number;
  /** Brukeren trykket «Bruk Face ID». */
  biometri?: boolean;
}

export interface KodeOppsett {
  modus: 'opp' | 'ny' | 'endre';
  tittel: string;
  tekst?: string;
  /** Ny mappe: navnet (vises som felt når det er satt, også tomt). */
  navn?: string;
  /** Opplåsing: hva som skal skrives. */
  type?: KodeType | 'konto';
  /** Opplåsing: kontoen har passord (lenken «Bruk passordet til kontoen»). */
  kontoPassord?: boolean;
  /** Opplåsing: knappen «Bruk Face ID». */
  biometri?: string | null;
  /** Endring: hva den gjeldende koden er (null = ingenting å bekrefte). */
  gammel?: KodeType | 'konto' | null;
  /**
   * Gjør jobben (spør serveren). Gir null når alt gikk bra (arket lukkes), eller feilen som vises under feltet.
   */
  send: (v: KodeSvar) => Promise<null | string | { felt: KodeFelt; melding: string }>;
}

/** Ett felt: ikon foran, rød ramme og rød feillinje med ⓘ ved feil. */
function Felt({ ikon, verdi, onEndre, plassholder, skjult, tall, feil, onSend, autoFocus, etikett, inputRef }: {
  ikon: IconName; verdi: string; onEndre: (v: string) => void; plassholder: string; skjult?: boolean; tall?: boolean;
  feil?: string | null; onSend?: () => void; autoFocus?: boolean; etikett: string; inputRef?: RefObject<ComponentRef<typeof TextInput> | null>;
}) {
  const [vis, setVis] = useState(false);
  return (
    <View style={{ marginTop: 12 }}>
      <View style={[s.felt, feil ? s.feltFeil : null]}>
        <Icon name={ikon} size={18} color={feil ? colors.danger : colors.goldDeep} />
        <TextInput
          ref={inputRef}
          value={verdi}
          onChangeText={onEndre}
          placeholder={plassholder}
          placeholderTextColor={colors.faint}
          secureTextEntry={skjult && !vis}
          keyboardType={tall ? 'number-pad' : 'default'}
          keyboardAppearance="dark"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={skjult ? 'off' : undefined}
          textContentType={skjult ? 'oneTimeCode' : undefined}
          autoFocus={autoFocus}
          onSubmitEditing={onSend}
          returnKeyType="done"
          style={[s.input, tall && skjult && !vis && verdi ? s.inputTall : null]}
          accessibilityLabel={etikett}
        />
        {skjult ? (
          <Pressable onPress={() => setVis((x) => !x)} hitSlop={10} accessibilityRole="button" accessibilityLabel={vis ? 'Skjul koden' : 'Vis koden'}>
            <Icon name={vis ? 'eyeOff' : 'eye'} size={17} color={colors.dim} />
          </Pressable>
        ) : null}
      </View>
      {feil ? (
        <View style={s.feilLinje} accessibilityLiveRegion="polite">
          <Icon name="info" size={14} color={colors.danger} />
          <T size={12.5} color={colors.danger} style={{ flex: 1 }}>{feil}</T>
        </View>
      ) : null}
    </View>
  );
}

/** PIN-kode eller passord (to knapper i en kapsel). */
function Typevalg({ type, onVelg }: { type: KodeType; onVelg: (t: KodeType) => void }) {
  const knapp = (t: KodeType, tekst: string, ikon: IconName) => (
    <Pressable onPress={() => onVelg(t)} style={[s.seg, type === t && s.segPaa]} accessibilityRole="button" accessibilityState={{ selected: type === t }}>
      <Icon name={ikon} size={15} color={type === t ? colors.bgDeep : colors.dim} />
      <T size={13} weight="semibold" color={type === t ? colors.bgDeep : colors.text}>{tekst}</T>
    </Pressable>
  );
  return <View style={s.segmenter}>{knapp('password', 'Passord', 'key')}{knapp('pin', 'PIN-kode', 'grid')}</View>;
}

export function KodeSkjema({ oppsett: o, onFerdig, onAvbryt }: { oppsett: KodeOppsett; onFerdig: (v: KodeSvar) => void; onAvbryt: () => void }) {
  const [navn, setNavn] = useState(o.navn ?? '');
  const [type, setType] = useState<KodeType>(o.type === 'pin' ? 'pin' : 'password');
  const [oppType, setOppType] = useState<KodeType | 'konto'>(o.type ?? 'pin');
  const [kode, setKode] = useState('');
  const [gjenta, setGjenta] = useState('');
  const [gammel, setGammel] = useState('');
  const [minutter, setMinutter] = useState<number>(5);
  const [feil, setFeil] = useState<{ felt: KodeFelt; melding: string } | null>(null);
  const [jobber, setJobber] = useState(false);
  const gjentaRef = useRef<ComponentRef<typeof TextInput>>(null);
  const opp = o.modus === 'opp';
  const navnFelt = o.modus === 'ny' && o.navn !== undefined;

  const vis = (f: { felt: KodeFelt; melding: string }) => {
    setFeil(f);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  };

  const send = async (bio = false) => {
    if (jobber) return;
    const svar: KodeSvar = opp
      ? { kode: bio ? '' : kode, type: oppType, minutter, biometri: bio || undefined }
      : { navn: navnFelt ? navn.trim() : undefined, kode, type, gammel: o.gammel ? gammel : undefined };
    if (!bio) {
      if (navnFelt && !navn.trim()) return vis({ felt: 'navn', melding: 'Gi mappa et navn.' });
      if (o.modus === 'endre' && o.gammel && !gammel) return vis({ felt: 'gammel', melding: o.gammel === 'pin' ? 'Skriv den gjeldende PIN-koden.' : 'Skriv det gjeldende passordet.' });
      if (opp && !kode) return vis({ felt: 'kode', melding: oppType === 'pin' ? 'Skriv PIN-koden.' : 'Skriv passordet.' });
      if (!opp) {
        const p = kodeProblem(type, kode);
        if (p) return vis({ felt: 'kode', melding: p });
        const g = kodeProblem(type, kode, gjenta);
        if (g) return vis({ felt: 'gjenta', melding: g });
      }
    }
    setJobber(true);
    setFeil(null);
    try {
      const r = await o.send(svar);
      if (r === null) { onFerdig(svar); return; }
      vis(typeof r === 'string' ? { felt: opp ? 'kode' : o.gammel ? 'gammel' : 'kode', melding: r } : r);
      if (opp) setKode('');
    } finally { setJobber(false); }
  };

  const feilFor = (f: KodeFelt) => (feil?.felt === f ? feil.melding : null);
  const endre = (set: (v: string) => void, f: KodeFelt) => (v: string) => { set(v); if (feil?.felt === f) setFeil(null); };
  const kodeIkon: IconName = (opp ? oppType : type) === 'pin' ? 'grid' : 'key';

  return (
    <View>
      <View style={s.topp}>
        <View style={s.merke}><Icon name="keyhole" size={30} color={colors.gold} strokeWidth={1.7} /></View>
        <T size={11} mono color={colors.goldDeep} style={{ letterSpacing: 1.4 }}>LÅST MAPPE</T>
      </View>
      <T weight="semibold" size={20} style={{ textAlign: 'center' }}>{o.tittel}</T>
      {o.tekst ? <T size={14} color={colors.dim} style={{ marginTop: 6, lineHeight: 20, textAlign: 'center' }}>{o.tekst}</T> : null}

      {navnFelt ? <Felt ikon="vault" verdi={navn} onEndre={endre(setNavn, 'navn')} plassholder="Navnet på mappa" feil={feilFor('navn')} autoFocus etikett="Navnet på mappa" /> : null}

      {o.modus === 'endre' && o.gammel ? (
        <Felt ikon="lock" verdi={gammel} onEndre={endre(setGammel, 'gammel')} skjult tall={o.gammel === 'pin'} autoFocus
          plassholder={o.gammel === 'pin' ? 'Gjeldende PIN-kode' : o.gammel === 'konto' ? 'Passordet til kontoen' : 'Gjeldende passord'}
          etikett="Gjeldende kode" feil={feilFor('gammel')} />
      ) : null}

      {!opp ? (
        <>
          <T size={11} mono color={colors.faint} style={{ marginTop: 16, letterSpacing: 1 }}>{o.modus === 'endre' ? 'NY KODE' : 'LÅS MED'}</T>
          <Typevalg type={type} onVelg={(t) => { setType(t); setKode(''); setGjenta(''); setFeil(null); }} />
        </>
      ) : null}

      <Felt
        ikon={kodeIkon}
        verdi={kode}
        onEndre={endre(setKode, 'kode')}
        skjult
        tall={(opp ? oppType : type) === 'pin'}
        autoFocus={opp || (!navnFelt && !(o.modus === 'endre' && o.gammel))}
        plassholder={opp ? (oppType === 'pin' ? 'PIN-kode' : oppType === 'konto' ? 'Passordet til kontoen' : 'Passordet til mappa') : type === 'pin' ? 'Ny PIN-kode (4–8 sifre)' : 'Nytt passord (minst 6 tegn)'}
        etikett={opp ? 'Koden til mappa' : 'Ny kode'}
        feil={feilFor('kode')}
        onSend={() => (opp ? void send() : gjentaRef.current?.focus())}
      />
      {!opp ? (
        <Felt ikon={kodeIkon} verdi={gjenta} onEndre={endre(setGjenta, 'gjenta')} skjult tall={type === 'pin'} inputRef={gjentaRef}
          plassholder="Skriv den igjen" etikett="Gjenta koden" feil={feilFor('gjenta')} onSend={() => void send()} />
      ) : null}

      {opp && o.type === 'pin' && o.kontoPassord ? (
        <Pressable onPress={() => { setOppType(oppType === 'konto' ? 'pin' : 'konto'); setKode(''); setFeil(null); }} style={{ marginTop: 10 }} accessibilityRole="button">
          <T size={13} color={colors.gold}>{oppType === 'konto' ? 'Bruk PIN-koden til mappa' : 'Glemt PIN-koden? Bruk passordet til kontoen'}</T>
        </Pressable>
      ) : opp && o.type === 'password' && o.kontoPassord ? (
        <Pressable onPress={() => { setOppType(oppType === 'konto' ? 'password' : 'konto'); setKode(''); setFeil(null); }} style={{ marginTop: 10 }} accessibilityRole="button">
          <T size={13} color={colors.gold}>{oppType === 'konto' ? 'Bruk passordet til mappa' : 'Glemt passordet? Bruk passordet til kontoen'}</T>
        </Pressable>
      ) : null}

      {opp ? (
        <View style={s.hold}>
          <Icon name="clock" size={15} color={colors.dim} />
          <T size={12} mono color={colors.dim}>HOLD ÅPEN</T>
          <View style={{ flexDirection: 'row', gap: 6, marginLeft: 'auto' }}>
            {HOLD_APEN.map((m) => (
              <Pressable key={m} onPress={() => setMinutter(m)} style={[s.chip, minutter === m && s.chipPaa]} accessibilityRole="button" accessibilityState={{ selected: minutter === m }}>
                <T size={12} mono color={minutter === m ? colors.bgDeep : colors.text}>{m} min</T>
              </Pressable>
            ))}
          </View>
        </View>
      ) : (
        <View style={s.advarsel}>
          <Icon name="info" size={16} color={colors.gold} />
          <T size={12.5} color={colors.text} style={{ flex: 1, lineHeight: 18 }}>
            Skriv ned koden. Glemmer du den, kan du bare åpne mappa med passordet til kontoen din. Logger du inn med Skjold og
            ikke har passord, finnes ingen vei tilbake i appen.
          </T>
        </View>
      )}

      <View style={s.knapper}>
        <Button title="Avbryt" variant="ghost" small onPress={onAvbryt} />
        {opp && o.biometri ? <Button title={o.biometri} variant="secondary" small icon="person" onPress={() => void send(true)} disabled={jobber} /> : null}
        <Pressable onPress={() => void send()} disabled={jobber} style={(p) => [s.hoved, (p.pressed || jobber) && { opacity: 0.75 }]} accessibilityRole="button">
          <Icon name={opp ? 'unlock' : 'lock'} size={16} color={colors.bgDeep} />
          <T weight="semibold" size={13} color={colors.bgDeep}>{opp ? 'Lås opp' : o.modus === 'ny' ? 'Lag låst mappe' : 'Lagre koden'}</T>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  topp: { alignItems: 'center', gap: 8, marginBottom: 10 },
  merke: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: 'rgba(217,164,65,0.45)' },
  felt: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.bg, paddingHorizontal: 14 },
  feltFeil: { borderColor: colors.danger, backgroundColor: 'rgba(231,115,95,0.06)' },
  input: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.regular, fontSize: 15, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) } as never,
  inputTall: { fontFamily: fonts.mono, letterSpacing: 4 },
  feilLinje: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, paddingHorizontal: 2 },
  segmenter: { flexDirection: 'row', gap: 4, padding: 4, marginTop: 8, borderRadius: radius.pill, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  seg: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 34, borderRadius: radius.pill },
  segPaa: { backgroundColor: colors.gold },
  hold: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 },
  chip: { paddingHorizontal: 10, height: 28, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong },
  chipPaa: { backgroundColor: colors.gold, borderColor: colors.gold },
  advarsel: { flexDirection: 'row', gap: 10, marginTop: 16, padding: 12, borderRadius: radius.md, backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: 'rgba(217,164,65,0.35)' },
  knapper: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10, marginTop: 20, flexWrap: 'wrap' },
  hoved: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: colors.goldDeep },
});
