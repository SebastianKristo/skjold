# Skjold Kontor – valg av motor og grensesnitt

Skrevet 30.11.2026. Målet fra eieren: en full kontorpakke i Skjold, med det man har i Word, PowerPoint og Excel, og
deling med andre, også folk uten konto. «Bruk OpenOffice eller en åpen kontorpakke som motor.»

Kort svar: **Collabora Online (CODE), som bygger på LibreOffice.** Den er den moderne arven etter OpenOffice, har en
lisens som passer et åpent prosjekt (MPL-2.0), lar oss sette vårt eget merke og våre farger på grensesnittet, og har
samredigering og mobilvisning i gratisutgaven. Drive er WOPI-vert, så filene blir liggende i Drive.

## 1. Motorene

OpenOffice selv (Apache OpenOffice) er et skrivebordsprogram uten nettleserutgave og med svært lite utvikling. Arvingen
er LibreOffice, og nettleserutgaven av LibreOffice er Collabora Online. Det er derfor det naturlige førstevalget, slik
eieren ba om.

| | **Collabora Online (CODE)** | **ONLYOFFICE Docs (Community)** | Andre |
|---|---|---|---|
| Bygger på | LibreOffice (OpenOffice-arven) | Egen motor (JavaScript, tegner i canvas) | |
| Lisens | **MPL-2.0** (motoren), LibreOffice MPL-2.0 | **AGPL-3.0 med tilleggsvilkår**: logoen til ONLYOFFICE skal stå i grensesnittet. Fjerning av merket («white label») er en betalt utgave | CryptPad (AGPL, bruker ONLYOFFICE inni), Euro-Office (ny gaffel av ONLYOFFICE, umoden) |
| Selvhostet, privat | Ja. CODE er gratis. «Hjemmemodus» skrur av velkomst- og tilbakemeldingsvinduene og begrenser til 20 tilkoblinger og 10 åpne dokumenter, nok for en familie. Uten hjemmemodus: ingen grense, men vinduene kommer | Ja. Grensen på 20 samtidige tilkoblinger er etter nyhetssaker fjernet i 9.4 (mai 2026), men det har vi ikke fått bekreftet i ONLYOFFICEs egne utgivelsesnotater | |
| Microsoft-formatene | God. LibreOffice-filtrene leser og skriver .docx/.xlsx/.pptx og de gamle .doc/.xls/.ppt. ODF er hjemmeformatet. Komplekse PowerPoint-animasjoner, SmartArt og enkelte diagrammer kan se litt annerledes ut | Svært god. OOXML er hjemmeformatet, så oppsettet blir oftest likt Office | |
| Samredigering i sanntid | Ja (pekere med navn og farge, kommentarer, spor endringer) | Ja (rask og strikt modus) | |
| Mobil i nettleseren | Ja, egen mobilvisning (testet) | Har vært begrenset i gratisutgaven i flere år. Uklart etter 9.4 | |
| Tilpasse utseendet | **Mye**: `branding.css`/`branding.js` (vår CSS og JS lastes etter motorens), CSS-variabler for alle farger, `ui_defaults` (båndet med faner, lys/mørk, sidestolper), egen logo, eget produktnavn | Lite i gratisutgaven: noen innstillinger (`customization`), men logoen og utseendet ellers er bundet av lisensvilkåret | |
| Integrasjon | WOPI (samme protokoll som Microsoft 365 bruker mot SharePoint) | Egen JavaScript-API og «callback»-URL | |
| Ressurser på Unraid | Image 1,9 GB. Målt **ca. 560 MB minne** i ro; hvert åpne dokument bruker mer (erfaringsvis 50–150 MB). amd64 og arm64 | Image ca. 2–3 GB, flere tjenester inni (RabbitMQ, PostgreSQL/Redis). Ca. 1,5–2 GB minne | |

### Valget: Collabora Online

1. **Eieren ba om OpenOffice / en åpen pakke.** Collabora *er* LibreOffice i nettleseren.
2. **Lisensen passer Skjold.** MPL-2.0 er filbasert: vår kode (Drive, temaet, startfila) kan være MIT, og vi kan
   bruke eget navn og egen logo. ONLYOFFICEs AGPL-tillegg krever deres logo i grensesnittet, og det går imot regelen
   om eget, originalt design.
3. **Vi kan gi den Skjold-utseendet.** Testet i dette arbeidet: Sora i hele grensesnittet, Skjold-gull som aksent i
   alle tre programmene, mørk og lys modus, vår logo i motoren, og «Velkommen til Skjold Kontor».
4. **WOPI** gjør at Drive eier filene, tilgangen og versjonene. Motoren lagrer ingenting selv.
5. Samredigering og mobil virker i gratisutgaven.

Det som veier mot: ONLYOFFICE er bedre på trofast oppsett av kompliserte .docx/.pptx, og føles litt raskere. Hvis
dokumentene som deles, oftest er tunge Microsoft-dokumenter med mye formatering, er det verdt å teste begge. WOPI-delen
i Drive kan gjenbrukes delvis for ONLYOFFICE (som også kan snakke WOPI), så valget er ikke låst.

## 2. Grensesnittene: hva vi tar med oss

Vi tar med **oppsett og brukervennlighet**, ikke logoer, navn, ikoner, farger eller grafikk.

