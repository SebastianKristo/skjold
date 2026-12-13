import { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, StyleSheet, View } from 'react-native';
import { Pressable } from '../components/Trykk';
import { tonInn, tonUt, useReduserBevegelse, VARIGHET } from '../bevegelse';
import { colors } from '../theme';
import { T } from '../ui';
import { STATUSTEKST, type Lagrestatus } from '../logikk/lagring';
import { Glass, indreFlate, RundGlass } from './glass';
import { RIkon } from './ikoner';

/**
 * Merket øverst til venstre under toppfeltet når «Lagre i Skjold Drive» er av: «Ikke lagret» (gull prikk, trykk for å
 * lagre), «Lagrer …» eller «Lagret». For en midlertidig fil: «Ikke lagret på enheten» (trykk for å lagre den der).
 */
export function Lagremerke({ status, topp, onTrykk }: { status: Lagrestatus; topp: number; onTrykk: () => void }) {
  if (!status) return null;
  const ulagret = status === 'ikke-lagret' || status === 'ikke-på-enheten';
  const tekst = STATUSTEKST[status];
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: topp, left: 12 }}>
      <Glass interaktiv rund={17}>
        <Pressable onPress={onTrykk} disabled={!ulagret} accessibilityRole="button" accessibilityLabel={tekst}
          accessibilityHint={status === 'ikke-lagret' ? 'Lagrer i Skjold Drive' : status === 'ikke-på-enheten' ? 'Lagrer filen på enheten' : undefined}
          style={(s) => [{ height: 34, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 13 }, s.pressed && { opacity: 0.7 }]}>
          {status === 'lagrer' ? <ActivityIndicator size="small" color={colors.accent} />
            : status === 'lagret' ? <RIkon navn="ferdig" size={16} color={colors.ok} strek={2.4} />
              : <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }} />}
          <T size={13.5} weight="semibold" color={ulagret ? colors.text : colors.dim}>{tekst}</T>
          {ulagret ? <T size={13.5} weight="semibold" color={colors.accent}>Lagre</T> : null}
        </Pressable>
      </Glass>
    </View>
  );
}

export interface Dialogvalg { tittel: string; onPress: () => void; hoved?: boolean; fare?: boolean }

/**
 * Et lite valg i glass midt på skjermen («Lagre endringene?», «Lagre filen på enheten?»). Egen tegning, så den ser
 * lik ut på iPhone, Android og web (systemets varsler gjør ikke det, og finnes ikke på web).
 * Demping og dialog toner inn; dialogen vokser fra 0,96 (docs/bevegelse.md). `lukker`: på vei ut.
 */
export function Valgdialog({ tittel, tekst, valg, onAvbryt, opptatt, lukker }: { tittel: string; tekst: string; valg: Dialogvalg[]; onAvbryt: () => void; opptatt?: boolean; lukker?: boolean }) {
  const inn = useRef(new Animated.Value(0)).current;
  const reduser = useReduserBevegelse();
  useEffect(() => { (lukker ? tonUt : tonInn)(inn, VARIGHET.middels).start(); }, [lukker]);
  return (
    <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 20 }]} pointerEvents={lukker ? 'none' : 'auto'}>
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { opacity: inn }]}>
        <Pressable trykk={false} haptikk={false} onPress={onAvbryt} accessibilityLabel="Avbryt" style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
      </Animated.View>
      <Animated.View style={{ width: '100%', maxWidth: 380, opacity: inn, transform: reduser ? [] : [{ scale: inn.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>
      <Glass rund={30} style={{ width: '100%', padding: 20, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <T size={19} weight="bold" style={{ flex: 1, letterSpacing: -0.3 }} accessibilityRole="header">{tittel}</T>
          <RundGlass ikon="lukk" etikett="Avbryt" onPress={onAvbryt} size={36} strek={2.2} />
        </View>
        <T size={14.5} color={colors.dim} style={{ lineHeight: 21 }}>{tekst}</T>
        <View style={{ gap: 8, marginTop: 4 }}>
          {valg.map((v) => (
            <Pressable key={v.tittel} onPress={v.onPress} disabled={opptatt} accessibilityRole="button" accessibilityLabel={v.tittel}
              style={(s) => [{ height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8,
                backgroundColor: v.hoved ? colors.pill : indreFlate(), opacity: opptatt ? 0.5 : 1 }, s.pressed && { opacity: 0.75 }]}>
              {v.hoved && opptatt ? <ActivityIndicator color={colors.onPill} /> : null}
              <T size={15.5} weight="semibold" color={v.hoved ? colors.onPill : v.fare ? colors.danger : colors.text}>{v.tittel}</T>
            </Pressable>
          ))}
        </View>
      </Glass>
      </Animated.View>
    </View>
  );
}
