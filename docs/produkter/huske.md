<p align="center">
<img src="img/huske-ikon.png" width="96" alt="Skjold Huske-ikonet"><br>
<sub><code>NY</code></sub>
</p>

<h1 align="center">Skjold Huske</h1>

<p align="center">
<a href="#dette-kan-den">Funksjoner</a> ·
<a href="../../lab/docs/huske-kontrakt.md">API-kontrakten</a> ·
<a href="../../lab/">Koden</a>
</p>

<p align="center"><img src="img/huske.png" width="900" alt="Skjold Huske med listene, oppgavene i Hjemme og detaljene for Tannlege"></p>

**Skjold Huske** er påminnelser og huskelister for deg og familien. Skriv det du vil huske slik du ville sagt det:
«tannlege fredag kl 10». Huske forstår dato, tid og gjentakelse mens du skriver, og minner deg på det i nettleseren, i
appene og i Home Assistant.

> **Vår egen kode (MIT).** Huske bor i Skjoldlab og bruker de samme listene og oppgavene som Gjøremål der.
> Den trenger ingen KI: tolkeren er norsk og kjører på serveren. Glimt er et tillegg for lange beskjeder.

## Dette kan den

| | |
|---|---|
| **Skriv som du snakker** | Ett felt for alt. «ring mamma hver mandag kl 18 @Ingrid» blir en oppgave hver mandag kl 18, gitt til Ingrid. Du ser hva Huske forsto før du lagrer |
| **Faste lister** | Nå, Fremover, Merket, Til meg, Alt og Gjort, i tillegg til dine egne lister |
| **Grupper** | Samle lister i grupper, for eksempel «Familien» og «Bare meg». Dra listene dit du vil |
| **Egen rekkefølge** | Dra oppgavene i den rekkefølgen du vil ha dem, også over i en annen liste |
| **Utsett og Ferdig** | Rett fra varselet: 10 min, 1 time, i kveld eller i morgen |
| **Steder** | «Når jeg kommer hjem» og «når jeg drar hjemmefra». Lagre stedene dine med radius (stedsvarslene kommer i appene) |
| **Delte lister** | Del en liste med familien. Alle ser endringene med en gang, og du ser hvem som gjør hva |
| **Hengemerket** | Merk det viktige med gullbåndet. Stolpemåleren ved listenavnet viser hvor mye som er gjort |
| **Varsler** | Nettleseren (Web Push), appene og Home Assistant. Du velger selv hvor |
| **Home Assistant** | Listene synkes med Home Assistant To-do, og påminnelser kan komme som HA-varsel med Utsett og Ferdig |
| **App på telefonen** | Legg den til på hjemskjermen (PWA). Én, to eller tre kolonner etter skjermen, lyst og mørkt |
| **Skjold-familien** | Appvelgeren og profilen øverst til høyre, som i de andre tjenestene |

<table>
<tr>
<td width="50%"><img src="img/huske-telefon.png" alt="Huske på telefonen: de faste listene og gruppene"></td>
<td width="50%"><img src="img/huske-tolker.png" alt="Skriv som du snakker: Huske viser hva den forsto"></td>
</tr>
</table>

## Kom i gang

Huske følger med Skjoldlab. Åpne `/huske/` på Skjoldlab-serveren (for eksempel `https://lab.eksempel.no/huske/`) og logg
inn som vanlig. Trykk på profilbildet → **Innstillinger for Huske** for å slå på varsler i nettleseren, velge
Home Assistant-tjeneste og lagre stedene dine.

Snarveier på tastaturet: `/` søk, `n` ny oppgave, `↑` `↓` velg, `x` ferdig, `m` merk, `Esc` lukk.

## Appene

Android- og Apple-appene (iPhone, iPad og Mac) kommer, og bygger på den samme kontrakten:
[lab/docs/huske-kontrakt.md](../../lab/docs/huske-kontrakt.md).
