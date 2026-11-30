import { api } from '../../src/api';
import { FileBrowser } from '../../src/components/FileBrowser';

export default function SharedWithMe() {
  return <FileBrowser title="Delt med meg" load={() => api.client.sharedWithMe()} deps={[]} empty={{ icon: 'users', title: 'Ingen har delt noe med deg', text: 'Når andre på serveren deler filer eller mapper med deg, ser du dem her.' }} />;
}
