import React from 'react';

// Feilgrense rundt hovedinnholdet (siden, databasen, innboksen osv.).
// En feil i én visning skal ikke rive ned hele appen og gi hvit eller svart skjerm.
// I stedet vises en vennlig melding med «Gå tilbake». Feilen nullstilles når du går til en annen visning (nokkel).
export default class Feilgrense extends React.Component {
  constructor(props) { super(props); this.state = { feil: null }; }
  static getDerivedStateFromError(feil) { return { feil }; }
  componentDidCatch(feil, info) { console.error('Visningen krasjet', feil, info?.componentStack); }
  componentDidUpdate(forrige) { if (this.state.feil && forrige.nokkel !== this.props.nokkel) this.setState({ feil: null }); }
  render() {
    if (!this.state.feil) return this.props.children;
    const tilbake = () => { this.setState({ feil: null }); this.props.onTilbake?.(); };
    return <div role="alert" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '90px 24px', textAlign: 'center', color: 'var(--muted)' }}>
      <span style={{ width: 52, height: 52, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'var(--red-bg)', color: 'var(--red-fg)', fontSize: 24 }}>!</span>
      <div style={{ fontSize: 17, fontWeight: 600, color: 'var(--text2)' }}>Noe gikk galt her</div>
      <div style={{ fontSize: 14, maxWidth: 320, lineHeight: 1.45 }}>Denne visningen kunne ikke vises. Notatene dine er trygge, og resten av appen virker som før.</div>
      <button onClick={tilbake} style={{ marginTop: 8, height: 40, padding: '0 20px', borderRadius: 20, border: 0, background: 'var(--text)', color: 'var(--bg)', font: 'inherit', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>Gå tilbake</button>
    </div>;
  }
}

// Kjører en visningsfunksjon som et eget barn, så feil i den fanges av Feilgrense over (ikke i App selv).
export const Vis = ({ f }) => f();
