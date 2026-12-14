// Hva et redigerbart felt (Editable i App.jsx) skal gjøre med teksten i feltet etter at appen er tegnet på nytt.
// Uten React, så det kan testes (test/feltSynk.test.mjs).
//
// Feilen dette retter: feltet skrev teksten fra appen inn i feltet hver gang appen ble tegnet på nytt, også mens du
// skrev. Lå det tekst i feltet som appen ikke hadde fått ennå (iPhone: autokorrektur, ordforslag og diktering kan
// endre feltet uten en input-hendelse først), ble den skrevet over med den eldre teksten. Markøren hoppet til starten,
// og på iPhone så det ut som feltet mistet fokus og teksten forsvant. Appen tegnes ofte på nytt mens du skriver
// (tastaturet ruller visningen, synkstatus, angre), så det skjedde stadig.
//
// Regelen nå: mens feltet har fokus, er det du skriver i feltet fasiten.
// - fokus: feltet har fokus nå.
// - dom: teksten som står i feltet (innerText).
// - tekst: teksten fra appen (props), slik den vises i feltet.
// - vist: teksten fra appen sist feltet og appen var enige (null før første gang).
// Svar:
// - 'ingen': ikke rør feltet.
// - 'send': feltet har tekst appen ikke har fått. Send den til appen (ikke skriv over den).
// - 'skriv': teksten er endret utenfra (angre, tekststil, Enter som deler blokken, en annen enhet). Skriv den inn.
export function feltHandling({ fokus, dom, tekst, vist }) {
  if (dom === tekst) return 'ingen';
  if (!fokus) return 'skriv';
  // Med fokus: bare en tekst appen faktisk har endret, skal inn i feltet. Er teksten fra appen den samme som sist,
  // er det feltet som er foran (du har skrevet noe appen ikke har fått ennå).
  if (vist !== null && tekst === vist) return 'send';
  return 'skriv';
}
