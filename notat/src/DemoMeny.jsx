// Menyen øverst i innloggingen. Den har bare «Prøv demo», og bare på nett og Mac (se demoInngang i innlogging.mjs).
// «Be om konto» er valget «Opprett konto» på «Velg innlogging», og Skjold-domenet byttes under «Finn eller bytt server».
import './DemoMeny.css';

export function DemoMeny({ demo = true }) {
  if (!demo) return null;
  return <div className="demo-meny"><details><summary>Meny</summary>
    <button type="button" onClick={() => location.replace(location.pathname + '?demo=1')}>Prøv demo</button>
  </details></div>;
}
