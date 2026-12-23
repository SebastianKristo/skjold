import { useLocalSearchParams } from "expo-router";
import { useStore } from "../store";
import RouteMap from "../RouteMap";
import { Page, T } from "../ui";
export default function MapScreen() {
  const { id, scan } = useLocalSearchParams<{ id: string; scan?: string }>();
  const p = useStore().items.find((item) => item.id === id);
  if (!p)
    return (
      <Page title="Kart">
        <T>Pakken finnes ikke.</T>
      </Page>
    );
  return <RouteMap key={p.step} initialEvent={Number(scan)} p={p} full />;
}
