"""Én felles Zeroconf for alle mDNS-søk i daemonen.

Hver `Zeroconf()` utenfor en kjørende event loop lager sin egen asyncio-loop i en tråd. `close()` stopper loopen, men
lukker den ikke, så epoll og to sockets ble liggende igjen. Kassett-søket (hvert minutt) fikk S1 til å gå tom for
fildeskriptorer etter halvannet døgn («Too many open files»): Lyrion, knapper og oppsett-nettet sluttet å virke (2.1.2027).
Nå lages én instans som lever like lenge som daemonen. Søkene stopper bare sin egen ServiceBrowser.
"""
import threading

_lås = threading.Lock()
_zc = None


def felles():
    """Den felles Zeroconf-instansen (lages første gang). Kaster ImportError når python3-zeroconf mangler."""
    global _zc
    with _lås:
        if _zc is None:
            from zeroconf import Zeroconf
            _zc = Zeroconf()
        return _zc


def sok(typ, tid, lytter):
    """Kjør ServiceBrowser for `typ` i `tid` sekunder på den felles instansen, og stopp den etterpå."""
    import time
    from zeroconf import ServiceBrowser
    zc = felles()
    b = ServiceBrowser(zc, typ, lytter)
    try:
        time.sleep(tid)
    finally:
        try:
            b.cancel()
        except Exception:
            pass
    return zc
