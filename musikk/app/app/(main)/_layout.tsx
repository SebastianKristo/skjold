import { Stack } from 'expo-router';
import { Shell } from '../../src/components/Shell';
import { colors } from '../../src/theme';

export default function MainLayout() {
  return (
    <Shell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
    </Shell>
  );
}
