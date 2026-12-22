import React, { useState, useRef, useEffect } from "react";
import { View, TextInput, ScrollView, Keyboard } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import { ArrowUp, Globe, LockKeyhole } from "lucide-react-native";
import { GlimtMerke } from "./GlimtMerke";
import { Button, T, usePalette } from "./ui";
import { type Entry, local, money, total } from "./ledger";
import { lookup } from "./search";
import type { FinanceRequest } from "./finance";
import { labQuery, type PurchaseRef, type Mode, type Scope } from "./labQuery";
type Event = { id: string; event: string; data: string };
export const labEvents = requireOptionalNativeModule<{
  addListener: (name: string, cb: (e: Event) => void) => { remove: () => void };
}>("FinansControls");
const errors: Record<string, string> = {
  expired: "Logg inn igjen.",
  forbidden: "Du mangler tilgang.",
  confirm: "Lab krever bekreftelse. Ingen skybruk ble godkjent.",
  offline: "Forbindelsen ble brutt. Prøv igjen.",
  denied: "Lab kunne ikke svare.",
  none: "Logg inn igjen.",
  cancelled: "Avbrutt.",
  invalid: "Ugyldig svar fra Lab.",
};
const summary = (obj: any) =>
  typeof obj === "string"
    ? obj
    : [
        obj?.label,
        obj?.title,
        obj?.name,
        obj?.merchant,
        obj?.date,
        obj?.value,
        obj?.amount,
        obj?.source,
        obj?.url,
      ]
        .filter((v) => typeof v === "string" || typeof v === "number")
        .join(" · ");
