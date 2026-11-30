import { TabStack } from '../../../src/components/Shell';

// Album-fanen: albumene og å velge bilder til et album.
export const unstable_settings = { initialRouteName: 'album/index' };

export default function Layout() {
  return <TabStack />;
}
