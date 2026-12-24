import React, { useEffect, useState } from "react";
import { Alert, Modal, SafeAreaView, useColorScheme } from "react-native";
import { WebView } from "react-native-webview";
import html from "./StudioEntry.json";
import { getItemAsync as read, setItemAsync as write } from "expo-secure-store";
import {pair} from "./Pair";

// This WebView contains only the local design and preferences. Authentication
// stays with the native app. Do not inject credentials, sessions or demo users.
export function FirstRun({name, done, login}: {name: string; done: () => void; login?: () => void}) {
  const key = "skjold.intro.v5." + name.toLowerCase();
  const [open, setOpen] = useState(false);
  const pending=React.useRef<AbortController|null>(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  const dark = useColorScheme() === "dark";
  useEffect(() => {
    if (login) return;
    let active = true;
    read(key).then(value => {
      if (active) value ? done() : setOpen(true);
    }).catch(() => { if (active) done(); });
    return () => { active = false; };
  }, [key, done, login]);
  if (!open && !login) return null;
  const variant = JSON.stringify(name).replace(/</g, "\\u003c");
  const source = html.replace("<script>", () => "<script>window.appVariant=" + variant + ";");
  const screen = (
      <SafeAreaView style={{ flex: 1, backgroundColor: dark ? "#101014" : "#fff" }}>
        <WebView
          source={{html:source}}
          originWhitelist={["*"]}
          onShouldStartLoadWithRequest={r => r.url === "about:blank" || r.url.startsWith("data:text/html")}
          allowFileAccess={false}
          setSupportMultipleWindows={false}
          onError={done}
          onMessage={async e => {
            const data = e.nativeEvent.data;
            if(data.length > 1024) return;
            try {
              const result = JSON.parse(data);
              if (result.app.toLowerCase() !== name.toLowerCase()) return;
              if (result.target) {
                if (typeof result.target !== "string" || !/^https:\/\/[a-z0-9.-]+(:[0-9]{1,5})?\/mobil\/[a-zA-Z]+#connect$/.test(result.target) ||
                    !result.target.endsWith("/mobil/" + result.app + "#connect")) return;
                if(pending.current)return;
                const controller = new AbortController();
                pending.current=controller;
                try {
                  if(await pair(result.target,controller.signal)){
                    await write(key,JSON.stringify({app:result.app,setup:result.setup,prefs:result.prefs})).catch(()=>{});
                    done();
                  }
                } catch {
                  if(!controller.signal.aborted)Alert.alert("Kunne ikke koble til", "Sjekk adressen, HTTPS-sertifikatet og apptilgangen. Prøv igjen.");
                } finally { pending.current=null; }
                return;
              }
              if (login && !result.setup) return login();
              await write(key, data);
            } catch { /* Keep the native sign-in accessible if storage fails. */ }
            done();
          }}
        />
      </SafeAreaView>
  );
  return login ? screen : <Modal visible animationType="none" onRequestClose={done}>{screen}</Modal>;
}
