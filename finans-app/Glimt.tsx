import { GlimtMerke } from "./GlimtMerke";
import { preview } from "./PreviewKeyboard";
import React, { useState } from "react";
import { Platform, View, TextInput, Keyboard, ScrollView } from "react-native";
import {
  ArrowUpRight,
  Search,
  Repeat,
  ReceiptText,
  ChartNoAxesColumn,
  ShoppingBasket,
  Drumstick,
  Store,
  X,
  ChevronRight,
  SlidersHorizontal,
} from "lucide-react-native";
import { Button, T, Logo, usePalette } from "./ui";
import { day, Entry, month, money, sum } from "./ledger";
import { LinearGradient } from "expo-linear-gradient";

export function Ask({
  focus,
  input,
  question,
  change,
  glimt,
  answered,
}: {
  focus: (v: boolean) => void;
  input: React.RefObject<TextInput | null>;
  question: string;
  change: (q: string) => void;
  glimt: () => void;
  answered: boolean;
}) {
  const { s, light, ink, gray, card, pale } = usePalette();
  const [filters, toggle] = useState(false);
  const [active, highlight] = useState(false);
  const dismiss = () => {
    input.current?.blur();
    Keyboard.dismiss();
    focus(false);
  };
  return (
    <View style={{ gap: 12 }}>
      <LinearGradient
        colors={
          active
            ? ["#7ce4cd", "#9785ff", "#ff9882"]
            : light
              ? ["#c6d3f6", "#dbd1ef", "#ead0cb"]
              : ["#44495e", "#494354", "#5f4347"]
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ padding: 1.5, borderRadius: 28 }}
      >
        <View
          style={{
            backgroundColor: light ? "#fff" : "#1a1a20",
            borderRadius: 27,
            padding: 10,
            gap: 6,
          }}
        >
          <View style={[s.row, { paddingLeft: 7, gap: 10 }]}>
            <Search size={21} color={gray} />
            <TextInput
              ref={input}
              inputMode={preview ? "none" : undefined}
              value={question}
              accessibilityLabel="Søk eller spør Glimt"
              placeholder="Søk eller spør Glimt …"
              placeholderTextColor={gray}
              maxLength={300}
              onFocus={() => {
                highlight(true);
                if (preview) focus(true);
              }}
              onBlur={() => {
                highlight(false);
                if (preview) focus(false);
              }}
              onChangeText={(v) => {
                toggle(false);
                change(v);
              }}
              multiline
              submitBehavior="blurAndSubmit"
              returnKeyType="search"
              onSubmitEditing={dismiss}
              style={[
                s.grow,
                Platform.OS === "web" && { outlineWidth: 0 },
                {
                  fontSize: 17,
                  fontFamily: "Medium",
                  lineHeight: 22,
                  paddingVertical: 10,
                  height:
                    question.length > 50 ? 88 : question.length > 25 ? 66 : 44,
                  color: ink,
                },
              ]}
            />
            {!!question && (
              <Button label="Tøm søk" on={() => change("")}>
                <View style={[s.center, { width: 40, height: 44 }]}>
                  <X color={gray} size={20} />
                </View>
              </Button>
            )}
          </View>
          <View style={s.between}>
            <Button
              label="Filtre"
              selected={filters}
              haptikk="ingen"
              on={() => {
                dismiss();
                toggle(!filters);
              }}
            >
              <View
                style={[
                  s.row,
                  {
                    height: 44,
                    paddingHorizontal: 13,
                    borderRadius: 24,
                    backgroundColor: filters ? "#c9bdff" : pale,
                    gap: 7,
                  },
                ]}
              >
                <SlidersHorizontal size={16} color={filters ? "#111" : ink} />
                <T bold size={14} color={filters ? "#111" : ink}>
                  Filtre
                </T>
              </View>
            </Button>
            <Button
              label="Spør Glimt"
              on={() => {
                toggle(false);
                dismiss();
                glimt();
              }}
            >
              <View
                style={[
                  s.row,
                  {
                    backgroundColor: light ? "#1a1923" : "#f5f2ff",
                    paddingHorizontal: 14,
                    gap: 7,
                    height: 44,
                    borderRadius: 24,
                  },
                ]}
              >
                <GlimtMerke size={23} />
                <T color={light ? "white" : "#17151d"} size={14} bold>
                  {answered ? "Spør igjen" : "Spør Glimt"}
                </T>
                <ArrowUpRight size={16} color={light ? "white" : "#17151d"} />
              </View>
            </Button>
          </View>
        </View>
      </LinearGradient>
      {filters && (
        <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
          {["Over 500 kr", "Denne måneden", "I år", "Til gjennomgang"].map(
            (v) => (
              <Button
                key={v}
                on={() => {
                  toggle(false);
                  change(v);
                }}
              >
                <View
                  style={{
                    padding: 12,
                    borderRadius: 24,
                    backgroundColor: pale,
                  }}
                >
                  <T size={14}>{v}</T>
                </View>
              </Button>
            ),
          )}
        </View>
      )}
    </View>
  );
}
export function Discover({
  list,
  run,
  openGlimt,
  questions,
}: {
  list: Entry[];
  run: (v: string) => void;
  openGlimt: (v: string) => void;
  questions: boolean;
}) {
  const { s, ink, gray, light, card, pale } = usePalette();
  const [more, expand] = useState(false);
  const groceries = list.filter(
    (e) => e.category === "Dagligvarer" && e.date.startsWith(day().slice(0, 7)),
  );
  const merchants = [
    ...new Map(
      list.filter((e) => e.merchant).map((e) => [e.merchant, e]),
    ).values(),
  ].slice(0, 10);
  const prompts = [
    "Når kjøpte jeg sist skruer på Biltema?",
    "Hva brukte jeg på dagligvarer denne måneden?",
    "Hva kostet kyllingfilet hos Kiwi?",
    "Hage på hytta i år",
    "Største utgift i oktober",
  ];
  const suggestions = (
    <View style={{ gap: 12 }}>
      <View style={s.between}>
        <View style={s.row}>
          <GlimtMerke size={22} />
          <T bold size={18}>
            Spør om kjøpene dine
          </T>
        </View>
        <Button on={() => expand(!more)}>
          <T size={14} color={gray}>
            {more ? "Vis færre" : "Vis alle"}
          </T>
        </Button>
      </View>
      <View style={{ gap: 8 }}>
        {prompts.slice(0, more || questions ? 5 : 2).map((q, i) => (
          <Button key={q} on={() => openGlimt(q)}>
            <View
              style={[
                s.row,
                {
                  borderRadius: 20,
                  backgroundColor:
                    i % 2
                      ? light
                        ? "#d5f3eb"
                        : "#183530"
                      : light
                        ? "#eae4ff"
                        : "#2c2642",
                  padding: 15,
                },
              ]}
            >
              <T style={{ ...s.grow, lineHeight: 21 }} size={15}>
                {q}
              </T>
              <ArrowUpRight size={20} color={ink} />
            </View>
          </Button>
        ))}
      </View>
    </View>
  );
  return (
    <View style={{ gap: 21 }}>
      {questions && suggestions}
      {merchants.length > 0 && (
        <View style={{ gap: 13 }}>
          <T bold size={18}>
            Siste butikker
          </T>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 7 }}
          >
            {merchants.map((e) => (
              <Button
                key={e.merchant}
                label={"Søk etter " + e.merchant}
                on={() => run(e.merchant)}
              >
                <View style={[s.center, { width: 68, gap: 7 }]}>
                  <Logo entry={e} />
                  <T one size={12} style={{ maxWidth: 68 }}>
                    {e.merchant}
                  </T>
                </View>
              </Button>
            ))}
          </ScrollView>
        </View>
      )}
      {!questions && suggestions}
      <View style={{ gap: 12 }}>
        <T bold size={18}>
          Hurtigvalg
        </T>
        <View
          style={{
            backgroundColor: card,
            borderRadius: 23,
            paddingHorizontal: 15,
          }}
        >
          {[
            "Kyllingfilet",
            "Rema denne måneden",
            "Til gjennomgang",
            "Abonnementer",
            "Utgifter denne måneden",
          ].map((q, i) => {
            const Icon = [
              Drumstick,
              Store,
              ReceiptText,
              Repeat,
              ChartNoAxesColumn,
            ][i];
            return (
              <Button key={q} on={() => run(q)}>
                <View
                  style={[
                    s.row,
                    {
                      minHeight: 52,
                      borderTopWidth: i ? 1 : 0,
                      borderTopColor: pale,
                    },
                  ]}
                >
                  <Icon size={18} color={gray} />
                  <T style={s.grow} size={15}>
                    {q}
                  </T>
                  <ChevronRight color={gray} size={16} />
                </View>
              </Button>
            );
          })}
        </View>
      </View>
      <Button on={() => run("Dagligvarer denne måneden")}>
        <View
          style={[
            s.row,
            {
              padding: 17,
              borderRadius: 23,
              backgroundColor: light ? "#dcf5c4" : "#20322e",
            },
          ]}
        >
          <ShoppingBasket color={ink} size={22} />
          <View style={s.grow}>
            <T bold size={15}>
              {"Dagligvarer i " + month(day()).toLowerCase()}
            </T>
            <T size={13}>{groceries.length} kjøp</T>
          </View>
          <T bold>{money(sum(groceries))}</T>
          <ChevronRight color={ink} size={16} />
        </View>
      </Button>
    </View>
  );
}
