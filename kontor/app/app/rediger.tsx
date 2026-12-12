import { useEffect, useMemo, useReducer, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, Linking, Platform, Share, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { File, Paths } from 'expo-file-system';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest, WebViewErrorEvent, WebViewHttpErrorEvent } from 'react-native-webview/lib/WebViewTypes';
import { api } from '../src/api';
import { Ikon, T } from '../src/ui';
import { colors, currentScheme, WIDE } from '../src/theme';
import { VARIANT } from '../src/variant';
import { Haptics } from '../src/haptikk';
import { broSkript, filnavnFor, LUKK_SKRIPT, meldingFor, oppdater, sendSkript, START, tolkMelding, type Hendelse } from '../src/logikk/bro';
import {
  bryterPå, formatKnapper, fulgteKommandoer, gåTilHandling, innholdHandling, nesteSteg, slagForRedigering, søkEtikett, søkHandling,
  toppKnapper, undertittel, visningsnavn, type ArkId, type FormatKnapp, type Handling, type MenyId, type ToppKnapp, type Valg,
} from '../src/logikk/redigering';
import { Toppfelt, TOPPFELT_HØYDE } from '../src/redigering/Toppfelt';
import { Formatlinje, FORMATLINJE_HØYDE } from '../src/redigering/Formatlinje';
import { Meny } from '../src/redigering/Meny';
import { Beskjed } from '../src/redigering/Beskjed';
import { Ark } from '../src/redigering/Ark';
import { Lysbildestripe, STRIPE_HØYDE } from '../src/redigering/Lysbildestripe';
import { Innholdsfelt, INNHOLDSFELT_HØYDE } from '../src/redigering/Innholdsfelt';

/**
 * Redigeringen inne i appen: Drive sin Kontor-side (motoren) i en WebView, med appens egne kontroller rundt:
 *  - toppfeltet: en rund glassknapp med hake («Ferdig»: lukker tastaturet, eller lagrer og lukker når du ikke skriver)
 *    og én glasskapsel. Dokument: Angre, Tekst, Sett inn, Søk, Del og «…». Regneark: Angre, Format, Sett inn, Søk,
 *    Del og «…». Presentasjon: Angre, Format, Sett inn, Spill av, Del og «…»,
 *  - arkene nederst (Tekst, Format, Sett inn, Ark, Lysbilde), og søkefeltet øverst,
 *  - Regneark: innholdsfeltet (cellen og formelen) over formatlinja. Presentasjon: lysbildestripa nederst (til venstre
 *    på brede skjermer) med miniatyrer, + og «…»,
 *  - «…»-menyen med miniatyren, navnet og Del, dokumentvalg, eksport, utskrift, visning og valg for programmet,
 *  - formatlinja over tastaturet, og korte beskjeder øverst til høyre.
 * Hva hver variant får, og hvilke kommandoer knappene sender, står i src/logikk/redigering.ts. Meldingene til og fra
 * motoren går gjennom broen i Drive-siden (src/logikk/bro.ts) og Skjold-broen i motoren (kontor/tema/branding.js).
 * Engangslenken gir bare tilgang til denne filen, og appens token sendes aldri.
 *
 * Lukking: ‹ lagrer via Drive-siden (`skjoldLukk`), som sender `{skjold:"lukk"}` hit når lagringen er bekreftet.
 * Eldre Drive-servere uten dette: navigering bort fra redigeringen lukker skjermen.
 */
