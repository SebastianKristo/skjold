import { Platform, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '../api';
import { colors, placeholderColor } from '../theme';

/**
 * Fargen fra omslaget som glir over i bakgrunnen øverst på siden (Spotify). `sharp` viser bildet
 * skarpt i stedet (artistbilde øverst, som i YT Music).
 */
export function Backdrop({ coverId, image, seed, height, sharp }: { coverId?: string; image?: string; seed: string; height: number; sharp?: boolean }) {
  // Gradienten går over hele flaten; f() gjør om en plass i selve bildet til en plass i hele flaten.
  const f = (x: number) => (BLEED + x * height) / (BLEED + height);
  const uri = image ? api.imageUrl(image, sharp ? 900 : 300) : coverId ? api.coverUrl(coverId, sharp ? 900 : 300) : undefined;
  return (
    // Strekker seg langt over og ut på sidene: på iPad legger iOS luft rundt innholdet (fanelinja øverst,
    // sidemenyen), og der skal fargen fortsette i stedet for at en annen farge vises.
    <View pointerEvents="none" style={[s.wrap, { height: height + BLEED }]}>
      {/* Utenfor selve bildet: uskarp versjon av bildet, så fargene fortsetter sømløst. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: placeholderColor(seed), opacity: 0.85 }]} />
      {uri ? <Image source={{ uri }} style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.5 }] }]} blurRadius={Platform.OS === 'android' ? 25 : 80} contentFit="cover" transition={300} /> : null}
      {/* Selve bildet: én flate helt fra toppen (også bak fanelinja og tilbakeknappen på iPad), uten skjøt. */}
      {/* Over hele flaten (også de 60 px utenfor skjermen), så det ikke blir en stripe/skjøt i kantene. */}
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: height + BLEED, overflow: 'hidden' }}>
        {uri ? (
          <Image
            source={{ uri }}
            style={[StyleSheet.absoluteFill, sharp ? { top: BLEED } : { transform: [{ scale: 1.5 }] }]}
            blurRadius={sharp ? 0 : Platform.OS === 'android' ? 25 : 80}
            contentFit="cover"
            contentPosition="top"
            transition={300}
          />
        ) : null}
      </View>
      <LinearGradient
        colors={sharp ? ['rgba(14,11,20,0.15)', 'rgba(14,11,20,0.15)', 'rgba(14,11,20,0.05)', 'rgba(14,11,20,0.75)', colors.bg] : ['rgba(14,11,20,0.2)', 'rgba(14,11,20,0.2)', 'rgba(14,11,20,0.55)', colors.bg]}
        locations={sharp ? [0, f(0), f(0.35), f(0.8), 1] : [0, f(0), f(0.55), 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const BLEED = 500;

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: -60, right: -60, top: -BLEED, overflow: 'hidden' },
});
