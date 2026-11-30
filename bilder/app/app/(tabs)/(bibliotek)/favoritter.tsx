import { api } from '../../../src/api';
import { AssetListScreen } from '../../../src/components/AssetListScreen';

export default function Favorites() {
  return <AssetListScreen title="Favoritter" load={() => api.favorites()} empty="Ingen favoritter ennå" emptyIcon="heart" emptyText="Trykk på hjertet på et bilde for å legge det her." />;
}
