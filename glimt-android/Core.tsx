import React from "react";
import {
  Alert,
  Image,
  Linking,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { fetch as streamFetch } from "expo/fetch";
import type { Turn } from "./conversations";

type Model = { id: string; model: string; provider: string; cloud: boolean };
type Tools = {
  memory: boolean;
  web: boolean;
  images: boolean;
  services: boolean;
};
type Item = { source: string; text: string };
export type Hit = { title: string; url: string; image?: string };
export const sources = ["Drive", "Bilder", "Kalender", "Finans"];
const lower = (s: string) => s.toLowerCase();
// Tilgangen kommer fra innloggingslaget. revoke trekker den tilbake der.
export async function connect(
  base: string,
  access: string,
  exit: () => void,
  os = "",
  revoke: () => void = () => {},
) {
  let token = access;
  const requests = new Set<AbortController>();
  async function call(
    path: string,
    body?: object,
    signal?: AbortSignal,
    stream = false,
  ) {
    const controller = new AbortController();
    const stop = () => controller.abort();
    if (signal?.aborted) throw Error("Avbrutt");
    signal?.addEventListener("abort", stop);
    requests.add(controller);
    const timer = setTimeout(stop, stream ? 140000 : 25000);
    try {
      const f = Platform.OS === "web" ? fetch : streamFetch;
      const r = await f(base + "/api/" + path, {
        method: body ? "POST" : "GET",
        credentials: "omit",
        redirect: "error",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!r.ok) {
        if (r.status === 401 && token) exit();
        throw Error(
          r.status === 401
            ? "Koden eller økten er utløpt."
            : r.status === 403
              ? "Tilgang mangler. Sjekk Skjold Cloud."
              : "Tjenesten er ikke tilgjengelig.",
        );
      }
      if (stream) return r;
      return await r.json();
    } finally {
      clearTimeout(timer);
      requests.delete(controller);
      signal?.removeEventListener("abort", stop);
    }
  }
  const { models, tools }: { models: Model[]; tools: Tools } =
    await call("ai/models");
  const options = models
    .map((m) => ({
      ...m,
      name:
        m.provider +
        " · " +
        m.model +
        (models.filter((x) => x.model === m.model && x.provider === m.provider)
          .length > 1
          ? " (" + m.id + ")"
          : ""),
      group: m.cloud ? "Sky" : "Lokalt",
    }))
    .sort((a, b) => Number(a.cloud) - Number(b.cloud));
  const grants: string[] = (await call("ai/sources")).enabled;
  async function logout() {
    requests.forEach((r) => r.abort());
    revoke();
    token = "";
    exit();
  }
  return {
    base,
    os,
    options,
    tools,
    call,
    logout,
    grants: sources.filter((x) => grants.includes(lower(x))),
  };
}
export type Client = Awaited<ReturnType<typeof connect>>;
export const Core = React.createContext<Client | null>(null);
function confirm(title: string, details: string) {
  if (Platform.OS === "web")
    return Promise.resolve(window.confirm(title + "\n" + details));
  return new Promise<boolean>((resolve) =>
    Alert.alert(
      title,
      details,
      [
        { text: "Avbryt", onPress: () => resolve(false) },
        { text: "Godkjenn én gang", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}
export async function run(
  client: Client,
  t: Turn,
  previous: Turn[],
  enabled: string[],
  memory: boolean,
  web: boolean,
  signal: AbortSignal,
  update: (v: Partial<Turn>) => void,
) {
  const model = client.options.find((m) => m.name === t.model);
  if (!model) throw Error("Velg en tilgjengelig modell først.");
  if (t.file)
    throw Error("Vedlegg er ikke sendt. Send spørsmålet uten vedlegg.");
  const api = (path: string, body: object) =>
    client.call("ai/" + path, body, signal);
  const image = t.q.match(
    /^(?:vis(?: meg)?|finn|søk etter) (?:et |noen )?(?:bilde|bilder|foto|fotografier) av (.+)$/i,
  );
  const context: string[] = [],
    items: Item[] = [];
  if (image || web) {
    if (image ? !client.tools.images : !client.tools.web)
      throw Error("Søk er ikke satt opp på serveren.");
    const query = image ? image[1] : t.q;
    if (!(await confirm("Søke på det åpne nettet?", query)))
      throw Error("Avbrutt.");
    update({ stageText: image ? "Henter bilder" : "Søker på nettet" });
    const hits: Hit[] = (
      await api("search", {
        kind: image ? "images" : "web",
        query,
        confirm: true,
      })
    ).results;
    if (!hits.length) throw Error("Fant ingen treff.");
    update({ hits });
    if (image) {
      update({
        reply: "Bildetreff for «" + query + "». Kontroller motivet hos kilden.",
      });
      return;
    }
    context.push(
      ...hits.map(
        (x: any, i) => "[" + (i + 1) + "] " + x.title + " " + x.snippet,
      ),
    );
  }
  if (memory) {
    update({ stageText: "Henter notater" });
    const { notes } = await api("memory", {
      action: "recall",
      text: t.q.slice(0, 2000),
    });
    context.push(...notes.map((n: any) => "Notat: " + n.note));
  }
  if (enabled.length) {
    if (!(await confirm("Søk i " + enabled.join(", ") + "?", t.q)))
      throw Error("Avbrutt.");
    for (const name of enabled) {
      update({ stageText: "Søker i " + name });
      const r = await api("context", {
        source: lower(name),
        query: t.q.slice(0, 160),
      });
      items.push(...r.items);
    }
    if (!items.length)
      throw Error("Ingen treff i valgte tjenester. Prøv et annet søk.");
  }
  if (model.provider === "hermes" && (items.length || context.length))
    throw Error("Slå av kilder, minne og nett før du bruker Hermes.");
  const history = previous
    .filter((x) => x.reply && !x.failed)
    .slice(-6)
    .flatMap((x) => [
      { role: "user", content: x.q.slice(0, 3000) },
      { role: "assistant", content: x.reply!.slice(0, 4000) },
    ]);
  const payload: any = {
    model: model.id,
    prompt: t.q,
    history,
    items,
    ...(context.length ? { context: context.join("\n").slice(0, 10000) } : {}),
  };
  if (model.cloud) {
    const preview = await api("preview", payload);
    if (
      !(await confirm(
        model.provider === "hermes"
          ? "Sende til Hermes med verktøy?"
          : "Dele med " + preview.model + "?",
        preview.host +
          "\n" +
          preview.messages.map((x: any) => x.content).join("\n\n"),
      ))
    )
      throw Error("Avbrutt før deling.");
    Object.assign(payload, { confirm: true, consent: preview.nonce });
  }
  const response = await client.call("ai/chat", payload, signal, true);
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel);
  let buf = "",
    reply = "",
    finished = false;
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (buf + decoder.decode(value, { stream: true })).split("\n");
      buf = lines.pop()!;
      for (const line of lines.filter(Boolean)) {
        const e = JSON.parse(line);
        if (e.type === "error")
          throw Error("Modellen svarte ikke. Ingen annen modell ble brukt.");
        if (e.type === "activity")
          update({
            stageText: e.stage === "connecting" ? "Kobler til" : "Glimt svarer",
          });
        if (e.type === "delta") {
          reply += e.text;
          update({ reply });
        }
        if (e.type === "done") {
          finished = true;
          update({
            elapsedMs: e.ms,
            ...(!model.cloud && e.tokensPerSecond
              ? {
                  generation: {
                    tokensPerSecond: e.tokensPerSecond,
                    demo: false,
                  },
                }
              : {}),
          });
        }
      }
    }
    if (!finished) throw Error("Svaret ble avbrutt.");
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}
export function SaveNote({ client, text }: { client: Client; text: string }) {
  const [saved, set] = React.useState(false);
  const note = text.slice(0, 2000);
  return (
    <Pressable
      disabled={saved}
      onPress={async () => {
        if (!(await confirm("Lagre i ditt Glimt-minne?", note))) return;
        try {
          await client.call("ai/memory", { action: "save", text: note });
          set(true);
        } catch {
          Alert.alert("Kunne ikke lagre notatet.");
        }
      }}
    >
      <Text style={{ color: "#9485de", paddingVertical: 8 }}>
        {saved ? "Lagret i minnet" : "Husk dette svaret"}
      </Text>
    </Pressable>
  );
}
export function Cards({ hits }: { hits?: Hit[] }) {
  return (
    <>
      {hits?.map((x, i) => (
        <Pressable
          key={i}
          onPress={() => {
            if (/^https:\/\//.test(x.url)) void Linking.openURL(x.url);
          }}
        >
          {x.image &&
            /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(x.image) && (
              <Image
                style={{ width: "100%", height: 190, borderRadius: 14 }}
                resizeMode="contain"
                source={{ uri: x.image }}
              />
            )}
          <Text style={{ color: "#9182d2", paddingVertical: 8 }}>
            [{i + 1}] {x.title} ↗
          </Text>
        </Pressable>
      ))}
    </>
  );
}
export function Notes({ client, ink }: { client: Client; ink: string }) {
  const [notes, set] = React.useState<{ id: string; note: string }[]>([]),
    [text, write] = React.useState("");
  async function refresh(action?: object) {
    try {
      if (action) await client.call("ai/memory", action);
      set((await client.call("ai/memory", { action: "list" })).notes);
      if (action) write("");
    } catch {
      Alert.alert("Minnet er utilgjengelig.");
    }
  }
  React.useEffect(() => {
    void refresh();
  }, []);
  return (
    <View style={{ gap: 12 }}>
      <TextInput
        placeholder="Hva skal Glimt huske?"
        placeholderTextColor="#929292"
        style={{
          color: ink,
          padding: 12,
          borderRadius: 14,
          backgroundColor: "#8882",
        }}
        value={text}
        onChangeText={write}
        maxLength={2000}
      />
      <Pressable
        disabled={!text.trim()}
        onPress={() => refresh({ action: "save", text })}
      >
        <Text style={{ color: ink }}>Lagre notat</Text>
      </Pressable>
      {notes.map((n) => (
        <View key={n.id}>
          <Text style={{ color: ink }}>{n.note}</Text>
          <Pressable onPress={() => refresh({ action: "delete", id: n.id })}>
            <Text style={{ paddingVertical: 8, color: "#df7777" }}>Glem</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
