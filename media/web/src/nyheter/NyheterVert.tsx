// Viser «Hva er nytt» etter en oppdatering (bare i appen, aldri under innlogging, oppsett eller «Hvem ser på?»),
// og hele listen igjen fra «Hva er nytt» i kontomenyen (visAlleNyheter).
import { useEffect, useState } from 'react';
import { useProfiles } from '../components/ProfilePicker';
import { alleNyheter, merkSett, usette, type Nyhet } from './nyheter';
import { Nyheter } from './Nyhetsark';

const HENDELSE = 'skjold:hva-er-nytt';

/** «Hva er nytt»: viser alle nyhetene for web, også de som er sett. */
export function visAlleNyheter(): void {
  window.dispatchEvent(new Event(HENDELSE));
}

export function NyheterVert() {
  const { pickerOpen } = useProfiles();
  const [usett, setUsett] = useState<Nyhet[]>(() => usette());
  const [vises, setVises] = useState<Nyhet[] | null>(null);

  // Etter en oppdatering: litt etter at appen har tegnet seg, og først når profilvelgeren er lukket.
  useEffect(() => {
    if (!usett.length || pickerOpen || vises) return;
    const t = window.setTimeout(() => setVises(usett), 900);
    return () => window.clearTimeout(t);
  }, [usett, pickerOpen, vises]);

  useEffect(() => {
    const vis = () => setVises(alleNyheter());
    window.addEventListener(HENDELSE, vis);
    return () => window.removeEventListener(HENDELSE, vis);
  }, []);

  if (!vises?.length) return null;
  return (
    <Nyheter
      nyheter={vises}
      onFerdig={() => {
        merkSett(vises.map((n) => n.id));
        setUsett([]);
        setVises(null);
      }}
    />
  );
}
