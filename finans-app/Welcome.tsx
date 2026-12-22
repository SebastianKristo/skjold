import { Frost, liquid } from "./ui";
import { FinanceIcon, usePalette } from "./ui";
import React, { useState } from "react";
import { View, Image, ScrollView, StyleSheet, StatusBar } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { KeyRound, QrCode, LockKeyhole, Menu, X } from "lucide-react-native";
import { s, T, Button, white } from "./ui";
const dark = "#03161b";
export function Welcome({
  finish,
  login,
  top,
  bottom,
}: {
  login: React.ReactNode;
  finish: () => void;
  top: number;
  bottom: number;
}) {
  const { s, ink, green, light, bg, card } = usePalette();

  return (
    <View style={{ flex: 1, backgroundColor: dark }}>
      <StatusBar barStyle="light-content" />
      <Image
        source={require("./velkomst.jpg")}
        style={{ position: "absolute", height: "79%", width: "100%" }}
      />
      <LinearGradient
        colors={[
          "#07101e66",
          "transparent",
          light ? bg : dark,
          light ? bg : dark,
        ]}
        locations={[0, 0.29, 0.69, 1]}
        style={StyleSheet.absoluteFill}
      />
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          maxWidth: 520,
          width: "100%",
          alignSelf: "center",
          paddingHorizontal: 23,
          paddingTop: top,
          paddingBottom: Math.max(35, bottom + 8),
        }}
      >
        <View style={s.between}>
          <View style={s.row}>
            <FinanceIcon />
            <T color={white} bold size={18} style={{ letterSpacing: 2 }}>
              SKJOLD
            </T>
          </View>
        </View>
        <View style={{ flex: 1, minHeight: 110 }} />
        <View style={{ gap: 18 }}>
          <T bold size={38} style={{ lineHeight: 44 }}>
            Velkommen til{"\n"}Skjold Finans
          </T>
          {login}
          <Button on={finish}>
            <View
              style={[
                s.center,
                { backgroundColor: card, borderRadius: 26, minHeight: 52 },
              ]}
            >
              <T bold>{login ? "Fortsett på enheten" : "Åpne demo"}</T>
            </View>
          </Button>
        </View>
      </ScrollView>
    </View>
  );
}
