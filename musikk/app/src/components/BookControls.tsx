import { lagStil, useFarger } from '../tema';
import { StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { RATES, chapterAt, clock, formatRate } from '../books';
import { tap } from '../haptics';
import { player, usePlayerValue } from '../player';
import { Icon } from './Icon';
import { showMenu } from './Menu';
import { T } from './ui';

/** Hastighet for lydbøker: 0,75–3×. */
export function rateMenu() {
  const cur = player.state.bookRate;
  showMenu({
    title: 'Hastighet',
    subtitle: 'Gjelder alle lydbøker på denne enheten',
    actions: RATES.map((r) => ({ text: formatRate(r), icon: r === cur ? 'check' as const : 'waves' as const, active: r === cur, onPress: () => player.setBookRate(r) })),
  });
}

/** Alle kapitlene, med det som spilles uthevet. */
export function chapterMenu() {
  const t = player.current;
  if (!t?.book) return;
  const pos = player.bookPosition();
  const cur = chapterAt(t.book.chapters, pos)?.index ?? -1;
  showMenu({
    title: 'Kapitler',
    subtitle: t.album ?? t.title,
    coverId: t.coverId,
    actions: t.book.chapters.map((c, i) => ({
      text: c.title || `Kapittel ${i + 1}`,
      detail: `${clock(c.startSec)} · ${clock(Math.max(0, c.endSec - c.startSec))}`,
      icon: i === cur ? 'play' as const : 'list' as const,
      active: i === cur,
      onPress: () => player.seekBook(c.startSec),
    })),
  });
}

/** Sovetimer for lydbøker: minutter eller slutten av kapitlet. */
export function bookSleepMenu() {
  const cur = player.state.sleepAt;
  const set = (v: number | 'chapter' | null) => () => player.setSleepTimer(v);
  showMenu({
    title: 'Sovetimer',
    subtitle: cur ? 'Lydboka stopper av seg selv' : 'Stopp lydboka etter en stund',
    actions: [
      ...[5, 10, 15, 30, 45, 60].map((m) => ({ text: m < 60 ? `${m} minutter` : '1 time', icon: 'moon' as const, active: false, onPress: set(m) })),
      { text: 'Slutten av kapitlet', icon: 'next' as const, active: cur === 'chapter', onPress: set('chapter') },
      ...(cur ? [{ text: 'Slå av sovetimer', icon: 'close' as const, destructive: true, onPress: set(null) }] : []),
    ],
  });
}

/** Under tidslinja for lydbøker: kapittelet som spilles, hastighet og sovetimer. */
export function BookBar() {
  const s = useStil();
  const colors = useFarger();
  const t = usePlayerValue((s) => s.queue[s.index]);
  const pos = usePlayerValue((s) => Math.floor(s.positionSec));
  const rate = usePlayerValue((s) => s.bookRate);
  const sleepAt = usePlayerValue((s) => s.sleepAt);
  if (!t?.book) return null;
  const abs = t.book.startSec + pos;
  const ch = chapterAt(t.book.chapters, abs);
  const left = Math.max(0, t.book.durationSec - abs) / rate;
  const sleepLabel = sleepAt === 'chapter' ? 'Kapittelslutt' : typeof sleepAt === 'number' ? `${Math.max(1, Math.round((sleepAt - Date.now()) / 60000))} min` : 'Sovetimer';
  return (
    <View style={s.wrap}>
      {ch ? (
        <Pressable onPress={() => { tap(); chapterMenu(); }} style={s.chapter} accessibilityRole="button" accessibilityLabel={`Kapittel ${ch.index + 1} av ${t.book.chapters.length}: ${ch.chapter.title}. Vis kapitler`}>
          <T size={11} weight="semibold" color={`rgba(${colors.blekk},0.55)`} style={{ letterSpacing: 0.6 }}>KAPITTEL {ch.index + 1} AV {t.book.chapters.length}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' }}>
            <T size={14} weight="bold" numberOfLines={1} style={{ flexShrink: 1 }}>{ch.chapter.title}</T>
            <Icon name="chevronDown" size={14} color={`rgba(${colors.blekk},0.6)`} />
          </View>
        </Pressable>
      ) : null}
      <View style={s.row}>
        <Pressable onPress={() => { tap(); rateMenu(); }} style={[s.chip, rate !== 1 && s.chipOn]} accessibilityRole="button" accessibilityLabel={`Hastighet ${formatRate(rate)}`}>
          <T size={13} weight="bold" color={rate !== 1 ? colors.accent : colors.text}>{formatRate(rate)}</T>
        </Pressable>
        <Pressable onPress={() => { tap(); bookSleepMenu(); }} style={[s.chip, sleepAt != null && s.chipOn]} accessibilityRole="button" accessibilityLabel={`Sovetimer: ${sleepLabel}`}>
          <Icon name="moon" size={14} color={sleepAt != null ? colors.accent : colors.text} />
          <T size={13} weight="semibold" color={sleepAt != null ? colors.accent : colors.text}>{sleepLabel}</T>
        </Pressable>
        <T size={12} color={`rgba(${colors.blekk},0.55)`} style={{ fontVariant: ['tabular-nums'] }}>{clock(left)} igjen</T>
      </View>
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  wrap: { alignItems: 'center', gap: 8, marginVertical: 6 },
  chapter: { alignItems: 'center', maxWidth: '100%', paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.18)` },
  chipOn: { borderColor: colors.accent, backgroundColor: `rgba(${colors.blekk},0.06)` },
}));
