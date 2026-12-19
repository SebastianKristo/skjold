import { api } from '../../../src/api';
import { AssetListScreen } from '../../../src/components/AssetListScreen';

export default function Dokumenter() {
  return <AssetListScreen title="Dokumenter" load={() => api.search({ q: 'dokument', searchType: 'smart' })} empty="Ingen dokumenter" emptyIcon="file" />;
}
