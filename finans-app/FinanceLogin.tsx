import { ChevronDown, ChevronUp } from "lucide-react-native";
import { Action } from "./ui";
import { SkjoldLoginKnapp } from "./SkjoldLoginKnapp";
import React, { useState } from "react";
import { TextInput, View, Keyboard, Platform } from "react-native";
import { Button, T, usePalette } from "./ui";

export function FinanceLogin({
  busy,
  connected,
  error,
  run,
  request,
}: {
  request: import("./finance").FinanceRequest;
  busy: boolean;
  connected: boolean;
  error: string;
  run: (credentials?: Record<string, string>) => Promise<void>;
}) {
  const [username, name] = useState(""),
    [password, pass] = useState(""),
    [code, otp] = useState("");
  const { s, gray, blue, ink } = usePalette();
  const [expanded, setExpanded] = useState(false);
  const input = React.useRef<TextInput>(null);
  React.useEffect(() => {
    if (connected) setExpanded(false);
  }, [connected]);
  const [origin, select] = useState(Platform.OS === "android" ? "" : "https://lab.skjold-lab.com");
  const [status, set] = useState("");
  React.useEffect(() => {
    let active = true;
    if (connected) {
      request("origin", {}).then((v) => {
        if (active) select(v);
      });
    } else {
      set("");
      if (!origin) return;
      const timer = setTimeout(
        () =>
          request("discover", { origin })
            .then((v) => {
              if (active) set(v);
            })
            .catch(() => {
              if (active) set("offline");
            }),
        400,
      );
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }
    return () => {
      active = false;
    };
  }, [origin, connected]);
  const field = {
    style: [s.field, { color: ink }],
    autoCapitalize: "none" as const,
    autoCorrect: false,
    placeholderTextColor: gray,
    editable: !busy,
  };
  async function submit() {
    if (busy) return;
    Keyboard.dismiss();
    try {
      await run({
        username: username.trim(),
        password,
        code: code.trim(),
        deviceName: Platform.OS === "android" ? "Skjold Finans Android" : "Skjold Finans iOS",
      });
    } finally {
      pass("");
      otp("");
    }
  }
  return (
    <View style={{ gap: 10 }}>
      <T bold>
        {connected ? "Tilkoblet Skjold Finans" : "Koble til Skjold Finans"}
      </T>
      <T color={gray} size={13}>
        {connected ? origin + " · " : ""}Henter kjøp og bilagsstatus. Lokale
        endringer blir på telefonen.
      </T>
      {connected ? (
        <Button
          on={() => {
            if (!busy) void run();
          }}
        >
          <T bold color={blue} style={{ paddingVertical: 12 }}>
            {busy ? "Vent litt …" : "Koble fra og vis lokale data"}
          </T>
        </Button>
      ) : (
        <>
          <TextInput
            {...field}
            value={origin}
            accessibilityLabel="Lab-server"
            placeholder="https://din-lab.no"
            autoComplete="off"
            keyboardType="url"
            onChangeText={(v) => {
              set("");
              select(v.trim());
              setExpanded(false);
              pass("");
              otp("");
            }}
          />
          {["ready", "unsupported"].includes(status) && (
            <SkjoldLoginKnapp
              laster={busy}
              deaktivert={status !== "ready"}
              hint="Åpner Skjold i systemets innloggingsvindu."
              onPress={() => {
                Keyboard.dismiss();
                pass("");
                otp("");
                setExpanded(false);
                void run({ origin });
              }}
            />
          )}
          <T size={13} color={gray}>
            {!origin ? "Skriv inn HTTPS-adressen til Lab-serveren din." : status === "ready"
              ? "Koble kontoen under Innstillinger → Skjold Cloud i Lab."
              : status === "unsupported"
                ? "Denne Lab-serveren må oppdateres for Skjold Finans."
                : status === "disabled"
                  ? "Skjold-innlogging er slått av."
                  : status
                    ? "Kontroller HTTPS-adressen og tilkoblingen."
                    : "Sjekker serveren …"}
          </T>
          {origin === "https://lab.skjold-lab.com" && (
            <Button
              label="Alternativ innlogging"
              on={() => {
                if (busy) return;
                Keyboard.dismiss();
                if (expanded) {
                  pass("");
                  otp("");
                }
                setExpanded(!expanded);
              }}
            >
              <View style={[s.row, s.center, { minHeight: 44 }]}>
                <T color={gray} size={14}>
                  Alternativ innlogging
                </T>
                {expanded ? (
                  <ChevronUp size={16} color={gray} />
                ) : (
                  <ChevronDown size={16} color={gray} />
                )}
              </View>
            </Button>
          )}
        </>
      )}
      {!connected && expanded && (
        <>
          <TextInput
            {...field}
            ref={input}
            placeholder="Brukernavn"
            textContentType="username"
            value={username}
            onChangeText={name}
          />
          <TextInput
            {...field}
            placeholder="Passord"
            secureTextEntry
            textContentType="password"
            value={password}
            onChangeText={pass}
          />
          <TextInput
            {...field}
            placeholder="Engangskode hvis aktivert"
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            value={code}
            onChangeText={otp}
          />
        </>
      )}
      {!!error && <T size={14}>{error}</T>}
      {!connected && expanded && (
        <Action solid title="Logg inn og hent kjøp" on={() => void submit()} />
      )}
    </View>
  );
}
