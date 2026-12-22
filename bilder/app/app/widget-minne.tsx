import { useLocalSearchParams } from 'expo-router';
import { api } from '../src/api';
import { AssetListScreen } from '../src/components/AssetListScreen';
import { photo } from '../src/widgetData';

export default function WidgetMemory() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AssetListScreen
      title="Minne"
      deps={[id]}
      empty="Dette minnet er ikke tilgjengelig lenger"
      emptyIcon="sparkle"
      load={async () => (await api.allMemories()).find((m) => m.assets.some((a) => a.id === id))?.assets.filter(photo) ?? []}
    />
  );
}
