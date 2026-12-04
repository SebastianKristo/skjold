import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, BackHandler, Linking, Platform, View } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest, WebViewErrorEvent, WebViewHttpErrorEvent } from 'react-native-webview/lib/WebViewTypes';
import { api } from '../src/api';
import { Ikon, T } from '../src/ui';
import { colors } from '../src/theme';
import { VARIANT } from '../src/variant';

/**
 * Redigeringen inne i appen: Drive sin Kontor-side (motoren, med egne visninger for telefon og nettbrett) i en
 * WebView i stedet for i nettleseren. Engangslenken gir bare tilgang til denne filen, og appens token sendes aldri.
 *
 * Lukking: ‹ i Kontor lagrer og sender `{skjold:"lukk"}` hit (drive/web/src/views/Kontor.tsx). Tilbakeknappen på
 * Android ber siden gjøre det samme (`skjoldLukk`), så filen er lagret før vi går tilbake. Eldre Drive-servere uten
 * dette: navigering bort fra redigeringen lukker skjermen, og tilbakeknappen lukker etter et kort øyeblikk.
 */
export default function Rediger() {
  const p = useLocalSearchParams<{ url?: string; navn?: string }>();
  const inn = useSafeAreaInsets();
  const vis = useRef<ComponentRef<typeof WebView>>(null);
  const [laster, setLaster] = useState(true);
  const [feil, setFeil] = useState('');
  const lukket = useRef(false);
  const url = String(p.url ?? '');
  const opphav = (() => { try { return new URL(url).origin; } catch { return ''; } })();
  const server = (() => { try { return new URL(api.serverUrl).origin; } catch { return opphav; } })();

  const lukk = () => {
    if (lukket.current) return;
    lukket.current = true;
    api.changed(); // filen er kanskje endret
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // Android: tilbakeknappen lagrer og lukker via siden (eller lukker selv om siden ikke svarer).
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      vis.current?.injectJavaScript('(function(){try{if(window.skjoldLukk){window.skjoldLukk();}else{window.ReactNativeWebView.postMessage(JSON.stringify({skjold:"lukk"}));}}catch(e){window.ReactNativeWebView.postMessage(JSON.stringify({skjold:"lukk"}));}})();true;');
      setTimeout(lukk, 9000); // reserve: motoren svarte ikke på lagringen
      return true;
    });
    return () => sub.remove();
  }, []);

  const melding = (e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data) as { skjold?: string };
      if (m.skjold === 'lukk') lukk();
    } catch { /* andre meldinger fra siden */ }
  };

  // Hovedrammen skal bli på redigeringen. Går den til Drive (mappa) eller en annen side, lukker vi og åpner eksterne
  // lenker i nettleseren. Rammer inne i siden (motoren) får laste som vanlig.
  const navigering = (r: ShouldStartLoadRequest & { mainDocumentURL?: string }) => {
    if (r.isTopFrame === false) return true;
    if (Platform.OS === 'ios' && r.mainDocumentURL && r.mainDocumentURL !== r.url) return true;
    let mål: URL;
    try { mål = new URL(r.url); } catch { return true; }
    if (mål.protocol === 'about:' || mål.protocol === 'blob:' || mål.protocol === 'data:') return true;
    if (mål.origin === opphav || mål.origin === server) {
      if (/^\/(kontor|api\/kontor|s\/[^/]+\/kontor)/.test(mål.pathname) || r.url === url) return true;
      lukk(); // tilbake til Drive: vi er en app, så gå tilbake hit i stedet
      return false;
    }
    void Linking.openURL(r.url);
    return false;
  };

  if (!url) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}>
        <T size={15} color={colors.dim}>Fant ikke filen.</T>
        <Pressable onPress={lukk}><T size={15} weight="semibold" color={colors.accent}>Tilbake</T></Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: inn.top, paddingBottom: Platform.OS === 'android' ? inn.bottom : 0 }}>
      <StatusBar style="light" />
      <WebView
        ref={vis}
        source={{ uri: url }}
        style={{ flex: 1, backgroundColor: colors.bg }}
        containerStyle={{ backgroundColor: colors.bg }}
        originWhitelist={['https://*', 'http://*', 'about:*', 'blob:*', 'data:*']}
        onShouldStartLoadWithRequest={navigering}
        onMessage={melding}
        onLoadEnd={() => setLaster(false)}
        onError={(e: WebViewErrorEvent) => { setLaster(false); setFeil(e.nativeEvent.description || 'Kunne ikke åpne redigeringen.'); }}
        onHttpError={(e: WebViewHttpErrorEvent) => { if (e.nativeEvent.statusCode >= 400) setFeil(`Serveren svarte ${e.nativeEvent.statusCode}. Lenken varer i to minutter – prøv å åpne filen på nytt.`); }}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        allowsInlineMediaPlayback
        allowsBackForwardNavigationGestures={false}
        keyboardDisplayRequiresUserAction={false}
        hideKeyboardAccessoryView={false}
        setSupportMultipleWindows={false}
        allowFileAccess={false}
        mediaPlaybackRequiresUserAction
        pullToRefreshEnabled={false}
        bounces={false}
        overScrollMode="never"
        textZoom={100}
        applicationNameForUserAgent={`SkjoldKontorApp/${VARIANT.id}`}
        forceDarkOn={false}
      />
      {laster && !feil ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: inn.top, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: colors.bg }}>
          <ActivityIndicator color={VARIANT.farge} />
          <T size={14} color={colors.dim} numberOfLines={1} style={{ maxWidth: '80%' }}>Åpner {p.navn || 'filen'} …</T>
        </View>
      ) : null}
      {feil ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: inn.top, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 28, backgroundColor: colors.bg }}>
          <Ikon navn="info" size={28} color={colors.danger} />
          <T size={15} color={colors.text} style={{ textAlign: 'center', lineHeight: 22 }}>{feil}</T>
          <Pressable onPress={lukk} accessibilityRole="button" style={(s) => [{ height: 46, paddingHorizontal: 22, borderRadius: 23, backgroundColor: colors.pill, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.8 }]}>
            <T size={15} weight="semibold" color={colors.onPill}>Tilbake</T>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