export default function Rediger() {
  const p = useLocalSearchParams<{ url?: string; navn?: string; id?: string; storrelse?: string }>();
  const inn = useSafeAreaInsets();
  const { width: bredde, height: høyde } = useWindowDimensions();
  const vis = useRef<ComponentRef<typeof WebView>>(null);
  const [laster, setLaster] = useState(true);
  const [feil, setFeil] = useState('');
  const lukket = useRef(false);
  const url = String(p.url ?? '');
  const navn = String(p.navn ?? '');
  const id = String(p.id ?? '');
  const opphav = (() => { try { return new URL(url).origin; } catch { return ''; } })();
  const server = (() => { try { return new URL(api.serverUrl).origin; } catch { return opphav; } })();

  const slag = slagForRedigering(navn, VARIANT.slag);
  const topp = useMemo(() => toppKnapper(slag), [slag]);
  const format = useMemo(() => formatKnapper(slag), [slag]);
  const [r, send1] = useReducer(oppdater, START);
  const [tastatur, setTastatur] = useState(0);
  const [meny, setMeny] = useState<{ id: MenyId; fra: 'topp' | 'format' | 'stripe'; knapp: string } | null>(null);
  const [ark, setArk] = useState<ArkId | null>(null);
  const [søk, setSøk] = useState<string | null>(null);
  const [sist, setSist] = useState<Record<string, number>>({});
  const [lokalt, setLokalt] = useState<Record<string, boolean>>({});
  const [beskjed, setBeskjed] = useState({ tekst: '', n: 0 });
  const vis1 = (tekst: string) => setBeskjed((b) => ({ tekst, n: b.n + 1 }));

  const lukk = () => {
    if (lukket.current) return;
    lukket.current = true;
    api.changed(); // filen er kanskje endret
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  // Lagre og lukk via siden (eller lukk selv om siden ikke svarer).
  const lagreOgLukk = () => {
    vis.current?.injectJavaScript(LUKK_SKRIPT);
    setTimeout(lukk, 9000); // reserve: motoren svarte ikke på lagringen
  };

  // Android: tilbakeknappen lukker en åpen meny først, så lagrer og lukker den.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (meny) { setMeny(null); return true; }
      if (ark) { setArk(null); return true; }
      if (søk !== null) { setSøk(null); return true; }
      lagreOgLukk();
      return true;
    });
    return () => sub.remove();
  }, [meny, ark, søk]);

  // Tastaturet: formatlinja står rett over det, og «Ferdig» lukker det.
  useEffect(() => {
    const vis2 = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setTastatur(e.endCoordinates.height));
    const skjul = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setTastatur(0));
    return () => { vis2.remove(); skjul.remove(); };
  }, []);

  // ---------- til motoren ----------
  const tilMotor = (h: Handling) => {
    const m = meldingFor(h);
    if (m) vis.current?.injectJavaScript(sendSkript(m));
  };

  const del = () => {
    if (!id) return;
    const lenke = `${server}/kontor/${encodeURIComponent(id)}`;
    void Share.share(Platform.OS === 'ios' ? { url: lenke } : { message: lenke }, { subject: visningsnavn(navn, slag) }).catch(() => undefined);
  };

  // Arkene ligger der tastaturet var (som i skriveprogrammene på iPhone): tastaturet lukkes når et ark åpnes.
  const åpneArk = (a: ArkId) => {
    setMeny(null);
    setSøk(null);
    if (ark === a) { setArk(null); return; }
    if (tastatur > 0) ferdig();
    setArk(a);
  };

  const utfør = (h: Handling) => {
    if (h.type === 'meny') return;
    if (h.type === 'flere') { h.handlinger.forEach(utfør); return; }
    if (h.type === 'ark') { åpneArk(h.ark); return; }
    if (h.type === 'app') {
      if (h.handling === 'del') del();
      else if (h.handling === 'sok') { setMeny(null); setArk(null); setSøk((s) => (s === null ? '' : null)); }
      else ferdig();
      return;
    }
    if (h.type === 'bro' && h.handling === 'last-ned') vis1(h.verdier?.type === 'print' ? 'Gjør klar utskriften …' : 'Gjør klar filen …');
    tilMotor(h);
  };

  const toppTrykk = (k: ToppKnapp) => {
    if (k.handling.type === 'meny') {
      const m = k.handling.meny;
      setMeny((nå) => (nå?.knapp === k.id ? null : { id: m, fra: 'topp', knapp: k.id }));
      return;
    }
    setMeny(null);
    if (k.handling.type !== 'ark') setArk(null);
    if (k.handling.type === 'bro' && !r.bro && k.reserve) utfør(k.reserve);
    else utfør(k.handling);
  };

  const formatTrykk = (k: FormatKnapp) => {
    if (k.syklus) {
      const n = nesteSteg(k.syklus, r.tilstander, sist[k.id] ?? 0);
      setSist({ ...sist, [k.id]: n.indeks });
      if (n.kommando) tilMotor({ type: 'uno', kommando: n.kommando });
      return;
    }
    if (k.handling?.type === 'meny') {
      const m = k.handling.meny;
      setMeny((nå) => (nå?.knapp === k.id ? null : { id: m, fra: 'format', knapp: k.id }));
      return;
    }
    if (k.handling) utfør(k.handling);
  };

  const valg = (v: Valg) => {
    setMeny(null);
    if (v.handling) utfør(v.handling);
    if (v.bryter) {
      const på = !bryterPå(v, r.tilstander, lokalt);
      setLokalt({ ...lokalt, [v.bryter]: på });
      if (v.beskjed) vis1((på ? v.beskjed[0] : v.beskjed[1]) ?? v.beskjed[0]);
    } else if (v.beskjed) vis1(v.beskjed[0]);
  };

  function ferdig() {
    tilMotor({ type: 'bro', handling: 'ferdig' });
    Keyboard.dismiss();
    setMeny(null);
  }

  // ---------- fra motoren ----------
  const fil = async (h: Extract<Hendelse, { type: 'fil' }>) => {
    if (Platform.OS === 'web') { void Linking.openURL(h.url); return; }
    try {
      const mål = new File(Paths.cache, filnavnFor(h, navn));
      const f = await File.downloadFileAsync(h.url, mål, { idempotent: true });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // iPhone og iPad: delingsarket (Skriv ut, Arkiver i Filer, send). Android: åpne i en annen app.
      if (Platform.OS === 'ios') await Share.share({ url: f.uri });
      else await File.preview(f);
    } catch {
      // Reserve: la nettleseren laste ned fila.
      void Linking.openURL(h.url).catch(() => vis1('Kunne ikke hente filen.'));
    }
  };

  const melding = (e: WebViewMessageEvent) => {
    for (const h of tolkMelding(e.nativeEvent.data)) {
      if (h.type === 'lukk') { lukk(); continue; }
      if (h.type === 'fil') { void fil(h); continue; }
      if (h.type === 'bro') {
        tilMotor({ type: 'bro', handling: 'folg', verdier: { kommandoer: fulgteKommandoer(slag) } });
        // Presentasjon: appen viser lysbildene selv (stripa), så motoren sender miniatyrene og skjuler sin egen liste.
        if (slag === 'presentasjon') tilMotor({ type: 'bro', handling: 'stripe' });
      }
      if (h.type === 'lagret' && !h.ok) vis1('Kunne ikke lagre. Prøver igjen.');
      if (h.type === 'avsluttet') setFeil('Økten i Skjold Kontor er avsluttet. Åpne filen på nytt for å fortsette.');
      send1(h);
    }
  };

  // Hovedrammen skal bli på redigeringen. Går den til Drive (mappa) eller en annen side, lukker vi og åpner eksterne
  // lenker i nettleseren. Rammer inne i siden (motoren) får laste som vanlig.
  const navigering = (q: ShouldStartLoadRequest & { mainDocumentURL?: string }) => {
    if (q.isTopFrame === false) return true;
    if (Platform.OS === 'ios' && q.mainDocumentURL && q.mainDocumentURL !== q.url) return true;
    let mål: URL;
    try { mål = new URL(q.url); } catch { return true; }
    if (mål.protocol === 'about:' || mål.protocol === 'blob:' || mål.protocol === 'data:') return true;
    if (mål.origin === opphav || mål.origin === server) {
      if (/^\/(kontor|api\/kontor|s\/[^/]+\/kontor)/.test(mål.pathname) || q.url === url) return true;
      lukk(); // tilbake til Drive: vi er en app, så gå tilbake hit i stedet
      return false;
    }
    void Linking.openURL(q.url);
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

  const bred = bredde >= WIDE;
  const skriver = tastatur > 0;
  const toppKant = inn.top + TOPPFELT_HØYDE;
  const menyBredde = Math.min(bred ? 340 : 316, bredde - 24);
  const tomt = Platform.OS === 'android' ? inn.bottom : 0;
  // iOS: tastaturet ligger over skjermen, så linja løftes like høyt. Android: vinduet krymper selv (adjustResize).
  const formatBunn = 8 + (Platform.OS === 'ios' ? (skriver ? tastatur : inn.bottom) : (skriver ? 0 : inn.bottom));
  const løft = Platform.OS === 'ios' ? tastatur : 0;
  // Regneark: innholdsfeltet står over formatlinja mens du skriver. Presentasjon: stripa når du ikke skriver.
  const innholdsfelt = slag === 'regneark';
  const overFormat = formatBunn + FORMATLINJE_HØYDE + 8 + (innholdsfelt ? INNHOLDSFELT_HØYDE + 8 : 0);
  const stripe = slag === 'presentasjon' && !skriver && søk === null && r.lastet && !feil;
  // iPhone: stripa står like lavt som på bildene, men over hjemlinja (den ligger i de nederste ca. 13 punktene, mens
  // safe area sier 34). Knappene nederst i stripa blir da ikke liggende i sveipeområdet. Android: over navigasjonen.
  const stripeKant = Platform.OS === 'ios' ? Math.max(inn.bottom - 20, 0) : 0;
  // Arkene flyter 8 punkter fra bunnen, som arkene i iOS 26 (og som på bildene). Innholdet har 18 i luft under seg,
  // så det står over hjemlinja. Android: over navigasjonslinja.
  const arkBunn = Platform.OS === 'ios' ? 8 + tastatur : Math.max(inn.bottom, 8);
  const stripeUnder = stripe && !bred ? STRIPE_HØYDE + stripeKant : 0;
  const miniatyr = id && api.serverUrl ? { uri: api.client.thumbUrl({ id }, 256), headers: api.client.authHeaders } : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: inn.top, paddingBottom: tomt }}>
      <StatusBar style={currentScheme() === 'dark' ? 'light' : 'dark'} />
      <Toppfelt knapper={topp} tilstander={r.tilstander} skriver={skriver && søk === null} navn={visningsnavn(navn, slag)} bred={bred}
        onFerdig={ferdig} onTilbake={lagreOgLukk} onKnapp={toppTrykk} åpen={meny?.fra === 'topp' ? meny.knapp : ark === 'lysbilde' ? 'format' : ark}
        søk={søk === null ? null : {
          tekst: søk,
          plassholder: søkEtikett(slag),
          onEndre: setSøk,
          onSøk: (bakover) => { if (søk) tilMotor(søkHandling(søk, bakover)); },
          onLukk: () => { setSøk(null); Keyboard.dismiss(); },
        }} />
      <View style={{ flex: 1, flexDirection: 'row' }}>
      {stripe && bred ? (
        <Lysbildestripe loddrett deler={r.deler} miniatyrer={r.miniatyrer} bunnKant={stripeKant}
          onGå={(nr) => tilMotor(gåTilHandling(nr))} onNy={() => tilMotor({ type: 'uno', kommando: '.uno:InsertPage' })}
          onMeny={() => setMeny((nå) => (nå?.fra === 'stripe' ? null : { id: 'lysbilde-valg', fra: 'stripe', knapp: 'stripe' }))} />
      ) : null}
      <WebView
        ref={vis}
        source={{ uri: url }}
        style={{ flex: 1, backgroundColor: colors.bg }}
        containerStyle={{ backgroundColor: colors.bg }}
        originWhitelist={['https://*', 'http://*', 'about:*', 'blob:*', 'data:*']}
        onShouldStartLoadWithRequest={navigering}
        injectedJavaScriptBeforeContentLoaded={broSkript()}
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
        // Formatlinja vår står over tastaturet, så systemets linje (‹ › Ferdig) trengs ikke.
        hideKeyboardAccessoryView
        // iOS: siden skal fylle WebView-en helt, uten innrykk fra safe area (hvitt ark helt ned, som på bildene), og
        // uten systemets forhåndsvisning av lenker eller oppdagede telefonnumre og adresser.
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        allowsLinkPreview={false}
        dataDetectorTypes="none"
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
      </View>
      {stripe && !bred ? (
        <Lysbildestripe loddrett={false} deler={r.deler} miniatyrer={r.miniatyrer} bunnKant={stripeKant}
          onGå={(nr) => tilMotor(gåTilHandling(nr))} onNy={() => tilMotor({ type: 'uno', kommando: '.uno:InsertPage' })}
          onMeny={() => setMeny((nå) => (nå?.fra === 'stripe' ? null : { id: 'lysbilde-valg', fra: 'stripe', knapp: 'stripe' }))} />
      ) : null}
      {/* Venter og feil ligger under formatlinja, arkene og menyene. */}
      {laster && !feil ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: toppKant, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: colors.bg }}>
          <ActivityIndicator color={VARIANT.farge} />
          <T size={14} color={colors.dim} numberOfLines={1} style={{ maxWidth: '80%' }}>Åpner {navn || 'filen'} …</T>
        </View>
      ) : null}
      {feil ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: toppKant, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 28, backgroundColor: colors.bg }}>
          <Ikon navn="info" size={28} color={colors.danger} />
          <T size={15} color={colors.text} style={{ textAlign: 'center', lineHeight: 22 }}>{feil}</T>
          <Pressable onPress={lukk} accessibilityRole="button" style={(s) => [{ height: 46, paddingHorizontal: 22, borderRadius: 23, backgroundColor: colors.pill, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.8 }]}>
            <T size={15} weight="semibold" color={colors.onPill}>Tilbake</T>
          </Pressable>
        </View>
      ) : null}
      {skriver && søk === null && !ark && r.lastet && !feil ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 8, right: 8, bottom: formatBunn }}>
          {innholdsfelt ? (
            <View style={{ marginBottom: 8 }}>
              <Innholdsfelt celle={r.celle} maksBredde={Math.min(bredde - 16, 640)} onSend={(t) => tilMotor(innholdHandling(t))} />
            </View>
          ) : null}
          <Formatlinje knapper={format} tilstander={r.tilstander} sist={sist} onKnapp={formatTrykk} maksBredde={bredde - 16} />
        </View>
      ) : null}
      {meny ? (
        <Meny
          key={`${meny.knapp}-${meny.id}`}
          slag={slag}
          start={meny.id}
          evne={{ bro: r.bro, mobil: r.mobil }}
          tilstander={r.tilstander}
          lokalt={lokalt}
          zoom={r.zoom}
          bredde={menyBredde}
          plass={meny.fra === 'topp' ? { topp: toppKant - 2, høyre: 12 }
            : meny.fra === 'stripe' ? (bred ? { topp: toppKant + 8, venstre: 180 } : { bunn: tomt + STRIPE_HØYDE + stripeKant + 4, venstre: 12 })
            : { bunn: overFormat, høyre: 12 }}
          maksHøyde={meny.fra === 'topp' ? høyde - toppKant - Math.max(løft, inn.bottom) - 16
            : meny.fra === 'stripe' ? høyde - toppKant - stripeUnder - 24
            : høyde - toppKant - overFormat - 16}
          hode={meny.id === 'mer' ? { navn: visningsnavn(navn, slag), undertittel: undertittel(slag, Number(p.storrelse) || null), miniatyr, onDel: id ? del : undefined } : undefined}
          onValg={valg}
          onZoom={(retning) => tilMotor({ type: 'bro', handling: 'zoom', verdier: { retning } })}
          onLukk={() => setMeny(null)}
        />
      ) : null}
      {ark ? (
        <Ark
          key={ark}
          id={ark}
          slag={slag}
          deler={r.deler}
          tilstander={r.tilstander}
          evne={{ bro: r.bro, mobil: r.mobil }}
          bunn={arkBunn}
          maksHøyde={Math.min(høyde * 0.62, høyde - toppKant - arkBunn - 24)}
          onHandling={(h) => utfør(h)}
          onFlere={() => { setArk(null); tilMotor({ type: 'bro', handling: 'format' }); }}
          onLukk={() => setArk(null)}
        />
      ) : null}
      <Beskjed tekst={beskjed.tekst} nøkkel={beskjed.n} topp={toppKant + 6} />
    </View>
  );
}
