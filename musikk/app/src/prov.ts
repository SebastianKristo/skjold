// Små hjelpere for endringer: si fra når noe ikke ble lagret, og spør før noe slettes.
import { showMenu } from './components/Menu';
import { toast } from './toast';

/** Kjør en endring. Går den ikke, vises grunnen, i stedet for at ingenting skjer. */
export function prov<T>(jobb: Promise<T>): Promise<T | void> {
  return jobb.catch((e: Error) => toast(e.message || 'Det gikk ikke. Prøv igjen.'));
}

/** Spør før noe som ikke kan angres. Fra en meny: bruk `keepOpen: true` på valget. */
export function bekreft(m: { title: string; subtitle?: string; text: string; onPress: () => void }) {
  showMenu({ title: m.title, subtitle: m.subtitle, actions: [
    { text: m.text, destructive: true, icon: 'trash', onPress: m.onPress },
    { text: 'Avbryt', icon: 'close', onPress: () => undefined },
  ] });
}
