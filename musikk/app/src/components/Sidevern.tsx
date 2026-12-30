// Vern rundt hver side: går noe galt i én side, vises en melding der, og resten av appen virker som før.
import { Component, type ReactNode } from 'react';
import { View } from 'react-native';
import { api } from '../api';
import { logg } from '../feilsok';
import { oppstart } from '../oppstart';
import { bakSkjoldOs, sjekkOkt } from '../skjoldOs';
import { Tema } from '../tema';
import { Button, T } from './ui';

export class Sidevern extends Component<{ children: ReactNode }, { feil: boolean; lasting?: boolean; borte?: boolean }> {
  state = { feil: false, lasting: false, borte: false };
  static getDerivedStateFromError(e: unknown) {
    return { feil: true, borte: false, lasting: (e as Error | null)?.name === 'AsyncRequireError' };
  }
  /** Koden til siden kom ikke fram. Da hjelper det bare å laste på nytt, og det gjør vi når Skjold OS svarer. */
  private igjen = async () => {
    if (!this.state.lasting || !bakSkjoldOs(api.token)) return this.setState({ feil: false });
    if (await sjekkOkt() === 'ok') window.location.reload();
    else this.setState({ borte: true });
  };
  componentDidCatch(e: unknown) {
    // Meldingen kan inneholde titler og adresser. Bare feil i koden selv (navn på felter) tas med.
    const kode = e instanceof TypeError || e instanceof ReferenceError ? `: ${e.message.slice(0, 120)}` : '';
    logg('side', `feilet (${e instanceof Error ? e.name : 'ukjent'}${kode})`);
    oppstart.meldKlar();
  }
  static contextType = Tema;
  render() {
    const colors = this.context as React.ContextType<typeof Tema>;
    if (!this.state.feil) return this.props.children;
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 }}>
        <T weight="bold" size={20} accessibilityRole="header">Siden kunne ikke vises</T>
        <T color={colors.textDim} style={{ textAlign: 'center', lineHeight: 21, marginBottom: 8 }}>{this.state.borte ? 'Får ikke kontakt med Skjold OS akkurat nå. Prøv igjen om litt.' : 'Musikken spiller videre. Prøv igjen, eller gå til en annen side.'}</T>
        <Button title="Prøv igjen" onPress={() => void this.igjen()} />
      </View>
    );
  }
}
