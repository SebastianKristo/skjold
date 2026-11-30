import { Platform, View } from 'react-native';
import { Image } from 'expo-image';
import { WebView } from 'react-native-webview';
import { systemPreview } from '../actions';
import { api } from '../api';
import type { Entry } from '../core/types';
import { colors } from '../theme';
import { Button, T } from './ui';

/**
 * PDF: iPhone og iPad viser den i en WebView (WKWebView kan PDF). Android kan ikke det, så der vises
 * førstesiden fra /api/thumb, og «Åpne PDF» viser den i en PDF-app (systemets visning).
 */
export function PdfView({ entry, local }: { entry: Entry; local?: string | null }) {
  if (Platform.OS === 'ios') {
    const source = local ? { uri: local } : api.inline({ id: entry.id });
    return <WebView source={source} style={{ flex: 1, backgroundColor: colors.bg }} originWhitelist={['*']} allowingReadAccessToURL={local ?? undefined} allowFileAccess />;
  }
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 18 }}>
      {entry.has_thumb ? (
        <Image source={api.thumb({ id: entry.id }, 1024)} style={{ width: '80%', aspectRatio: 0.707, maxHeight: '70%', borderRadius: 6, backgroundColor: '#fff' }} contentFit="contain" />
      ) : <T color={colors.dim}>Ingen forhåndsvisning av første side.</T>}
      <Button title="Åpne PDF" icon="open" onPress={() => void systemPreview(entry)} />
    </View>
  );
}
