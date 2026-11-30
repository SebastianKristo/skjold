import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import { AssetListScreen } from '../../../../src/components/AssetListScreen';

/** Bilder med en ting (objekt) eller et stikkord. Søket treffer begge. */
export default function ThingScreen() {
  const { label } = useLocalSearchParams<{ label: string }>();
  return <AssetListScreen title={label} load={() => api.thingAssets(label)} deps={[label]} empty="Ingen bilder" emptyIcon="tag" />;
}
