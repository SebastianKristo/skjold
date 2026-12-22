import React, { useState, useRef, useEffect } from "react";
import { View, Platform, Alert, ActivityIndicator } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import {
  AlarmClock,
  ScanLine,
  ReceiptText,
  ChevronRight,
} from "lucide-react-native";
import * as Docs from "expo-document-picker";
import { recognize } from "./reader";
import { pickImage } from "./Forms";
import { Button, T, usePalette } from "./ui";
import { parseDocument } from "./schedule";
import type { Plan } from "./Subscriptions";

const controls =
  Platform.OS === "ios"
    ? requireOptionalNativeModule<{
        planPDF: (uri: string) => Promise<string>;
        trial: (id: string, date: string, days: number) => Promise<string>;
      }>("FinansControls")
    : null;

export async function reminder(p: Plan, remove = false) {
  const days = remove || p.paused || !p.trial ? 0 : (p.notice ?? 0);
  if (!controls)
    return days
      ? "Varsler krever iPhone-appen. Velg Av for å lagre uten varsel."
      : "";
  try {
    const status = await controls.trial(p.id, p.date, days);
    if (status === "late")
      return "Tidspunktet har passert. Velg et kortere varsel eller Av.";
    if (status === "denied")
      return "Tillat varsler i Innstillinger på iPhone eller velg Av.";
    return "";
  } catch {
    return "Kunne ikke endre varselet. Prøv igjen.";
  }
}

export function PlanImport({
  startTrial,
  review,
}: {
  startTrial: () => void;
  review: (p: Plan) => void;
}) {
  const { s, card, gray, ink, light } = usePalette();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function read(mode: "image" | "camera" | "file") {
    setError("");
    const label = mode === "image" ? "Skjermbilde" : "Kvittering";
    setBusy(label);
    try {
      let text = "";
      if (mode === "file") {
        const picked = await Docs.getDocumentAsync({
          type: ["application/pdf", "image/*"],
          copyToCacheDirectory: true,
        });
        if (picked.canceled) return;
        const file = picked.assets[0];
        if (file.mimeType === "application/pdf" || /\.pdf$/i.test(file.name)) {
          if (!controls)
            return setError("Åpne PDF-en i iPhone-appen eller velg et bilde.");
          text = await controls.planPDF(file.uri);
        } else text = await recognize(file.uri);
      } else {
        const uri = await pickImage(mode === "camera");
        if (!uri) return;
        text = await recognize(uri);
      }
      if (!text.trim())
        return setError("Fant ingen lesbar tekst. Prøv et tydeligere bilde.");
      if (alive.current) review(parseDocument(text));
    } catch {
      if (alive.current)
        setError(
          "Kunne ikke lese filen. Prøv et annet bilde eller fyll ut selv.",
        );
    } finally {
      if (alive.current) setBusy("");
    }
  }
  const receipt = () =>
    Platform.OS === "web"
      ? void read("file")
      : Alert.alert("Kvittering", "Leses på enheten.", [
          { text: "Ta bilde", onPress: () => void read("camera") },
          { text: "Velg PDF eller bilde", onPress: () => void read("file") },
          { text: "Avbryt", style: "cancel" },
        ]);
  const actions = [
    [
      "Gratis prøveperiode",
      "Få varsel før første betaling.",
      AlarmClock,
      "#ff907d",
      startTrial,
    ],
    [
      "Skjermbilde",
      "Fra App Store, e-post eller kontoside.",
      ScanLine,
      "#b1adff",
      () => void read("image"),
    ],
    [
      "Kvittering",
      "Ta bilde eller velg en PDF.",
      ReceiptText,
      "#8edbc7",
      receipt,
    ],
  ] as const;
  return (
    <View
      style={{ backgroundColor: card, borderRadius: 24, paddingHorizontal: 14 }}
    >
      {actions.map(([title, subtitle, Icon, color, run], i) => (
        <Button
          key={title}
          label={title}
          on={() => {
            if (!busy) run();
          }}
        >
          <View
            style={[
              s.row,
              {
                paddingVertical: 12,
                borderTopWidth: i ? 0.5 : 0,
                borderColor: gray + "40",
              },
            ]}
          >
            <View
              style={[
                s.center,
                {
                  width: 39,
                  height: 39,
                  borderRadius: 14,
                  backgroundColor: color + (light ? "50" : "20"),
                },
              ]}
            >
              <Icon size={21} color={light ? ink : color} />
            </View>
            <View style={[s.grow, { gap: 3 }]}>
              <T bold size={15}>
                {title}
              </T>
              <T color={gray} size={13}>
                {subtitle}
              </T>
            </View>
            {busy === title ? (
              <ActivityIndicator />
            ) : (
              <ChevronRight color={gray} size={17} />
            )}
          </View>
        </Button>
      ))}
      {!!error && (
        <T color={gray} style={{ paddingBottom: 12 }}>
          {error}
        </T>
      )}
    </View>
  );
}
