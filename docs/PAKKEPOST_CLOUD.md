# Pakker fra én e-postmappe

Dette er Cloud-delen av lab-pakker-20261222. Hold import avslått til både Cloud, leseren og Lab er testet og godkjent for installasjonen. Bruk egne nøkler for Pakker. Ingen passord, råmeldinger eller vedlegg skal sendes til Cloud.

## Koble til

1. Opprett en mappe i Proton Mail eller Gmail, for eksempel **Skjold-Pakker**. Legg bare sporingsmeldinger der.
2. Åpne **Skjold-konto → E-post og backup → Pakker**. Velg Lab-server og leverandør. Tillat deling av mappenavn og velg **Lag nøkkel**.
3. Legg koblingskoden privat i den lokale Pakker-leseren som tilhører denne postkontoen. Trenger du en ny kode, fjern koblingen først. Del aldri koden i en chat, sak eller logg.
4. Start leseren og velg **Hent mapper** i Cloud. Velg én mappe fra listen. Kontroller server og mappe før du gir samtykke og trykker **Aktiver sporing**. En annen mappe krever ny kobling.
5. Velg **Trekk tilbake tilgang** for å stoppe nye leveringer og slette nøkkelhash og ventende hendelser. Allerede importerte data ligger i Lab. Fjern også lokale nøkler ved avvikling.

Cloud avgjør hvilke koblinger som kan levere og hente data. Den lokale leseren må selv håndheve mappevalget, siden Cloud ikke har tilgang til postkassen. En klarert Lab-server har serverlegitimasjon og skal alltid velge subjekt fra innlogget brukers bekreftede kontokobling. Ikke godta et fritt valgt subjekt fra appen.

## Grensesnitt

Kontoøkten bruker `/api/hjem/konto/oppsett?del=pakker`. GET gir tilgjengelige Lab-servere og egne koblinger. POST med `action=pair`, server, provider (proton eller gmail) og listConsent=true gir koblingskoden én gang. POST med `action=select`, server, revision, folder og samtykke=true velger nøyaktig én mappe. DELETE med ekstra parameter `&server=...` fjerner koblingen.

Leseren splitter koden som `serverId.sub.secret`. Alle kall under `/api/cloud/servers/{serverId}/mail/packages/` bruker POST og JSON over HTTPS.

- **config** bruker Bearer med `sub.secret`. Send et tomt objekt for å få provider, enabled og folder. Før aktivering kan leseren sende `{"folders":["Folders/Skjold-Pakker","Folders/Leveranser"]}`. Listen er begrenset til 200 egne mapper, 180 tegn per sti og 40 000 byte JSON. Utelat systemmapper, kontrolltegn, prosent og stjerne. Midlertidig oppsett utløper etter 30 minutter. Etter aktivering fjernes listen. Sjekk konfigurasjonen før lesing. Bruk kun den eksakte mappen, skrivebeskyttet, uten reserve.
- **inn** bruker samme Bearer. Send én hendelse per kall. Feltene er id (64 små heksadesimale tegn), trackingNo (6–40 store ASCII-bokstaver eller sifre), carrier (2–24 små ASCII-bokstaver eller sifre), status og at (ISO 8601 UTC med Z). localNo og localCarrier er valgfrie med samme format. Status må være registered, picked_up, in_transit, out_for_delivery, ready_for_pickup, delivered, returned eller delayed. Ved vellykket mottak eller kjent id er svaret `{"ok":true}`. Ved full kø får leseren 409 og prøver igjen uten å flytte leseposisjonen.
- **pull** bruker paret Lab-servers Basic og JSON med sub og eventuelt ack. Svaret har enabled og item (hendelse eller null). Kvitter med hendelsens id først etter varig import. Gjentatt kvittering tåles. Ukjent kvittering gir 409. Stopp ved 401 eller 403.

Hver konto og Lab-server har egen kø med inntil 32 krypterte hendelser som utløper etter 24 timer. Inntil 256 kvitterte ID-er huskes i opptil 24 timer for å tåle gjentatte kall. Lab må også tåle ny levering etter utløp. Henting krever fortsatt medlemskap og riktig kontosubjekt.
