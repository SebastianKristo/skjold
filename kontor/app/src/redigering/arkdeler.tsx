import { erIOS, Program, programfarge } from './ios';
import { Fragment, useContext, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, TextInput, StyleSheet, View } from 'react-native';
import { Pressable } from '../components/Trykk';
import {
  AVSNITTSSTILER, erPå, LISTER, nesteStørrelse, ptTekst, SKRIFTGRUPPER, skriftFra, stilFra, stilKommando, størrelseFra, størrelseHandling, synligeValg,
  TABELL_MAKS, TEKST_STILER, type Handling, type IkonId, type Meny, type Tilstander, type Valg,
} from '../logikk/redigering';
import { colors, fonts, currentScheme } from '../theme';
import { T } from '../ui';
import { indreFlate } from './glass';
import { Glidepille } from '../bevegelse';
import { Haptics } from '../haptikk';
import { RIkon } from './ikoner';
import { useSkriftprøver } from './skriftprover';

// Delene arkene nederst er bygd av (Dokument, Regneark og Presentasjon): kort, rader, knapper, lister og fargerader.
// Samme oppsett i alle tre programmene; bare innholdet er ulikt.

/** Et kort inne i arket (en lysere flate i glasset). */
export function Kort({ children }: { children: ReactNode }) {
  return <View style={{ borderRadius: 24, backgroundColor: indreFlate(), overflow: 'hidden' }}>{children}</View>;
}

export const Linje = ({ inn = 18 }: { inn?: number }) => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong, marginLeft: inn, marginRight: 18 }} />;

/** Liten grå overskrift over et kort. */
export const Overskrift = ({ children }: { children: string }) => (
  <T size={14} weight="semibold" color={colors.dim} style={{ marginLeft: 6 }} accessibilityRole="header">{children}</T>
);

const RUND = 14;

/** Én knapp i en rad av like knapper (F, K, U, justering …). Radene er delt i like felt, med runde ytterkanter. */
export function Knapp({ ikon, etikett, aktiv, onPress, først, sist }: { ikon: IkonId; etikett: string; aktiv?: boolean; onPress: () => void; først?: boolean; sist?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={etikett} accessibilityState={{ selected: aktiv }}
      style={(s) => [{
        flex: 1, minWidth: 44, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: aktiv ? colors.accentSoft : indreFlate(),
        borderTopLeftRadius: først ? RUND : 4, borderBottomLeftRadius: først ? RUND : 4, borderTopRightRadius: sist ? RUND : 4, borderBottomRightRadius: sist ? RUND : 4,
      }, s.pressed && { opacity: 0.6 }]}>
      <RIkon navn={ikon} size={22} color={aktiv ? colors.accentDeep : colors.text} />
    </Pressable>
  );
}

/** En rad med knapper, rett i arket (uten kort rundt). */
export function Knapperad({ knapper, tilstander, onHandling }: {
  knapper: { kommando?: string; handling?: Handling; ikon: IkonId; etikett: string; aktiv?: string | true }[];
  tilstander: Tilstander;
  onHandling: (h: Handling) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 2 }}>
      {knapper.map((k, i) => {
        const kommando = k.kommando ?? (k.handling?.type === 'uno' ? k.handling.kommando : undefined);
        const aktiv = k.aktiv === true ? kommando : k.aktiv;
        return (
          <Knapp key={k.etikett} ikon={k.ikon} etikett={k.etikett} aktiv={aktiv ? erPå(tilstander, aktiv) : false} først={i === 0} sist={i === knapper.length - 1}
            onPress={() => { const h = k.handling ?? (k.kommando ? { type: 'uno' as const, kommando: k.kommando } : undefined); if (h) onHandling(h); }} />
        );
      })}
    </View>
  );
}

