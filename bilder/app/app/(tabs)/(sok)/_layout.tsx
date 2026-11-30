import { TabStack } from '../../../src/components/Shell';

// Søk-fanen (role="search" på iOS): søket, steder, ting og nylige.
export const unstable_settings = { initialRouteName: 'utforsk' };

export default function Layout() {
  return <TabStack />;
}
