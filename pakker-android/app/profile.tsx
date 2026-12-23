import AlertControl from "../AlertControl";
import { Platform } from "react-native";
import React, { useState } from "react";
import { android, splitAt } from "../androidLayout";
import {
  ScrollView,
  View,
  Pressable,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Mail,
  X,
  ChevronRight,
  ChevronDown,
  ShieldCheck,
  History,
  PackageCheck,
  Sun,
  PanelsTopLeft,
  UserRound,
  Archive,
} from "lucide-react-native";
import { router } from "expo-router";
import { T, Tap } from "../ui";
import { useTheme, modes } from "../theme";
import { useStore } from "../store";
import Avatar from "../Avatar";
export default function Profile() {
  const {
    s,
    ink,
    muted,
    mode,
    changeMode,
    dark,
    accent,
    selectedInk,
    selectedFill,
  } = useTheme();
  const dialog = useWindowDimensions().width >= splitAt && android;
  const safe = useSafeAreaInsets();
  const { items } = useStore();
  const [account, show] = useState(false);
  const sheet = dark ? "#28292d" : "#eff0f5",
    card = dark ? "#19191c" : "#fff",
    control = dark ? "#35363a" : "#ebedf2",
    actionColor = android ? accent : dark ? "#ffab9d" : "#b93f2e";
  const group = {
    backgroundColor: card,
    borderRadius: 28,
    overflow: "hidden",
  } as const;
  const active = items.filter((p) => !p.archived);
  const delivered = active.filter((p) => p.stage === 3).length;
  const close = () =>
    router.canGoBack() ? router.back() : router.replace("/");
  function row(Icon: typeof Mail, label: string, on: () => void, last = false) {
    return (
      <Tap
        on={on}
        style={{
          ...s.row,
          paddingHorizontal: 17,
          minHeight: 56,
          borderBottomWidth: last ? 0 : 1,
          borderColor: dark ? "#393a3e" : "#eceef2",
        }}
      >
        <Icon color={muted} size={22} />
        <View style={s.grow}>
          <T font="bold" size={16}>
            {label}
          </T>
        </View>
        {!android && <ChevronRight size={16} color={muted} />}
      </Tap>
    );
  }
  return (
    <View
      style={{
        flex: 1,
        paddingTop: safe.top,
        paddingBottom: dialog ? safe.bottom : 0,
        justifyContent: "center",
        backgroundColor: dialog
          ? "rgba(0,0,0,0.68)"
          : android
            ? sheet
            : dark
              ? "#09090a"
              : "#d6d9e3",
      }}
    >
      {dialog && (
        <Pressable
          accessible={false}
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
      )}
      <View
        style={{
          backgroundColor: sheet,
          overflow: "hidden",
          alignSelf: "center",
          width: "100%",
          ...(dialog
            ? {
                maxWidth: 440,
                maxHeight: "95%",
                borderRadius: 34,
                flexShrink: 1,
              }
            : {
                flex: 1,
                maxWidth: android ? undefined : 570,
                borderTopLeftRadius: android ? 0 : 38,
                borderTopRightRadius: android ? 0 : 38,
              }),
        }}
      >
        <View
          style={{
            alignItems: "flex-end",
            paddingVertical: 8,
            paddingRight: android ? 10 : 17,
          }}
        >
          {android ? (
            <Tap
              label="Lukk profil"
              on={close}
              style={{
                ...s.circle,
                backgroundColor: "transparent",
                height: 40,
              }}
            >
              <X size={23} color={muted} />
            </Tap>
          ) : (
            <Tap
              on={close}
              style={{
                borderRadius: 24,
                backgroundColor: dark ? "#44454a" : "#fff",
                borderWidth: 1,
                borderColor: "#ffffff29",
                paddingHorizontal: 19,
                minHeight: 44,
                justifyContent: "center",
              }}
            >
              <T size={16} font="extra">
                Ferdig
              </T>
            </Tap>
          )}
        </View>
        <ScrollView
          style={dialog ? { flexGrow: 0 } : undefined}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            gap: 12,
            paddingHorizontal: 12,
            paddingBottom: dialog ? 18 : safe.bottom + 34,
          }}
        >
          <View style={{ ...group, padding: 14, gap: 13 }}>
            <Tap
              label="Vis kontodetaljer"
              on={() => show(!account)}
              style={s.row}
            >
              <Avatar size={57} />
              <View style={{ flex: 1, gap: 3 }}>
                <T size={19} font="extra" lines={1}>
                  Sebastian
                </T>
                <T size={14} lines={1}>
                  sebastian@example.com
                </T>
              </View>
              <View
                style={{
                  ...s.circle,
                  width: 32,
                  height: 40,
                  backgroundColor: control,
                }}
              >
                <ChevronDown
                  color={ink}
                  size={20}
                  style={{
                    transform: [{ rotate: account ? "180deg" : "0deg" }],
                  }}
                />
              </View>
            </Tap>
            {account && (
              <View style={{ ...s.row, padding: 6 }}>
                <UserRound color={muted} size={20} />
                <View style={s.grow}>
                  <T color={muted} size={14}>
                    Demoprofil på denne enheten. Ingen konto er tilkoblet.
                  </T>
                </View>
              </View>
            )}
            {!android && (
              <Tap
                on={() => show(!account)}
                style={{
                  ...s.row,
                  borderRadius: 26,
                  backgroundColor: control,
                  minHeight: 46,
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <ShieldCheck color="#ff725e" size={21} />
                <T font="bold">Administrer konto</T>
              </Tap>
            )}
          </View>
          {android && (
            <Tap
              on={() => show(!account)}
              style={{
                ...group,
                ...s.row,
                minHeight: 56,
                paddingHorizontal: 16,
              }}
            >
              <ShieldCheck color={accent} size={22} />
              <T font="bold" size={16}>
                Administrer konto
              </T>
            </Tap>
          )}
          <View style={{ ...group, padding: 17, gap: 11 }}>
            <View style={{ ...s.row, alignItems: "flex-start" }}>
              <PackageCheck color={android ? accent : "#ff705e"} size={22} />
              <View style={{ flex: 1, gap: 9 }}>
                <T font="extra">
                  {delivered} av {active.length} pakker er levert
                </T>
                <View
                  style={{
                    height: 6,
                    borderRadius: 5,
                    backgroundColor: control,
                  }}
                >
                  <View
                    style={{
                      height: 6,
                      borderRadius: 5,
                      backgroundColor: android ? accent : "#ff705e",
                      width: `${(100 * delivered) / Math.max(active.length, 1)}%`,
                    }}
                  />
                </View>
                <T size={14} color={muted}>
                  {active.length - delivered} underveis ·{" "}
                  {items.length - active.length} i arkivet
                </T>
              </View>
            </View>
            <Tap
              on={() => router.push("/history?group=delivered")}
              style={{
                alignItems: "flex-end",
                minHeight: 38,
                justifyContent: "center",
              }}
            >
              <T color={actionColor} font="bold">
                Vis leverte pakker
              </T>
            </Tap>
          </View>
          <View style={group}>
            {row(History, "Sporingshistorikk", () => router.push("/history"))}
            {row(
              Archive,
              "Arkiv",
              () => router.push("/history?group=archive"),
              true,
            )}
          </View>
          <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
            <T font="extra" size={20}>
              Innstillinger
            </T>
          </View>
          {Platform.OS !== "web" && (
            <View style={group}>
              <AlertControl items={active} />
            </View>
          )}
          <View style={group}>
            {row(PackageCheck, "Delte pakker", () => router.push("/share"))}
            {row(Mail, "E-postimport", () => router.push("/email"))}
            <View style={{ padding: 16, gap: 12 }}>
              <View style={s.row}>
                <Sun size={22} color={muted} />
                <T size={16} font="bold">
                  Utseende
                </T>
              </View>
              <View
                style={{
                  ...s.row,
                  padding: 4,
                  gap: 2,
                  borderRadius: 26,
                  backgroundColor: control,
                }}
              >
                {modes.map((m) => (
                  <Tap
                    flex
                    key={m}
                    selected={mode === m}
                    on={() => changeMode(m)}
                    style={{
                      minHeight: 44,
                      borderRadius: 24,
                      justifyContent: "center",
                      alignItems: "center",
                      backgroundColor:
                        mode === m
                          ? android
                            ? selectedFill
                            : card
                          : "transparent",
                    }}
                  >
                    <T
                      color={android && mode === m ? selectedInk : ink}
                      font="bold"
                    >
                      {m}
                    </T>
                  </Tap>
                ))}
              </View>
            </View>
            {row(
              PanelsTopLeft,
              "Vis velkomstskjermen",
              () => router.push("/welcome"),
              true,
            )}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}
