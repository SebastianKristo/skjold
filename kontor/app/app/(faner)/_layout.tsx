import { Slot } from 'expo-router';
import { Skall } from '../../src/komponenter';

/**
 * Fanene Hjem, Ny, Åpne og Søk (kontoen ligger bak profilbildet øverst). Delt og Favoritter er valg på Hjem.
 * Samme fanelinje på iPhone, Android og web: bunnmeny med Skjolds egne ikoner og Sora. iPad og brede
 * skjermer har sidestolpe i stedet (BredSkall i src/bred.tsx). Ikke systemets fanelinje (NativeTabs): den har SF Symbols, systemets skrift og egne
 * avstander, og iOS 26 skiller ut Søk som en egen knapp. Da ser ikke iPhone ut som de andre. På iOS 26 er linja
 * ekte Liquid Glass (se Skall), med samme form, plass og innhold. Skjermene legger selv inn plassen øverst.
 */
export default function Faner() {
  return <Skall><Slot /></Skall>;
}
