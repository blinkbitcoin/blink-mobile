import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASHES, sandbox } from './testing/fake-tools.mts';

const SCRIPT = 'dev/bin/backend.sh';
const LOCK = 'dev/docker-compose.lock.yml';
const QUICKSTART = 'dev/vendor/blink-quickstart/bin/quickstart.sh';
const DIGEST = 'sha256:aaa';
const NEW_DIGEST = 'sha256:bbb';

type Service = { image?: string; ports?: string[] };
const compose = (services: Record<string, Service>) => JSON.stringify({ services });
const PINNED = compose({ api: { image: `api:1@${DIGEST}` }, network: {} });

/**
 * Docker with the backend's stack in it: what compose reads, how many times each thing fails
 * before it works, and how many channels the Blink node has each time it is asked.
 */
const docker = ({
  config = PINNED,
  pullFails = 0,
  channels = [1],
  pending = 0,
  unsynced = 0,
  openFails = 0,
  inactive = 0,
  payInFails = 0,
  payOutFails = 0,
  inspect = `echo '{"digest":"${NEW_DIGEST}"}'`,
} = {}) => `
node="$(echo "$*" | sed -E 's/^exec blink-mobile-backend-9000-(.*)-1 (lncli|bitcoin-cli).*/\\1/')"
case "$*" in
  *" config --format json") printf '%s\\n' '${config}' ;;
  *" pull --quiet") [ "$(turn pull)" -gt ${pullFails} ] ;;
  "compose "*) ;;
  "buildx imagetools inspect "*) ${inspect} ;;
  *" listchannels --active_only")
    [ "$(turn active)" -gt ${inactive} ] && echo '{"channels":[1]}' || echo '{"channels":[]}' ;;
  *" listchannels")
    set -- ${channels.join(' ')}
    at="$(turn channels)"; [ "$at" -le $# ] || at=$#
    eval "count=\\\${$at}"
    [ "$count" != none ] || exit 1
    [ "$count" = 0 ] && echo '{"channels":[]}' || echo '{"channels":[1]}' ;;
  *" pendingchannels")
    [ ${pending} = 0 ] && echo '{"pending_open_channels":[]}' || echo '{"pending_open_channels":[1]}' ;;
  *" getinfo")
    [ "$node" = lnd1 ] || [ "$(turn sync)" -gt ${unsynced} ] && synced=true || synced=false
    echo "{\\"identity_pubkey\\":\\"key-of-$node\\",\\"synced_to_chain\\":$synced}" ;;
  *" connect "*) echo 'already connected' >&2; exit 1 ;;
  *" openchannel "*) [ "$(turn open)" -gt ${openFails} ] ;;
  *" addinvoice "*) echo "{\\"payment_request\\":\\"invoice-of-$node\\"}" ;;
  *" payinvoice "*invoice-of-lnd1) [ "$(turn payin)" -gt ${payInFails} ] ;;
  *" payinvoice "*) [ "$(turn payout)" -gt ${payOutFails} ] ;;
  *" bitcoin-cli "*) ;;
  *) echo "docker: not played: $*" >&2; exit 98 ;;
esac`;

/** The calls without those to the API, each of which runs over the lines of its body. */
const withoutApi = (calls: string[]): string[] => {
  let inApi = false;
  return calls.filter((line) => {
    if (line.startsWith('curl ')) inApi = true;
    const keep = !inApi;
    if (inApi && line.endsWith('/graphql')) inApi = false;
    return keep;
  });
};

/** The local API, ready: it logs any user in, and gives a Bitcoin address. */
const API = `
case "$*" in
  *userLogin*) echo '{"data":{"userLogin":{"authToken":"token"}}}' ;;
  *walletCurrency*) echo '{"data":{"me":{"defaultAccount":{"wallets":[{"id":"btc","walletCurrency":"BTC"}]}}}}' ;;
  *onChainAddressCreate*) echo '{"data":{"onChainAddressCreate":{"address":"bcrt1q"}}}' ;;
  *) echo "curl: not played: $*" >&2; exit 98 ;;
esac`;

