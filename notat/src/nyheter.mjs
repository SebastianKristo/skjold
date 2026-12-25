// «Nytt i Skjold Notat»: nyhetene som vises i et ark etter en oppdatering.
// Legg nye nyheter øverst. id må være unik og aldri endres (den lagres som sett på enheten).
// illustrasjon er navnet på en tegning i Nyheter.jsx. plattformer: hvor nyheten vises (tom = overalt).
export const NYHETER = [
  {
    id: 'serverens-kjennemerke',
    versjon: '1.2.38',
    tittel: 'Sjekk at du kobler til riktig server',
    tekst: 'Kobler du til Skjold på hjemmenettet, kan appen vise serverens kjennemerke under koden. Sammenlign det med det som står i nettleseren før du godkjenner.',
    illustrasjon: 'skriveside',
    plattformer: ['ios','android'],
  },
  {
    id: 'skjold-domene-en-gang',
    versjon: '1.2.36',
    tittel: 'Skjold-domenet skriver du én gang',
    tekst: 'Appen spør etter Skjold-domenet ditt først og husker det. Du bytter det under «Finn eller bytt server».',
    illustrasjon: 'skriveside',
  },
  {
    id: 'innlogging-studio',
    versjon: '1.2.33',
    tittel: 'Ny velkomst og innlogging',
    tekst: 'Velkomsten og innloggingen er bygget inn i appen og følger lys eller mørk modus på enheten. Egen server finner du under «Finn eller bytt server» og «Bruk lokal server».',
    illustrasjon: 'skriveside',
  },
  {
    id: 'widget-notater',
    versjon: '1.2.28',
    tittel: 'Notater på hjemskjermen',
    tekst: 'Åpne nylige sider eller sjekk frister. Slå på «Vis innhold i widgeter» under Utseende for å vise titler.',
    illustrasjon: 'skriveside',
    plattformer: ['ios','android'],
  },
  {
    id: 'oppstart-notater',
    versjon: '1.2.27',
    tittel: 'Ny oppstart',
    tekst: 'Notatblokken samles når appen starter. Med redusert bevegelse vises logoen i ro.',
    illustrasjon: 'skriveside',
  },
  {
    id: 'skole-studieplan',
    versjon: '1.2.25',
    tittel: 'Ny oversikt i Skole',
    tekst: 'Se fag og fremdrift for semesteret. Opprett notater direkte fra oversikten og finn øvinger og eksamener i uke- eller månedskalenderen.',
    illustrasjon: 'skriveside',
  },
  {
    id: 'flervalg-mobil',
    versjon: '1.2.23',
    tittel: 'Velg flere sider',
    tekst: 'Hold fingeren på en side og trykk «Velg flere». Trykk på flere sider for å flytte dem eller legge dem i papirkurven sammen.',
    illustrasjon: 'skriveside',
    plattformer: ['ios','android'],
  },
  {
    id: 'mobil-langtrykk-sideliste',
    versjon: '1.2.22',
    tittel: 'Langtrykk i sidelisten',
    tekst: 'Hold fingeren på en side for å åpne menyen uten å markere skjermen. Du kan fortsatt kopiere tekst i notatene dine.',
    illustrasjon: 'skriveside',
    plattformer: ['ios','android'],
  },
  {
    id: 'flervalg-sidestolpe',
    versjon: '1.2.21',
    tittel: 'Velg flere sider',
    tekst: 'Trykk på Velg i sidestolpen for å flytte eller slette flere sider. Bruk Shift for et område og Cmd eller Ctrl for enkeltsider.',
    illustrasjon: 'skriveside',
    plattformer: ['web','mac'],
  },
  {
    id: 'skole-forelesning',
    versjon: '1.2.20',
    tittel: 'Ny mal for forelesningsnotater',
    tekst: 'Samle hovedpoeng, begreper, spørsmål og notater i kapitler med hver sin oppsummering. På smale skjermer står feltene under hverandre.',
    illustrasjon: 'skriveside',
  },
  {
    id: 'startvalg-tom-side',
    versjon: '1.2.19',
    tittel: 'Mer plass til notatet',
    tekst: '«Kom i gang med» skjules når du skriver en tittel eller tekst. Skole åpner et semester med fag når du ikke har valgt et selv.',
    illustrasjon: 'skriveside',
  },
  {
    id: 'fold-skole',
    versjon: '1.2.19',
    tittel: 'Skole i sidemenyen',
    tekst: 'På utbrettet telefon kan du åpne Skole direkte med studentluen under Notater.',
    illustrasjon: 'skriveside',
    plattformer: ['android'],
  },
  {
    id: 'web-graatoner',
    versjon: '1.2.18',
    tittel: 'Større faner på nett',
    tekst: 'Fanelinjen har fått større knapper og mer plass. I mørkt tema er skriveflaten og sidemenyen nå i nøytrale gråtoner.',
    illustrasjon: 'skriveside',
    plattformer: ['web'],
  },
  {
    id: 'skole-semester',
    versjon: '1.2.17',
    tittel: 'Skole',
    tekst: 'Åpne Skole fra Hjem. Samle fag, forelesningsnotater, oppgaver og løsninger per semester. Se frister på tvers av fag og arkiver semesteret når du er ferdig.',
    illustrasjon: 'skriveside',
  },
  {
    id: 'mobil-nylige-kort',
    versjon: '1.2.16',
    tittel: 'Nylige sider på mobilen',
    tekst: 'Sveip sidelengs mellom nylige sider øverst på Hjem. Trykk på et kort for å åpne siden, eller på Nylige for å skjule raden.',
    illustrasjon: 'skriveside',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'android-graa',
    versjon: '1.2.16',
    tittel: 'Ny bakgrunn i mørkt tema',
    tekst: 'Android har fått de samme gråtonene som på iPhone og iPad, både i notatlisten og på skrivesiden.',
    illustrasjon: 'skriveside',
    plattformer: ['android'],
  },
  {
    id: 'android-bretthakk',
    versjon: '1.2.15',
    tittel: 'Nylige sider og justerbar bredde',
    tekst: 'Sveip mellom nylige sider øverst i notatlisten på brettbare telefoner. Når du drar håndtaket, kjenner du et lite hakk når notatlisten tar 40 % av plassen. Dra videre for å justere fritt, eller dobbelttrykk på håndtaket for å gå tilbake til 40 %.',
    illustrasjon: 'skriveside',
    plattformer: ['android'],
  },
  {
    id: 'android-brett',
    versjon: '1.2.14',
    tittel: 'Notater på brettbar telefon',
    tekst: 'Brett ut for å se listen og notatet samtidig. Dra håndtaket for å justere bredden. Når du lukker telefonen, fortsetter du på samme side i vanlig telefonvisning.',
    illustrasjon: 'skriveside',
    plattformer: ['android'],
  },
  {
    id: 'ios-mindre-toppknapper',
    versjon: '1.2.12',
    tittel: 'Mindre knapper på iPhone',
    tekst: 'Tilbake, Angre, Del og ⋯ tar litt mindre plass øverst på siden.',
    illustrasjon: 'skriveside',
    plattformer: ['ios'],
  },
  {
    id: 'android-skrivefelt',
    versjon: '1.2.11',
    tittel: 'Start øverst på siden',
    tekst: 'På Android vises både tittelen og første skrivelinje på en ny side. Arket følger markøren når tastaturet åpnes.',
    illustrasjon: 'skriveside',
    plattformer: ['android'],
  },
  {
    id: 'ios-kompakt-sidemeny',
    versjon: '1.2.10',
    tittel: 'Mer plass til notatet',
    tekst: 'På iPhone åpnes sidemenyen rett over ⋯-knappen. Favoritt og Kopier lenke ligger øverst. Trykk på Mer for å søke etter handlinger.',
    illustrasjon: 'skriveside',
    plattformer: ['ios'],
  },
  {
    id: 'ios-lukk-tastatur',
    versjon: '1.2.9',
    tittel: 'Legg bort tastaturet',
    tekst: 'Trykk på det tomme feltet under teksten for å lukke tastaturet uten å legge til en ny linje.',
    illustrasjon: 'skriveside',
    plattformer: ['ios'],
  },
  {
    id: 'ios-glass-innstillinger',
    versjon: '1.2.8',
    tittel: 'Liquid Glass i innstillingene',
    tekst: 'På iOS og iPadOS 26 har knappene øverst i innstillingene fått samme glass som resten av appen.',
    illustrasjon: 'skriveside',
    plattformer: ['ios'],
  },
  {
    id: 'ios-behold-tekst',
    versjon: '1.2.7',
    tittel: 'Tryggere bytte mellom linjer',
    tekst: 'På iPhone og iPad leser Notat av teksten før du trykker deg videre til et annet felt.',
    illustrasjon: 'skriveside',
    plattformer: ['ios'],
  },
  {
    id: 'mobil-innstillinger',
    versjon: '1.2.6',
    tittel: 'Innstillinger på mobil',
    tekst: 'Se synkstatus under navnet ditt. Trykk på profilen for å åpne kontoen, eller søk etter innstillingen du trenger.',
    illustrasjon: 'skriveside',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'ios-dra-oppdater',
    versjon: '1.2.5',
    tittel: 'Dra ned for å oppdatere',
    tekst: 'På iPhone og iPad følger innholdet fingeren. Slipp når sirkelen er full. Den snurrer mens notatene oppdateres.',
    illustrasjon: 'skriveside',
    plattformer: ['ios'],
  },
  {
    id: 'mac-bakgrunn-og-ikoner',
    versjon: '1.2.4',
    tittel: 'Tydeligere skille på Mac',
    tekst: 'I mørk modus er arket koksgrått og sidestolpen litt lysere. Ikonene i topplinjen har blitt større og lettere å treffe.',
    illustrasjon: 'skriveside',
    plattformer: ['mac'],
  },
  {
    id: 'synk-og-blokkvalg',
    versjon: '1.2.3',
    tittel: 'Oppdater og kopier flere avsnitt',
    tekst: 'Notat henter endringer når du kommer tilbake. Dra ned øverst på mobilen eller nettbrettet for å oppdatere. Bruk piltastene mellom avsnitt og dra med musa for å kopiere tekst fra flere blokker.',
    illustrasjon: 'skriveside',
    plattformer: [],
  },
  {
    id: 'tryggere-kontobytte',
    versjon: '1.2.2',
    tittel: 'Tryggere kontobytte',
    tekst: 'Hver konto får sin egen lokale kopi av notatene. Du får beskjed hvis enheten ikke kan lagre endringene.',
    illustrasjon: 'skriveside',
    plattformer: [],
  },
  {
    id: 'skriving-blir-staende',
    versjon: '1.2.1',
    tittel: 'Teksten blir der du skriver',
    tekst: 'Feltet mister ikke lenger markøren mens du skriver, og ord fra autokorrektur og ordforslag forsvinner ikke. Lagring og henting fra serveren går aldri samtidig, så det du skriver blir stående.',
    illustrasjon: 'skriveside',
    plattformer: [],
  },
  {
    id: 'skrivelinje-iphone',
    versjon: '1.2',
    tittel: 'Ny skrivelinje',
    tekst: 'Over tastaturet ligger + (sett inn), Spør Glimt, bilde, lydnotat og B for tekststil. Tastaturknappen til høyre legger det bort. Angre står øverst. Gjør om, avsnittsstil, lister og justering finner du under B. Hold i prikkene til høyre for å flytte en blokk.',
    illustrasjon: 'skriveside',
    plattformer: ['ios'],
  },
  {
    id: 'ny-side-telefon',
    versjon: '1.2',
    tittel: 'Ryddigere side',
    tekst: 'Siden viser bare tittelen og teksten. Nederst ligger sidelista, «Spør Glimt» og ny side. Under ⋯ finner du favoritt, lenke, ikon, omslag, kommentar og lås. Resten ligger under «Mer». På iPhone er toppen den samme når du skriver.',
    illustrasjon: 'ny-side',
    plattformer: ['ios', 'android'],
  },
  {
    id: 'ki-gemini-claude',
    versjon: '1.1',
    tittel: 'Sett opp KI på et blunk',
    tekst: 'Velg Google Gemini Flash med gratis nøkkel, eller Claude med egen nøkkel. Lim inn nøkkelen under «Sett opp KI» og trykk «Bruk». Velg modell øverst i KI-arket.',
    illustrasjon: 'ki-oppsett',
    plattformer: [],
  },
  {
    id: 'ny-skriveside-iphone',
    versjon: '1.1',
    tittel: 'Ny skriveside',
    tekst: 'Trykk i teksten for å skrive. Over tastaturet ligger skrivelinja med sett inn, KI, bilde og tekststil. Tastaturknappen legger bort tastaturet. Vil du ha den gamle siden tilbake? Velg «Klassisk skriveside» under ⋯.',
    illustrasjon: 'skriveside',
    plattformer: ['ios'],
  },
];

