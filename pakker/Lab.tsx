import React, { useEffect, useState, useRef } from "react";
import {
  AppState,
  Linking,
  Platform,
  ScrollView,
  TextInput,
  View,
  Pressable,
  RefreshControl,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Crypto from "expo-crypto";
import * as Browser from "expo-web-browser";
import * as Secure from "expo-secure-store";
import * as Clipboard from "expo-clipboard";
import { T } from "./ui";
import { useTheme } from "./theme";
import Mark from "./Mark";

type Session = { origin: string; token: string };
type Package = {
  id: number;
  trackingNo: string;
  name: string;
  carrier: string;
  status: string;
  archived: boolean;
  events: { ts: number; status: string; location?: string }[];
  localNo?: string;
  localCarrier?: string;
  url?: string;
  manual: boolean;
  via?: string;
  error?: string;
  eta?: string;
};
type Data = {
  items: Package[];
  mail: boolean;
  carriers: { id: string; name: string; live: boolean }[];
};
const key = "pakker.lab.v1",
  redirect = "parcelpocket://auth",
  client = "skjoldpakker";
const random = () =>
  Array.from(Crypto.getRandomBytes(32), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
async function login(input: string) {
  const url = new URL(input.trim());
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw Error();
  const origin = url.origin,
    state = random(),
    verifier = random();
  const cc = (
    await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      verifier,
      { encoding: Crypto.CryptoEncoding.BASE64 },
    )
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const result = await Browser.openAuthSessionAsync(
    origin +
      "/api/auth/skjold/start?" +
      new URLSearchParams({ client, redirect, state, cc }).toString(),
    redirect,
  );
  if (result.type !== "success") return;
  const back = new URL(result.url);
  if (
    result.url.split("?")[0] !== redirect ||
    back.searchParams.get("state") !== state ||
    !back.searchParams.get("code")
  )
    throw Error();
  const r = await fetch(origin + "/api/auth/token", {
    method: "POST",
    redirect: "error",
    credentials: "omit",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client,
      redirect,
      code: back.searchParams.get("code"),
      code_verifier: verifier,
    }),
  });
  const t = await r.json();
  if (!r.ok || t.app !== client || !/^pk_[\w-]{43}$/.test(t.token))
    throw Error();
  const session = { origin, token: t.token };
  await Secure.setItemAsync(key, JSON.stringify(session), {
    keychainAccessible: Secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return session;
}
export const Connect = React.createContext<null | (() => void)>(null);
export default function Lab({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session>(),
    [open, show] = useState(false),
    [ready, setReady] = useState(false);
  const [url, address] = useState("https://"),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const { s, accent } = useTheme();
  useEffect(() => {
    if (Platform.OS === "web") return;
    Secure.getItemAsync(key)
      .then((v) => {
        if (v) setSession(JSON.parse(v));
      })
      .catch(() => fail("Kunne ikke hente innloggingen."))
      .finally(() => setReady(true));
  }, []);
  if (Platform.OS === "web") return <>{children}</>;
  if (!ready) return null;
  if (session)
    return (
      <Live
        session={session}
        exit={async () => {
          await Secure.deleteItemAsync(key);
          setSession(undefined);
          show(true);
        }}
      />
    );
  if (!open)
    return (
      <Connect.Provider value={() => show(true)}>{children}</Connect.Provider>
    );
  return (
    <Page>
      <T size={26} font="extra">
        Koble til Skjold Lab
      </T>
      <T>
        Oppgi HTTPS-adressen til din egen Lab-server. Du logger inn hos Skjold
        Cloud.
      </T>
      <TextInput
        accessibilityLabel="Lab-adresse"
        value={url}
        onChangeText={address}
        style={s.input}
        autoCorrect={false}
        autoCapitalize="none"
        keyboardType="url"
      />
      <Pressable
        disabled={busy}
        onPress={async () => {
          wait(true);
          fail("");
          try {
            const t = await login(url);
            if (t) setSession(t);
          } catch {
            fail(
              "Kunne ikke logge inn. Kontroller adressen og at Lab støtter Pakker.",
            );
          } finally {
            wait(false);
          }
        }}
      >
        <T color={accent} size={18}>
          {busy ? "Venter på Skjold …" : "Logg inn med Skjold"}
        </T>
      </Pressable>
      {error && <T>{error}</T>}
      <Pressable disabled={busy} onPress={() => show(false)}>
        <T>Tilbake</T>
      </Pressable>
    </Page>
  );
}
function Page({
  children,
  refresh,
  busy = false,
}: {
  children: React.ReactNode;
  refresh?: () => void;
  busy?: boolean;
}) {
  const { bg } = useTheme(),
    safe = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: bg }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        refresh ? (
          <RefreshControl refreshing={busy} onRefresh={refresh} />
        ) : undefined
      }
      contentContainerStyle={{
        paddingTop: safe.top + 20,
        paddingBottom: safe.bottom + 34,
        gap: 22,
        paddingHorizontal: 22,
        maxWidth: 760,
        width: "100%",
        alignSelf: "center",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Mark size={36} />
        <T size={32} font="extra">
          Pakker
        </T>
      </View>
      {children}
    </ScrollView>
  );
}
function Live({
  session,
  exit,
}: {
  session: Session;
  exit: () => Promise<void>;
}) {
  const { s, accent, soft, muted } = useTheme();
  const [data, set] = useState<Data>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [arch, archive] = useState(false),
    [adding, add] = useState(false),
    [no, number] = useState(""),
    [name, title] = useState(""),
    [carrier, choose] = useState(""),
    [detail, expand] = useState<number>();
  const lock = useRef(false);
  async function request(path = "", method = "GET", body?: object) {
    const r = await fetch(session.origin + "/api/pakker" + path, {
      method,
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: "Bearer " + session.token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (r.status === 401) {
      await exit();
      throw Error();
    }
    if (!r.ok) throw Error();
    return r.json();
  }
  async function load(action?: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail("");
    try {
      if (action) await action();
      const d = await request();
      if (!Array.isArray(d.items) || !Array.isArray(d.carriers)) throw Error();
      set(d);
    } catch {
      fail("Kunne ikke synkronisere. Kontroller tilkoblingen og prøv igjen.");
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  useEffect(() => {
    void load();
    const sub = AppState.addEventListener("change", (v) => {
      if (v === "active") void load();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void load();
    }, 60000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, []);
  const button = (label: string, on: () => void, selected = false) => (
    <Pressable
      key={label}
      disabled={busy}
      accessibilityRole="button"
      onPress={on}
      style={{
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 18,
        backgroundColor: soft,
      }}
    >
      <T color={accent}>
        {selected ? "✓ " : ""}
        {label}
      </T>
    </Pressable>
  );
  const row = { flexDirection: "row", flexWrap: "wrap", gap: 8 } as const;
  const items = data?.items.filter((x) => x.archived === arch);
  return (
    <Page refresh={() => void load()} busy={busy}>
      <View style={row}>
        {button("Sendinger", () => archive(false), !arch)}
        {button("Arkiv", () => archive(true), arch)}
        {button(adding ? "Avbryt" : "+ Ny pakke", () => add(!adding))}
      </View>
      {error && <T>{error}</T>}
      {adding && (
        <View style={{ gap: 12 }}>
          <TextInput
            style={s.input}
            placeholderTextColor={muted}
            placeholder="Sporingsnummer"
            value={no}
            onChangeText={number}
            autoCapitalize="characters"
            autoCorrect={false}
          />
          <TextInput
            style={s.input}
            placeholderTextColor={muted}
            placeholder="Navn (valgfritt)"
            value={name}
            onChangeText={title}
          />
          <T>
            Velger du transportør for et eksisterende nummer, endres
            sporingsvalget i Lab.
          </T>
          <T>Direkte oppslag uten nøkkel</T>
          <View style={row}>
            {button("Automatisk", () => choose(""), !carrier)}
            {data?.carriers
              .filter((x) => x.live)
              .map((x) => button(x.name, () => choose(x.id), carrier === x.id))}
          </View>
          <T>Via e-post eller transportørens nettside</T>
          <View style={row}>
            {data?.carriers
              .filter((x) => !x.live)
              .map((x) => button(x.name, () => choose(x.id), carrier === x.id))}
          </View>
          {button("Spor pakke", () => {
            if (
              !/^[a-z0-9]{6,40}$/i.test(no.replace(/[\s-]/g, "")) ||
              !/\d/.test(no)
            )
              return fail("Kontroller sporingsnummeret.");
            void load(async () => {
              await request("", "POST", { trackingNo: no, name, carrier });
              number("");
              title("");
              choose("");
              add(false);
              archive(false);
            });
          })}
        </View>
      )}
      {items?.length === 0 && (
        <T>{arch ? "Arkivet er tomt." : "Ingen aktive sendinger."}</T>
      )}
      {items?.map((x) => (
        <View key={x.id} style={[s.line, { gap: 10, paddingBottom: 16 }]}>
          <Pressable
            onPress={() => expand(detail === x.id ? undefined : x.id)}
            style={{ gap: 6 }}
          >
            <T color={muted}>
              {x.carrier} · {x.trackingNo}
            </T>
            <T font="extra" size={21}>
              {x.name}
            </T>
            <T color={accent}>
              {x.status}
              {x.eta ? " · " + x.eta : ""}
            </T>
          </Pressable>
          {detail === x.id && (
            <>
              {x.localNo && (
                <T>
                  Videre med {x.localCarrier} · {x.localNo}
                </T>
              )}
              {x.via && <T>{x.via}</T>}
              {x.error && <T color={muted}>{x.error}</T>}
              {x.events.map((e, i) => (
                <View key={i}>
                  <T>{e.status}</T>
                  <T color={muted} size={13}>
                    {new Date(e.ts).toLocaleString("nb-NO")} {e.location}
                  </T>
                </View>
              ))}
              <View style={row}>
                {button(
                  "Kopier nummer",
                  () => void Clipboard.setStringAsync(x.trackingNo),
                )}
                {x.url?.startsWith("https://") &&
                  button(
                    x.manual ? "Åpne nettside" : "Åpne sporing",
                    () =>
                      void Linking.openURL(x.url!).catch(() =>
                        fail("Kunne ikke åpne lenken."),
                      ),
                  )}
                {button(
                  arch ? "Gjenopprett" : "Arkiver",
                  () =>
                    void load(async () => {
                      await request("/" + x.id, "PUT", { archived: !arch });
                    }),
                )}
              </View>
            </>
          )}
        </View>
      ))}
      <T color={muted}>
        {data?.mail
          ? "E-postimport er aktiv i Skjold Cloud."
          : "E-postimport er ikke aktiv. Velg en egen pakkemappe i Skjold Cloud når tjenesten er tilgjengelig."}
      </T>
      <T color={muted}>{session.origin}</T>
      <View style={row}>
        {button("Synkroniser", () => void load())}
        {button("Logg ut", async () => {
          try {
            await request("/logout", "POST");
          } catch {}
          await exit();
        })}
      </View>
    </Page>
  );
}
