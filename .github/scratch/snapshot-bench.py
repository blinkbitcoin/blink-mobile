#!/usr/bin/env python3
"""Scratch, never merged: what a warm emulator saves a flow.

Times, on one running emulator: a clean start of the app, restoring a snapshot that has the app
open, and Maestro's own cost for the same small flow run several ways.
Usage: snapshot-bench.py SERIAL APK OUT [ROUNDS]
"""
import json, os, statistics as st, subprocess as sp, sys, tempfile, time

serial, apk, out = sys.argv[1:4]
rounds = int(sys.argv[4]) if len(sys.argv) > 4 else 20
app = 'com.galoyapp'
os.makedirs(out, exist_ok=True)
result = {}


def run(*args, timeout=180):
    return sp.run(args, capture_output=True, text=True, timeout=timeout)


def adb(*args, timeout=180):
    return run('adb', '-s', serial, *args, timeout=timeout)


def note(name, values, **more):
    good = [v for v in values if v is not None]
    result[name] = dict(n=len(good), of=len(values), median=round(st.median(good), 2) if good else None,
                        max=round(max(good), 2) if good else None, values=[v and round(v, 2) for v in values], **more)
    print(name, {k: v for k, v in result[name].items() if k != 'values'}, flush=True)
    json.dump(result, open(f'{out}/bench.json', 'w'), indent=1)


def shot(name):
    with open(f'{out}/{name}.png', 'wb') as f:
        f.write(sp.run(['adb', '-s', serial, 'exec-out', 'screencap', '-p'], capture_output=True).stdout)


def cold():
    adb('shell', 'am', 'force-stop', app); adb('shell', 'pm', 'clear', app); adb('logcat', '-c')
    t = time.monotonic()
    adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', 'blink://dev-login', app)
    while time.monotonic() - t < 120:
        if 'NavigationContainer onReady' in adb('logcat', '-d', '-s', 'ReactNativeJS').stdout:
            return time.monotonic() - t
        time.sleep(.2)


def restore(name='warm'):
    t = time.monotonic()
    r = adb('emu', 'avd', 'snapshot', 'load', name)
    if 'OK' not in r.stdout: return None, r.stdout + r.stderr
    while time.monotonic() - t < 60:
        try:
            if adb('shell', 'pidof', app, timeout=10).stdout.strip() == pid: return time.monotonic() - t, ''
        except sp.TimeoutExpired: pass
        time.sleep(.1)
    return None, 'app or adb did not come back'


print(adb('install', '-r', '-g', apk).stdout.strip(), flush=True)
cold()
note('clean start of the app', [cold() for _ in range(5)])
time.sleep(5)
shot('warm')
pid = adb('shell', 'pidof', app).stdout.strip()

flow = tempfile.mkdtemp()
body = f'appId: {app}\n---\n- assertVisible: Create new account\n- tapOn: Create new account\n- assertNotVisible: Create new account\n- back\n- assertVisible: Create new account\n'
for i in range(5): open(f'{flow}/f{i}.yaml', 'w').write(body)


def maestro(*args):
    t = time.monotonic()
    r = run('maestro', '--device', serial, 'test', '--test-output-dir', tempfile.mkdtemp(), *args, timeout=300)
    if r.returncode: print(r.stdout[-600:], r.stderr[-300:], flush=True)
    return time.monotonic() - t if r.returncode == 0 else None


note('maestro: a process per flow', [maestro(f'{flow}/f0.yaml') for _ in range(5)])
note('maestro: a process per flow, driver kept', [maestro('--no-reinstall-driver', f'{flow}/f0.yaml') for _ in range(5)])
whole = maestro(flow)
note('maestro: one process, per flow', [whole and whole / 5])

adb('shell', 'am', 'force-stop', 'dev.mobile.maestro')
time.sleep(2)
t = time.monotonic(); r = adb('emu', 'avd', 'snapshot', 'save', 'warm', timeout=300)
note('saving the snapshot', [time.monotonic() - t if 'OK' in r.stdout else None], said=(r.stdout + r.stderr).strip()[-200:])

times, errors = [], []
for i in range(rounds):
    s, e = restore(); times.append(s)
    if e: errors.append(e.strip()[-200:])
note('restoring the snapshot', times, errors=errors[:3])
shot('restored')

both, drift = [], []
for i in range(5):
    t = time.monotonic(); s, _ = restore()
    drift.append(round(time.time() - float(adb('shell', 'date', '+%s').stdout or 0)))
    m = maestro('--no-reinstall-driver', f'{flow}/f0.yaml') if s else None
    both.append(time.monotonic() - t if m else None)
note('restore, then the flow', both, clock_behind_s=drift)
