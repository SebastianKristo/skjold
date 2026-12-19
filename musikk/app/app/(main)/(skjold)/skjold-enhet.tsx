import { useLocalSearchParams } from 'expo-router';
import { normVert } from '../../../src/skjold/logikk';
import { EnhetPanel } from '../../../src/skjold/EnhetPanel';

export default function SkjoldEnhet() {
  const p = useLocalSearchParams<{ vert?: string }>();
  const vert = normVert(String(p.vert ?? '')) ?? '';
  return <EnhetPanel key={vert} vert={vert} />;
}
