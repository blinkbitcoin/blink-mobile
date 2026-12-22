"""Scratch, never merged: the story flows through one Maestro that stays running."""
import json, os, queue, subprocess as sp, sys, threading, time

root, out, rounds, budget, limit = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:6])
serial = 'emulator-5554'
env = dict(APP_ID='com.galoyapp', STORY_FIXTURES_URL=os.environ['STORY_FIXTURES_URL'], STORY_COVERAGE=os.environ['STORY_COVERAGE'])


class Server:
    def __init__(self):
        self.id, self.lines = 0, queue.Queue()
        self.p = sp.Popen(['maestro', 'mcp', '--no-viewer'], stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.DEVNULL, text=True)
        threading.Thread(target=self.read, daemon=True).start()
        self.call('initialize', protocolVersion='2024-11-05', capabilities={}, clientInfo=dict(name='bench', version='1'))
        self.p.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n'); self.p.stdin.flush()

    def read(self):
        for line in self.p.stdout: self.lines.put(line)
        self.lines.put(None)

    def call(self, method, **params):
        self.id += 1
        self.p.stdin.write(json.dumps(dict(jsonrpc='2.0', id=self.id, method=method, params=params)) + '\n'); self.p.stdin.flush()
        end = time.monotonic() + limit
        while True:
            line = self.lines.get(timeout=max(.1, end - time.monotonic()))
            if line is None: raise RuntimeError('maestro stopped')
            m = json.loads(line)
            if m.get('id') == self.id: return m.get('result', m)


server, begun = Server(), time.monotonic()
flows = open(f'{root}/.github/scratch/flows.txt').read().split()
with open(f'{out}/flows.csv', 'a') as table:
    for n in range(1, rounds + 1):
        for flow in flows:
            if time.monotonic() - begun > budget:
                table.write(f'{flow},not-run,0,0,time budget\n'); continue
            sp.run(['adb', 'logcat', '-c'])
            t = time.monotonic()
            try:
                r = server.call('tools/call', name='run', arguments=dict(device_id=serial, files=[f'{root}/.maestro/stories/{flow}.yaml'], env=env))
                text, code = json.dumps(r), int(bool(r.get('isError')))
            except (queue.Empty, RuntimeError) as e:
                text, code = f'{type(e).__name__} {e}', 124
                server.p.kill(); server = Server()
            wall = time.monotonic() - t
            reason = ''
            if code:
                where = f'{out}/flows/{flow.replace("/", "_")}.round-{n}'
                open(where + '.json', 'w').write(text)
                open(where + '.png', 'wb').write(sp.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True).stdout)
                open(where + '.log', 'wb').write(sp.run(['adb', 'logcat', '-d'], capture_output=True).stdout)
                reason = text.split('error')[-1][:200].translate(str.maketrans(',"\n', '; |'))
            line = f'{flow},{code},{wall:.1f},{wall:.1f},{reason}'
            print(line, flush=True); table.write(line + '\n'); table.flush()
server.p.kill()