**Microsoft 365 (Word, Excel, PowerPoint, nyeste utgave)**
- Båndet med faner (Hjem, Sett inn, Oppsett …) som kan gjøres enklere. Filnavnet øverst og «Lagret» som status.
  «Del»-knappen øverst til høyre med hvem som er inne.
- Formellinjen i regnearket og lysbildelisten til venstre i presentasjoner.
- *Tatt med:* motorens bånd med faner (`UIMode=tabbed`), og én tittellinje med fanene: ‹ tilbake før «Fil»,
  filnavn og lagringsstatus («Lagret i Drive») i midten, «Del» til høyre. Formellinjen og lysbildelisten kommer fra LibreOffice.

**Google Dokumenter, Regneark og Presentasjoner**
- Lite pynt, alt i nettleseren, «Ny» rett fra Drive, deling med tre nivåer (lese, kommentere, redigere) og «alle med
  lenken». Pekere med navn for hvem som skriver hvor.
- *Tatt med:* «Ny → Dokument / Regneark / Presentasjon» i Drive, rollene **Kan se / Kan kommentere / Kan redigere**
  både for personer og lenker, filene åpnes i sin egen visning med vei tilbake til mappa, og gjester skriver inn et
  navn som de andre ser.

**Apple Pages, Numbers og Keynote**
- Rolig flate, egenskaper i et panel til høyre i stedet for mange dialoger, og lysbildenavigatoren til venstre.
- *Tatt med:* egenskapspanelet til høyre er på i presentasjoner (`PresentationSidebar=true`), linjalen og
  sidepanelet er av i dokumenter og regneark for en roligere flate. Mykere hjørner og én aksentfarge.

### Skriveflaten (desember 2026)

Motorens bånd med mange små knapper er byttet ut med én linje per fane. Ordningen er kjent fra Pages, Google Docs og
Word: stil, skrift og størrelse først, så tegn, farger, innsetting og avsnitt. Stilene vises slik de blir seende ut,
skriftene i sin egen skrift, og resten ligger i «…», formatpanelet eller «Vis alle verktøyene». Appen har de samme
delene i arkene sine: stiler på rad, sammenhengende knapperader og Sett inn som fliser. Tegningene, fargene og ordene er
våre egne. Hvordan det er bygd, står i `DESIGN-OVERLEVERING.md`.

## 3. Slik henger det sammen

```
Nettleseren (Drive-web)                 Skjold Kontor (skjold-kontor:9980)          Skjold Drive (skjold-drive:8484)
  /kontor/<id>  ── POST /api/kontor/apne ─────────────────────────────────────────▶  tilgangsnøkkel (HMAC, 4 t)
  iframe ◀── skjema (access_token, ui_defaults, theme=skjold) ──▶ cool.html
                                         motoren ── WOPI /wopi/files/<id> ────────▶  CheckFileInfo, GetFile,
                                                                                     PutFile, Lock …, PutRelative
```

- Drive er WOPI-vert (`drive/server/src/kontor/`). Hver nøkkel gjelder én fil og én bruker (eller én delelenke), og
  tilgangen sjekkes på nytt ved hvert kall, så en deling som stoppes eller nedgraderes virker med en gang.
- Lagring gir en ny versjon i Drive (de vanlige versjonene, 30 stk./90 dager).
- Alle som åpner samme fil, havner i samme redigeringsøkt (samme WOPISrc), og ser hverandre.

## 4. Kontor, Notat og Skriv

De tre er egne apper med hver sin jobb, og blir ikke slått sammen:

| | Til | Filene |
|---|---|---|
| **Skjold Kontor** | Vanlige kontordokumenter: brev, budsjetter, presentasjoner, skjemaer fra jobb og skole. Det andre sender deg som .docx/.xlsx/.pptx | Ligger i Drive, som vanlige Office- eller ODF-filer |
| **Skjold Notat** | Notater, sider, databaser og kalender (som Notion) | I Notat sin database |
| **Skjold Skriv** | Rapporter med LaTeX, formler og kretsskjema | I Skriv sine prosjekter, PDF ut |

I Drive står «Nytt dokument i Skriv» og «Nytt notat i Notat» fortsatt i Ny-menyen når de er satt opp, ved siden av
Dokument, Regneark og Presentasjon fra Kontor.

## Kilder

- Collabora: CODE-imaget og `coolwsd.xml` i `collabora/code:26.04.6.2.1` (lest direkte i imaget: `home_mode`,
  `user_interface`, `alias_groups`, `content_security_policy`, `branding*.css`, `ui_defaults`, `css_variables`).
- [Collabora: Docker-imaget](https://sdk.collaboraonline.com/docs/installation/CODE_Docker_image.html) og
  [CODE 26.04 utgivelsesnotater](https://www.collaboraonline.com/code-26-04-release-notes/)
- [Collabora-forumet: begrensninger i CODE](https://forum.collaboraonline.com/t/what-are-the-limitations-of-the-collabora-server/2180)
- [ONLYOFFICE: sammenligning av utgavene](https://www.onlyoffice.com/compare-editions),
  [FAQ for Community](https://helpcenter.onlyoffice.com/docs/faq/docs-community.aspx)
- [Linuxiac: ONLYOFFICE Docs 9.4 fjerner grensen i Community](https://linuxiac.com/onlyoffice-docs-9-4-removes-community-connection-limit/)
- [Nextcloud: Collabora i Docker](https://docs.nextcloud.com/server/stable/admin_manual/office/example-docker.html)
