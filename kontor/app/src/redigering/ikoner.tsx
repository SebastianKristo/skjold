import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { IkonId } from '../logikk/redigering';
import { colors, fonts } from '../theme';

// Ikonene i redigeringen. Egne strektegninger i Skjold-stilen (24-rutenett, avrundede streker) og noen få tegn i
// Skjolds egne skrifter (B, I, U, ¶, Σ). Ingen ikoner fra andre.

const STI: Partial<Record<IkonId, string>> = {
  ferdig: 'M5.5 12.5l4.2 4.2 8.8-9',
  angre: 'M9 14.5 4.5 10 9 5.5M4.5 10H14a5.5 5.5 0 0 1 0 11h-3',
  gjor: 'M15 14.5 19.5 10 15 5.5M19.5 10H10a5.5 5.5 0 0 0 0 11h3',
  'sett-inn': 'M12 5v14M5 12h14',
  kommentar: 'M5 5.5h14A1.5 1.5 0 0 1 20.5 7v8.5A1.5 1.5 0 0 1 19 17h-7.5L7 20.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5zM12 8.5v5.5M9.25 11.25h5.5',
  kommentarer: 'M5 5.5h14A1.5 1.5 0 0 1 20.5 7v8.5A1.5 1.5 0 0 1 19 17h-7.5L7 20.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5zM8 9.5h8M8 13h5',
  // En malerull (formatpanelet).
  format: 'M5.5 4.5h10a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1zM16.5 7h2.5a.5.5 0 0 1 .5.5v4a.5.5 0 0 1-.5.5h-8v3M9.5 15h3v5.5h-3z',
  mer: 'M6 12h.01M12 12h.01M18 12h.01',
  del: 'M12 14.5V4M8.5 7.5 12 4l3.5 3.5M8 10.5H6.5a1 1 0 0 0-1 1V19a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-7.5a1 1 0 0 0-1-1H16',
  pil: 'm9.5 6 6 6-6 6',
  tilbake: 'M14.5 5.5 8 12l6.5 6.5',
  venstre: 'M4.5 6.5h15M4.5 10.5h9M4.5 14.5h15M4.5 18.5h9',
  midt: 'M4.5 6.5h15M7.5 10.5h9M4.5 14.5h15M7.5 18.5h9',
  hoyre: 'M4.5 6.5h15M10.5 10.5h9M4.5 14.5h15M10.5 18.5h9',
  blokk: 'M4.5 6.5h15M4.5 10.5h15M4.5 14.5h15M4.5 18.5h15',
  liste: 'M10 7h9.5M10 12h9.5M10 17h9.5M4.5 7h1.5M4.5 12h1.5M4.5 17h1.5',
  punkt: 'M10 7h9.5M10 12h9.5M10 17h9.5M4.6 7h1.3M4.6 12h1.3M4.6 17h1.3M5.25 6.35v1.3M5.25 11.35v1.3M5.25 16.35v1.3',
  nummer: 'M10.5 7h9M10.5 12h9M10.5 17h9M4.5 5.5 6 4.75V9M4.5 12.2c.3-1 2.6-1 2.4.4-.1.7-1.4 1.6-2.4 2.9h2.6',
  fyll: 'M12 4.5c2.6 3.2 5 6 5 8.7a5 5 0 0 1-10 0c0-2.7 2.4-5.5 5-8.7zM4.5 20.5h15',
  rad: 'M4.5 5.5h15v6h-15zM4.5 15h7M4.5 19h7M17 14v6M14 17h6',
  kolonne: 'M5.5 4.5h6v15h-6zM15 4.5v6M19 4.5v6M17 14v6M14 17h6',
  lysbilde: 'M4.5 6h15A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5v-9A1.5 1.5 0 0 1 4.5 6zM12 9.25v5.5M9.25 12h5.5',
  tekst: 'M5.5 7V5h13v2M12 5v14M9.5 19h5',
  eksport: 'M13.5 3.5H7a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V8M13.5 3.5 18 8h-4.5zM12 17.5v-6.5M9.5 13.5 12 11l2.5 2.5',
  'skriv-ut': 'M7 9V4.5h10V9M7 16.5H5a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-2M7.5 13.5h9v7h-9z',
  skjerm: 'M8 3.5h8A1.5 1.5 0 0 1 17.5 5v14a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 19V5A1.5 1.5 0 0 1 8 3.5zM9.5 8h5M9.5 11.5h5M9.5 15h3',
  valg: 'M4.5 7h9M17.5 7h2M4.5 17h2M10.5 17h9M15.5 4.75v4.5M8.5 14.75v4.5',
  finn: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.3 15.3 20 20',
  spill: 'M8 5.5v13l10.5-6.5z',
  frys: 'M12 3.5v17M4.6 7.75l14.8 8.5M4.6 16.25l14.8-8.5M10 4.75l2 1.75 2-1.75M10 19.25l2-1.75 2 1.75',
  rutenett: 'M4.5 4.5h15v15h-15zM4.5 9.5h15M4.5 14.5h15M9.5 4.5v15M14.5 4.5v15',
  notater: 'M6 4.5h12a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM8.5 9h7M8.5 12.5h7M8.5 16h4',
  tabell: 'M4.5 5.5h15v13h-15zM4.5 10h15M4.5 14.25h15M11 10v8.5',
  bilde: 'M5 5h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4.5 15.5l4-4 4 4 2.5-2.5 4.5 4.5M15.5 9.25h.01',
  diagram: 'M6 19.5v-7M10.5 19.5V5.5M15 19.5v-5M19.5 19.5V9M3.5 19.5h17',
  lenke: 'M10 14a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1M14 10a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1',
  sideskift: 'M6.5 3.5v5h11v-5M6.5 20.5v-5h11v5M3.5 12h2.5M9 12h2.5M14.5 12h2.5M20 12h.5',
  linjeskift: 'M19 5.5v6a2 2 0 0 1-2 2H6M9.5 10 6 13.5 9.5 17',
  spor: 'M4.5 19.5l1-4L15.8 5.2a2 2 0 0 1 2.9 2.9L8.5 18.5zM13 20.5h6.5',
  stavekontroll: 'M4.5 15.5 8 6l3.5 9.5M5.7 12.3h4.6M13.5 15.5l2.5 2.5 4.5-5',
  side: 'M7 3.5h10a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1zM9 7h6M9 17h6',
  egenskaper: 'M12 8h.01M11 12h1v5h1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  filter: 'M4.5 5.5h15l-6 7v6l-3-1.5v-4.5z',
  slett: 'M5 7h14M10 7V5h4v2M7 7l1 12.5h8L17 7',
  kopi: 'M8.5 8.5h10v11h-10zM5.5 15.5v-11h10',
  figur: 'M5 4.5h7.5a.5.5 0 0 1 .5.5v7.5a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5zM16 11.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z',
  regn: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4',
  sorter: 'M8 4.5v15M4.5 16 8 19.5l3.5-3.5M14 7h6M14 12h4.5M14 17h3',
};

