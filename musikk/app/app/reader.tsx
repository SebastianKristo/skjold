import { useFarger } from '../src/tema';
import { createElement, useEffect } from 'react';
import { Platform, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../src/api';
import { T } from '../src/components/ui';

/**
 * Leseren for e-bøker på web: serverens leser (epub.js) i en iframe over hele vinduet. «Lukk» i leseren sender
 * en beskjed hit, og vi går tilbake. På iPhone og Android åpnes leseren i nettleservinduet i stedet (books.ts).
 */
export default function Reader() {
  const colors = useFarger();
  const { id } = useLocalSearchParams<{ id: string }>();
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onMsg = (e: MessageEvent) => {
      // Bare beskjeder fra leseren på serveren vår (andre vinduer kan også sende beskjeder hit).
      const egen = /^https?:\/\/[^/?#]+/i.exec(api.serverUrl)?.[0]?.toLowerCase();
      if (!egen || String(e.origin).toLowerCase() !== egen) return;
      if ((e.data as { skjold?: string } | null)?.skjold === 'lukk-leser') {
        if (router.canGoBack()) router.back();
        else router.replace('/books?fane=les' as never);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  if (!id) return null;
  if (Platform.OS !== 'web') {
    return <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><T color={colors.textDim}>Leseren åpnes i nettleseren.</T></View>;
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {createElement('iframe', {
        src: api.readerUrl(String(id)),
        title: 'Leser',
        style: { border: 0, width: '100%', height: '100%', display: 'block', background: colors.bg },
        allow: 'fullscreen',
      })}
    </View>
  );
}
