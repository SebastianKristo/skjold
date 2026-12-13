import { Fragment, useState, type ReactNode } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '../components/Trykk';
import { Glid } from '../bevegelse';
import { Haptics } from '../haptikk';
import { filHandlinger, menyFor, synligeValg, visningsnavn, type FilRad, type IkonId, type Valg } from '../logikk/redigering';
import { filendelse, type Slag } from '../logikk/filtyper';
import { colors, currentScheme, fonts } from '../theme';
import { KontorMerke, T } from '../ui';
import { FlatKnapp, RundGlass } from './glass';
import { RIkon } from './ikoner';

/** Hva Fil-arket kan gjøre. Rediger-skjermen gjør selve jobben (lagring, motoren og Drive). */
export interface FilValg {
  /** «Lagre i Skjold Drive» av/på. `null`: Drive kan ikke slå det av (alltid på), eller filen er midlertidig. */
  autolagre: boolean | null;
  onAutolagre: () => void;
  /** Filen ligger bare midlertidig i Drive («Bare på denne enheten»). */
  midlertidig: boolean;
  /** Motoren har Skjold-broen (eksport, utskrift og kopier som fil). */
  bro: boolean;
  /** Filen har en id i Drive (nytt navn og kopi i Drive). */
  drive: boolean;
  onLagreKopi: () => void;
  /** Send en kopi eller eksporter: motoren lager filen i formatet, og delingsarket åpnes. */
  onEksport: (format: string) => void;
  onSkrivUt: () => void;
  /** Gi nytt navn. Svarer med en feilmelding, eller null når det gikk. */
  onNyttNavn: (navn: string) => Promise<string | null>;
  onEgenskaper: () => void;
  /** «Visning og flere valg»: den gamle «…»-menyen (tekststørrelse, frys, notater, dokumentvalg …). */
  onFlere: () => void;
}

type Side = 'hoved' | 'send' | 'eksport';

/**
 * Fil-arket på iPhone (⌄ ved filnavnet eller «…» øverst): et vanlig ark fra iOS med «Fil» i midten og en rund X.
 * Øverst kortet med Skjold-ikonet til programmet, navnet og filendelsen (blyanten gir filen nytt navn). Så plasseringen,
 * «Autolagre» og «Tilgjengelig frakoblet», og filhandlingene. Det motoren eller Drive ikke kan, står dempet med en kort
 * forklaring (som versjonshistorikken).
 */
