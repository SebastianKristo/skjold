import { api } from '../../src/api';
import { FileBrowser } from '../../src/components/FileBrowser';
import { useIsWide } from '../../src/hooks';

export default function Starred() {
  const wide = useIsWide();
  return <FileBrowser title="Stjernemerket" back={!wide} load={() => api.client.starred()} deps={[]} showPath empty={{ icon: 'star', title: 'Ingen stjerner ennå', text: 'Stjernemerk filer og mapper du bruker ofte, så finner du dem her.' }} />;
}
