"""Oppgaver i dagens Torget-versjon skal følge med til Huske 6. Gamle data legges inn, vises i gammel app, og leses etter oppdatering."""
import json, os, re, subprocess, sys, time, datetime as D
import xml.etree.ElementTree as ET
PK = 'no.kristo.skjold.huske.mobil'; F = f'/data/data/{PK}/files'
def adb(*a, t=90): return subprocess.run(['adb', *a], capture_output=True, text=True, errors='replace', timeout=t).stdout
sh = lambda k: adb('shell', k)
os.makedirs('bilder', exist_ok=True)
def bilde(n):
    with open(f'bilder/{n}.png', 'wb') as f: subprocess.run(['adb', 'exec-out', 'screencap', '-p'], stdout=f, timeout=60)
def lukk_startskjerm():
    """Emulatorens egen startskjerm kan henge og legge en melding over Huske. Bare den lukkes, aldri en melding om Huske."""
    for _ in range(5):
        sh('uiautomator dump /sdcard/u.xml'); x = sh('cat /sdcard/u.xml')
        if "Pixel Launcher isn't responding" not in x: return
        for e in ET.fromstring(x[x.index('<?xml'):]).iter('node'):
            if e.get('text') == 'Close app':
                b = list(map(int, re.findall(r'\d+', e.get('bounds')))); sh(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}'); print('lukket meldingen om Pixel Launcher', flush=True)
        time.sleep(3)
def tekst():
    lukk_startskjerm()
    sh('uiautomator dump /sdcard/u.xml'); x = sh('cat /sdcard/u.xml')
    return [n.get('text') or n.get('content-desc') for n in ET.fromstring(x[x.index('<?xml'):]).iter('node') if n.get('text') or n.get('content-desc')]
def aapne(): sh(f'am start -W -n {PK}/.MainActivity'); time.sleep(10)
i_dag = D.datetime.strptime(sh('date +%F').strip(), '%Y-%m-%d').date(); dag = lambda n: str(i_dag + D.timedelta(n))
def opp(i, tittel, liste, d, tid, **m): return {'id': i, 'title': tittel, 'note': '', 'day': d, 'time': tid, 'list': liste, 'done': False, 'flag': False, 'alert': False, **m}
plan = {'setupDone': True, 'lists': [{'id': '0', 'name': 'Jobb', 'color': '#B6A1FC', 'icon': 'case'}, {'id': '1', 'name': 'Hjemme', 'color': '#91D9B6', 'icon': 'home'}],
 'habits': [{'id': 'vane-0001', 'title': 'Lese litt', 'start': dag(-3), 'dates': [dag(-1)]}],
 'tasks': [opp('t1', 'Prove kjope melk', '1', dag(0), '23:50', note='To liter', flag=True),
           opp('t2', 'Prove vanne blomster', '1', dag(1), '09:00', repeat='uke', steps=[{'id': 's1', 'title': 'Basilikum', 'done': True}, {'id': 's2', 'title': 'Mynte', 'done': False}]),
           opp('t3', 'Prove ferdig sak', '0', dag(-1), '12:00', done=True)]}
def krasj():
    l = adb('logcat', '-d', '-b', 'crash'); return PK in l and l[-3000:]
feil = []
def krev(ok, hva): print('OK  ' if ok else 'FEIL', hva, flush=True); ok or feil.append(hva)
print(adb('install', '-r', '-g', 'gammel.apk', t=300)[-100:]); aapne(); sh(f'am force-stop {PK}')
print(adb('root')); time.sleep(4); adb('wait-for-device')
json.dump(plan, open('plan.json', 'w')); print(adb('push', 'plan.json', '/data/local/tmp/plan.json'))
eier = sh(f'stat -c %u:%g {F}').strip()
sh(f'cp /data/local/tmp/plan.json {F}/plan.json; chown {eier} {F}/plan.json; chmod 600 {F}/plan.json; restorecon {F}/plan.json')
aapne(); t = tekst(); bilde('1-gammel'); print('GAMMEL', t[:40])
krev(any('Prove kjope melk' in x for x in t), 'den gamle appen viser oppgaven')
sh(f'am force-stop {PK}'); adb('logcat', '-b', 'all', '-c')
r = adb('install', '-r', '-g', 'ny.apk', t=300); krev('Success' in r, 'oppdatering over den gamle')
aapne(); t = tekst(); bilde('2-ny'); print('NY', t[:60])
krev(not krasj(), 'ingen krasj etter oppdatering'); krev(any('Prove kjope melk' in x for x in t), 'den nye appen viser oppgaven')
print(sh(f'ls -l {F}'))
def les(n):
    try: return json.loads(sh(f'cat {F}/{n}'))
    except ValueError: return {}
l = les('lager-gjest.json'); o = {x['title']: x for x in l.get('task', [])}
krev(len(o) == 3, 'alle tre oppgavene er flyttet'); m = o.get('Prove kjope melk', {}); v = o.get('Prove vanne blomster', {})
krev((m.get('due'), m.get('time'), m.get('note'), m.get('flag')) == (dag(0), '23:50', 'To liter', True), 'dato, tid, notat og flagg')
krev(v.get('rep') == 'weekly' and [(s['n'], s['done']) for s in v.get('subs', [])] == [('Basilikum', True), ('Mynte', False)], 'gjentakelse og deloppgaver')
krev(o.get('Prove ferdig sak', {}).get('done') is True, 'fullført er fortsatt fullført')
krev({'Jobb', 'Hjemme'} <= {x['name'] for x in l.get('list', [])}, 'listene'); krev([x['title'] for x in l.get('vaner', [])] == ['Lese litt'], 'vanene')
krev(len(les('plan.json').get('tasks', [])) == 3, 'den gamle filen er beholdt')
sh(f'am force-stop {PK}'); aapne(); t = tekst(); bilde('3-ny-igjen'); krev(any('Prove kjope melk' in x for x in t), 'oppgaven er der etter ny åpning')
for n in range(12):
    sh(f'am force-stop {PK}'); sh(f'sh -c "rm -f {F}/huske6.json {F}/lager-*"'); sh(f'am start -W -n {PK}/.MainActivity'); time.sleep(5)
    krev(len(les('lager-gjest.json').get('task', [])) == 3 and les('huske6.json').get('filer') == ['lager-gjest.json'] and '.ny' not in sh(f'ls {F}'), f'flytting på nytt {n + 1}')
from subprocess import run
def trykk(navn):
    lukk_startskjerm()
    sh('uiautomator dump /sdcard/u.xml'); x = sh('cat /sdcard/u.xml')
    for e in ET.fromstring(x[x.index('<?xml'):]).iter('node'):
        if navn in (e.get('content-desc'), e.get('text')):
            b = list(map(int, re.findall(r'\d+', e.get('bounds')))); sh(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}'); return True
krev(trykk('Fullfør Prove kjope melk'), 'fant fullfør-knappen'); time.sleep(4)
sh(f'am force-stop {PK}'); aapne(); bilde('4-fullfort')
krev({x['title']: x['done'] for x in les('lager-gjest.json').get('task', [])}.get('Prove kjope melk') is True, 'fullføring er lagret etter ny åpning')
print('FERDIG', len(feil), 'feil', feil); sys.exit(bool(feil))
