import { Stack } from 'expo-router';
import { Shell } from '../../src/components/Shell';
import { colors } from '../../src/theme';

export default function DriveLayout() {
  return (
    <Shell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }} />
    </Shell>
  );
}