export function reference(row: {receiptId?: unknown;txId?:unknown;id?:unknown}):PurchaseRef|undefined {
  if(typeof row?.receiptId==="string" && row.receiptId) return {receiptId:row.receiptId};
  const txId = row?.txId ?? (typeof row?.id==="string" && /^server:\d+$/.test(row.id)?Number(row.id.slice(7)):null);
  return typeof txId==="number" && Number.isSafeInteger(txId) ? {txId} : undefined;
}
export function LabSearch(props: {
  initialQuery: string;
  entries: Entry[];
  open: (entry: Entry) => void;
  inline?: boolean;
  purchaseContext: React.MutableRefObject<PurchaseRef | undefined>;
  request: FinanceRequest;
  folder: string;
  account: string;
  info: Scope;
  input: React.RefObject<TextInput | null>;
}) {
  const [mode, choose] = useState<Mode>("Bilag");
  const { s, pale, ink } = usePalette();
  if (props.inline) return <Conversation mode="Bilag" {...props} />;
  return (
    <View style={{ gap: 14 }}>
      <View style={s.row}>
        {(["Bilag", "Kalender", "Offentlig"] as const).map((m) => (
          <Button
            key={m}
            style={s.grow}
            on={() => choose(m)}
            selected={mode === m}
          >
            <View
              style={[
                s.center,
                {
                  borderRadius: 20,
                  minHeight: 42,
                  backgroundColor: mode === m ? "#d6ccff" : pale,
                },
              ]}
            >
              <T color={mode === m ? "#201a38" : ink} bold size={13}>
                {m}
              </T>
            </View>
          </Button>
        ))}
      </View>
      <Conversation key={mode} mode={mode} {...props} />
    </View>
  );
}
function Conversation({
  purchaseContext,
  inline,
  entries,
  open,
  initialQuery,
  mode,
  request,
  folder,
  account,
  info,
  input,
}: React.ComponentProps<typeof LabSearch> & { mode: Mode }) {
  const { s, ink, gray, pale, card } = usePalette();
  const [q, type] = useState(mode === "Bilag" ? initialQuery : ""),
    [links, link] = useState<string[]>([]),
    [answer, set] = useState(""),
    [details, show] = useState<string[]>([]),
    [models, list] = useState<any[]>([]),
    [model, pick] = useState("auto"),
    [web, toggle] = useState(true),
    [busy, wait] = useState(false),
    [chatId, chat] = useState<string>(),
    [caption, describe] = useState("");
  const active = useRef(""),
    retry = useRef({ text: "", id: "" }),
    locked = useRef(false);
  const pub = mode === "Offentlig";
  useEffect(() => {
    let alive = true;
    if (mode !== "Bilag")
      request(pub ? "models" : "calendars", {})
        .then((raw) => {
          if (!alive) return;
          if (errors[raw]) {
            describe(errors[raw]);
            return;
          }
          const data = JSON.parse(raw);
          if (pub)
            list(
              (data.models ?? []).filter(
                (m: any) =>
                  m.installed !== false && m.kind !== "sky" && m.id !== "auto",
              ),
            );
          else
            describe(
              data.calendars.map((c: any) => c.name).join(" · ") ||
                "Ingen kalendere",
            );
        })
        .catch(() => {
          if (alive) describe("Fikk ikke hentet listen.");
        });
    const listener = labEvents?.addListener("labEvent", (e) => {
      if (!active.current || e.id !== active.current) return;
      try {
        const d = JSON.parse(e.data);
        if (e.event === "meta") show([d.modelName || d.model].filter(Boolean));
        if (e.event === "delta") set((t) => t + (d.text ?? ""));
        if (e.event === "facts" || e.event === "done")
          show((old) =>
            Array.from(
              new Set([
                ...old,
                ...[...(d.facts ?? []), ...(d.web?.hits ?? [])]
                  .map(summary)
                  .filter(Boolean),
              ]),
            ),
          );
      } catch {
        set("Ugyldig svar fra Lab.");
      }
    });
    return () => {
      alive = false;
      listener?.remove();
      if (active.current && pub) void request("cancel", {});
      active.current = "";
    };
  }, []);
  async function send(text: string) {
    if (locked.current) return;
    locked.current = true;
    Keyboard.dismiss();
    wait(true);
    set("");
    show([]);
    link([]);
    if (mode === "Bilag") {
      const result = lookup(text, entries, [], true);
      if (result.visit && (result.visit.hasItemLines !== false || folder !== "Alle eiendommer" || account !== "Alle kontoer")) {
        purchaseContext.current = reference(result.visit);
        link([result.visit.id]);
        set(result.explanation);
        wait(false);
        locked.current = false;
        return;
      }
    }
    const ticket = String(Date.now());
    active.current = ticket;
    try {
      if (retry.current.text !== text || !retry.current.id)
        retry.current = { text, id: await request("uuid", {}) };
      if (active.current !== ticket) return;
      const { action, body } = labQuery(mode, text, {
        model,
        web,
        chatId,
        folder,
        account,
        info,
        requestId: retry.current.id,
        previous: purchaseContext.current,
      });
      purchaseContext.current = undefined;
      const raw = await request(action, {
        body: JSON.stringify(body),
        id: ticket,
      });
      if (active.current !== ticket) return;
      if (errors[raw]) {
        set(errors[raw]);
        return;
      }
      const d = JSON.parse(raw);
      retry.current = { text: "", id: "" };
      if (pub) {
        chat(d.chatId);
        type("");
        set((t) => t || d.text || "Ingen treff.");
        show((old) => [
          ...old,
          [
            d.auto?.modelName || d.model || d.engine,
            d.ms != null ? d.ms + " ms" : "",
            d.tokensPerSec != null ? d.tokensPerSec + " tok/s" : "",
            d.chatId ? "Samtale " + d.chatId : "",
          ]
            .filter(Boolean)
            .join(" · "),
        ]);
      } else {
        if (mode === "Bilag" && d.cards?.length === 1 && (d.hits ?? 1) === 1) {
          purchaseContext.current = reference(d.cards[0]);
        }
        const ids = new Set<string>();
        const remaining = (d.cards ?? []).filter((c: any) => {
          if (mode !== "Bilag") return true;
          const entry = entries.find((e) =>
            c?.txId != null
              ? e.id === "server:" + c.txId
              : c?.receiptId != null && e.receiptId === String(c.receiptId),
          );
          if (!entry) return true;
          ids.add(entry.id);
          return false;
        });
        link([...ids]);
        set(
          d.text ||
            d.reply ||
            (ids.size ? "Fant disse kjøpene." : "Ingen treff."),
        );
        show(
          [
            d.hits != null ? String(d.hits) + " treff" : "",
            ...[...remaining, ...(d.sources ?? []), ...(d.items ?? [])].map(
              summary,
            ),
          ].filter(Boolean),
        );
      }
    } catch (e) {
      if (active.current === ticket)
        set(
          e instanceof Error &&
            /^(Skriv|Lab støtter|Velg|Fant ingen|Dette kan)/.test(e.message)
            ? e.message
            : "Kunne ikke hente svar.",
        );
    } finally {
      locked.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    if (inline && mode === "Bilag" && initialQuery.trim())
      void send(initialQuery);
  }, []);
  const linked = links
    .map((id) => entries.find((e) => e.id === id))
    .filter((e): e is Entry => !!e);
  const Icon = pub ? Globe : LockKeyhole;
  return (
    <View style={{ gap: 14 }}>
      <View style={s.row}>
        <Icon size={16} color={gray} />
        <T style={s.grow} size={13} color={gray}>
          {pub
            ? web
              ? "Nettsøk Auto kan sende spørsmålet til nettet. Bare offentlig tekst."
              : "Nettsøk er av. Bruk bare offentlig tekst."
            : mode === "Kalender"
              ? "Lokalt i Lab · Kalender"
              : [folder, account, info.summary].filter(Boolean).join(" · ")}
        </T>
      </View>
      {!inline && (
        <>
          {" "}
          {caption ? (
            <T color={gray} size={13}>
              {caption}
            </T>
          ) : null}
          {pub && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {[
                { id: "web", name: web ? "Nettsøk Auto" : "Nettsøk Av" },
                { id: "auto", name: "Auto" },
                ...models,
              ].map((m) => (
                <Button
                  key={m.id}
                  on={() => {
                    if (!busy) m.id === "web" ? toggle(!web) : pick(m.id);
                  }}
                >
                  <View
                    style={{
                      backgroundColor: m.id === model ? "#d6f887" : pale,
                      borderRadius: 24,
                      padding: 13,
                    }}
                  >
                    <T size={13} color={m.id === model ? "#121217" : ink}>
                      {m.name || m.id}
                    </T>
                  </View>
                </Button>
              ))}
            </ScrollView>
          )}
          <View
            style={[
              s.row,
              {
                backgroundColor: "#efeaff",
                padding: 7,
                paddingLeft: 16,
                borderRadius: 30,
              },
            ]}
          >
            <GlimtMerke busy={busy} size={28} />
            <TextInput
              ref={input}
              style={[
                s.grow,
                { color: "#13141c", fontSize: 16, minHeight: 44 },
              ]}
              editable={!busy}
              placeholderTextColor="#626474"
              placeholder={
                pub
                  ? "Spør om noe offentlig …"
                  : mode === "Kalender"
                    ? "Velg tidsrom under"
                    : "Spør om et kjøp …"
              }
              maxLength={300}
              onSubmitEditing={() => send(q)}
              value={q}
              onChangeText={type}
            />
            <Button label="Send" on={() => send(q)}>
              <View
                style={[
                  s.center,
                  {
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    backgroundColor: "#262039",
                  },
                ]}
              >
                <ArrowUp color="#fff" />
              </View>
            </Button>
          </View>
        </>
      )}{" "}
      {busy && (
        <Button
          on={() => {
            active.current = "";
            set("Avbrutt.");
            if (pub) void request("cancel", {});
          }}
        >
          <T>Glimt søker … Avbryt</T>
        </Button>
      )}
      {answer !== "" && (
        <View
          style={{
            backgroundColor: card,
            borderRadius: 22,
            padding: 17,
            gap: 10,
          }}
        >
          {linked.length !== 1 && <T>{answer}</T>}
          {linked.map((e) => (
            <Button key={e.id} on={() => open(e)}>
              <View style={{ gap: 10, paddingVertical: 6 }}>
                {linked.length === 1 && <T>{answer}</T>}
                <T bold>
                  {e.merchant} · {local(e.date)} · {money(total(e))}
                </T>
                <T>Åpne transaksjon →</T>
              </View>
            </Button>
          ))}
          {[...new Set(details)].map((v) => (
            <T key={v} color={gray} size={13}>
              {v}
            </T>
          ))}
        </View>
      )}
      {pub && chatId && !busy && (
        <Button
          on={() => {
            chat(undefined);
            show([]);
            set("");
            type("");
          }}
        >
          <T>Ny samtale</T>
        </Button>
      )}
      {!inline &&
        !busy &&
        !answer &&
        !pub &&
        (mode === "Kalender"
          ? ["i dag", "i morgen", "denne uka", "neste uke"].map(
              (p) => "Hva har jeg i kalenderen " + p + "?",
            )
          : [
              "Når kjøpte jeg sist skruer på Biltema?",
              "Hva brukte jeg på mat denne måneden?",
            ]
        ).map((v) => (
          <Button
            key={v}
            on={() => {
              type(v);
              send(v);
            }}
          >
            <View
              style={{ backgroundColor: card, borderRadius: 20, padding: 16 }}
            >
              <T size={15}>{v}</T>
            </View>
          </Button>
        ))}
    </View>
  );
}
