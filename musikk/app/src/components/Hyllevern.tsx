// Vern rundt hver hylle: går noe galt i én av dem, blir bare den borte. Resten av siden vises som før.
import { Children, Component, type ReactNode } from 'react';
import { logg } from '../feilsok';

class Hyllevern extends Component<{ children: ReactNode; innhold: unknown }, { feil: boolean }> {
  state = { feil: false };
  static getDerivedStateFromError() { return { feil: true }; }
  componentDidCatch(e: unknown) {
    // Som i Sidevern: bare navn på felter, aldri titler eller adresser.
    const kode = e instanceof TypeError || e instanceof ReferenceError ? `: ${e.message.slice(0, 120)}` : '';
    logg('side', `en hylle feilet (${e instanceof Error ? e.name : 'ukjent'}${kode})`);
  }
  componentDidUpdate(før: { innhold: unknown }) {
    if (this.state.feil && før.innhold !== this.props.innhold) this.setState({ feil: false });
  }
  render() { return this.state.feil ? null : this.props.children; }
}

/** `innhold` er dataene hyllene viser. Kommer det nye, prøver en hylle som feilet, på nytt. */
export function Hyller({ children, innhold }: { children: ReactNode; innhold: unknown }) {
  return <>{Children.map(children, (hylle) => hylle ? <Hyllevern innhold={innhold}>{hylle}</Hyllevern> : null)}</>;
}
