Skjold Media – kontroller og før inn «Riktig HLS-liste ved videokopi».
SebastianKristo/skjold · chatgpt/media-hls-nokkelbilder · PR #1087 · kode e098e63. Siste commit med overlevering er grenens HEAD.
Les media/overlevering/hls-nokkelbilder/OVERLEVERING.md.
Sebastian ba om en korrekt HLS-liste. Den innebygde motoren bruker nå nøkkelbilder ved videokopi. TS og fMP4 stemte før og etter spoling. Når indeksen mangler etter fire sekunder, kan man bare spole i den ferdige delen av filmen.
Ingen app- eller nettendringer. OS-sjekken ga bare kjent 403 for Innstillinger › Biblioteker. Ingen nye systemendringer er bestilt.
Uprøvd lokalt – Ekte spillere, fjernkontroller, fysisk Cast-mottaker og en stor film på treg nettverksdisk. Ekte Skjold OS og Jellyfin er ikke prøvd. Sjekk gjenopptak med EVENT-listen og ujevne nøkkelbilder på lange filmer.
Kontroller innloggingen og før endringen over til mobil-start/media i skjold-os uten å miste lokale tilpasninger. Behold begge logglinjene fra #1087 og #1088. Kjør testene og skjold-os-sjekk.py på begge kopiene. Meld avvik. Ikke flett eller gi ut før Sebastian sier ja.
