# Local backend

The whole Blink backend on your machine: blink core's
[quickstart](https://github.com/blinkbitcoin/blink/tree/main/quickstart), the prebuilt
core images of a core release with regtest bitcoin and lightning, in Docker Compose.
The app reaches it as its `Local` instance. It needs Docker (OrbStack or Docker
Desktop), `jq` and `curl`; nothing else, so it runs the same way on CI.

```bash
make backend-up     # start it; the first run seeds the chain and opens a channel
make backend-down   # stop it and delete its data; the next `up` starts clean
make show-ports     # this checkout's ports
```

`dev/bin/backend.sh` also has `status` and `logs` (`bash dev/bin/backend.sh logs galoy`).

## Using it from the app

1. `make backend-up` and `pnpm start` (Metro) in the same checkout.
2. Install a debug build once (`pnpm android` / `pnpm ios`). Any checkout's build will do:
   builds keep Metro's default port, so one build serves every checkout.
3. `pnpm connect:android` (or `connect:ios`) points the device's app at this checkout's
   Metro and restarts it. Re-run it to switch the device to another checkout.
   `ANDROID_SERIAL` / `SIMULATOR` pick the device when there are several.
4. In the app, tap the logo on the get-started screen three times, choose **Local** on
   the developer screen and save. Debug builds only: release builds have no developer
   screen.
5. **Log in / Restore** → Custodial → SMS, with any valid phone number. On `Local` the
   app asks for no code (the backend's is always `000000`), and a number it has not seen
   becomes a new account.

App Check needs no Firebase here: a debug build on `Local` signs its own App Check
tokens with the dev key core's quickstart ships (`app/utils/local-app-check.ts`), which
only the local gateway trusts. Release builds carry neither the key nor the signer.

**Create new account** stops at "Region not determined" on the local backend: core
resolves the region from the request's IP, which from a device is a private Docker
address it cannot place, and the app does not create an account in an unknown region.
Log in with a new number instead (step 5).

## Ports: one block per checkout

Every port comes from `APP_PORT_BASE` (shared-workflows' `ports`): Metro at base+1, the
backend's gateway at base+2. Off CI, an unset base is the checkout's own, a stable hash
of its folder, so two worktrees (or two agents) run side by side without clashing: each
has its own Metro, its own backend on its own port, and its own containers and volumes
(the Compose project is named after the base). On CI the base is 8080: Metro 8081 and
the backend 8082, the ports shared-workflows' E2E job reverses into the emulator.

The app finds its checkout's backend one port above Metro's, which it reads from the
bundle URL. Builds keep Metro's default port; `pnpm connect:android` / `connect:ios` tell
the app on a device where this checkout's Metro is, the way React Native's dev menu
("Change bundle location") does: the `debug_http_host` preference on Android, which on
an emulator is `10.0.2.2:<Metro>` (the host's loopback, reached directly: Maestro clears
`adb reverse`) and on a USB device `localhost:<Metro>` with both ports reversed, and
`RCT_jsLocation` on iOS. The local E2E run (`pnpm test:e2e:android`) points the app the
same way. Set `APP_PORT_BASE` yourself to pick other ports.

Only the gateway is published to the host. Every other service (bitcoind, lnd, kratos,
the databases) stays on the Compose network, where `docker exec` reaches it; core's
helpers (`dev/vendor/blink-quickstart/bin/helpers.sh`) work that way.

## What is in it, and what is not

Core's quickstart runs the API, trigger, notifications, API keys, prices, kratos,
oathkeeper and hydra, bitcoind, two lnd nodes (the Blink node and an "outside" one with a
balanced channel between them), bria and fulcrum. blink-mobile adds one service
(`dev/docker-compose.local.yml`): a miner that makes a block every 5 seconds.

Login codes are `000000`. Services quickstart does not run are missing, so their screens
fail against it: the card service, circles and the leaderboard, Pay (`:3000`), and
anything newer than the vendored core release.

## Images: pinned by digest

`dev/docker-compose.lock.yml` (generated, committed) pins every image to a digest,
including the ones core names by a moving tag (`latest`, `edge`), and closes every
published port but the gateway's. `up` refuses an image the lock does not pin, so the
stack changes only when that file does.

```bash
make backend-lock             # pin images that are new; keeps every existing pin
make backend-lock REFRESH=1   # look every tag up again: moves the moving tags' pins
```

## Moving to a newer core release

```bash
make backend-update REF=0.22.109   # vendor that release, then lock its new images
```

It rewrites `ref` in `dev/vendir.yml`, syncs `dev/vendor/blink-quickstart` with vendir
and re-locks. Review the diff, `make backend-down && make backend-up`, and commit the
three together. Never edit `dev/vendor/` by hand: the next sync overwrites it.

## Troubleshooting

- **The backend stopped answering after a restart:** a restart of the Docker engine
  (OrbStack, Docker Desktop, the Mac) stops the stack, and core's compose file starts
  nothing again by itself. `make backend-up` starts it on its existing data.
- **A port is taken:** something else listens on this checkout's base+2. Set
  `APP_PORT_BASE` to another value for this shell, or stop the other process.
- **`up` stops with "the API is not ready":** before it seeds a fresh stack, `up` waits, for
  up to 60 tries, until a user can log in and get a Bitcoin address. The message ends with the
  API's last answer; `bash dev/bin/backend.sh logs` shows the service behind it.
- **`up` stops at an image without a digest:** core added or renamed an image. Run
  `make backend-lock` and commit the lock.
- **`failed to register layer ... file exists` on pull:** a stale entry in Docker's own
  layer store, not this setup. Restarting the Docker engine usually clears it.
