import { createElement } from 'react';
import { View } from 'react-native';
import { api } from '../api';
import type { Entry } from '../core/types';

/** Web: nettleserens egen PDF-visning i en iframe (økten går som informasjonskapsel). */
export function PdfView({ entry }: { entry: Entry; local?: string | null }) {
  return (
    <View style={{ flex: 1 }}>
      {createElement('iframe', { src: api.client.downloadUrl({ id: entry.id }, true), title: entry.name, style: { border: 0, width: '100%', height: '100%', background: '#0b0b0c' } })}
    </View>
  );
}
