import { api } from '../../../src/api';
import { AssetListScreen } from '../../../src/components/AssetListScreen';

export default function Panorama() {
  return <AssetListScreen title="Panoramabilder" load={() => api.search({}, { filter: 'panorama' })} empty="Ingen panoramabilder" emptyIcon="panorama" />;
}
