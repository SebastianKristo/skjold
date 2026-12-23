import React, { useState, useEffect } from "react";
import { View, AppState, Alert, Linking, Switch } from "react-native";
import type { Parcel } from "./data";
import { Bell, BellRing } from "lucide-react-native";
import {
  isDemo,
  testAlert,
  alertsEnabled,
  toggleAlerts,
  available,
} from "./background";
import { useTheme } from "./theme";
import { T, Tap } from "./ui";
import { feedback } from "./feedback";

export default function AlertControl({ items }: { items: Parcel[] }) {
  const demo = items.find(isDemo);
  const [testing, setTesting] = useState(false);
  const { accent } = useTheme();
  const { s, muted, soft } = useTheme();
  const [on, setOn] = useState(false),
    [busy, setBusy] = useState(true),
    [restricted, restrict] = useState(false);
  useEffect(() => {
    const check = () =>
      Promise.all([alertsEnabled(), available()])
        .then(([enabled, ok]) => {
          setOn(enabled);
          restrict(!ok);
        })
        .catch(() => restrict(true))
        .finally(() => setBusy(false));
    void check();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    return () => sub.remove();
  }, []);
  async function change(value: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (await toggleAlerts(value)) {
        setOn(value);
        feedback();
      } else
        Alert.alert(
          "Tillat varsler",
          "Åpne innstillingene for Pakker og tillat varsler om nye sporingshendelser.",
          [
            { text: "Avbryt" },
            {
              text: "Innstillinger",
              onPress: () => void Linking.openSettings(),
            },
          ],
        );
    } catch {
      Alert.alert("Kunne ikke endre varsler", "Prøv igjen senere.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!testing) return;
    const timer = setTimeout(() => setTesting(false), 5200);
    return () => clearTimeout(timer);
  }, [testing]);
  async function test() {
    if (!demo || testing || busy) return;
    if (!on) {
      Alert.alert(
        "Slå på pakkevarsler",
        "Bruk bryteren over for å tillate testvarsler.",
      );
      return;
    }
    setTesting(true);
    try {
      if (!(await testAlert(demo))) throw Error();
      feedback("tap");
    } catch {
      setTesting(false);
      Alert.alert(
        "Kunne ikke sende testvarsel",
        "Kontroller varslingstillatelsene i telefonens innstillinger.",
      );
    }
  }
  return (
    <View style={{ padding: 17, gap: 12 }}>
      <View style={s.row}>
        <Bell size={22} color={muted} />
        <View style={{ flex: 1 }}>
          <T size={16} font="bold">
            Pakkevarsler
          </T>
        </View>
        <Switch
          accessibilityLabel="Pakkevarsler"
          value={on}
          disabled={busy}
          onValueChange={(v) => {
            setTesting(false);
            void change(v);
          }}
        />
      </View>
      <T size={13} color={muted}>
        {restricted
          ? "Bakgrunnsoppdatering er begrenset. Åpne appen for å sjekke pakkene."
          : "Få varsel når det skjer noe nytt med en pakke. Telefonen styrer hvor ofte vi kan sjekke i bakgrunnen."}
      </T>
      {demo && (
        <View style={{ gap: 8 }}>
          <Tap
            on={test}
            style={{
              ...s.row,
              justifyContent: "center",
              backgroundColor: soft,
              borderRadius: 24,
              minHeight: 46,
            }}
          >
            <BellRing size={18} color={accent} />
            <T font="bold" color={accent}>
              {testing ? "Testvarsel planlagt" : "Send testvarsel"}
            </T>
          </Tap>
          <T size={13} color={muted}>
            {testing
              ? "Lås skjermen nå for å se varselet."
              : "Demomodus · Varselet kommer etter 5 sekunder."}
          </T>
        </View>
      )}
    </View>
  );
}