export function FilArk({ åpen, slag, navn, valg, onLukk }: { åpen: boolean; slag: Slag; navn: string; valg: FilValg; onLukk: () => void }) {
  const inn = useSafeAreaInsets();
  const [side, setSideNå] = useState<Side>('hoved');
  // Undersidene (Send en kopi, Eksporter) glir inn fra høyre, og hovedsiden tilbake fra venstre.
  const [retning, setRetning] = useState(1);
  const setSide = (s: Side) => { setRetning(s === 'hoved' ? -1 : 1); setSideNå(s); };
  const [redigerer, setRedigerer] = useState(false);
  const [nytt, setNytt] = useState('');
  const [feil, setFeil] = useState('');
  const [opptatt, setOpptatt] = useState(false);
  const mørk = currentScheme() === 'dark';
  const bakgrunn = mørk ? '#141416' : '#f2f1ed';
  const gruppe = mørk ? '#212124' : '#ffffff';
  const ext = filendelse(navn);
  const tittel = visningsnavn(navn, slag);

  const lukk = () => {
    setSide('hoved');
    setRedigerer(false);
    setFeil('');
    onLukk();
  };
  const startNavn = () => {
    if (!valg.drive) return;
    setNytt(tittel);
    setFeil('');
    setRedigerer(true);
  };
  const lagreNavn = async () => {
    if (opptatt) return;
    setOpptatt(true);
    const f = await valg.onNyttNavn(nytt);
    setOpptatt(false);
    if (f) setFeil(f);
    else setRedigerer(false);
  };

  const trykkRad = (r: FilRad) => {
    if (r.av) return;
    if (r.id === 'send-kopi') setSide('send');
    else if (r.id === 'eksporter') setSide('eksport');
    else if (r.id === 'gi-navn') startNavn();
    else if (r.id === 'lagre-kopi') valg.onLagreKopi();
    else if (r.id === 'skriv-ut') valg.onSkrivUt();
    else if (r.id === 'egenskaper') valg.onEgenskaper();
  };

  let innhold: ReactNode;
  if (side === 'send') {
    // Kopien i filens eget format, eller som PDF. Delingsarket åpnes når motoren har laget filen.
    const egen = ext && ext !== 'pdf' ? ext : '';
    innhold = (
      <Gruppe farge={gruppe}>
        {egen ? <Rad ikon="send" tittel={`Som .${egen}`} undertekst="Samme format som filen" onPress={() => valg.onEksport(egen)} /> : null}
        <Rad ikon="eksport" tittel="Som PDF" undertekst="Til å lese og skrive ut" onPress={() => valg.onEksport('pdf')} />
      </Gruppe>
    );
  } else if (side === 'eksport') {
    const rader = synligeValg(menyFor('eksport', slag), { bro: valg.bro, mobil: true }).flat();
    innhold = (
      <Gruppe farge={gruppe}>
        {rader.map((v: Valg) => (
          <Rad key={v.id} ikon={v.ikon} tittel={v.tittel}
            onPress={() => { if (v.handling?.type === 'bro' && typeof v.handling.verdier?.format === 'string') valg.onEksport(v.handling.verdier.format); }} />
        ))}
      </Gruppe>
    );
  } else {
    const autoAv = valg.autolagre === null;
    innhold = (
      <>
        {/* Kortet med filen: ikonet til programmet, navnet og filendelsen, og blyanten (nytt navn). */}
        <View style={{ borderRadius: 26, backgroundColor: gruppe, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <KontorMerke app={slag} size={52} />
          {redigerer ? (
            <View style={{ flex: 1, gap: 4 }}>
              <TextInput value={nytt} onChangeText={setNytt} autoFocus selectTextOnFocus returnKeyType="done" onSubmitEditing={() => void lagreNavn()}
                keyboardAppearance={currentScheme()} accessibilityLabel="Nytt navn" placeholder="Navn" placeholderTextColor={colors.faint}
                style={{ height: 40, borderRadius: 12, paddingHorizontal: 12, backgroundColor: mørk ? '#2c2c30' : '#efeee9', fontFamily: fonts.semibold, fontSize: 16, color: colors.text }} />
              {feil ? <T size={12.5} color={colors.danger}>{feil}</T> : <T size={12.5} mono color={colors.dim}>{ext ? `.${ext}` : ''}</T>}
            </View>
          ) : (
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T size={17} weight="semibold" numberOfLines={2}>{tittel}</T>
              <T size={13.5} mono color={colors.dim}>{ext ? `.${ext}` : ''}</T>
            </View>
          )}
          {redigerer ? (
            <View style={{ flexDirection: 'row', gap: 2 }}>
              <FlatKnapp ikon="lukk" etikett="Avbryt" onPress={() => setRedigerer(false)} size={38} />
              <FlatKnapp ikon="ferdig" etikett="Lagre navnet" onPress={() => void lagreNavn()} size={38} farge={colors.accent} strek={2.3} />
            </View>
          ) : valg.drive ? (
            <FlatKnapp ikon="blyant" etikett="Gi nytt navn" onPress={startNavn} size={40} />
          ) : null}
        </View>

        <Gruppe farge={gruppe}>
          <Rad ikon="mappe" tittel={valg.midlertidig ? 'Bare på denne enheten' : 'Skjold Drive'} dempet
            undertekst={valg.midlertidig ? 'Ligger midlertidig i Skjold Drive mens du redigerer' : undefined} />
          <Rad ikon="sky" tittel="Autolagre" dempet={autoAv}
            undertekst={autoAv ? (valg.midlertidig ? 'Lagres på enheten når du lukker' : 'Lagres alltid fortløpende. Oppdater Skjold Drive for å slå det av') : undefined}
            onPress={autoAv ? undefined : valg.onAutolagre}
            høyre={<Switch value={valg.autolagre ?? !valg.midlertidig} onValueChange={() => { void Haptics.selectionAsync(); valg.onAutolagre(); }} disabled={autoAv}
              trackColor={{ true: colors.accentDeep, false: mørk ? '#3a3a3e' : '#d8d6cf' }} thumbColor={Platform.OS === 'android' ? '#ffffff' : undefined}
              ios_backgroundColor={mørk ? '#3a3a3e' : '#d8d6cf'} accessibilityLabel="Autolagre" />} />
          <Rad ikon="frakoblet" tittel="Tilgjengelig frakoblet" dempet undertekst="Ikke ennå: redigeringen skjer på serveren"
            høyre={<Switch value={false} disabled trackColor={{ true: colors.accentDeep, false: mørk ? '#3a3a3e' : '#d8d6cf' }}
              ios_backgroundColor={mørk ? '#3a3a3e' : '#d8d6cf'} accessibilityLabel="Tilgjengelig frakoblet" />} />
        </Gruppe>

        <T size={20} weight="bold" style={{ marginLeft: 6, marginTop: 6 }} accessibilityRole="header">Filhandlinger</T>
        <Gruppe farge={gruppe}>
          {filHandlinger({ bro: valg.bro, drive: valg.drive }).map((r) => (
            <Rad key={r.id} ikon={r.ikon} tittel={r.tittel} videre={r.videre} dempet={Boolean(r.av)} undertekst={r.av}
              onPress={r.av ? undefined : () => trykkRad(r)} />
          ))}
        </Gruppe>

        <Gruppe farge={gruppe}>
          <Rad ikon="valg" tittel="Visning og flere valg" videre onPress={valg.onFlere} />
        </Gruppe>
      </>
    );
  }

  const sideTittel = side === 'send' ? 'Send en kopi' : side === 'eksport' ? 'Eksporter' : 'Fil';
  return (
    <Modal visible={åpen} animationType="slide" presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'} onRequestClose={lukk}>
      <View style={{ flex: 1, backgroundColor: bakgrunn }}>
        <View style={{ height: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, marginTop: Platform.OS === 'ios' ? 6 : inn.top }}>
          <View style={{ width: 40 }}>
            {side !== 'hoved' ? <RundGlass ikon="tilbake" etikett="Tilbake" onPress={() => setSide('hoved')} size={40} /> : null}
          </View>
          <T size={17} weight="semibold" style={{ flex: 1, textAlign: 'center' }} accessibilityRole="header">{sideTittel}</T>
          <RundGlass ikon="lukk" etikett="Lukk" onPress={lukk} size={40} strek={2.2} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: inn.bottom + 24 }}>
          <Glid key={side} retning={retning} style={{ gap: 14 }}>{innhold}</Glid>
        </ScrollView>
      </View>
    </Modal>
  );
}

