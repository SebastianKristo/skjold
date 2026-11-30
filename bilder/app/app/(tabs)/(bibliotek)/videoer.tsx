import { api } from '../../../src/api';
import { AssetListScreen } from '../../../src/components/AssetListScreen';

export default function Videos() {
  return <AssetListScreen title="Videoer" load={() => api.search({ type: 'video' })} empty="Ingen videoer" emptyIcon="video" />;
}
