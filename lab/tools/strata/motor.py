"""Bytt lokal motor på Mac uten å ha begge modellene i minnet."""
import json, os, secrets, subprocess as sp, sys, time, urllib.request as u
from pathlib import Path

root = Path(__file__).resolve().parent
os.umask(0o077)
os.environ['PATH'] = '/usr/bin:/bin:/usr/sbin:/sbin'
splash = 'local.skjoldlab.splash'
port = 18084
keyfile = root / '.splash-key'
data = root / 'splash-data'
release = root / 'splash-1.8.2-arm64-macos26'
models = Path('/Volumes/Lenovo PS8/Qwen4-Splash-test')
draft = models / 'Qwen4-35B-A3B-DFlash2'
python = release / 'python/bin/python3'
action = sys.argv[1]
if action == 'serve':
    model = next(models.glob('*IQ4_XS-00001-of-00002.gguf'))
    os.environ.update(HOME=str(data), HF_HUB_OFFLINE='1', SPLASH_DATA_DIR=str(data/'models'),
                      PYTHONPATH=str(release), PYTHONNOUSERSITE='1')
    os.chdir(release)
    os.execv(python, [str(python), '-m','install.launcher','serve','--model','local/qwen',
                      '--model-dir',str(model),'--draft-model',str(draft),'--port',str(port),
                      '--api-key',keyfile.read_text()] +
             '--host 127.0.0.1 --no-webui --offline --language-only --max-concurrent-requests 1 --reasoning-effort none --kv-format nvfp4 --state-format bf16 --ple-memory 64M --max-cache-disk 0 --max-context 8192 --idle-release off'.split())
if action == 'memory':
    import psutil, re
    ram = psutil.virtual_memory()
    gpu = re.search('"In use system memory"=([0-9]+)', sp.check_output(['ioreg','-r','-c','IOAccelerator','-l'],text=True))
    print(json.dumps(dict(ram=dict(used_gib=round((ram.total-ram.available)/2**30,2),total_gib=ram.total/2**30),
                          gpu=dict(used_mib=int(gpu[1])/2**20 if gpu else None))))
    sys.exit()
# Bruk samme lås, tomgangskontroll og profil som ytelsesmodus.
from skjoldlab_profile import job, stop, start, fast, normal, state, run, require, lock
def listening():
    return sp.run(['lsof','-nP',f'-iTCP:{port}','-sTCP:LISTEN'],capture_output=True).returncode == 0

def reserve():
    if job(splash):
        run('launchctl','remove',splash)
        for _ in range(60):
            if not job(splash) and not listening(): break
            time.sleep(1)
    require(not listening(),'Splash er fortsatt aktiv')
    start()

def primary():
    require(python.exists() and (draft/'model.safetensors').exists() and len(list(models.glob('*IQ4_XS*gguf')))==2,'Mangler modell')
    if job(splash):
        require(not job(fast),'To motorer')
    else:
        require(not listening(),'Port i bruk')
        data.mkdir(mode=0o700,exist_ok=True)
        if not keyfile.exists(): keyfile.write_text(secrets.token_hex(32))
        stop(fast)
        for _ in range(60):
            if sp.check_output(['sysctl','-n','kern.memorystatus_vm_pressure_level']).strip()==b'1': break
            time.sleep(1)
        else: raise RuntimeError('Minnetrykk')
        log=str(data/'server.log')
        run('launchctl','submit','-l',splash,'-o',log,'-e',log,'--','/usr/bin/caffeinate','-i',sys.executable,str(root/'motor.py'),'serve')
    op=u.build_opener(u.ProxyHandler({}))
    req=u.Request(f'http://127.0.0.1:{port}/v1/models',headers={'Authorization':'Bearer '+keyfile.read_text()})
    for _ in range(150):
        try:
            with op.open(req,timeout=2) as response:
                if json.load(response)['data'][0]['id']=='local/qwen':return
        except OSError: pass
        require(job(splash) and int(sp.check_output(['sysctl','-n','kern.memorystatus_vm_pressure_level']))<=2,'Oppstart avbrutt')
        time.sleep(1)
    raise RuntimeError('Splash svarte ikke')

require(state.exists() and not job(normal),'Ytelsesmodus er av')
if action == 'strata': reserve()
elif action == 'splash':
    try: primary()
    except Exception:
        reserve()
        raise
else: raise ValueError('Ukjent motor')