function Gruppe({ children, farge }: { children: ReactNode; farge: string }) {
  const barn = (Array.isArray(children) ? children : [children]).flat().filter(Boolean);
  return (
    <View style={{ borderRadius: 26, backgroundColor: farge, overflow: 'hidden' }}>
      {barn.map((b, i) => (
        <Fragment key={i}>
          {/* Skillelinja starter etter ikonet, som i lister på iOS. */}
          {i > 0 ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong, marginLeft: 58 }} /> : null}
          {b}
        </Fragment>
      ))}
    </View>
  );
}

/** Én rad (ca. 60 pt): ikon, tittel (og en kort forklaring), › eller en bryter til høyre. Dempet: grå, uten trykk. */
function Rad({ ikon, tittel, undertekst, videre, dempet, høyre, onPress }: {
  ikon: IkonId; tittel: string; undertekst?: string; videre?: boolean; dempet?: boolean; høyre?: ReactNode; onPress?: () => void;
}) {
  const farge = dempet ? colors.faint : colors.text;
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={undertekst ? `${tittel}. ${undertekst}` : tittel}
      accessibilityState={dempet ? { disabled: true } : undefined}
      style={(s) => [{ minHeight: 60, paddingVertical: undertekst ? 9 : 0, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 16 }, s.pressed && { backgroundColor: colors.accentSoft }]}>
      <RIkon navn={ikon} size={24} color={dempet ? colors.faint : colors.text} />
      <View style={{ flex: 1, gap: 2 }}>
        <T size={16.5} color={farge}>{tittel}</T>
        {undertekst ? <T size={12.5} color={colors.dim}>{undertekst}</T> : null}
      </View>
      {høyre ?? (videre ? <RIkon navn="pil" size={16} color={colors.faint} /> : null)}
    </Pressable>
  );
}
