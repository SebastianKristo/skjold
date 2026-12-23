import React, { useEffect, useState, useCallback } from "react";
import { Platform, View } from "react-native";
import { WebView } from "react-native-webview";
import { pageURL, readRows, readerScript, trusted } from "./dynamicTracking";
import { lookup, type Snapshot } from "./posten";
import { usesPage } from "./tracking";

type Job = {
  url: string;
  carrier: string;
  done: (s: Snapshot) => void;
  fail: (error: Error) => void;
};
export function useCarrierReader() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const request = useCallback(
    async (id: string, carrier: string, link?: string) => {
      if (!usesPage(carrier)) return lookup(id, carrier);
      if (Platform.OS === "web")
        throw Error(
          "Direkte oppslag for denne transportøren krever mobilappen.",
        );
      const url = pageURL(carrier, id, link);
      return new Promise<Snapshot>((resolve, reject) => {
        const finish = () => {
          clearTimeout(timeout);
          setJobs((old) => old.filter((j) => j !== job));
        };
        const job: Job = {
          url,
          carrier,
          done: (s) => {
            finish();
            resolve(s);
          },
          fail: (e) => {
            finish();
            reject(e);
          },
        };
        const timeout = setTimeout(
          () => job.fail(new Error("Oppslaget tok for lang tid. Prøv igjen.")),
          45000,
        );
        setJobs((old) => [...old, job]);
      });
    },
    [],
  );
  return { request, job: jobs[0] };
}

export function CarrierReader({ job }: { job: Job }) {
  const { carrier, url } = job;
  const failure = useCallback(
    () =>
      job.fail(
        new Error(
          "Kunne ikke lese historikken hos " +
            carrier +
            ". Prøv igjen eller åpne sporingssiden.",
        ),
      ),
    [job, carrier],
  );
  useEffect(() => {
    const timer = setTimeout(failure, 22000);
    return () => clearTimeout(timer);
  }, [failure]);
  return (
    <View
      pointerEvents="none"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: "absolute",
        width: 390,
        height: 780,
        opacity: 0,
        overflow: "hidden",
      }}
    >
      <WebView
        source={{ uri: url }}
        originWhitelist={["*"]}
        incognito
        sharedCookiesEnabled={false}
        thirdPartyCookiesEnabled={false}
        onShouldStartLoadWithRequest={(e) => trusted(carrier, e.url)}
        onOpenWindow={() => {}}
        javaScriptCanOpenWindowsAutomatically={false}
        allowsInlineMediaPlayback={false}
        mediaPlaybackRequiresUserAction
        allowFileAccess={false}
        mixedContentMode="never"
        geolocationEnabled={false}
        injectedJavaScript={readerScript}
        onMessage={(e) => {
          const { data, url: origin } = e.nativeEvent;
          if (!trusted(carrier, origin) || data.length > 150000) return;
          try {
            const msg = JSON.parse(data);
            if (!Array.isArray(msg.rows) || msg.rows.length > 180) return;
            const result = readRows(msg.rows, msg.contacts);
            if (result) job.done(result);
          } catch {
            /* A page may send unrelated messages. */
          }
        }}
        onError={failure}
        onHttpError={(e) => {
          if (e.nativeEvent.url === url) failure();
        }}
        onContentProcessDidTerminate={failure}
        onRenderProcessGone={failure}
      />
    </View>
  );
}
