import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import { AssetListScreen } from '../../../../src/components/AssetListScreen';
import type { IconName } from '../../../../src/components/Icon';
import type { Asset } from '../../../../src/types';

/** Snarveiene i Søk: nylig tatt, lagt til, sett, redigert og delt. */
const KINDS: Record<string, { title: string; icon: IconName; empty: string; text?: string; load: () => Promise<Asset[]> }> = {
  tatt: { title: 'Nylig tatt', icon: 'clock', empty: 'Ingen bilder ennå', load: () => api.search({}) },
  'lagt-til': { title: 'Nylig lagt til', icon: 'upload', empty: 'Ingenting er lagt til ennå', load: () => api.recent('added') },
  sett: { title: 'Nylig sett', icon: 'eye', empty: 'Du har ikke sett på noen bilder ennå', text: 'Bildene du åpner, dukker opp her.', load: () => api.recent('viewed') },
  redigert: { title: 'Nylig redigert', icon: 'edit', empty: 'Ingenting er redigert ennå', text: 'Bilder der du har endret dato, sted, beskrivelse eller stikkord.', load: () => api.recent('edited') },
  delt: { title: 'Nylig delt', icon: 'share', empty: 'Ingenting er delt ennå', text: 'Bilder og album du har delt med en lenke.', load: () => api.recent('shared') },
};

export default function RecentScreen() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const k = KINDS[kind] ?? KINDS.tatt;
  return <AssetListScreen title={k.title} load={k.load} deps={[kind]} empty={k.empty} emptyText={k.text} emptyIcon={k.icon} />;
}
