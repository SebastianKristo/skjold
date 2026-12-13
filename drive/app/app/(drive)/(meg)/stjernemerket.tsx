import { api } from '../../../src/api';
import { useSidebarLayout } from '../../../src/components/layout';
import { FileBrowser } from '../../../src/components/FileBrowser';

export default function Starred() {
  const wide = useSidebarLayout(); // sidepanelet eller sidestolpen vises (bred iPad, nettbrett og web)
  return <FileBrowser title="Stjernemerket" back={!wide} load={() => api.client.starred()} deps={[]} showPath empty={{ icon: 'star', title: 'Ingen stjerner ennå', text: 'Stjernemerk filer og mapper du bruker ofte, så finner du dem her.' }} />;
}