/** En liste å velge fra (stil, skrift), med hake ved det som gjelder nå. `prøve` tegner navnet slik det blir seende ut. */
export function Liste({ valg, valgt, onVelg, prøve }: {
  valg: { id: string; tittel: string }[]; valgt: string | null; onVelg: (id: string) => void; prøve?: (v: { id: string; tittel: string }) => ReactNode;
}) {
  return (
    <Kort>
      {valg.map((v, i) => {
        const på = valgt === v.tittel || valgt === v.id;
        return (
          <Fragment key={v.id}>
            {i > 0 ? <Linje /> : null}
            <Pressable onPress={() => onVelg(v.id)} accessibilityRole="button" accessibilityLabel={v.tittel} accessibilityState={{ selected: på }}
              style={(s) => [{ minHeight: 52, paddingVertical: 8, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center' }, (på || s.pressed) && { backgroundColor: colors.accentSoft }]}>
              <View style={{ flex: 1 }}>{prøve ? prøve(v) : <T size={16} numberOfLines={1}>{v.tittel}</T>}</View>
              {på ? <RIkon navn="ferdig" size={19} color={colors.accent} strek={2.2} /> : null}
            </Pressable>
          </Fragment>
        );
      })}
    </Kort>
  );
}

/** Skriftene i grupper, hvert navn i sin egen skrift. */
export function Skriftliste({ valgt, onVelg }: { valgt: string | null; onVelg: (navn: string) => void }) {
  const familie = useSkriftprøver();
  const [søk, setSøk] = useState('');
  const filter = søk.trim().toLowerCase();
  // Vis valgt skrift med én gang, også når den ligger langt nede i listen.
  const grupper = SKRIFTGRUPPER.map((g) => ({
    tittel: g.tittel,
    skrifter: g.skrifter.filter((s) => s !== valgt && s.toLowerCase().includes(filter)),
  }));
  if (valgt && valgt.toLowerCase().includes(filter) && SKRIFTGRUPPER.some((g) => g.skrifter.includes(valgt))) {
    grupper.unshift({ tittel: 'Valgt skrift', skrifter: [valgt] });
  }
  return (
    <>
      {erIOS && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: indreFlate(), borderRadius: 15, paddingHorizontal: 12 }}>
          <RIkon navn="finn" size={20} color={colors.dim} />
          <TextInput value={søk} onChangeText={setSøk} accessibilityLabel="Søk etter skrift" placeholder="Søk etter skrift"
            autoCorrect={false} autoCapitalize="none" returnKeyType="search" keyboardAppearance={currentScheme()}
            placeholderTextColor={colors.dim} style={{ flex: 1, minHeight: 46, fontFamily: fonts.regular, color: colors.text, fontSize: 16 }} />
          {!!søk && <Pressable accessibilityRole="button" accessibilityLabel="Tøm søket" onPress={() => setSøk('')}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <RIkon navn="lukk" size={18} color={colors.dim} />
          </Pressable>}
        </View>
      )}
      {!grupper.some(g => g.skrifter.length) && <T color={colors.dim}>Ingen skrifter funnet.</T>}
      {grupper.filter((g) => g.skrifter.length).map((g) => (
        <Fragment key={g.tittel}>
          <Overskrift>{g.tittel}</Overskrift>
          <Liste valg={g.skrifter.map((s) => ({ id: s, tittel: s }))} valgt={valgt} onVelg={onVelg}
            prøve={(v) => <T size={18} numberOfLines={1} style={{ fontFamily: familie(v.id) }}>{v.tittel}</T>} />
        </Fragment>
      ))}
    </>
  );
}

/** Slik stilene ser ut i dokumentet, i samme forhold som på siden. */
const STILPRØVE: Record<string, { size: number; weight?: 'medium' | 'semibold' | 'bold'; mono?: boolean; dempet?: boolean; sitat?: boolean }> = {
  Title: { size: 24, weight: 'bold' }, Subtitle: { size: 17, dempet: true }, 'Heading 1': { size: 21, weight: 'bold' }, 'Heading 2': { size: 18.5, weight: 'semibold' },
  'Heading 3': { size: 16, weight: 'semibold' }, 'Text body': { size: 16 }, Quotations: { size: 16, sitat: true, dempet: true }, 'Preformatted Text': { size: 15, mono: true },
};

export function Stilprøve({ stil, tittel, farge }: { stil: string; tittel: string; farge?: string }) {
  const p = STILPRØVE[stil] ?? { size: 16 };
  const tekst = <T size={p.size} weight={p.weight} mono={p.mono} color={farge ?? (p.dempet ? colors.dim : colors.text)} numberOfLines={1}>{tittel}</T>;
  if (!p.sitat) return tekst;
  return <View style={{ borderLeftWidth: 3, borderLeftColor: colors.accentDeep, paddingLeft: 10 }}>{tekst}</View>;
}

