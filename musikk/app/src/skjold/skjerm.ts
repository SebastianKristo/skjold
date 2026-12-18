// Indeksene følger skjold/app/src/lib/settings.ts og pi/ki_amp_daemon.py.
type Verdi = string | number | boolean;
export type Felt = { id: string; navn: string; verdi: Verdi; valg: string[]; verdier: Verdi[]; hint?: string };

export function skjermvalg(data: unknown) {
  const d = data as { product?: string; settings?: Record<string, unknown> } | null;
  const s = d?.settings;
  const modell = d?.product;
  const lyd: Felt[] = [], skjerm: Felt[] = [], strom: Felt[] = [];
  if (!s || !modell || !['s1', 'touch', 'node', 'core'].includes(modell)) return { lyd, skjerm, strom };
  const legg = (gruppe: Felt[], id: string, navn: string, valg: string[] = [], hint?: string, verdier: Verdi[] = valg.map((_, i) => i)) => {
    const verdi = s[id];
    if (!valg.length ? typeof verdi === 'boolean' : verdier.includes(verdi as Verdi) || (id === 'tLydP' && verdi === -1))
      gruppe.push({ id, navn, verdi: verdi as Verdi, valg, verdier, hint });
  };
  legg(lyd, 'vstart', 'Startvolum', ['Sist brukt', '20', '30', '40']);
  legg(lyd, 'vmax', 'Maksvolum', ['100', '90', '80', '70']);
  legg(strom, 'wake', 'Våkne ved lydsignal');
  if (modell === 'touch') {
    legg(skjerm, 'tRole', 'Rolle', ['Spiller og fjernkontroll', 'Bare spiller', 'Bare fjernkontroll']);
    legg(skjerm, 'tOut', 'Lydutgang', ['DAC-kortet', '3,5 mm på Pi-en', 'Automatisk'], 'Pi-utgangen kan kreve omstart.');
    legg(skjerm, 'tStart', 'Startside', ['Spiller nå', 'Hjem', 'Smarthus', 'Vekkeklokke', 'Bibliotek', 'Rom', 'Innstillinger', 'Standby']);
    legg(skjerm, 'tStandby', 'Standby etter', ['Aldri', '30 sek', '1 min', '5 min']);
    legg(skjerm, 'tIdle', 'Vis i standby', ['Klokke', 'Omslag', 'Skjerm av', 'Fjord', 'Fjord i fullskjerm', 'Foto']);
    legg(skjerm, 'tNightMode', 'Nattmodus', ['Av', 'Tidsplan', 'Home Assistant eller Homey', 'På'], 'Tidsplanen stilles på Touch.');
    legg(skjerm, 'tBell', 'Ringeklokke', ['Vis kamera', 'Bare varsel', 'Av']);
    legg(skjerm, 'tLydP', 'Trykkelyd', ['Av', ...Array.from({ length: 10 }, (_, i) => (i + 1) * 10 + ' %')]);
  }
  if (modell === 's1' || modell === 'node') {
    legg(skjerm, 'dim', 'Demp skjermen etter', ['Aldri', '30 sek', '1 min']);
    legg(skjerm, 'off', 'Slukk skjermen etter', ['Aldri', '2 min', '5 min']);
    legg(skjerm, 'clock', 'Klokke i standby');
    const trinn = Array.from({ length: 21 }, (_, i) => i * 5);
    if (typeof s.ledLevel === 'number' && Number.isInteger(s.ledLevel) && s.ledLevel >= 0 && s.ledLevel <= 100 && !trinn.includes(s.ledLevel))
      trinn.push(s.ledLevel);
    trinn.sort((a, b) => a - b);
    legg(skjerm, 'ledLevel', 'Lys i knappene', trinn.map(n => n + ' %'), undefined, trinn);
  }
  if (modell === 'node') {
    legg(skjerm, 'ledMode', 'Lysmodus', ['Ved trykk', 'Alltid', 'Av'], undefined,
      typeof s.ledMode === 'string' ? ['press', 'always', 'off'] : [0, 1, 2]);
    legg(skjerm, 'saver', 'Skjermsparer', ['Omslag og klokke', 'Klokke på svart', 'Skjerm av']);
  }
  if (modell === 's1') {
    legg(strom, 'dblPower', 'Dobbelttrykk på av/på', ['Nattmodus', 'Av']);
    legg(strom, 'nightLight', 'Nattlys i standby');
  }
  return { lyd, skjerm, strom };
}