for (const { path, version } of BASHES)
  describe(`backend.sh on bash ${version}`, () => {
    const box = (stack: string | null = docker()) => {
      const here = sandbox(path, [SCRIPT, 'dev/vendor/blink-quickstart/bin/helpers.sh']);
      if (stack !== null) here.tool('docker', stack);
      here.tool('sleep');
      here.tool('quickstart');
      // An API that logs a user in and gives an address at once: backend-readiness.test.mts
      // plays the one that is not ready yet.
      here.tool('curl', API);
      here.file(
        QUICKSTART,
        'quickstart "$PWD" "$HOST_PROJECT_PATH" "$GALOY_QUICKSTART_PATH" "$COMPOSE_PROJECT_NAME" "$GALOY_ENDPOINT"\n',
      );
      here.file(LOCK, `services:\n  api:\n    image: api:1@${DIGEST}\n`);
      return here;
    };
    /** The calls without the long part each of them starts with. */
    const short = ({ calls, root }: ReturnType<typeof box>) =>
      withoutApi(calls()).map((call) =>
        call
          .replace(/ -f \/\S+/g, '')
          .replace(` --project-directory ${root}/dev`, '')
          .replace(/ --(macaroonpath|tlscertpath) \S+/g, '')
          .replace(/exec blink-mobile-backend-9000-(\S+)-1 (lncli|bitcoin-cli)/, '$1:'),
      );

    describe('commands', () => {
      it('lists every command, and fails, when given none or one it does not know', () => {
        const { run, calls } = box();
        for (const args of [[], ['stop']]) {
          const { status, stdout } = run(SCRIPT, args);
          assert.equal(status, 2);
          assert.match(stdout, /^The local Blink backend/);
          for (const command of ['up', 'down', 'status', 'logs', 'dump', 'lock', 'update'])
            assert.match(stdout, new RegExp(`^ +${command} `, 'm'), command);
        }
        assert.deepEqual(calls(), []);
      });

      it("reads core's file, then this app's, then the lock, for the checkout's own project", () => {
        const { root, run, calls } = box('record "project $COMPOSE_PROJECT_NAME"');
        assert.equal(run(SCRIPT, ['status']).status, 0);
        const files = ['vendor/blink-quickstart/docker-compose.yml', 'docker-compose.local.yml']
          .concat('docker-compose.lock.yml')
          .map((name) => `-f ${root}/dev/${name}`)
          .join(' ');
        assert.deepEqual(calls(), [
          `docker compose --project-directory ${root}/dev ${files} ps`,
          'project blink-mobile-backend-9000',
        ]);
      });

      it('does without the lock when there is none, and takes the project it is told', () => {
        const here = box('record "project $COMPOSE_PROJECT_NAME"');
        here.file('dev/bin/remove-lock.sh', `rm "${here.root}/${LOCK}"\n`);
        here.run('dev/bin/remove-lock.sh');
        here.run(SCRIPT, ['status'], { COMPOSE_PROJECT_NAME: 'mine' });
        assert.doesNotMatch(here.calls()[0] ?? '', /lock\.yml/);
        assert.equal(here.calls()[1], 'project mine');
      });

      it('stops the stack with its data, and fails when docker does', () => {
        const here = box();
        assert.equal(here.run(SCRIPT, ['down']).status, 0);
        assert.deepEqual(short(here), ['docker compose down --volumes --remove-orphans']);
        here.tool('docker', 'exit 3');
        assert.equal(here.run(SCRIPT, ['down']).status, 3);
      });

      it('follows the logs, of the services it is given', () => {
        const here = box();
        assert.equal(here.run(SCRIPT, ['logs', 'galoy', 'price']).status, 0);
        assert.match(here.calls()[0] ?? '', / logs -f galoy price$/);
      });

      it('writes the logs to the file it is told, and needs one', () => {
        const here = box('echo "a line"');
        assert.equal(here.run(SCRIPT, ['dump'], { DUMP: `${here.root}/all.log` }).status, 0);
        assert.equal(here.read('all.log'), 'a line\n');
        const { status, stderr } = here.run(SCRIPT, ['dump']);
        assert.notEqual(status, 0);
        assert.match(stderr, /dump needs DUMP=<file>/);
      });
    });

    describe('up', () => {
      it('needs docker', () => {
        const { status, stderr } = box(null).run(SCRIPT, ['up']);
        assert.equal(status, 1);
        assert.match(stderr, /docker is not installed/);
      });

      it('refuses an image the lock does not pin, by name, and starts nothing', () => {
        const here = box(
          docker({ config: compose({ a: { image: `a:1@${DIGEST}` }, b: { image: 'b:latest' } }) }),
        );
        const { status, stderr } = here.run(SCRIPT, ['up']);
        assert.equal(status, 1);
        assert.match(stderr, /images not pinned by digest[\s\S]*\nb:latest\n$/);
        assert.deepEqual(short(here), ['docker compose config --format json']);
      });

      it('leaves a stack that has its lightning channel as it is', () => {
        const here = box();
        const { status, stderr } = here.run(SCRIPT, ['up']);
        assert.equal(status, 0, stderr);
        assert.deepEqual(short(here), [
          'docker compose config --format json',
          'docker compose pull --quiet',
          'docker compose up -d --remove-orphans',
          'docker lnd1: listchannels',
        ]);
        assert.match(stderr, /already set up/);
        assert.match(stderr, /up: GraphQL on http:\/\/localhost:9002\/graphql .* Metro's 9001/);
      });

      it('tries a failed pull again, three times in all, and starts nothing without the images', () => {
        const twice = box(docker({ pullFails: 2 }));
        const { status, stderr } = twice.run(SCRIPT, ['up']);
        assert.equal(status, 0, stderr);
        assert.match(stderr, /pull failed \(attempt 2\), retrying/);

        const never = box(docker({ pullFails: 3 }));
        const failed = never.run(SCRIPT, ['up']);
        assert.equal(failed.status, 1);
        assert.match(failed.stderr, /could not pull the images/);
        assert.ok(!short(never).some((call) => call.includes(' up ')));
      });

      it('sets a fresh stack up: the quickstart, then a payment each way', () => {
        // Its nodes do not answer at all before the quickstart has set them up.
        const here = box(docker({ channels: ['none', 1] as never }));
        const { status, stderr } = here.run(SCRIPT, ['up']);
        assert.equal(status, 0, stderr);
        assert.deepEqual(short(here).slice(4), [
          `quickstart ${here.root}/dev ${here.root}/dev vendor/blink-quickstart blink-mobile-backend-9000 localhost:9002`,
          'docker lnd1: listchannels',
          'docker lnd1: listchannels --active_only',
          'docker lnd1: addinvoice --amt 100000',
          'docker lnd-outside-1: payinvoice -f --pay_req invoice-of-lnd1',
          'docker lnd-outside-1: addinvoice --amt 20000',
          'docker lnd1: payinvoice -f --pay_req invoice-of-lnd-outside-1',
        ]);
      });

      it('stops when the quickstart fails', () => {
        const here = box(docker({ channels: [0] }));
        here.file(QUICKSTART, 'exit 5\n');
        const { status, stderr } = here.run(SCRIPT, ['up']);
        assert.equal(status, 1);
        assert.match(stderr, /quickstart failed/);
      });

      it('opens the channel itself when the quickstart opened none, once the node has caught up', () => {
        const here = box(docker({ channels: [0, 0, 1], unsynced: 1, openFails: 1, inactive: 1 }));
        const { status, stderr } = here.run(SCRIPT, ['up']);
        assert.equal(status, 0, stderr);
        assert.match(stderr, /quickstart opened no channel; opening it/);
        assert.match(stderr, /not ready to open the channel \(attempt 2\), retrying in 5s/);
        const calls = short(here);
        const open =
          'docker lnd-outside-1: openchannel --node_key key-of-lnd1 --local_amt 10000000';
        assert.equal(calls.filter((call) => call === open).length, 2);
        assert.ok(
          calls.includes(
            'docker lnd-outside-1: connect key-of-lnd1@blink-mobile-backend-9000-lnd1-1:9735',
          ),
        );
        // Six blocks confirm it, then one more for each time it is not active yet.
        assert.deepEqual(
          calls.filter((call) => call.includes('-generate')),
          ['docker bitcoind: -generate 6', 'docker bitcoind: -generate 1'],
        );
        assert.match(stderr, /waiting for the channel to become active \(attempt 1\)/);
      });

      it('only confirms a channel that is already being opened', () => {
        const here = box(docker({ channels: [0], pending: 1 }));
        assert.equal(here.run(SCRIPT, ['up']).status, 0);
        assert.ok(!short(here).some((call) => call.includes('openchannel')));
        assert.ok(short(here).includes('docker bitcoind: -generate 6'));
      });

      it('gives up on a channel that never opens, or never becomes active', () => {
        const closed = box(docker({ channels: [0], openFails: 99 }));
        const first = closed.run(SCRIPT, ['up']);
        assert.equal(first.status, 1);
        assert.match(first.stderr, /could not open the lnd1 <-> lnd-outside channel/);
        assert.equal(closed.calls().filter((call) => call.includes('openchannel')).length, 12);

        const idle = box(docker({ channels: [0, 1], inactive: 99 }));
        const second = idle.run(SCRIPT, ['up']);
        assert.equal(second.status, 1);
        assert.match(second.stderr, /channel never became active/);
        assert.equal(idle.calls().filter((call) => call === 'sleep 5').length, 12);
      });

      it('tries the payments again until both went through, and gives up after ten', () => {
        const slow = box(docker({ channels: [0, 1], payInFails: 1, payOutFails: 1 }));
        const { status, stderr } = slow.run(SCRIPT, ['up']);
        assert.equal(status, 0, stderr);
        assert.match(stderr, /channel not ready yet \(attempt 2\), retrying in 5s/);

        const never = box(docker({ channels: [0, 1], payOutFails: 99 }));
        const failed = never.run(SCRIPT, ['up']);
        assert.equal(failed.status, 1);
        assert.match(failed.stderr, /could not balance the lnd1 <-> lnd-outside channel/);
        assert.equal(never.calls().filter((call) => call === 'sleep 5').length, 10);
      });
    });

    describe('lock', () => {
      const config = compose({
        api: { image: 'api:1', ports: ['4000:4000'] },
        fixed: { image: `fixed:2@sha256:ccc` },
        fresh: { image: 'fresh:3' },
        network: {},
        oathkeeper: { image: 'api:1', ports: ['4455:4455'] },
      });
      const body = (text: string) => text.slice(text.indexOf('services:'));

      it('pins every image, looks up only the new ones, and closes every port but one', () => {
        const here = box(docker({ config }));
        const { status, stderr } = here.run(SCRIPT, ['lock']);
        assert.equal(status, 0, stderr);
        assert.match(here.read(LOCK), /^# Generated by `make backend-lock`/);
        assert.equal(
          body(here.read(LOCK)),
          `services:
  api:
    image: api:1@${DIGEST}
    ports: !reset []
  fixed:
    image: fixed:2@sha256:ccc
  fresh:
    image: fresh:3@${NEW_DIGEST}
  oathkeeper:
    image: api:1@${DIGEST}
`,
        );
        // Core's tags are what is pinned, so the lock itself is left out.
        assert.doesNotMatch(here.calls()[0] ?? '', /lock\.yml/);
        assert.deepEqual(
          here.calls().filter((call) => call.includes('inspect')),
          ['docker buildx imagetools inspect fresh:3 --format {{json .Manifest}}'],
        );
        assert.match(stderr, /looked up fresh:3: sha256:bbb/);
        assert.match(stderr, /wrote dev\/docker-compose\.lock\.yml/);
      });

      it('looks every tag up again when asked to', () => {
        const here = box(docker({ config }));
        assert.equal(here.run(SCRIPT, ['lock'], { REFRESH: '1' }).status, 0);
        assert.match(here.read(LOCK), new RegExp(`api:1@${NEW_DIGEST}`));
        assert.match(here.read(LOCK), /fixed:2@sha256:ccc/);
      });

      it('writes the first lock when there is none', () => {
        const here = box(docker({ config }));
        here.file('dev/bin/remove-lock.sh', `rm "${here.root}/${LOCK}"\n`);
        here.run('dev/bin/remove-lock.sh');
        assert.equal(here.run(SCRIPT, ['lock']).status, 0);
        assert.match(here.read(LOCK), new RegExp(`api:1@${NEW_DIGEST}`));
      });

      it('names an image it finds no digest for, and leaves the lock as it was', () => {
        for (const inspect of ["echo '{}'", 'exit 1']) {
          const here = box(docker({ config, inspect }));
          const before = here.read(LOCK);
          const { status, stderr } = here.run(SCRIPT, ['lock']);
          assert.equal(status, 1, inspect);
          assert.match(stderr, /could not resolve a digest for fresh:3/, inspect);
          assert.equal(here.read(LOCK), before);
        }
      });

      it('needs docker', () => {
        assert.match(box(null).run(SCRIPT, ['lock']).stderr, /docker is not installed/);
      });
    });

    describe('update', () => {
      const VENDIR = "directories:\n  - contents:\n      - git:\n          ref: '0.1.0'\n";

      it('vendors the core release it is named, then pins its images', () => {
        const here = box();
        here.tool('vendir');
        here.file('dev/vendir.yml', VENDIR);
        const { status, stderr } = here.run(SCRIPT, ['update'], { REF: '0.2.0' });
        assert.equal(status, 0, stderr);
        assert.equal(here.read('dev/vendir.yml'), VENDIR.replace('0.1.0', '0.2.0'));
        assert.ok(!here.exists('dev/vendir.yml.bak'));
        assert.equal(here.calls()[0], 'vendir sync');
        assert.match(here.read(LOCK), /^# Generated/);
      });

      it('changes nothing without a release to go to', () => {
        const here = box();
        here.file('dev/vendir.yml', VENDIR);
        const { status, stderr } = here.run(SCRIPT, ['update']);
        assert.equal(status, 1);
        assert.match(stderr, /update needs REF=<core release tag>/);
        assert.equal(here.read('dev/vendir.yml'), VENDIR);
      });

      it('pins nothing when the release could not be fetched', () => {
        const here = box();
        here.tool('vendir', 'exit 1');
        here.file('dev/vendir.yml', VENDIR);
        assert.equal(here.run(SCRIPT, ['update'], { REF: '9' }).status, 1);
        assert.doesNotMatch(here.read(LOCK), /^# Generated/);
      });
    });
  });
