# Nyheter

## Lydadressen i Docker (oppfølging av #600)

- Serveren finner adressen Lyrion og Skjold-enhetene henter lyden fra, også i Docker: containernavnet, containerens IP,
  Lyrions maskin med vertsporten (`KLANG_HOST_PORT`), og `SKJOLD_LOCAL_URL` fra `VERT_IP` i stacken.
- Testlyden prøver adressene etter tur i Lyrion og lagrer den første som virker (`lydBaseBekreftet`). Første gang en
  avspilling feiler, skjer det av seg selv, og køen spilles igjen.
- To felt: «Adressen Lyrion henter musikk fra» (`streamBase`) og «Adressen Skjold-enhetene henter musikk fra» (`streamBaseEnhet`).
- En gammel offentlig adresse i feltet fjernes (`streamBaseFjernet`), og en offentlig adresse brukes aldri blindt.
- Appen sender bare feltene du har endret.
- Feilmeldingen viser adressene som ble prøvd og hvorfor, og har knappen «Åpne innstillingen».

Mer i [lydadresse.md](lydadresse.md).
