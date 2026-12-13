import { api } from '../../../src/api';
import { AssetListScreen } from '../../../src/components/AssetListScreen';

/**
 * Skjermbilder: kjennes igjen på filnavnet («Screenshot», «Skjermbilde», «Simulator Screen Shot») og på PNG-bilder
 * uten kameradata (server/src/bibliotekFilter.ts). Samme utvalg som «Skjermbilder» over rutenettet i Bilder-fanen.
 */
export default function Screenshots() {
  return (
    <AssetListScreen
      title="Skjermbilder"
      load={() => api.search({ type: 'screenshot' })}
      empty="Ingen skjermbilder"
      emptyIcon="screenshot"
      emptyText="Skjermbilder fra telefonen, Mac-en og PC-en samles her. De kjennes igjen på filnavnet og på PNG-bilder uten kameradata."
    />
  );
}
