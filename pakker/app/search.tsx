import Keyboard, { SimulatedScreen } from "../Keyboard";
import { useFocusEffect } from "expo-router";
import React, { useState } from "react";
import { TextInput, View } from "react-native";
import { Page, Row, T } from "../ui";
import { useTheme } from "../theme";
import { useStore } from "../store";
export default function Search() {
  const { s, ink, muted, soft, bg, dark, accent } = useTheme();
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
  const results = items.filter((p) =>
    [p.name, p.carrier, p.id].some((x) =>
      x.toLowerCase().includes(q.trim().toLowerCase()),
    ),
  );
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <Page title="Søk i pakker">
          <TextInput
            style={s.input}
            placeholderTextColor={muted}
            ref={input}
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
            placeholder="Navn, transportør eller sporingsnummer"
            value={q}
            onChangeText={query}
          />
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
