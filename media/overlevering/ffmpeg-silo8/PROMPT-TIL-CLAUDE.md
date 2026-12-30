Skjold Media – kontroller og før inn «Oppgrader Silo FFmpeg til 8.1.3-silo8».
SebastianKristo/skjold · chatgpt/media-ffmpeg-silo8 · PR #1088 · kode ecb7988. Siste commit med overlevering er grenens HEAD.
Les media/overlevering/ffmpeg-silo8/OVERLEVERING.md.
Sebastian ba om silo8. Versjon og begge sjekksummer er oppdatert. ARM64-bildet og AMD64-steget bygget lokalt. HDR til SDR på CPU og lyd etter et opphold er prøvd.
Ingen app- eller nettendringer. OS-sjekken ga bare kjent 403 for Innstillinger › Biblioteker. Ingen nye systemendringer er bestilt.
Uprøvd lokalt – Maskinvarekoding, HDR på Intel/AMD, NVIDIA-beskjæring og full lokal AMD64-kjøring. Ekte Skjold OS og Jellyfin er ikke prøvd. Prøv HEVC, lydhull og HDR med maskinvarekoding på en fysisk server.
Kontroller innloggingen og før endringen over til mobil-start/media i skjold-os uten å miste lokale tilpasninger. Behold begge logglinjene fra #1087 og #1088. Kjør testene og skjold-os-sjekk.py på begge kopiene. Meld avvik. Ikke flett eller gi ut før Sebastian sier ja.
