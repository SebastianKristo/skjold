import { success, trykk, warn } from "./haptics";
import {
  defaultNames,
  learnedTopic,
  localTopic,
  type TopicState,
} from "./topics";
import { local, type Entry } from "./ledger";
import React, { useState, useEffect } from "react";
import { Pressable, View, ScrollView, TextInput } from "react-native";
import { Action, T, usePalette } from "./ui";
import type { FinanceRequest } from "./finance";

import { FolderLibrary } from "./FolderLibrary";
import type { Topics, TopicView } from "./topicIndex";
export function ReceiptTopics({
  view,
  request,
  localRows,
  state,
  save,
  open,
}: {
  view?: TopicView;
  request?: FinanceRequest;
  localRows: Entry[];
  state: TopicState;
  save: (next: TopicState) => void;
  open: (id: string) => void;
}) {
  const { s, card, gray, pale, ink, green } = usePalette();
  const [data, setData] = useState<Topics>();
  const [active, select] = useState("Alle");
  const [expanded, expand] = useState(!!view);
  const [newName, name] = useState("");
  const [editing, edit] = useState("");
  const [limited, limitAccess] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [limit, more] = useState(10);
  async function load(fields?: Record<string, string>) {
    if (busy) return false;
    wait(true);
    fail("");
    try {
      const local =
        fields?.action === "move" && fields.id.startsWith("device:");
      const sync = fields && !local;
      const raw = request
        ? await request(sync ? "changeTopic" : "topics", sync ? fields : {})
        : "";
      if (raw === "forbidden" && fields) {
        warn();
        fail(
          "Mangler skrivetilgang. Logg ut og inn igjen for å oppdatere tilgangen.",
        );
        return false;
      }
      const partial =
        !!view &&
        !!request &&
        !fields &&
        ["forbidden", "offline"].includes(raw);
      const next: Topics =
        request && !partial
          ? JSON.parse(raw)
          : { names: [...defaultNames, ...state.names], items: [] };
      if (partial && view) {
        for (const entry of view.entries) {
          if (!entry.id.startsWith("server:") || !entry.receiptId) continue;
          next.items.push({
            id: entry.receiptId,
            date: entry.date,
            name: localTopic(entry, next.names),
            merchant: entry.merchant,
            source: "Forslag på enheten",
          });
        }
      }
      limitAccess(partial);
      if (!Array.isArray(next?.names) || !Array.isArray(next?.items))
        throw Error();
      const changed = {
        names: [...state.names],
        choices: { ...state.choices },
        seen: { ...state.seen },
        learnedAt: { ...state.learnedAt },
      };
      const seq =
        1 +
        Object.keys(changed.learnedAt).reduce(
          (max, k) => Math.max(max, changed.learnedAt[k]),
          0,
        );
      for (const row of localRows) changed.seen["device:" + row.id] ??= seq;
      if (!request && fields?.action === "create") {
        const n = fields.name.trim();
        if (
          !n ||
          [...next.names, "Alle", "Usortert", "Bruk automatikk"].some(
            (k) => k.toLowerCase() === n.toLowerCase(),
          )
        )
          throw Error();
        changed.names.push(n);
        next.names.push(n);
        save(changed);
      }
      if (local) {
        if (fields.auto === "yes") delete changed.choices[fields.id];
        else changed.choices[fields.id] = fields.name;
        changed.learnedAt[fields.id] = seq;
        save(changed);
      }
      for (const row of localRows) {
        const id = "device:" + row.id;
        const chosen = changed.choices[id];
        const learned = learnedTopic(row, localRows, changed, next.names);
        const topic = chosen ?? learned ?? localTopic(row, next.names);
        next.items.push({
          id,
          merchant: row.merchant,
          date: row.date,
          name: topic,
          source:
            chosen != null
              ? "Valgt på enheten"
              : learned
                ? "Lært av deg"
                : topic
                  ? "Automatisk på enheten"
                  : "På enheten",
        });
      }
      setData(next);
      if (fields?.action === "create") {
        select(next.names.at(-1) ?? "Alle");
        name("");
      }
      if (fields) success();
      edit("");
      return true;
    } catch {
      if (fields) warn();
      fail(
        fields
          ? "Kunne ikke lagre. Sjekk navnet og tilkoblingen."
          : "Kunne ikke hente mapper. Prøv igjen.",
      );
      return false;
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (expanded) void load();
  }, [expanded]);
  if (view) {
    if (!data)
      return error ? (
        <Action secondary title={error} on={() => void load()} />
      ) : (
        <T color={gray}>Henter mapper …</T>
      );
    return (
      <FolderLibrary
        data={data}
        view={view}
        limited={limited}
        open={open}
        change={load}
        busy={busy}
        loadError={error}
        retry={() => void load()}
      />
    );
  }
  const rows =
    data?.items.filter(
      (item) => active === "Alle" || (item.name || "Usortert") === active,
    ) ?? [];
  const pill = (label: string, selected: boolean, onPress: () => void) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      disabled={busy}
      onPress={() => trykk(onPress, selected)}
      style={{
        paddingHorizontal: 15,
        minHeight: 44,
        justifyContent: "center",
        borderRadius: 24,
        backgroundColor: selected ? ink : pale,
      }}
    >
      <T bold color={selected ? card : ink}>
        {label}
      </T>
    </Pressable>
  );
  return (
    <View
      style={{ backgroundColor: card, borderRadius: 25, padding: 16, gap: 12 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => expand(!expanded)}
        style={s.row}
      >
        <View style={s.grow}>
          <T bold size={20}>
            Mapper
          </T>
          <T size={13} color={gray}>
            Flytt et bilag, så lærer Glimt av valget ditt.
          </T>
        </View>
        <T bold color={green}>
          {expanded ? "Lukk" : "Åpne"}
        </T>
      </Pressable>
      {expanded && (
        <>
          {busy && <T>Oppdaterer …</T>}
          {!!error && <Action secondary title={error} on={() => void load()} />}
          {data && (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}
              >
                {["Alle", ...data.names, "Usortert"].map((n) =>
                  pill(n, active === n, () => {
                    select(n);
                    edit("");
                    more(10);
                  }),
                )}
              </ScrollView>
              <View style={s.row}>
                <TextInput
                  accessibilityLabel="Ny mappe"
                  placeholder="Ny mappe"
                  placeholderTextColor={gray}
                  style={[s.field, s.grow]}
                  maxLength={48}
                  value={newName}
                  onChangeText={name}
                />
                {!!newName.trim() &&
                  pill(
                    "Opprett",
                    true,
                    () => void load({ action: "create", name: newName.trim() }),
                  )}
              </View>
              <T bold>
                {active} · {rows.length} bilag
              </T>
              {!rows.length && (
                <T color={gray}>
                  Velg Alle og trykk på mappen ved et bilag for å flytte det
                  hit.
                </T>
              )}
              {rows.slice(0, limit).map((r) => (
                <View key={r.id} style={{ gap: 8 }}>
                  <View style={s.row}>
                    <Pressable onPress={() => open(r.id)} style={s.grow}>
                      <T bold>{r.merchant || "Kvittering"}</T>
                      <T size={12} color={gray}>
                        {r.date ? local(r.date) + " · " : ""}
                        {r.source}
                      </T>
                    </Pressable>
                    {pill(r.name || "Usortert", editing === r.id, () =>
                      edit(editing === r.id ? "" : r.id),
                    )}
                  </View>
                  {editing === r.id && (
                    <View
                      style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
                    >
                      {[...data.names, "Usortert", "Bruk automatikk"].map((n) =>
                        pill(
                          n,
                          n === r.name,
                          () =>
                            void load({
                              action: "move",
                              id: r.id,
                              name:
                                n === "Usortert" || n === "Bruk automatikk"
                                  ? ""
                                  : n,
                              auto: n === "Bruk automatikk" ? "yes" : "no",
                            }),
                        ),
                      )}
                    </View>
                  )}
                </View>
              ))}
              {rows.length > limit && (
                <Action
                  secondary
                  title="Vis flere"
                  on={() => more(limit + 15)}
                />
              )}
            </>
          )}
        </>
      )}
    </View>
  );
}