/** Tegn i Skjolds egne skrifter. */
const TEGN: Partial<Record<IkonId, { t: string; vekt?: string; mono?: boolean; kursiv?: boolean; strek?: boolean; skala?: number }>> = {
  fet: { t: 'B', vekt: fonts.bold },
  kursiv: { t: 'I', vekt: fonts.semibold, kursiv: true },
  understrek: { t: 'U', vekt: fonts.semibold, strek: true },
  avsnitt: { t: '¶', vekt: fonts.semibold },
  tall: { t: '1,0', mono: true, skala: 0.62 },
  storre: { t: 'A+', vekt: fonts.semibold, skala: 0.7 },
  mindre: { t: 'A−', vekt: fonts.semibold, skala: 0.62 },
  ordtelling: { t: '#', vekt: fonts.semibold },
  sum: { t: 'Σ', vekt: fonts.semibold },
  funksjon: { t: 'fx', mono: true, skala: 0.7 },
};

export function RIkon({ navn, size = 22, color = colors.text, strek = 1.7 }: { navn: IkonId; size?: number; color?: string; strek?: number }) {
  const tegn = TEGN[navn];
  if (tegn) {
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Text
          allowFontScaling={false}
          style={{
            fontFamily: tegn.mono ? fonts.monoMedium : tegn.vekt,
            fontSize: size * (tegn.skala ?? 0.82),
            lineHeight: size,
            color,
            textDecorationLine: tegn.strek ? 'underline' : 'none',
            transform: tegn.kursiv ? [{ skewX: '-12deg' }] : undefined,
          }}
        >
          {tegn.t}
        </Text>
      </View>
    );
  }
  // Prikkene i «mer» tegnes med tykkere strek (runde ender blir prikker).
  const bredde = navn === 'mer' ? 3 : strek;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={bredde} strokeLinecap="round" strokeLinejoin="round">
      <Path d={STI[navn] ?? STI['sett-inn']!} />
    </Svg>
  );
}
