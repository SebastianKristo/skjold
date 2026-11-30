import { api } from '../../../src/api';
import { AssetListScreen } from '../../../src/components/AssetListScreen';

export default function Archive() {
  return <AssetListScreen title="Arkiv" archived load={() => api.archive()} empty="Arkivet er tomt" emptyIcon="archive" emptyText="Bilder du arkiverer, forsvinner fra tidslinjen, men blir liggende her." />;
}
