// Kun TestFlight-metadata. Ingen testere, grupper, innsendinger eller kontopassord.
import { lagAsc } from './asc.mjs';
import { pathToFileURL } from 'node:url';

const meny =
  'On the iOS or iPadOS login screen, open Meny and select Prøv demo. No account or QR code is needed. The sample workspace resets on exit. ';
const kobling =
  ' Live connections, account management and synchronization require the corresponding self-hosted service and are not simulated.';
export const apper = [
  [
    '6840792678',
    'Media',
    'Åpne «Prøv uten server» og test bibliotek, teksting og avspilling.',
    'Choose “Prøv uten server” and try the library, subtitles and playback.',
    'On the connection screen select Prøv uten server below Fortsett. Browse the sample library and play a Blender Foundation film. Internet access is needed for streaming. Casting, server administration and downloads need a configured server.',
  ],
  [
    '6841183940',
    'Musikk',
    'Velg «Prøv demo». Søk etter en låt og test avspilling og kø.',
    'Choose “Prøv demo”. Find a song and test playback and the queue.',
    'Tap Prøv demo at the top of the iOS welcome screen or below the login form. Search for Morgengry, start playback and try the queue. Audio samples are bundled. Speakers are simulated. Real speakers and account approvals require setup.',
  ],
  [
    '6840167988',
    'Kalender',
    'Opprett en avtale, flytt den til i morgen og sjekk dagsoversikten.',
    'Create an event, move it to tomorrow and check the daily agenda.',
    meny +
      'Try editing Kajakkurs today, adding a new event and changing the date. This local calendar is separate from the connected calendar.' +
      kobling,
  ],
  [
    '6840164790',
    'Hub',
    'Test kalender, oppgaver og summering av utgifter i et eksempelbudsjett.',
    'Try calendar events, tasks and expense totals in a sample budget.',
    meny +
      'This menu is available to everyone. The separate sample covers only calendar events, a checklist and expenses. The signed-in Skjoldlab client also includes server dashboards, household and financial data and administration. These depend on the configured server and account permissions and are not included in the sample.' +
      kobling,
  ],
  [
    '6840918486',
    'Drive',
    'Åpne mappen Fjelltur. Opprett, rediger og slett en tekstfil.',
    'Open Fjelltur. Create, edit and delete a text file.',
    meny +
      'Use the menu icon at the top right of the welcome screen. Open a text file in Fjelltur, change its name and return to the list. Uploads and sharing need a Drive server.' +
      kobling,
  ],
  [
    '6840798608',
    'Bilder',
    'Åpne et bilde, merk det som favoritt og filtrer albumet.',
    'Open an image, mark a favorite and filter the album.',
    meny +
      'On the server screen, scroll down to Meny. Tap a crop to enlarge it, then tap the heart label and filter favorites. Photo backup and device library access are not part of this example.' +
      kobling,
  ],
  [
    '6846092462',
    'Regneark',
    'Endre beløpene i turbudsjettet og sjekk at summen oppdateres.',
    'Change the trip expenses and check the total.',
    meny +
      'Edit B1 to B3 and check the live total. The full spreadsheet editor needs Drive and Collabora.' +
      kobling,
  ],
  [
    '6846092157',
    'Presentasjon',
    'Legg til et lysbilde, endre teksten og bla gjennom presentasjonen.',
    'Add a slide, change its text and navigate between slides.',
    meny +
      'Choose a slide, edit the text and add a slide. The full slide editor needs Drive and Collabora.' +
      kobling,
  ],
  [
    '6846092205',
    'Dokument',
    'Rediger reisebrevet og se hvordan ordtellingen endrer seg.',
    'Edit the travel journal and watch the word count change.',
    meny +
      'Edit Reisebrev and check the word count. The full document editor needs Drive and Collabora.' +
      kobling,
  ],
  [
    '6843133999',
    'Notes',
    'Velg et notat, rediger teksten og prøv forhåndsvisningen.',
    'Choose a note, edit its text and check the preview.',
    meny +
      'Use the top right menu. Switch notes, create one with Nytt notat and preview a heading with # followed by a space.' +
      kobling,
  ],
  [
    '6849982508',
    'Skriv',
    'Lag et dokument og forhåndsvis en matematisk formel.',
    'Create a document and preview a math formula.',
    meny +
      'Use the top right menu. Open Sirkelen and change its LaTeX expression. The sample previews math, not full document compilation or collaboration.' +
      kobling,
  ],
  [
    '6846882739',
    'Torden',
    'Velg «Bruk uten innlogging» og sjekk værvarselet for ulike steder.',
    'Choose “Bruk uten innlogging” and check forecasts for different places.',
    'Select Bruk uten innlogging. Search for Bergen and view the forecast. Weather data requires internet access. A personal server is optional.',
  ],
  [
    '6846882358',
    'Huske',
    'Velg «Bruk Huske lokalt» og prøv å legge til og fullføre oppgaver.',
    'Choose “Bruk Huske lokalt” to create and complete tasks.',
    'Select Bruk Huske lokalt during setup. Create and complete tasks. Local mode saves changes on this device. Account synchronization is optional.',
  ],
  [
    '6842718908',
    'Home',
    'Velg «Prøv demo» og utforsk kontrollene for et eksempelhus.',
    'Choose “Try the demo” and explore the example home controls.',
    'Select Try the demo (Prøv demo) in setup. Explore dashboard cards with sample data. Real devices require a Homey Pro.',
  ],
];

