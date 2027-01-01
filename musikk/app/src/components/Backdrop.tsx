import { useEffect, useState } from 'react';
import { bildeFarge } from '../musikkvalg';
import { useFarger } from '../tema';
import { Platform, StyleSheet, View } from 'react-native';
import { Image, type ImageTransition } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { offline } from '../offline';
import { api } from '../api';
import { placeholderColor } from '../theme';

/**
 * Fargen fra omslaget som glir over i bakgrunnen øverst på siden (Spotify). `sharp` viser bildet
 * skarpt i stedet (artistbilde øverst, som i YT Music).
 */
export function Backdrop({ coverId, image, seed, height, sharp, overgang = 0 }: { coverId?: string; image?: string; seed: string; height: number; sharp?: boolean; overgang?: ImageTransition | number }) {
  const colors = useFarger();
  // På iOS ligger forlengelsen bak rullefeltet slik at oppdateringsindikatoren er synlig.
  const bleed = sharp && Platform.OS === 'ios' ? 0 : BLEED;
  // Gradienten går over hele flaten; f() gjør om en plass i selve bildet til en plass i hele flaten.
  const f = (x: number) => (bleed + x * height) / (bleed + height);
  const local = !image && coverId ? offline.localCover(coverId) : undefined;
  const [loaded,setLoaded] = useState('');
  const [tint,setTint] = useState<{key:string;hex:string}>();
  const preview = sharp && !local ? (image ? api.imageUrl(image,300) : coverId ? api.coverUrl(coverId,300) : undefined) : undefined;
  const uri = local ?? (image ? api.imageUrl(image, sharp ? 900 : 300) : coverId ? api.coverUrl(coverId, sharp ? 900 : 300) : undefined);
  const cacheKey = preview && api.imageKey(preview);
  useEffect(() => {
    if (!cacheKey || cacheKey !== loaded || Platform.OS === 'web') return;
    let alive = true;
    void Image.readFromCacheAsync(cacheKey).then(async img => {
      if (!img || !alive) return;
      const hex = bildeFarge(await Image.generateBlurhashAsync(img,[1,1]) ?? '');
      if (alive && hex) setTint({key:cacheKey,hex});
    }).catch(()=>{});
    return () => { alive=false; };
  },[cacheKey,loaded]);
  return (
    // Strekker seg langt over og ut på sidene: på iPad legger iOS luft rundt innholdet (fanelinja øverst,
    // sidemenyen), og der skal fargen fortsette i stedet for at en annen farge vises.
    <View pointerEvents="none" style={[s.wrap, { top: -bleed, height: height + bleed }]}>
      {/* Utenfor selve bildet: uskarp versjon av bildet, så fargene fortsetter sømløst. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: placeholderColor(seed), opacity: 0.85 }]} />
      {preview && preview !== uri ? <Image onLoad={() => setLoaded(api.imageKey(preview))} source={{uri:preview,cacheKey:api.imageKey(preview)}} recyclingKey={api.imageKey(preview)}
        style={StyleSheet.absoluteFill} blurRadius={22} contentFit="cover" cachePolicy="memory-disk" /> : null}
      {uri && bleed > 0 && (sharp || Platform.OS === 'web') ? <Image source={{ uri, cacheKey: api.imageKey(uri) }} cachePolicy="memory-disk" style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.5 }] }]} blurRadius={Platform.OS === 'android' ? 25 : 80} contentFit="cover" transition={overgang} /> : null}
      {/* Selve bildet: én flate helt fra toppen (også bak fanelinja og tilbakeknappen på iPad), uten skjøt. */}
      {/* Over hele flaten (også de 60 px utenfor skjermen), så det ikke blir en stripe/skjøt i kantene. */}
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: height + bleed, overflow: 'hidden' }}>
        {uri ? (
          <Image priority={sharp ? "high" : "normal"}
            source={{ uri, cacheKey: api.imageKey(uri) }} cachePolicy="memory-disk"
            style={[StyleSheet.absoluteFill, sharp ? { top: bleed } : { transform: [{ scale: 1.5 }] }]}
            blurRadius={sharp ? 0 : Platform.OS === 'android' ? 25 : 80}
            contentFit="cover"
            contentPosition="top"
            transition={overgang}
          />
        ) : null}
      </View>
      {tint && tint.key === cacheKey ? <LinearGradient colors={[tint.hex+'00',tint.hex+'66']} style={StyleSheet.absoluteFill} /> : null}
      <LinearGradient
        colors={colors.lys ? (sharp ? [colors.bg + '44', colors.bg + '44', colors.bg + '30', colors.bg + 'E6', colors.bg] : [colors.bg + 'AC', colors.bg + 'AC', colors.bg + 'D0', colors.bg]) : sharp ? [colors.bg + '26', colors.bg + '26', colors.bg + '0D', colors.bg + 'BF', colors.bg] : [colors.bg + '33', colors.bg + '33', colors.bg + '8C', colors.bg]}
        locations={sharp ? [0, f(0), f(0.35), f(0.8), 1] : [0, f(0), f(0.55), 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

export function ArtistForlengelse({ image, coverId, height }: { image?: string; coverId?: string; height: number }) {
  const colors = useFarger();
  const uri = image ? api.imageUrl(image, 900) : coverId ? offline.localCover(coverId) ?? api.coverUrl(coverId, 900) : undefined;
  if (!uri) return null;
  return (
    <View pointerEvents="none" style={[s.wrap, { top: 0, height, backgroundColor: colors.bg }]}>
      <Image source={{ uri, cacheKey: api.imageKey(uri) }} cachePolicy="memory-disk" style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" blurRadius={16} />
      <LinearGradient colors={colors.lys ? [colors.bg + 'B0', colors.bg + 'C0', colors.bg] : ['rgba(0,0,0,0.42)', 'rgba(0,0,0,0.18)', colors.bg]} style={StyleSheet.absoluteFill} />
    </View>
  );
}

const BLEED = 500;

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: -60, right: -60, overflow: 'hidden' },
});
