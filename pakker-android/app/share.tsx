import React, { useRef, useState } from "react";
import {
  View,
  Platform,
  Share,
  Linking,
  useWindowDimensions,
} from "react-native";
import { WebView } from "react-native-webview";
import { setStringAsync } from "expo-clipboard";
import { useLocalSearchParams } from "expo-router";
import { T, Tap } from "../ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { useTheme } from "../theme";
import { useStore } from "../store";
import { status } from "../data";
import { trackingURL } from "../tracking";

const base = (
  process.env.EXPO_PUBLIC_PAKKER_URL ||
  (Platform.OS === "web" &&
  typeof window !== "undefined" &&
  window.location.origin === "http://127.0.0.1:48702"
    ? "http://127.0.0.1:48703"
    : "")
).replace(/\/$/, "");
export default function Sharing() {
  const { id, token } = useLocalSearchParams<{ id?: string; token?: string }>();
  const { items } = useStore(),
    { s, ink, bg, muted, dark } = useTheme();
  const [message, note] = useState("");
  const { height } = useWindowDimensions();
  const p = items.find((a) => a.id === id);
  const ref = useRef<WebView>(null);
  const url =
    base + "/deling.html" + (token ? "#delt=" + encodeURIComponent(token) : "");
  const info = {
    type: "skjold-share",
    dark,
    parcel: p
      ? { id: p.id, carrier: p.carrier, status: status(p), demo: !p.posten }
      : null,
  };
  const ready =
    !!base && (!id || !!p) && (!token || /^[a-zA-Z0-9_-]{43}$/.test(token));
  const title = token ? "Delt pakke" : id ? "Del pakke" : "Delte pakker";
  async function action(raw: string) {
    try {
      const { action, text } = JSON.parse(raw);
      if (action === "ready") {
        ref.current?.injectJavaScript(
          "window.startSharing(" + JSON.stringify(info) + ");true;",
        );
        return;
      }
      if (
        typeof text !== "string" ||
        !text.includes(base + "/deling.html#delt=")
      )
        return;
      if (action === "copy")
        note(
          (await setStringAsync(text))
            ? "Lenken er kopiert."
            : "Kunne ikke kopiere lenken.",
        );
      if (action === "sms")
        await Linking.openURL(
          "sms:" +
            (Platform.OS === "ios" ? "&" : "?") +
            "body=" +
            encodeURIComponent(text),
        );
      if (action === "system") await Share.share({ message: text });
    } catch {
      note("Kunne ikke åpne deling. Prøv å kopiere lenken.");
    }
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }}>
      <View style={{ ...s.row, padding: 16 }}>
        <Tap
          label="Tilbake"
          style={s.circle}
          on={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        >
          <ArrowLeft color={ink} />
        </Tap>
        <T font="extra" size={25}>
          {title}
        </T>
      </View>
      {!!message && (
        <View style={{ padding: 12 }}>
          <T color={muted}>{message}</T>
        </View>
      )}
      {!ready ? (
        <View style={{ padding: 20, gap: 16 }}>
          <T>
            {!base
              ? "Deling via Skjold er ikke konfigurert på denne enheten."
              : "Pakken eller lenken finnes ikke."}
          </T>
          {p && (
            <Tap
              style={s.cta}
              on={() =>
                void Share.share({
                  message: [
                    p.carrier,
                    p.id,
                    p.posten && trackingURL(p.carrier, p.id),
                  ]
                    .filter(Boolean)
                    .join(" "),
                })
              }
            >
              <T color={bg}>Del sporingsnummer via andre apper</T>
            </Tap>
          )}
        </View>
      ) : Platform.OS === "web" ? (
        <iframe
          title={title}
          style={{
            width: "100%",
            height: Math.max(270, height - 110),
            border: 0,
            flex: 1,
            paddingInline: 14,
            boxSizing: "border-box",
          }}
          src={url}
          allow="clipboard-write; web-share"
          onLoad={(e) => e.currentTarget.contentWindow?.postMessage(info, base)}
        />
      ) : (
        <WebView
          ref={ref}
          style={{ marginHorizontal: 14, backgroundColor: bg }}
          source={{ uri: url }}
          onError={() => note("Kunne ikke nå delingstjenesten.")}
          onMessage={(e) => {
            if (e.nativeEvent.url.split("#")[0] === base + "/deling.html")
              void action(e.nativeEvent.data);
          }}
          onShouldStartLoadWithRequest={(r) => {
            if (
              r.url.split("#")[0] === base + "/deling.html" ||
              r.url === "about:blank"
            )
              return true;
            if (r.url.startsWith("https://")) void Linking.openURL(r.url);
            return false;
          }}
        />
      )}
    </SafeAreaView>
  );
}
