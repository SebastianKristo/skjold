import { TabStack } from '../../../src/components/Shell';

// Meg-fanen: kontoen, og Offline, Prosjekter, Aktivitet, Nylige, Stjernemerket, Etiketter, Papirkurv og Innstillinger.
export const unstable_settings = { initialRouteName: 'meg' };

export default function Layout() {
  return <TabStack />;
}
