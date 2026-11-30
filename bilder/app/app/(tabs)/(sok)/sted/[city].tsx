import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import { AssetListScreen } from '../../../../src/components/AssetListScreen';

export default function PlaceScreen() {
  const { city } = useLocalSearchParams<{ city: string }>();
  return <AssetListScreen title={city} load={() => api.placeAssets(city)} deps={[city]} empty="Ingen bilder herfra" emptyIcon="pin" />;
}
