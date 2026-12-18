"""Test de statiske sidene i Chrome uten eksterne tjenester."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

ROT = Path(__file__).resolve().parents[1]


class Stille(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def sjekk(browser, url, bredde):
    side = browser.new_page(viewport={"width": bredde, "height": 880},
                            reduced_motion="reduce" if bredde < 500 else "no-preference")
    feil = []
    side.on("pageerror", lambda error: feil.append(str(error)))
    side.set_default_timeout(5000)
    side.goto(url + "/apper/")
    kort = side.locator(".ap-kort")
    adresser = [a.get_attribute("href") for a in kort.all()]
    assert len(set(adresser)) == len(adresser) >= 22
    sok = side.get_by_role("searchbox")
    sok.fill("Torden")
    assert side.locator(".ap-kort:visible").count() == 1
    sok.fill("")
    assert side.locator(".ap-kort:visible").count() == len(adresser)
    for sti in adresser + ["/", "/en/"]:
        print(bredde, sti, flush=True)
        side.goto(url + sti, wait_until="domcontentloaded")
        scene = side.locator("section.studio")
        scene.locator(".instrument").wait_for()
        side.evaluate("document.fonts.ready")
        bred = scene.evaluate("""s => [...s.querySelectorAll('.intro,.visning,.instrument:not(.plate),.scene,h1')]
            .filter(e=>e.scrollWidth>e.clientWidth+3).map(e=>e.className||e.tagName)""")
        assert not bred, (sti, bred)
        faq = side.locator(".sporsmal details").first
        faq.locator("summary").click()
        assert faq.evaluate("el => el.open")
        faq.locator("summary").click()
        assert not faq.evaluate("el => el.open")
        if sti in ("/", "/en/"):
            scene.locator(".proev").click()
            assert scene.locator(".spill").evaluate("el => el === document.activeElement")
            for valg in scene.locator("[data-valg]").all():
                valg.click()
                assert scene.get_attribute("data-app") == valg.get_attribute("data-valg")
                slug = valg.get_attribute("data-valg")
                link = scene.locator(f'[data-side="{slug}"]')
                assert link.get_attribute("href") == f"/apper/{slug}/"
                assert scene.locator(".bildetekst a").get_attribute("href") == link.get_attribute("href")
        elif sti == "/apper/musikk/":
            favoritt = scene.get_by_role("button", name="Favoritt")
            favoritt.click()
            assert favoritt.get_attribute("aria-pressed") == "true"
            scene.get_by_role("button", name="Neste spor").click()
            assert favoritt.get_attribute("aria-pressed") == "false"
            assert scene.locator(".spor b").inner_text() == "Porten"
            scene.locator(".spill").click()
            scene.get_by_role("button", name="Pause").click()
        elif sti == "/apper/huske/":
            scene.get_by_role("checkbox").nth(1).check()
            assert scene.locator("output").inner_text() == "2 / 4"
        elif sti == "/apper/media/":
            assert scene.locator("video").get_attribute("src").endswith("film-no.mp4")
        elif scene.locator("button").count():
            scene.locator("button").last.click()
        else:
            scene.locator("input,textarea").first.press("ArrowRight")
        assert not feil, (sti, feil)
        if sti in ("/", "/en/", "/apper/lyd/"):
            film = side.locator(".lydfilm video")
            assert film.evaluate("v => v.paused && v.controls")
            film.evaluate("v => v.scrollIntoView({behavior:'instant', block:'center'})")
            film.evaluate("v => v.play()")
            side.wait_for_function("() => document.querySelector('.lydfilm video').currentTime > 0")
    for sti in ("/stotte/", "/en/support/"):
        side.goto(url + sti)
        sok = side.get_by_role("searchbox")
        sok.fill("zz-ingen-treff")
        assert side.locator("[data-tomt]").is_visible()
        sok.fill("S1")
        assert side.locator(".manualer a:visible").count() > 0
        sok.press("Enter")
        assert side.locator(".manualer a:focus").count() == 1
        sok.fill("")
        assert side.locator(".manualer a:visible").count() == 4
        assert side.evaluate("document.documentElement.scrollWidth <= innerWidth + 2"), sti
    side.goto(url + "/maskinvare/")
    assert side.locator(".produktfoto").count() == 11
    assert side.locator(".familiefilm video").get_attribute("src").endswith("familie-lys.mp4")
    assert side.locator(".filmvalg").is_visible()
    side.goto(url + "/touch/")
    video = side.locator(".kinosal video")
    knapp = side.locator(".filmvalg")
    assert video.get_attribute("src").endswith("touch-lys.mp4")
    if bredde < 500:
        assert video.evaluate("v => v.paused")
        knapp.click()
    side.wait_for_function("() => document.querySelector('.kinosal video').currentTime > 0")
    knapp.click()
    assert video.evaluate("v => v.paused")
    valg = side.locator(".touch-vis a")
    assert valg.count() == 8
    for link in valg.all():
        link.click()
        assert link.get_attribute("aria-current") == "true"
        bilde = side.locator(".touch-vis img")
        assert bilde.get_attribute("src").endswith(link.get_attribute("href"))
        bilde.evaluate("i => i.decode()")
        assert bilde.evaluate("i => i.naturalWidth === 800 && i.naturalHeight === 480")
    assert not feil, feil
    side.close()


if __name__ == "__main__":
    handler = partial(Stille, directory=str(ROT))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(channel="chrome")
        for width in (390, 1440):
            sjekk(browser, f"http://127.0.0.1:{server.server_port}", width)
        browser.close()
        server.shutdown()
