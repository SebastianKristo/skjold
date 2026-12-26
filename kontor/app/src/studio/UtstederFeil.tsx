import { innlogging } from '../innlogging/lag';
import { Hoved, Ramme } from './deler';
import { UTSTEDER_FEIL } from './tekster';

// Vises i stedet for appen når serverens utsteder ikke stemmer med den appen låste seg til. Eneste vei videre er ny
// godkjenning med kode; det finnes ingen «fortsett likevel».
export function UtstederFeil({ ferdig }: { ferdig: () => void }) {
  const påNytt = () => void innlogging.glemTilgang().then(ferdig);
  return (
    <Ramme tittel={UTSTEDER_FEIL.tittel} tekst={UTSTEDER_FEIL.tekst} merke="varsel" melding="" tilbake={påNytt}>
      <Hoved tittel={UTSTEDER_FEIL.knapp} trykk={påNytt} />
    </Ramme>
  );
}
