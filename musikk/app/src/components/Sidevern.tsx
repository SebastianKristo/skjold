// Vern rundt hver side: går noe galt i én side, vises en melding der, og resten av appen virker som før.
import { Component, type ReactNode } from 'react';
import { View } from 'react-native';
import { logg } from '../feilsok';
import { oppstart } from '../oppstart';
import { colors } from '../theme';
import { Button, T } from './ui';

export class Sidevern extends Component<{ children: ReactNode }, { feil: boolean }> {
  state = { feil: false };
  static getDerivedStateFromError() { return { feil: true }; }
  componentDidCatch(e: unknown) {
    // Bare typen: meldingen kan inneholde titler og adresser.
    logg('side', `feilet (${e instanceof Error ? e.name : 'ukjent'})`);
    oppstart.meldKlar();
  }
  render() {
    if (!this.state.feil) return this.props.children;
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 }}>
        <T weight="bold" size={20} accessibilityRole="header">Siden kunne ikke vises</T>
        <T color={colors.textDim} style={{ textAlign: 'center', lineHeight: 21, marginBottom: 8 }}>Musikken spiller videre. Prøv igjen, eller gå til en annen side.</T>
        <Button title="Prøv igjen" onPress={() => this.setState({ feil: false })} />
      </View>
    );
  }
}
