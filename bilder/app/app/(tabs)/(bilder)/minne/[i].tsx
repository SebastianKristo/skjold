import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import { AssetListScreen } from '../../../../src/components/AssetListScreen';
import { getMemory, memoryTitle } from '../../../../src/components/Memories';

/** Ett minne («For ett år siden»): bildene, nyeste først. */
export default function MemoryScreen() {
  const { i } = useLocalSearchParams<{ i: string }>();
  const n = Number(i);
  const m = getMemory(n);
  return (
    <AssetListScreen
      title={m ? memoryTitle(m) : 'Minne'}
      kicker={m?.subtitle ?? undefined}
      load={async () => (getMemory(n) ?? (await api.allMemories())[n])?.assets ?? []}
      deps={[n]}
      empty="Fant ikke minnet"
      emptyIcon="sparkle"
    />
  );
}