const NOKKEL = 'marg:nyheter-sett';
// Fantes appdata fra før da appen startet? Ellers er det en ny installasjon (eller første innlogging på enheten).
const DATA = 'marg:v1';

const les = () => { try { const v = JSON.parse(localStorage.getItem(NOKKEL)); return Array.isArray(v) ? v : null; } catch { return null; } };
const skriv = ids => { try { localStorage.setItem(NOKKEL, JSON.stringify(ids)); } catch { /* privat modus */ } };

// Kalles én gang ved oppstart, før appen lagrer noe. Ny installasjon: alt regnes som sett, så arket ikke vises.
let klar = false;
export function startNyheter(liste = NYHETER) {
  if (klar) return; klar = true;
  if (les()) return;
  let fantes = false;
  try { fantes = localStorage.getItem(DATA) !== null; } catch { /* ingen lagring */ }
  skriv(fantes ? [] : liste.map(n => n.id));
}

// Nyhetene brukeren ikke har sett, for denne plattformen
export function usette(plattform, liste = NYHETER) {
  const sett = new Set(les() || liste.map(n => n.id));
  return liste.filter(n => !sett.has(n.id) && (!n.plattformer?.length || n.plattformer.includes(plattform)));
}

export function merkSett(ids) {
  const sett = new Set(les() || []);
  ids.forEach(id => sett.add(id));
  skriv([...sett]);
}