/** Fliser: ikonet over navnet, fire i bredden (Sett inn). */
export function Fliser({ valg, onValg }: { valg: Valg[]; onValg: (v: Valg) => void }) {
  const farge = programfarge(useContext(Program));
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 8 }}>
      {valg.map((v) => (
        <View key={v.id} style={{ width: '25%', minWidth: 76, flexGrow: 1, paddingHorizontal: 4 }}>
          <Pressable onPress={() => onValg(v)} accessibilityRole="button" accessibilityLabel={v.tittel}
            style={(s) => [{ minHeight: 80, borderRadius: erIOS ? 18 : 12, paddingTop: 14, paddingBottom: 8, paddingHorizontal: 1, alignItems: 'center', gap: 7, backgroundColor: indreFlate() }, s.pressed && { backgroundColor: colors.accentSoft }]}>
            <RIkon navn={v.ikon} size={26} color={v.ikon === 'slett' ? colors.danger : erIOS ? farge : colors.text} />
            <T size={12} weight="medium" numberOfLines={2} style={{ textAlign: 'center', lineHeight: 14.5 }}>{v.tittel}</T>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

/** Tabellvelgeren: trykk på ruten nederst til høyre i tabellen du vil ha. */
export function Tabellvelger({ onVelg }: { onVelg: (kolonner: number, rader: number) => void }) {
  const [vist, setVist] = useState({ k: 2, r: 3 });
  return (
    <Kort>
      <View style={{ padding: 16, gap: 12 }}>
        <T size={16} weight="semibold" style={{ textAlign: 'center' }}>{`${vist.k} × ${vist.r}`}</T>
        <ScrollView horizontal keyboardShouldPersistTaps="always" contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ flex: 1, gap: 4, minWidth: TABELL_MAKS.kolonner * 48 - 4 }}>
            {Array.from({ length: TABELL_MAKS.rader }, (_, r) => (
              <View key={r} style={{ flexDirection: 'row', gap: 4 }}>
                {Array.from({ length: TABELL_MAKS.kolonner }, (_, k) => {
                  const med = k < vist.k && r < vist.r;
                  return (
                    <Pressable key={k} onPressIn={() => setVist({ k: k + 1, r: r + 1 })} onPress={() => onVelg(k + 1, r + 1)}
                      accessibilityRole="button" accessibilityLabel={`${k + 1} kolonner og ${r + 1} rader`}
                      style={{ flex: 1, height: 44, borderRadius: 8, borderWidth: 1, borderColor: med ? colors.accent : colors.faint, backgroundColor: med ? colors.accentSoft : 'transparent' }} />
                  );
                })}
              </View>
            ))}
          </View>
        </ScrollView>
        <T size={13} color={colors.dim} style={{ textAlign: 'center' }}>Kolonner bortover, rader nedover</T>
      </View>
    </Kort>
  );
}

/** En rad i et kort: ikon, tittel (og undertekst), › for en underside eller hake for en bryter. */
/** `valgt`: hake til høyre (arket som vises nå). */
export function Rad({ v, på, valgt, onPress, foran }: { v: Valg; på?: boolean; valgt?: boolean; onPress: () => void; foran?: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={v.undertekst ? `${v.tittel}. ${v.undertekst}` : v.tittel}
      accessibilityState={v.bryter ? { checked: !!på } : valgt !== undefined ? { selected: valgt } : undefined}
      style={(s) => [{ minHeight: 54, paddingVertical: v.undertekst ? 9 : 0, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 18 }, s.pressed && { backgroundColor: colors.accentSoft }]}>
      {foran ?? <RIkon navn={v.ikon} size={23} color={colors.text} />}
      <View style={{ flex: 1 }}>
        <T size={16.5} mono={/^[A-ZÆØÅ]{2,}$/.test(v.tittel)}>{v.tittel}</T>
        {v.undertekst ? <T size={13} color={colors.dim} numberOfLines={1}>{v.undertekst}</T> : null}
      </View>
      {v.undermeny ? <RIkon navn="pil" size={16} color={colors.faint} /> : null}
      {(v.bryter && på) || valgt ? <RIkon navn="ferdig" size={19} color={colors.accent} strek={2.2} /> : null}
    </Pressable>
  );
}

/**
 * Gruppene i en meny som kort med rader (Sett inn, Ark, Lysbilde …). Valg med undermeny åpner en underside i arket
 * (`onUnder`). Valg motoren ikke kan gjøre, er tatt bort.
 */
export function ValgKort({ meny, evne, tilstander, onHandling, onUnder, foran }: {
  meny: Meny;
  evne: { bro: boolean; mobil: boolean };
  tilstander: Tilstander;
  onHandling: (h: Handling) => void;
  onUnder?: (v: Valg) => void;
  foran?: (v: Valg) => ReactNode;
}) {
  return (
    <>
      {synligeValg(meny, evne).map((g, gi) => (
        <Kort key={gi}>
          {g.map((v, i) => (
            <Fragment key={v.id}>
              {i > 0 ? <Linje inn={62} /> : null}
              <Rad v={v} på={v.bryter ? erPå(tilstander, v.bryter) : false} foran={foran?.(v)}
                onPress={() => { if (v.undermeny) onUnder?.(v); else if (v.handling) onHandling(v.handling); }} />
            </Fragment>
          ))}
        </Kort>
      ))}
    </>
  );
}

/** Fargeprøver på rad (tekstfarge, fyll, linje). `null` er «automatisk» eller «ingen» (en strek over). */
export function Fargerad({ farger, etikett, onVelg }: { farger: { id: string; tittel: string; farge: string | null }[]; etikett: string; onVelg: (farge: string | null) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ paddingHorizontal: 10, gap: 2, height: 58, alignItems: 'center' }}>
      {farger.map((f) => (
        <Pressable key={f.id} onPress={() => onVelg(f.farge)} accessibilityRole="button" accessibilityLabel={`${etikett}: ${f.tittel}`} style={(s) => ({ opacity: s.pressed ? 0.7 : 1 })}>
          <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: f.farge ?? 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {f.farge ? null : <View style={{ width: 26, height: 2, backgroundColor: colors.danger, transform: [{ rotate: '-45deg' }] }} />}
            </View>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Skriften (navnet i sin egen skrift) og størrelsen på én rad, og F/K/U/S under. Likt i Dokument, Regneark og Presentasjon. */
export function SkriftKort({ tilstander, onHandling, onSkrift, onFlere }: {
  tilstander: Tilstander; onHandling: (h: Handling) => void; onSkrift: () => void; onFlere?: () => void;
}) {
  const familie = useSkriftprøver();
  const pt = størrelseFra(tilstander);
  const skrift = skriftFra(tilstander);
  const steg = (retning: 1 | -1) => {
    // Kjent størrelse: neste trinn. Ukjent (blandet utvalg): motorens egen «større/mindre».
    if (pt) onHandling(størrelseHandling(nesteStørrelse(pt, retning)));
    else onHandling({ type: 'uno', kommando: retning > 0 ? '.uno:Grow' : '.uno:Shrink' });
  };
  const stegKnapp = (retning: 1 | -1) => (
    <Pressable onPress={() => steg(retning)} accessibilityRole="button" accessibilityLabel={retning > 0 ? 'Større tekst' : 'Mindre tekst'} hitSlop={2}
      style={(s) => [{ width: 44, height: 48, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.5 }]}>
      <T size={20} weight="semibold">{retning > 0 ? '+' : '−'}</T>
    </Pressable>
  );
  const antall = TEKST_STILER.length + (onFlere ? 1 : 0);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable onPress={onSkrift} accessibilityRole="button" accessibilityLabel={`Skrift: ${skrift ?? 'velg'}`}
          style={(s) => [{ flex: 1, height: 48, borderRadius: RUND, paddingLeft: 16, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: indreFlate() }, s.pressed && { opacity: 0.7 }]}>
          <T size={17} numberOfLines={1} style={{ flex: 1, fontFamily: familie(skrift) }}>{skrift ?? 'Velg skrift'}</T>
          <RIkon navn="pil" size={16} color={colors.dim} />
        </Pressable>
        <View style={{ flexDirection: 'row', height: 48, borderRadius: RUND, backgroundColor: indreFlate(), alignItems: 'center' }}>
          {stegKnapp(-1)}
          <T size={15} weight="semibold" style={{ minWidth: 44, textAlign: 'center' }} accessibilityLabel={pt ? `${pt} punkt` : 'Ukjent størrelse'}>{pt ? ptTekst(pt) : '—'}</T>
          {stegKnapp(1)}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 2 }}>
        {TEKST_STILER.map((k, i) => (
          <Knapp key={k.id} ikon={k.ikon} etikett={k.etikett} aktiv={k.aktiv ? erPå(tilstander, k.aktiv) : false} først={i === 0} sist={i === antall - 1} onPress={() => k.handling && onHandling(k.handling)} />
        ))}
        {onFlere ? <Knapp ikon="mer" etikett="Flere tekstvalg" sist onPress={onFlere} /> : null}
      </View>
    </View>
  );
}

/** Avsnittsstilene på rad øverst i Tekst-arket, tegnet slik de blir seende ut. Pilen til slutt viser alle. */
export function Stilrad({ tilstander, onHandling, onAlle }: { tilstander: Tilstander; onHandling: (h: Handling) => void; onAlle: () => void }) {
  const nå = stilFra(tilstander);
  const rull = useRef<ComponentRef<typeof ScrollView> | null>(null);
  return (
    <ScrollView ref={rull} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" style={{ marginHorizontal: -16 }}
      contentContainerStyle={{ paddingHorizontal: 16, gap: 8, alignItems: 'center' }}>
      {AVSNITTSSTILER.map((s) => {
        const på = nå === s.tittel;
        return (
          <Pressable key={s.stil} onPress={() => onHandling({ type: 'uno', kommando: stilKommando(s.stil) })} accessibilityRole="button" accessibilityLabel={`Avsnittsstil: ${s.tittel}`} accessibilityState={{ selected: på }}
            onLayout={(e) => { if (på) rull.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 60), animated: false }); }}
            style={(t) => [{ height: 54, borderRadius: RUND, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: på ? colors.accent : indreFlate() }, t.pressed && { opacity: 0.7 }]}>
            <Stilprøve stil={s.stil} tittel={s.tittel} farge={på ? colors.onAccent : undefined} />
          </Pressable>
        );
      })}
      <Pressable onPress={onAlle} accessibilityRole="button" accessibilityLabel="Alle avsnittsstilene"
        style={(t) => [{ height: 54, width: 48, borderRadius: RUND, alignItems: 'center', justifyContent: 'center', backgroundColor: indreFlate() }, t.pressed && { opacity: 0.7 }]}>
        <RIkon navn="pil" size={18} color={colors.dim} />
      </Pressable>
    </ScrollView>
  );
}

