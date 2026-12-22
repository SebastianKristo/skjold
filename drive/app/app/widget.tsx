import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { api } from '../src/api';
import { newFolder, openEntry, remember, scanDocument } from '../src/actions';
import { addMenu } from '../src/components/AddSheet';
import { Loading } from '../src/components/ui';
import { useOffline } from '../src/offline';
import { toast } from '../src/store';
import { enqueue, pickFiles } from '../src/uploads';
import { permitted, visible } from '../src/core/widget';
import { availableHere, currentWidget, widgetReady } from '../src/widgets';

export default function WidgetRoute() {
  const { action, scope, id } = useLocalSearchParams<{ action: string; scope: string; id: string }>();
  const offline = useOffline();
  useEffect(() => {
    if (!api.loggedIn) return;
    let live = true;
    const token = api.token;
    const active = () => live && token === api.token;
    async function run() {
      if (action === 'open') await widgetReady();
      else await Promise.resolve();
      if (!active()) return;
      if (action === 'search') return router.replace('/sok');
      if (action === 'open') {
        const data = currentWidget();
        if (!offline.loaded) return;
        if (!permitted(data, scope, id)) throw Error();
        const f = offline.files[id];
        if (f?.local && availableHere(id)) {
          remember([{ ...f, type: 'file', shared: false, starred: false, has_thumb: false }]);
          return router.replace({ pathname: '/fil', params: { id } });
        }
        const entry = await api.client.info({ id });
        if (!active()) return;
        if (!visible(entry) || !permitted(currentWidget(), scope, id)) throw Error();
        router.replace('/');
        openEntry(entry);
        return;
      }
      router.replace('/');
      if (action === 'upload') {
        const files = await pickFiles();
        if (token === api.token) enqueue('/', files);
      } else if (action === 'scan') await scanDocument('/');
      else if (action === 'add') addMenu('/');
      else if (action === 'new') await newFolder('/');
    }
    void run().catch(() => {
      if (active()) { router.replace('/'); toast('Kunne ikke åpne snarveien'); }
    });
    return () => { live = false; };
  }, [action, scope, id, offline.loaded]);
  return <Loading />;
}
