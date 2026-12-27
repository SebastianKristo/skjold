#!/usr/bin/env python3
"""Holder yt-dlp klar i minnet for Skjold Musikk, så en sang fra YouTube starter raskt.

Å starte yt-dlp på nytt for hver sang koster rundt et sekund, og den vanlige veien henter i tillegg nettsiden og
kjører JavaScript. Her er yt-dlp lastet én gang, og «rask» spør en klient som ikke trenger noe av det.

Bruk: python3 yt_arbeider.py <sti til yt-dlp>. Én JSON-linje inn, én JSON-linje ut (samme «id»):
  inn: {"id": 1, "video": "dQw4w9WgXcQ", "maate": "rask" | "full", "cookies": "/sti" | null}
  ut:  {"id": 1, "url": …, "ext": …, "abr": …, "headers": {…}, "klar": sekunder} eller {"id": 1, "feil": "…"}
"""
import json
import os
import sys
import threading
from concurrent.futures import ThreadPoolExecutor

# Bare svarene skal ut på stdout. Alt annet som skrives, går til stderr.
UT = os.fdopen(os.dup(1), 'w', encoding='utf-8')
os.dup2(2, 1)
sys.path.insert(0, sys.argv[1])
import yt_dlp  # noqa: E402

LAAS = threading.Lock()
TRAAD = threading.local()
FORMAT = 'bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio'
# Bare en hel fil over https: den kan sendes rett videre til spilleren.
FORMAT_RASK = 'bestaudio[ext=m4a][protocol=https]'


class Stille:
    def debug(self, _): pass
    def info(self, _): pass
    def warning(self, _): pass
    def error(self, _): pass


def valg(maate, cookies):
    v = {'logger': Stille(), 'quiet': True, 'noprogress': True, 'noplaylist': True, 'socket_timeout': 10}
    if maate == 'rask':
        yt = {'player_client': ['visionos'], 'player_skip': ['webpage', 'configs', 'js', 'initial_data'],
              'skip': ['hls', 'dash', 'translated_subs']}
        vert = os.environ.get('KLANG_YT_VERT')
        if vert:
            yt['innertube_host'] = [vert]
        return {**v, 'format': FORMAT_RASK, 'socket_timeout': 5, 'retries': 0, 'extractor_retries': 0,
                'extractor_args': {'youtube': yt}}
    return {**v, 'format': FORMAT, 'js_runtimes': {'node': {}}, **({'cookiefile': cookies} if cookies else {})}


def slaa_opp(o):
    adresse = 'https://music.youtube.com/watch?v=' + o['video']
    if o['maate'] == 'rask':
        # Samme objekt per tråd: da gjenbrukes forbindelsen til YouTube.
        y = getattr(TRAAD, 'rask', None)
        if y is None:
            y = TRAAD.rask = yt_dlp.YoutubeDL(valg('rask', None))
        i = y.extract_info(adresse, download=False)
    else:
        # Nytt objekt hver gang: cookies leses på nytt og lagres når det lukkes.
        with yt_dlp.YoutubeDL(valg('full', o.get('cookies'))) as y:
            i = y.extract_info(adresse, download=False)
    return {'url': i['url'], 'ext': i.get('ext'), 'abr': i.get('abr'), 'headers': i.get('http_headers') or {},
            'klar': i.get('available_at')}


def svar(o):
    try:
        r = slaa_opp(o)
    except Exception as e:  # noqa: BLE001
        r = {'feil': str(e).removeprefix('ERROR: ')[:300] or type(e).__name__}
    with LAAS:
        UT.write(json.dumps({'id': o['id'], **r}) + '\n')
        UT.flush()


# Hver sin kø, så trege oppslag aldri står i veien for de raske.
KO = {'rask': ThreadPoolExecutor(3), 'full': ThreadPoolExecutor(2)}
for linje in sys.stdin:
    try:
        oppdrag = json.loads(linje)
        KO[oppdrag['maate']].submit(svar, oppdrag)
    except (ValueError, KeyError):
        continue
os._exit(0)
