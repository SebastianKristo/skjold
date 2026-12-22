import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

type Bridge = { widgetWrite?: (key: string, value: string) => Promise<void> };
const bridge = Platform.OS === 'web' ? null : requireOptionalNativeModule<Bridge>('SkjoldDel');
export const widgetsAvailable = !!bridge?.widgetWrite;
let serial = Promise.resolve();
export function publish(key: 'photos' | 'backup' | 'clear' | 'offline', data: unknown = null) {
  const json = JSON.stringify(data);
  serial = serial
    .then(async () => {
      await bridge?.widgetWrite?.(key, json);
    })
    .catch(() => {});
  return serial;
}
