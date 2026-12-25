import { medFeil, trykk } from "./haptics";
import React, { useState } from "react";
import { View, TextInput, Pressable } from "react-native";
import { Action, T, usePalette } from "./ui";
import { total, type Entry } from "./ledger";
import type { FinanceHome } from "./finance";

export type Option = { id: number; name: string };
export function TransactionEdit({
  entry,
  info,
  save,
}: {
  entry: Entry;
  info: { categories?: Option[]; accounts?: Option[]; folders: FinanceHome[] };
  save: (patch: Record<string, unknown>) => Promise<void>;
}) {
  const { s, ink, card, bg } = usePalette();
  const [merchant, setMerchant] = useState(entry.merchant);
  const [date, setDate] = useState(entry.date);
  const [amount, setAmount] = useState(
    (total(entry) / 100).toFixed(2).replace(".", ","),
  );
  const [note, setNote] = useState(entry.note ?? "");
  const [ids, pick] = useState({
    categoryId: entry.categoryId ?? null,
    accountId: entry.accountId ?? null,
    folderId: entry.folderId ?? null,
  });
  const [busy, wait] = useState(false);
  const [error, showError] = useState("");
  const fail = medFeil(showError);
  function field(
    title: string,
    value: string,
    set: (v: string) => void,
    numeric = false,
  ) {
    return (
      <View style={{ gap: 6 }}>
        <T bold size={14}>
          {title}
        </T>
        <TextInput
          accessibilityLabel={title}
          value={value}
          onChangeText={set}
          maxLength={500}
          keyboardType={numeric ? "decimal-pad" : "default"}
          style={{
            backgroundColor: card,
            color: ink,
            borderRadius: 16,
            padding: 16,
            fontSize: 17,
          }}
        />
      </View>
    );
  }
  function options(title: string, key: keyof typeof ids, list: Option[] = []) {
    if (!list.length) return null;
    return (
      <View style={{ gap: 8 }}>
        <T bold size={14}>
          {title}
        </T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {[{ id: null, name: "Ingen" }, ...list].map(({ id, name }) => {
            const chosen = ids[key] === id;
            return (
              <Pressable
                key={id ?? "none"}
                accessibilityRole="button"
                accessibilityState={{ selected: chosen }}
                onPress={() => trykk(() => pick({ ...ids, [key]: id }), chosen)}
                style={{
                  padding: 12,
                  borderRadius: 24,
                  backgroundColor: chosen ? ink : card,
                }}
              >
                <T size={14} color={chosen ? bg : ink}>
                  {name}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }
  async function submit() {
    if (busy) return;
    const value = amount.trim().replace(/\s/g, "").replace(",", ".");
    if (!merchant.trim()) return fail("Skriv inn en butikk eller beskrivelse.");
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(value) || Number(value) <= 0)
      return fail("Oppgi et positivt beløp med opptil to desimaler.");
    if (
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      return fail("Skriv en gyldig dato som ÅÅÅÅ-MM-DD.");
    const patch: Record<string, unknown> = {};
    if (merchant.trim() !== entry.merchant) patch.description = merchant.trim();
    if (date !== entry.date) patch.date = date;
    if (note !== (entry.note ?? "")) patch.note = note;
    if (Math.round(Number(value) * 100) !== total(entry))
      Object.assign(patch, { amount: Number(value), type: "expense" });
    for (const key of Object.keys(ids) as (keyof typeof ids)[])
      if (ids[key] !== (entry[key] ?? null)) patch[key] = ids[key];
    wait(true);
    fail("");
    try {
      await save(patch);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Kunne ikke lagre.");
    } finally {
      wait(false);
    }
  }
  return (
    <View style={s.block}>
      {field("Butikk eller beskrivelse", merchant, setMerchant)}
      {field("Beløp i kroner", amount, setAmount, true)}
      {field("Dato (ÅÅÅÅ-MM-DD)", date, setDate)}
      {field("Notat", note, setNote)}
      {options("Kategori", "categoryId", info.categories)}
      {options("Konto", "accountId", info.accounts)}
      {options(
        "Bolig",
        "folderId",
        info.folders.filter((f) => f.role !== "viewer"),
      )}
      {entry.receipt && (
        <T size={14}>Originalkvitteringen og varelinjene beholdes.</T>
      )}
      {!!error && <T bold>{error}</T>}
      <Action
        solid
        title={busy ? "Lagrer …" : "Lagre endringer"}
        on={() => void submit()}
      />
    </View>
  );
}
