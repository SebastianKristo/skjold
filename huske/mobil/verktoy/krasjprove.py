"""Trykker seg gjennom appen i en Android-emulator og skriver ut krasj. Bruk: krasjprove.py <apk> [trykk]"""
import re, subprocess, sys, time
import xml.etree.ElementTree as ET
PK = 'no.kristo.skjold.huske.mobil'
def adb(*a, t=60):
    try: return subprocess.run(['adb', *a], capture_output=True, text=True, errors='replace', timeout=t).stdout
    except subprocess.TimeoutExpired: return ''
sh = lambda k, t=60: adb('shell', k, t=t)
krasj = []
import os
MERKE = os.environ.get('MERKE', 'x'); os.makedirs('bilder', exist_ok=True)
def bilde(n):
    with open(f'bilder/{MERKE}-{n}.png', 'wb') as f: subprocess.run(['adb', 'exec-out', 'screencap', '-p'], stdout=f, timeout=60)
def aapne(): sh(f'am start -W -n {PK}/.MainActivity'); time.sleep(4)
def sjekk(hva):
    logg = adb('logcat', '-d', '-b', 'crash', '-b', 'main', '-b', 'system')
    m = re.search(r'FATAL EXCEPTION|Fatal signal|ANR in ' + PK, logg)
    if m and (PK in logg[m.start():m.start() + 4000] or 'mqt_' in logg):
        l = logg[m.start():].splitlines()[:70]
        print(f'\n=== KRASJ etter: {hva} ===\n' + '\n'.join(l), flush=True)
        krasj.append(hva); adb('logcat', '-b', 'all', '-c'); aapne(); return True
    for x in re.findall(r'E ReactNativeJS: .*|E unknown:ReactNative.*', logg)[:15]: print('JS-FEIL', hva, x[:600], flush=True)
    adb('logcat', '-b', 'all', '-c'); return False
def noder():
    sh('uiautomator dump /sdcard/u.xml', 30); x = sh('cat /sdcard/u.xml')
    try: r = ET.fromstring(x[x.index('<?xml'):] if '<?xml' in x else x)
    except (ET.ParseError, ValueError): return []
    ut = []
    for n in r.iter('node'):
        navn = n.get('content-desc') or n.get('text') or next((c.get('text') for c in n.iter('node') if c.get('text')), '')
        b = list(map(int, re.findall(r'\d+', n.get('bounds', ''))))
        if n.get('package') and len(b) == 4: ut.append((n.get('package'), n.get('clickable') == 'true' or n.get('class', '').endswith('EditText'), navn, n.get('class'), (b[0] + b[2]) // 2, (b[1] + b[3]) // 2))
    return ut
apk, antall = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 90
print(adb('install', '-r', '-g', apk, t=300)[-200:]); print('API', sh('getprop ro.build.version.sdk'), sh('getprop ro.product.cpu.abilist'))
adb('logcat', '-b', 'all', '-c'); aapne(); time.sleep(8)
if not sjekk('oppstart'): print('Oppstart uten krasj')
bilde('oppstart'); print('PID', sh('pidof ' + PK)); adb('exec-out', 'true')
gjort = {}
for i in range(antall):
    n = noder(); mine = [x for x in n if x[0] == PK and x[1] and x[2]]
    if i < 3: print('SKJERM', [x[2][:40] for x in n if x[2]][:40], flush=True)
    if not mine:
        print('utenfor appen eller tomt:', {x[0] for x in n}, [x[2][:30] for x in n if x[2]][:8], flush=True); sh('input keyevent 4'); time.sleep(2)
        if not [x for x in noder() if x[0] == PK]: aapne()
        sjekk('tilbake'); continue
    v = min(mine, key=lambda x: gjort.get(x[2], 0)); gjort[v[2]] = gjort.get(v[2], 0) + 1
    if gjort[v[2]] > 3: sh('input keyevent 4'); time.sleep(1.5); aapne()
    if i % 6 == 0: bilde(f'{i:02d}')
    sh(f'input tap {v[4]} {v[5]}'); time.sleep(1.8)
    if v[3].endswith('EditText'): sh('input text melk'); sh('input keyevent 66'); time.sleep(1)
    print('trykk', v[2][:50].replace('\n', ' '), flush=True); sjekk('trykk på «' + v[2][:50] + '»')
for hva, k in [('mørkt tema', 'cmd uimode night yes'), ('lyst tema', 'cmd uimode night no'), ('stor skrift', 'settings put system font_scale 1.5'), ('vanlig skrift', 'settings put system font_scale 1.0'),
               ('rotasjon', 'settings put system accelerometer_rotation 0; settings put system user_rotation 1'), ('tilbake til stående', 'settings put system user_rotation 0'),
               ('brettet ut', 'wm size 2200x2480'), ('brettet sammen', 'wm size reset'), ('bakgrunn', 'input keyevent 3; sleep 3'), ('gjenopprettet prosess', f'am kill {PK}; sleep 2')]:
    sh(k); time.sleep(4); bilde(hva.replace(' ', '-'))
    if hva in ('bakgrunn', 'gjenopprettet prosess'): aapne()
    sjekk(hva)
for f in ('idag', 'lister', 'planlagt', 'sok'): aapne()
print(f'\nFERDIG: {len(krasj)} krasj:', krasj)
sys.exit(bool(krasj) and MERKE == 'ny')