/** Fanene øverst i Format-arket (Tekst / Celle / Tall, Tekst / Form / Lysbilde): en kapsel med det valgte lyst. */
export function Faner<F extends string>({ valg, verdi, onEndre }: { valg: { id: F; tittel: string }[]; verdi: F; onEndre: (f: F) => void }) {
  const farge = programfarge(useContext(Program));
  const valgtFlate = currentScheme() === 'dark' ? 'rgba(255,255,255,0.17)' : '#ffffff';
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', height: 50, borderRadius: 25, padding: 3, backgroundColor: indreFlate() }}>
      {/* Den lyse flaten glir til fanen du velger. */}
      <Glidepille antall={valg.length} valgt={valg.findIndex((v) => v.id === verdi)} innrykk={3} farge={valgtFlate} rund={19} />
      {valg.map((v) => {
        const på = v.id === verdi;
        return (
          <Pressable key={v.id} onPress={() => { if (!på) void Haptics.selectionAsync(); onEndre(v.id); }} accessibilityRole="tab" accessibilityState={{ selected: på }} accessibilityLabel={v.tittel}
            style={(s) => [{ flex: 1, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.7 }]}>
            <T size={14.5} weight={på ? 'semibold' : 'medium'} color={på ? (erIOS ? farge : colors.text) : colors.dim}>{v.tittel}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Lister og innrykk (Dokument og Presentasjon). */
export const listeKnapper = LISTER.map((l) => ({ kommando: l.kommando, ikon: l.ikon, etikett: l.etikett, aktiv: l.aktiv }));

export { AVSNITTSSTILER };
