import { api } from '../../../src/api';
import { FileBrowser } from '../../../src/components/FileBrowser';

export default function Recent() {
  return <FileBrowser title="Nylige" load={() => api.client.recent()} deps={[]} keepOrder showPath empty={{ icon: 'clock', title: 'Ingenting nylig', text: 'Filer du åpner, endrer eller laster opp, havner her.' }} />;
}
