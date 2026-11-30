import { api } from '../../../src/api';
import { AssetListScreen } from '../../../src/components/AssetListScreen';

/** Levende bilder: Apple Live Photos og Motion Photos fra Google og Samsung. */
export default function LivePhotos() {
  return (
    <AssetListScreen
      title="Levende bilder"
      load={() => api.search({ type: 'live' })}
      empty="Ingen levende bilder"
      emptyIcon="live"
      emptyText="Bilder med bevegelse fra iPhone (Live Photos), Pixel og Samsung (Motion Photos) samles her."
    />
  );
}
