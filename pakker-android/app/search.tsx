import Keyboard, { SimulatedScreen } from "../Keyboard";
import { router, useFocusEffect } from "expo-router";
import React, { useState } from "react";
import {
  TextInput,
  Platform,
  View,
  ScrollView,
  useWindowDimensions,
} from "react-native";
import {
  ArrowLeft,
  Search as Magnifier,
  X,
  PackageSearch,
  ChevronRight,
} from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { android, splitAt } from "../androidLayout";
import { history, status, eta } from "../data";
import Shipment from "../Shipment";
import { Entrance } from "../Motion";
import { Page, Row, T, Tap, Logo } from "../ui";
import { useTheme } from "../theme";
import { useStore } from "../store";
export default function Search() {
  const { s, ink, muted, soft, bg, dark, accent, selectedFill, selectedInk } =
    useTheme();
  const { items } = useStore(),
    [q, query] = useState("");
  const simulated = React.useContext(SimulatedScreen);
  const input = React.useRef<TextInput>(null);
  const caret = React.useRef({ start: 0, end: 0 });
  const [focused, focus] = useState(true);
  useFocusEffect(
    React.useCallback(() => {
      const timer = requestAnimationFrame(() => input.current?.focus());
      return () => cancelAnimationFrame(timer);
    }, []),
  );
  function type(key: string) {
    if (key === "Søk") {
      input.current?.blur();
      focus(false);
      return;
    }
    const { start, end } = caret.current;
    const from =
      key === "Slett" && start === end ? Math.max(0, start - 1) : start;
    const insert = key === "Slett" ? "" : key === "Mellomrom" ? " " : key;
    query(q.slice(0, from) + insert + q.slice(end));
    const next = from + insert.length;
    caret.current = { start: next, end: next };
    requestAnimationFrame(() => {
      input.current?.focus();
      if (input.current instanceof HTMLInputElement)
        input.current.setSelectionRange(next, next);
    });
  }
  const safe = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= (android ? splitAt : 720);
  const [filter, choose] = useState(0);
  const [selection, select] = useState("");
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = items.filter((p) => {
    if (!terms.length) return true;
    const text = [
      p.name,
      p.carrier,
      p.id,
      status(p),
      p.origin,
      ...history(p).map((row) => row[1]),
    ]
      .join(" ")
      .toLowerCase();
    return (
      terms.every((t) => text.includes(t)) ||
      p.id
        .toLowerCase()
        .replace(/[\s-]/g, "")
        .includes(terms.join("").replace(/-/g, "") || q)
    );
  });
  const results = matches.filter(
    (p) =>
      !filter ||
      (filter === 3
        ? p.archived
        : !p.archived && (filter === 1 ? p.stage !== 3 : p.stage === 3)),
  );
  const current = results.find((p) => p.id === selection) ?? results[0];
  const field = (
    <TextInput
      style={
        wide
          ? {
              ...s.input,
              flex: 1,
              minWidth: 0,
              paddingHorizontal: 0,
              backgroundColor: "transparent",
              fontSize: 15,
            }
          : s.input
      }
      placeholderTextColor={muted}
      ref={input}
      nativeID={wide ? "wide-search-input" : undefined}
      autoFocus
      onFocus={() => focus(true)}
      onBlur={() => focus(false)}
      onSelectionChange={(e) => {
        caret.current = e.nativeEvent.selection;
      }}
      returnKeyType="search"
      inputMode={simulated ? "none" : "search"}
      showSoftInputOnFocus={!simulated}
      autoCorrect={false}
      autoCapitalize="none"
      accessibilityLabel="Søk etter navn, transportør eller nummer"
      placeholder={
        wide
          ? "Navn, nummer, sted eller transportør"
          : "Navn, transportør eller sporingsnummer"
      }
      value={q}
      onChangeText={query}
    />
  );
  if (wide) {
    const panel = dark ? "#171b24" : "#f2f4f9";
    const reset = () => {
      query("");
      choose(0);
      input.current?.focus();
    };
    return (
      <View style={{ flex: 1, flexDirection: "row", backgroundColor: bg }}>
        <View
          style={{
            width: android ? width / 2 : Math.min(width * 0.46, 450),
            backgroundColor: panel,
            borderRightWidth: 1,
            borderColor: dark ? "#2b3039" : "#dfe4eb",
            paddingTop: safe.top + 12,
            paddingLeft: safe.left,
          }}
        >
          <View style={{ paddingHorizontal: 16, gap: 16 }}>
            <View style={s.row}>
              <Tap
                label="Tilbake"
                style={{ ...s.circle, backgroundColor: bg }}
                on={() =>
                  router.canGoBack() ? router.back() : router.replace("/")
                }
              >
                <ArrowLeft color={ink} size={22} />
              </Tap>
              <T size={25} font="extra">
                Søk i pakker
              </T>
            </View>
            <View
              style={{
                ...s.row,
                gap: 9,
                borderRadius: 19,
                paddingLeft: 14,
                paddingRight: q ? 0 : 10,
                backgroundColor: bg,
                borderWidth: 1,
                borderColor: focused ? accent : "transparent",
              }}
            >
              <Magnifier size={19} color={focused ? accent : muted} />
              {wide && Platform.OS === "web" && (
                <style>
                  {
                    "#wide-search-input:focus{outline:none!important;box-shadow:none!important}"
                  }
                </style>
              )}
              {field}
              {!!q && (
                <Tap
                  label="Tøm søk"
                  style={s.circle}
                  on={() => {
                    query("");
                    input.current?.focus();
                  }}
                >
                  <X color={ink} size={17} />
                </Tap>
              )}
            </View>
            <View style={{ ...s.row, gap: 5 }}>
              {["Alle", "Aktive", "Leverte", "Arkiv"].map((label, i) => (
                <Tap
                  key={label}
                  flex
                  selected={filter === i}
                  on={() => choose(i)}
                  style={{
                    height: 44,
                    justifyContent: "center",
                    alignItems: "center",
                    borderRadius: 24,
                    backgroundColor: filter === i ? selectedFill : bg,
                  }}
                >
                  <T
                    size={13}
                    font="bold"
                    color={filter === i ? selectedInk : ink}
                  >
                    {label}
                  </T>
                </Tap>
              ))}
            </View>
            <View
              style={{ ...s.row, justifyContent: "space-between", height: 35 }}
            >
              <T size={16} font="extra">
                {terms.length
                  ? results.length + " treff"
                  : results.length === 1
                    ? "1 pakke"
                    : results.length + " pakker"}
              </T>
              {!!(filter || q) && (
                <Tap on={reset} style={{ paddingVertical: 10 }}>
                  <T color={accent} size={14}>
                    Nullstill
                  </T>
                </Tap>
              )}
            </View>
          </View>
          <ScrollView
            key={filter + ":" + q}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 10,
              paddingBottom: safe.bottom + 18,
              gap: 4,
            }}
          >
            {results.map((p) => {
              const active = current?.id === p.id;
              return (
                <Tap
                  key={p.id}
                  label={"Vis " + p.name + " " + p.id}
                  selected={active}
                  on={() => {
                    select(p.id);
                    input.current?.blur();
                  }}
                  style={{
                    ...s.row,
                    gap: 10,
                    borderRadius: 21,
                    paddingHorizontal: 12,
                    paddingVertical: 14,
                    borderWidth: 1,
                    borderColor: active ? accent : "transparent",
                    backgroundColor: active ? bg : "transparent",
                  }}
                >
                  <Logo brand={p.brand} carrier={p.carrier} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={{ ...s.row, gap: 6 }}>
                      <View style={s.grow}>
                        <T lines={1} size={17} font="extra">
                          {p.name}
                        </T>
                      </View>
                      <View style={{ maxWidth: "45%" }}>
                        <T
                          size={12}
                          lines={1}
                          color={active ? accent : ink}
                          font="bold"
                        >
                          {p.archived ? "Arkivert" : eta(p)}
                        </T>
                      </View>
                    </View>
                    <T size={13} lines={1} color={muted}>
                      {p.carrier} · {status(p)}
                    </T>
                    <T size={12} lines={1} color={muted}>
                      {p.id}
                    </T>
                  </View>
                  <ChevronRight size={16} color={active ? accent : muted} />
                </Tap>
              );
            })}
            {!current && (
              <View style={{ padding: 14 }}>
                <T color={muted}>Prøv et annet søkeord eller bytt filter.</T>
              </View>
            )}
          </ScrollView>
        </View>
        <View style={{ flex: 1, paddingRight: safe.right }}>
          {current ? (
            <Entrance key={current.id} kind="tab">
              <Shipment embedded id={current.id} />
            </Entrance>
          ) : (
            <View
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                gap: 12,
              }}
            >
              <PackageSearch color={muted} size={40} />
              <T size={21} font="extra">
                Ingen pakker funnet
              </T>
              <Tap on={reset} style={{ padding: 14 }}>
                <T color={accent}>Vis alle pakker</T>
              </Tap>
            </View>
          )}
        </View>
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <Page title="Søk i pakker">
          {field}
          {!!filter && (
            <Tap on={() => choose(0)}>
              <T color={accent}>Vis alle kategorier</T>
            </Tap>
          )}
          <View>
            {results.map((p) => (
              <View key={p.id}>
                {p.archived && <T color={muted}>Arkivert</T>}
                <Row p={p} />
              </View>
            ))}
            {!results.length && <T>Ingen pakker funnet</T>}
          </View>
        </Page>
      </View>
      {simulated && focused && <Keyboard onKey={type} />}
    </View>
  );
}
