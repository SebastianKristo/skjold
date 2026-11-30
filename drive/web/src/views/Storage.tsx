import { api } from '../api';
import { Browser } from './Browser';
import { Usage } from './Settings';

/** Lagring: fordelingen per type, og de største filene. */
export function Storage() {
  return (
    <Browser
      id="lagring"
      title={<h1 class="sidetittel">Lagring</h1>}
      load={() => api.search({ type: 'file', sort: 'size' }).then((r) => r.entries.slice(0, 100))}
      filters={['type', 'modified']}
      info={<><Usage /><h2 class="seksjonstittel">De største filene</h2></>}
      defaultSort={{ by: 'size', order: 'desc' }}
      foldersFirst={false}
      empty={{ title: 'Ingen filer ennå', text: 'Når du laster opp filer, ser du her hva som tar plass.' }}
    />
  );
}
