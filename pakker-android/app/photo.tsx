import { useLocalSearchParams } from "expo-router";
import { Image, View } from "react-native";
import { Page, T } from "../ui";
import { useStore } from "../store";
import { history } from "../data";
import { useTheme } from "../theme";
export default function Photo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = useStore().items.find((x) => x.id === id);
  const { muted } = useTheme();
  return (
    <Page title="Leveringsbilde">
      {p?.deliveryPhoto && p.stage === 3 ? (
        <View style={{ gap: 12 }}>
          <View style={{ width: "100%", aspectRatio: 4 / 3 }}>
            <Image
              accessibilityLabel="Pakke på dørmatten ved en blå inngangsdør"
              source={require("../assets/door.png")}
              resizeMode="contain"
              style={{ width: "100%", height: "100%", borderRadius: 20 }}
            />
          </View>
          <T font="extra" size={22}>
            {p.name} · {p.carrier}
          </T>
          <T>
            {history(p)[0][0]} · {history(p)[0][2]}
          </T>
          <T color={muted}>Eksempelbilde fra demoen</T>
        </View>
      ) : (
        <T>Ingen leveringsbilder tilgjengelig.</T>
      )}
    </Page>
  );
}
