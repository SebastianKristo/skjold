import { Component, type ErrorInfo, type ReactNode } from 'react';
import { View } from 'react-native';
import { loggFeil } from '../krasjlogg';
import { colors } from '../theme';
import { Button, T } from './ui';

// Feilgrense for en del av en skjerm: en feil under tegningen viser en norsk melding der delen sto, i stedet for at
// hele appen stopper. Resten av skjermen og fanene virker som før. Feilen lagres (krasjlogg.ts), så den kan sendes til
// oss fra Innstillinger → Om → Siste feil.
// `stille`: vis ingenting (for lag over appen, som arkene i rotoppsettet). `nullstill`: tegn på nytt når den endres.

interface Props {
  /** Navnet i loggen, f.eks. «Søk». */
  navn: string;
  children: ReactNode;
  stille?: boolean;
  nullstill?: unknown;
}

interface State { feil: Error | null; nullstill?: unknown }

export class Feilgrense extends Component<Props, State> {
  state: State = { feil: null, nullstill: this.props.nullstill };

  static getDerivedStateFromError(feil: unknown): Partial<State> {
    return { feil: feil instanceof Error ? feil : new Error(String(feil)) };
  }

  static getDerivedStateFromProps(p: Props, s: State): Partial<State> | null {
    return p.nullstill !== s.nullstill ? { feil: null, nullstill: p.nullstill } : null;
  }

  componentDidCatch(feil: unknown, _info: ErrorInfo) {
    loggFeil(feil, this.props.navn);
  }

  render() {
    const { feil } = this.state;
    if (!feil) return this.props.children;
    if (this.props.stille) return null;
    return (
      <View style={{ flex: 1, padding: 24, gap: 12, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="alert">
        <T size={18} weight="semibold">Noe gikk galt her</T>
        <T color={colors.dim} style={{ textAlign: 'center', maxWidth: 360 }}>Resten av appen virker. Prøv igjen. Skjer det igjen, send oss teksten under Innstillinger → Om → Siste feil.</T>
        <T size={12} mono color={colors.dim} selectable style={{ textAlign: 'center' }}>{`${feil.name}: ${feil.message}`}</T>
        <Button title="Prøv igjen" variant="secondary" small onPress={() => this.setState({ feil: null })} />
      </View>
    );
  }
}
