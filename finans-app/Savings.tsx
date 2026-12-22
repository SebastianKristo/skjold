import { usePalette } from "./ui";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft, Minus, ChevronDown } from "lucide-react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { annual, frequency, period } from "./schedule";
import React, { useState } from "react";
import {
  View,
  Image,
  Linking,
  ScrollView,
  Modal,
  Platform,
} from "react-native";
import { X, ArrowUpRight, ChevronRight, Check } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T, Button, Round, s, white, gray, coral } from "./ui";
import { money, local } from "./ledger";
import { identify } from "./merchant";
import type { Plan } from "./Subscriptions";
const lime = "#d5fa80";
// Only explicit, official URLs. Never derive a link from OCR text.
const guides: Record<string, [string, string]> = {
  spotify: [
    "https://www.spotify.com/account/subscription/manage/",
    "Logg inn hos Spotify, velg «Si opp abonnement» og følg stegene for å bekrefte.",
  ],
  netflix: [
    "https://www.netflix.com/cancelplan",
    "Logg inn, velg «Avslutt» og deretter «Fullfør avslutning».",
  ],
  "apple-tv-plus": [
    "https://tv.apple.com/",
    "Åpne kontosymbolet og velg Innstillinger. Finn abonnementet og velg Administrer for å avslutte.",
  ],
  proton: [
    "https://account.proton.me/",
    "Logg inn i Proton og gå til abonnementsoversikten. Kontroller lagringsplassen før du bytter til gratisversjonen.",
  ],
  dropbox: [
    "https://www.dropbox.com/account/plan",
    "Åpne kontoinnstillingene og velg å avslutte abonnementet. Kontroller hvor mye plass du trenger først.",
  ],
  youtube: [
    "https://www.youtube.com/paid_memberships",
    "Velg medlemskapet og deretter deaktivering. Velg å fortsette oppsigelsen og bekreft.",
  ],
  adobe: [
    "https://account.adobe.com/plans",
    "Velg Administrer plan og deretter Avbryt planen. Les vilkårene og se etter eventuelle gebyrer før du bekrefter.",
  ],
};
export function Guide({ name }: { name: string }) {
  const { s, ink, gray, coral, pale } = usePalette();
  const brand = identify(name);
  const guide = brand && guides[brand.id];
  const [failed, fail] = useState(false);
  if (!guide)
    return (
      <T size={14} color={gray}>
        Ingen bekreftet oppsigelseslenke. Sjekk hvem som fakturerer deg på siste
        kvittering.
      </T>
    );
  const [url, steps] = guide;
  return (
    <View style={{ gap: 12 }}>
      <T bold>Slik sier du opp hos {brand.navn}</T>
      <T size={15} style={{ lineHeight: 21 }}>
        {steps}
      </T>
      <Button
        on={() => {
          fail(false);
          Linking.openURL(url).catch(() => fail(true));
        }}
      >
        <View
          style={[
            s.row,
            s.center,
            {
              backgroundColor: pale,
              borderColor: gray,
              borderWidth: 1,
              padding: 14,
              borderRadius: 28,
            },
          ]}
        >
          <T bold color={ink}>
            Åpne {brand.navn}
          </T>
          <ArrowUpRight color={ink} size={19} />
        </View>
      </Button>
      <T color={failed ? coral : gray} size={13}>
        {failed ? "Kunne ikke åpne " + url : url.split("/")[2]}
      </T>
      <T color={gray} size={14}>
        Betaler du gjennom en annen leverandør, må du si opp der. Å åpne lenken
        endrer ingenting.
      </T>
    </View>
  );
}
export function tip(plans: Plan[]) {
  const flagged = plans.filter((p) => p.use === "rare");
  if (flagged.length)
    return {
      items: flagged,
      text:
        "Du har markert " +
        flagged.map((p) => p.name).join(", ") +
        " som lite brukt. Sjekk om du trenger " +
        (flagged.length === 1 ? "tjenesten" : "alle") +
        " før neste trekk.",
    };
  for (const p of plans) {
    const id = identify(p.name)?.id;
    if (!id || p.use === "keep") continue;
    const duplicate = plans.find(
      (other) => other.id !== p.id && identify(other.name)?.id === id,
    );
    if (duplicate)
      return {
        items: [p],
        text:
          "Du har to avtaler hos " +
          identify(p.name)?.navn +
          ". Sjekk om begge trengs, eller om samme avtale er registrert to ganger.",
      };
  }
  const streams = plans.filter((p) =>
    ["netflix", "apple-tv-plus", "disney-plus", "hbo-max", "viaplay"].includes(
      identify(p.name)?.id || "",
    ),
  );
  const option = streams
    .filter((p) => p.use !== "keep")
    .sort((a, b) => annual(a) - annual(b))[0];
  if (option && streams.length > 1)
    return {
      items: [option],
      text:
        "Du har " +
        streams.map((p) => p.name).join(" og ") +
        ". Kan du klare deg uten " +
        option.name +
        " en periode?",
    };
  return {
    items: [],
    text: plans.length
      ? plans.every((p) => p.use === "keep")
        ? "Alle abonnementene er i bruk."
        : "Gå gjennom avtalene og marker det du ikke bruker."
      : "Legg til en avtale for å få sparetips.",
  };
}
export function Review({
  plans,
  save,
  close,
  brand,
  date,
}: {
  plans: Plan[];
  save: (p: Plan) => void;
  close: () => void;
  brand: (n: string) => React.ReactNode;
  date: (p: Plan) => string;
}) {
  const { s, ink, gray, green, light, bg, card } = usePalette();
  const [index, step] = useState(() => {
    const pos = plans.findIndex((p) => !p.use);
    return pos < 0 ? plans.length : pos;
  });
  const [expanded, expand] = useState("");
  const plan = plans[index];
  const { top, bottom } = useSafeAreaInsets();
  const unused = plans.filter((p) => p.use === "rare");
  const savings = unused.reduce((sum, p) => sum + annual(p), 0);
  const fmt = (value: number) => money(Math.round(value)).replace(",00", "");
  function answer(use: "keep" | "rare") {
    save({ ...plan, use });
    step(index + 1);
  }
  return (
    <Modal transparent animationType="slide" onRequestClose={close}>
      <View
        style={{
          flex: 1,
          alignItems: "center",
          backgroundColor: "#000a",
          paddingTop: Platform.OS === "web" ? 58 : top + 8,
        }}
      >
        <View
          style={{
            flex: 1,
            width: "100%",
            maxWidth: 524,
            backgroundColor: bg,
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            paddingHorizontal: 18,
            paddingTop: 15,
          }}
        >
          <View style={[s.row, { marginBottom: 14 }]}>
            <Image
              source={require("./glimt-merke.png")}
              style={{ width: 29, height: 29 }}
            />
            <T bold size={19} style={s.grow}>
              Glimt · Smart sparing
            </T>
            <Round label="Lukk gjennomgang" icon={X} on={close} />
          </View>
          <ScrollView
            key={index}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: bottom + 32 }}
          >
            <Animated.View
              entering={FadeInDown.duration(210)}
              style={{ gap: 18 }}
            >
              {plan ? (
                <>
                  <View style={s.between}>
                    <T color={gray} size={14}>
                      Abonnement {index + 1} av {plans.length}
                    </T>
                    <T color={light ? green : lime} size={14}>
                      {plans.filter((p) => p.use).length} vurdert
                    </T>
                  </View>
                  <View style={[s.row, { gap: 4 }]}>
                    {plans.map((p, i) => (
                      <View
                        key={p.id}
                        style={{
                          flex: 1,
                          height: 5,
                          borderRadius: 4,
                          backgroundColor:
                            i === index ? ink : p.use ? green : "#858595",
                        }}
                      />
                    ))}
                  </View>
                  <LinearGradient
                    colors={
                      light
                        ? ["#dee9ff", "#ecf2ff", "#fff"]
                        : ["#253354", "#1d2231", "#191a21"]
                    }
                    style={[
                      s.center,
                      { borderRadius: 26, padding: 26, gap: 9 },
                    ]}
                  >
                    <View
                      style={{
                        marginVertical: 14,
                        transform: [{ scale: 1.6 }],
                      }}
                    >
                      {brand(plan.name)}
                    </View>
                    <T size={27} bold>
                      {plan.name}
                    </T>
                    <T size={18}>
                      {fmt(plan.price)} ·{" "}
                      {frequency(
                        period(plan).every,
                        period(plan).unit,
                      ).toLowerCase()}
                    </T>
                    <T size={14} color={gray}>
                      Neste trekk {local(date(plan))}
                    </T>
                  </LinearGradient>
                  <T size={22} bold style={{ textAlign: "center" }}>
                    Bruker du {plan.name}?
                  </T>
                  <View style={s.row}>
                    {(["keep", "rare"] as const).map((v) => {
                      const keep = v === "keep",
                        Icon = keep ? Check : Minus;
                      return (
                        <Button
                          key={v}
                          style={s.grow}
                          selected={plan.use === v}
                          on={() => answer(v)}
                        >
                          <View
                            style={[
                              s.center,
                              {
                                paddingVertical: 18,
                                borderRadius: 22,
                                gap: 7,
                                backgroundColor: keep ? lime : "#382329",
                                borderWidth: 2,
                                borderColor:
                                  plan.use === v ? white : "transparent",
                              },
                            ]}
                          >
                            <Icon
                              size={27}
                              color={keep ? "#162008" : "#ff9888"}
                            />
                            <T bold color={keep ? "#162008" : "#ffb4a8"}>
                              {keep ? "Bruker" : "Bruker ikke"}
                            </T>
                          </View>
                        </Button>
                      );
                    })}
                  </View>
                  <T color={gray} size={13} style={{ textAlign: "center" }}>
                    Svarene brukes bare til å foreslå hva du kan spare.
                  </T>
                </>
              ) : (
                <>
                  <LinearGradient
                    colors={["#151e53", "#3644b8", "#8352dd", "#ed917c"]}
                    locations={[0, 0.46, 0.81, 1]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={{
                      borderRadius: 30,
                      overflow: "hidden",
                      padding: 20,
                      gap: 6,
                      alignItems: "center",
                    }}
                  >
                    {[0, 1, 2, 3, 4].map((i) => (
                      <View
                        key={i}
                        style={{
                          position: "absolute",
                          width: 450 + i * 28,
                          height: 270 + i * 28,
                          top: 35 - i * 14,
                          borderRadius: 250,
                          borderColor: "#ffffff23",
                          borderWidth: 1,
                          transform: [{ rotate: "-23deg" }],
                        }}
                      />
                    ))}
                    {["9%", "21%", "85%", "72%", "90%", "13%"].map((x, i) => (
                      <View
                        key={x}
                        style={{
                          position: "absolute",
                          left: x as `${number}%`,
                          top: [67, 24, 45, 14, 174, 165][i],
                        }}
                      >
                        <T
                          color={i % 2 ? white : lime}
                          size={[24, 13, 28, 14, 14, 12][i]}
                        >
                          ✦
                        </T>
                      </View>
                    ))}
                    <View
                      style={[
                        s.center,
                        {
                          width: 60,
                          height: 60,
                          borderRadius: 30,
                          backgroundColor: "#14183e",
                          marginBottom: 6,
                        },
                      ]}
                    >
                      <Image
                        source={require("./glimt-merke.png")}
                        style={{ height: 49, width: 49 }}
                      />
                    </View>
                    <T bold color="#f3f4ff" size={15}>
                      {savings ? "Du kan spare opptil" : "Alle er i bruk"}
                    </T>
                    <T bold size={savings ? 40 : 26} one color={lime}>
                      {savings ? fmt(savings) : "Alt er gjennomgått"}
                    </T>
                    <T color={white} bold size={15}>
                      {savings
                        ? "i året · " + fmt(savings / 12) + " per måned"
                        : "Ingen foreslåtte kutt"}
                    </T>
                    <View
                      style={[
                        s.row,
                        {
                          backgroundColor: "#12184094",
                          borderRadius: 26,
                          paddingHorizontal: 16,
                          paddingVertical: 10,
                          marginTop: 14,
                        },
                      ]}
                    >
                      <Check size={17} color={lime} />
                      <T color={white} bold size={14}>
                        {plans.length} vurdert · {plans.length - unused.length}{" "}
                        i bruk
                      </T>
                    </View>
                  </LinearGradient>
                  <View style={{ gap: 6 }}>
                    <T bold size={21}>
                      {savings ? "Vurder å si opp" : "Abonnementene dine"}
                    </T>
                    <T size={14} color={gray}>
                      {savings
                        ? "Beregnet med dagens priser. Ingen avtaler er sagt opp."
                        : "Du har markert alle som i bruk. Trykk på et abonnement for å endre svaret."}
                    </T>
                  </View>
                  {[...unused, ...plans.filter((p) => p.use === "keep")].map(
                    (p, i) => {
                      const rare = p.use === "rare",
                        show = expanded === p.id;
                      return (
                        <View key={p.id} style={{ gap: 12 }}>
                          {!!unused.length && i === unused.length && (
                            <T bold size={19}>
                              I bruk
                            </T>
                          )}
                          <View
                            style={{
                              backgroundColor: card,
                              padding: 14,
                              borderRadius: 21,
                              gap: 15,
                            }}
                          >
                            <Button
                              label={
                                rare
                                  ? "Vis oppsigelse for " + p.name
                                  : "Endre svar for " + p.name
                              }
                              on={() =>
                                rare
                                  ? expand(show ? "" : p.id)
                                  : step(plans.indexOf(p))
                              }
                            >
                              <View style={s.row}>
                                {brand(p.name)}
                                <View style={s.grow}>
                                  <T bold one>
                                    {p.name}
                                  </T>
                                  <T color={gray} size={13}>
                                    {rare
                                      ? "Neste trekk " + local(date(p))
                                      : "Endre svar"}
                                  </T>
                                </View>
                                <T
                                  color={rare ? (light ? green : lime) : ink}
                                  size={14}
                                  bold
                                >
                                  {fmt(annual(p))}/år
                                </T>
                                {rare ? (
                                  <ChevronDown size={17} color={gray} />
                                ) : (
                                  <ChevronRight size={17} color={gray} />
                                )}
                              </View>
                            </Button>
                            {show && rare && (
                              <>
                                <Guide name={p.name} />
                                <Button on={() => step(plans.indexOf(p))}>
                                  <T color={light ? "#2154be" : "#aac7ff"}>
                                    Endre svar
                                  </T>
                                </Button>
                              </>
                            )}
                          </View>
                        </View>
                      );
                    },
                  )}
                </>
              )}
              <View style={s.between}>
                {index > 0 ? (
                  <Button on={() => step(index - 1)}>
                    <View style={[s.row, { minHeight: 48, gap: 4 }]}>
                      <ChevronLeft color={ink} size={19} />
                      <T bold>Tilbake</T>
                    </View>
                  </Button>
                ) : (
                  <View />
                )}
                {!plan ? (
                  <Button on={close}>
                    <View
                      style={{
                        paddingHorizontal: 25,
                        paddingVertical: 13,
                        backgroundColor: lime,
                        borderRadius: 26,
                      }}
                    >
                      <T bold color="#14181a">
                        Ferdig
                      </T>
                    </View>
                  </Button>
                ) : (
                  plan.use && (
                    <Button on={() => step(index + 1)}>
                      <View style={[s.row, { minHeight: 48 }]}>
                        <T bold>Neste</T>
                        <ChevronRight color={ink} size={19} />
                      </View>
                    </Button>
                  )
                )}
              </View>
            </Animated.View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
