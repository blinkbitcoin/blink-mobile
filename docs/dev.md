# Development Environment

Developing the Blink Mobile app for the Galoy Backend can be done in a variety of ways but the officially supported method is via [Nix Flake](../flake.nix) at the root of the repository.

## Prerequisites

Before you start, ensure you have the following installed on your system:

- [Nix (set up with Flakes)](https://github.com/DeterminateSystems/nix-installer) - Make sure you have flake support turned on
- [Direnv](https://direnv.net) - Hooked up to your shell
- [Docker](https://docs.docker.com/get-docker/) - Optional, only if you need the backend locally

Detailed setup process of individual components is documented in our central repository [here](https://github.com/GaloyMoney/galoy/blob/main/docs/DEVELOPMENT_ENVIRONMENT.md).

## Project Setup

Once Nix and direnv are set up, follow these steps to set up the blink-mobile project:

1. **Clone the Repository**: Clone the blink-mobile repository to your local machine using Git.

   ```bash
   git clone git@github.com:GaloyMoney/blink-mobile.git
   cd blink-mobile
   ```

1. **Allow Direnv to run it's contents**:

   ```bash
   direnv allow
   ```

   This would download all of the dependencies needed to work with Blink Mobile.
   This step sets up the NodeJS runtime, Android SDKs and creates the Emulator AVD for you in it's own separate chamber.
   It also builds Ruby which is needed for some dependencies.
   If you're on a Mac, it also lets you know if you're on an unsupported XCode version and gives you instructions on how to switch to a supported one.

1. **Install Node and Cocoapods(macOS) Dependencies**

   ```bash
   pnpm install
   ```

   The Nix shell provides the toolchain CI uses: Node 26, pnpm 12 (through corepack, at the
   version `packageManager` in `package.json` pins), Ruby 3.3 and Java 17. CI installs the same
   versions from `.mise.toml`. Without Nix, use mise (`mise install`), or rbenv with the Ruby in
   `.ruby-version`: `pnpm install` runs `pod install`, which needs that Ruby.

### Card push provisioning SDK (optional)

Adding the Blink card to Apple Pay or Google Pay runs through the MeaWallet SDK (`@meawallet/react-native-mpp`), which lives in MeaWallet's private registry. Without access the app builds and runs the same, and the add to wallet button stays hidden.

With access, put the credentials and the configuration file Rain shared in `~/.config/blink/`:

- `meawallet-rn.env`, with `MEA_RN_USER` and `MEA_RN_PASSWORD` for the React Native package
- `mea_config`, the SDK configuration

Then run `pnpm install` (or `pnpm meawallet:install` on its own). It vendors the SDK to `vendor/meawallet/` and copies `mea_config` into the Android and iOS projects. None of those files are tracked by git. The SDK and its configuration go together: once either the credentials or `mea_config` is gone, the next install removes both. CI can pass `MEA_RN_USER`, `MEA_RN_PASSWORD` and `MEA_CONFIG_FILE` as environment variables instead, and the environment wins over the file for each of them.

When the registry cannot be reached or the package fails its checksum, the install goes on without the SDK, so `pnpm install` still works offline. A release job that must ship the wallet sets `MEA_REQUIRED=1`, which turns any install that leaves the SDK out into a failure.

To try the add to wallet screens without access, a signed build or the backend's card secret, a dev build has a stand-in: on the developer screen, under "Fake device wallet (add to wallet)", pick how the wallet answers (card is added, user cancels, wallet fails). The card screen then offers the button, and an add runs through the app's real wallet handling against a fake SDK that waits a moment as a wallet sheet would. It is gated to `__DEV__`, so a release build never uses it, and it is held in memory, so a relaunch turns it off (`app/config/fake-device-wallet.ts`, `app/screens/card-screen/utils/fake-meawallet-sdk.ts`).

On a machine with access, `pod install` adds the `BlinkMeaConfig` and `meawallet-react-native-mpp` pods to `ios/Podfile.lock`. Never commit those lines: they belong to that machine alone, and the next contributor's `pod install` strips them again. The pre-commit hook (and `pnpm check:podfile-lock` on its own) fails when the lock staged for commit carries them.

### Android Development

To run the application on Android:

1. **Start the Metro Development Server**:
   - Run `pnpm start` in one terminal window. If `pnpm start` fails on the first run, restart the command as it's a known issue.

1. **Start the Emulator**:
   - Run `make emulator` in one terminal. This starts the Android emulator. You can also BYOE (bring your own emulator) and run it from your Android Studio.

1. **Run the Application**:
   - In another terminal, run `pnpm android`. If you encounter "error Failed to launch emulator," it's expected and won't exit the android build. Our emulator device will still be available to the Android Debug Bridge (adb).

If while running the app on the emulator, `pnpm start` crashes, then just restart it and rerun the application.

<details>
<summary>TMUX One Liner</summary>

```bash
tmux new-session -d -s mySession 'pnpm start' \; split-window -h 'sleep 3 && pnpm android' \; select-pane -t 0 \; split-window -v 'make emulator' \; attach-session -d -t mySession
```

</details>

### iOS Development (Mac Only)

To run the application on iOS:

1. **Xcode and Simulator Setup**:
   - Make sure you have Xcode (and preferably on a version that direnv didn't complain to you about). If you don't you can download it using the `xcodes` CLI [see step](#xcode-and-simulator-setup-using-xcodes).
   - Make sure you have an XCode Simulator Runtime. You probably have it if you had XCode installed previously but you can verify it by running `open -a simulator`. If it fails, you probably don't have it and you can download it using `xcodes` as well [see step](#xcode-and-simulator-setup-using-xcodes).

1. **Start the Metro Development Server**:
   - Run `pnpm start` in one terminal window.

1. **Run the Application**:
   - Run `pnpm ios` to start the application on iOS.

<details>
<summary>TMUX One Liner</summary>

```bash
tmux new-session -d -s mySession 'pnpm start' \; split-window -h 'pnpm ios' \; attach-session -d -t mySession
```

</details>

### Editors

The project runs TypeScript 7 only. It has no `tsserver.js` and no JavaScript API, so an
editor that looks for the workspace's TypeScript that way (JetBrains' TypeScript service,
VS Code's "Use Workspace Version") will not find it. Use TypeScript 7's own language server
instead:

- **VS Code:** install the TypeScript 7 extension (`TypeScriptTeam.native-preview`).
- **Any editor with an LSP client** (Neovim, Zed, Helix, JetBrains through an LSP plugin):
  run `node_modules/.bin/tsc --lsp -stdio` as the language server.

An editor left on its own bundled TypeScript still works, but on an older compiler than
`pnpm check:types`, so the two can disagree; `check:types` is the one CI runs.

### Happy Coding 🧑‍💻✨

---

##### XCode and Simulator Setup using xcodes

The project builds with **Xcode 27.2 (27B52)**, pinned in `flake.nix`. The Nix shell finds that
Xcode in `/Applications` by build number and uses it for the session (`DEVELOPER_DIR`); it does not
change your system-wide Xcode, and prints the install command if it is missing.

Install it with `xcodes` **2.x from Homebrew**. The `xcodes` in nixpkgs (1.6.x) can no longer sign
in to Apple:

```bash
brew install xcodes
xcodes install 27.2 --experimental-unxip
xcodes runtimes install "iOS 27.2"   # a simulator runtime; the app needs iOS 27.0 or later
```

Xcode 27.2 asks for macOS 26.6, but command-line builds also work on macOS 26.4.

Xcodes install for the first time prompts you for Apple ID and Password. This is because Apple's license for XCode prohibits distribution of XCode from other servers than their own. And downloads from it can only work if you are authenticated. Hence, to use XCode, you need an Apple ID.
