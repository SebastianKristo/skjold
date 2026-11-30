import { TabStack } from '../../../src/components/Shell';

// Bibliotek-fanen: favoritter, personer, steder, minner, mapper, backup, innstillinger og administrasjon.
export const unstable_settings = { initialRouteName: 'bibliotek' };

export default function Layout() {
  return <TabStack />;
}
