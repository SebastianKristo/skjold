import { useFonts } from 'expo-font';
import { fonts } from '../theme';

// Skriftlista viser hvert navn i sin egen skrift. Filene er små utdrag (bokstavene og tallene) av skriftene i
// motoren, laget til dette; dokumentet tegnes fortsatt av motoren. Lastes først når arket åpnes.
const FILER = {
  'prove-carlito': require('../../assets/skriftprover/carlito.ttf'),
  'prove-inter': require('../../assets/skriftprover/inter.ttf'),
  'prove-ibm-plex-sans': require('../../assets/skriftprover/ibm-plex-sans.ttf'),
  'prove-lato': require('../../assets/skriftprover/lato.ttf'),
  'prove-open-sans': require('../../assets/skriftprover/open-sans.ttf'),
  'prove-roboto': require('../../assets/skriftprover/roboto.ttf'),
  'prove-noto-sans': require('../../assets/skriftprover/noto-sans.ttf'),
  'prove-karla': require('../../assets/skriftprover/karla.ttf'),
  'prove-rubik': require('../../assets/skriftprover/rubik.ttf'),
  'prove-liberation-sans': require('../../assets/skriftprover/liberation-sans.ttf'),
  'prove-caladea': require('../../assets/skriftprover/caladea.ttf'),
  'prove-liberation-serif': require('../../assets/skriftprover/liberation-serif.ttf'),
  'prove-ibm-plex-serif': require('../../assets/skriftprover/ibm-plex-serif.ttf'),
  'prove-eb-garamond': require('../../assets/skriftprover/eb-garamond.ttf'),
  'prove-lora': require('../../assets/skriftprover/lora.ttf'),
  'prove-gelasio': require('../../assets/skriftprover/gelasio.ttf'),
  'prove-noto-serif': require('../../assets/skriftprover/noto-serif.ttf'),
  'prove-liberation-mono': require('../../assets/skriftprover/liberation-mono.ttf'),
  'prove-noto-sans-mono': require('../../assets/skriftprover/noto-sans-mono.ttf'),
  'prove-caprasimo': require('../../assets/skriftprover/caprasimo.ttf'),
  'prove-opendyslexic': require('../../assets/skriftprover/opendyslexic.ttf'),
};

/** Fontfamilien et skriftnavn skal tegnes med, når prøvene er lastet. Ukjente skrifter får appens egen. */
export function useSkriftprøver(): (navn: string | null) => string {
  const [lastet] = useFonts(FILER);
  return (navn) => {
    if (navn === 'Sora') return fonts.regular;
    if (navn === 'IBM Plex Mono') return fonts.mono;
    const id = `prove-${(navn ?? '').toLowerCase().replace(/ /g, '-')}`;
    return lastet && id in FILER ? id : fonts.regular;
  };
}
