import { api } from '../../../src/api';
import { AssetListScreen } from '../../../src/components/AssetListScreen';

export default function Selfier() {
  return <AssetListScreen title="Selfier" load={() => api.search({}, { filter: 'selfie' })} empty="Ingen selfier" emptyIcon="selfie" />;
}
