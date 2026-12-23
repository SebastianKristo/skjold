import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { Page, Row, T } from "../ui";
import { useStore } from "../store";
export default function History() {
  const { group } = useLocalSearchParams<{ group?: string }>();
  const rows = useStore().items.filter((p) =>
    group === "archive"
      ? p.archived
      : group === "delivered"
        ? p.stage === 3 && !p.archived
        : true,
  );
  return (
    <Page
      title={
        group === "archive"
          ? "Arkiv"
          : group === "delivered"
            ? "Leverte pakker"
            : "Sporingshistorikk"
      }
    >
      <View>
        {rows.map((p) => (
          <Row key={p.id} p={p} />
        ))}
        {!rows.length && <T>Ingen pakker her ennå.</T>}
      </View>
    </Page>
  );
}