const kontakt = ['contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail'];
const finnes = (v) => Boolean(v?.trim());
const post = (v) => /^\S+@\S+\.\S+$/.test(v);
const les = async (asc, id, del) => (await asc('/v1/apps/' + id + '/' + del)).data;
const detaljer = (asc, id) => les(asc, id, 'betaAppReviewDetail');
const tekster = (asc, id) => les(asc, id, 'betaAppLocalizations');
async function lagre(asc, type, id, attributes, app) {
  if (!Object.keys(attributes).length) return;
  const data = id
    ? { type, id, attributes }
    : { type, attributes, relationships: { app: { data: { type: 'apps', id: app } } } };
  await asc('/v1/' + type + (id ? '/' + id : ''), {
    method: id ? 'PATCH' : 'POST',
    body: JSON.stringify({ data }),
  });
}

export async function oppdater(asc, logg = console.log) {
  const kilde = apper[0][0];
  const kontaktinfo = (await detaljer(asc, kilde)).attributes;
  const feedback = (await tekster(asc, kilde)).map((x) => x.attributes.feedbackEmail).find(post);
  if (!feedback || !kontakt.every((k) => finnes(kontaktinfo[k])) || !post(kontaktinfo.contactEmail))
    throw new Error('Mangler kontakt');
  let feil = 0;
  for (const [id, navn, no, en, notes] of apper) {
    let steg = 'les';
    try {
      const det = await detaljer(asc, id);
      const lok = await tekster(asc, id);
      const endring = {};
      const a = det.attributes;
      // Ikke bland to kontaktpersoner eller endre innloggingsfelt.
      if (kontakt.every((k) => !finnes(a[k]) || a[k] === kontaktinfo[k])) {
        for (const k of kontakt) if (!finnes(a[k])) endring[k] = kontaktinfo[k];
      }
      if (
        !a.demoAccountRequired &&
        !a.demoAccountName &&
        !a.demoAccountPassword &&
        (!finnes(a.notes) || (id !== kilde && a.notes !== notes && a.notes.startsWith('Skjold is self-hosted software')))
      )
        endring.notes = notes;
      steg = 'kontakt';
      await lagre(asc, 'betaAppReviewDetails', det.id, endring);
      const sprak = new Set([
        'no',
        'en-US',
        ...lok.map((x) => x.attributes.locale).filter((l) => l.startsWith('en-')),
      ]);
      for (const locale of sprak) {
        steg = locale;
        const x = lok.find((r) => r.attributes.locale === locale);
        const b = x?.attributes || {};
        const attributes = x ? {} : { locale };
        const navnApp = navn === 'Hub' ? 'SkjoldHub' : 'Skjold ' + navn;
        const beskrivelse = navnApp + ' · ' + (locale === 'no' ? no : en);
        if (
          !finnes(b.description) ||
          b.description.includes('part of Skjold Lab') ||
          b.description.includes('del av Skjold Lab')
        )
          attributes.description = beskrivelse;
        if (!finnes(b.feedbackEmail)) attributes.feedbackEmail = feedback;
        if (!finnes(b.marketingUrl)) attributes.marketingUrl = 'https://skjold-lab.com';
        if (!finnes(b.privacyPolicyUrl)) attributes.privacyPolicyUrl = 'https://skjold-lab.com/personvern';
        await lagre(asc, 'betaAppLocalizations', x?.id, attributes, id);
      }
      steg = 'kontroll';
      const d = (await detaljer(asc, id)).attributes;
      const t = (await tekster(asc, id)).map((x) => x.attributes);
      const ok =
        kontakt.every((k) => finnes(d[k])) &&
        finnes(d.notes) &&
        [...sprak].every((l) =>
          t.some(
            (b) =>
              b.locale === l &&
              post(b.feedbackEmail) &&
              finnes(b.description) &&
              finnes(b.marketingUrl) &&
              finnes(b.privacyPolicyUrl)
          )
        );
      logg(
        navn,
        ok ? 'OK' : 'ufullstendig',
        d.notes === notes ? 'veiledning' : 'eksisterende merknad',
        d.demoAccountRequired ? 'konto kreves' : ''
      );
      if (!ok) feil++;
    } catch (e) {
      logg(
        navn,
        steg,
        e.message.match(/→ (\d{3})/)?.[1] || 'feil',
        e.message.match(/"code"\s*:\s*"([A-Z_.]+)"/)?.[1] || ''
      );
      feil++;
    }
  }
  return feil;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (await oppdater(lagAsc())) process.exitCode = 1;
  } catch {
    console.error('Kontroller nøkkel og kontaktopplysninger for Media.');
    process.exitCode = 1;
  }
}
