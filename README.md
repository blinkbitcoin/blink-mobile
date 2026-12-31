# Blink Mobile

<img src=".readme/blink-logo-white-bg.png" alt="Blink Logo" width="300">

## Goal

This repository is the Blink mobile application. The goal is to make a mobile application compatible with Galoy's backend that can be customized and used by any community or organization. It is built with [React Native](https://reactnative.dev/), and runs on both iOS and Android.

## Responsible Disclosure

Found critical bugs/vulnerabilities?
Please contact our team by email at security@blink.sv .
Do not open a public issue. See [SECURITY.md](./SECURITY.md) for what to
include and which versions are supported.

## Screenshots

<img src=".readme/home.png" alt="Screenshot 1" width="150"> <img src=".readme/receive-LNURL.png" alt="Screenshot 2" width="150"> <img src=".readme/send-step3.png" alt="Screenshot 3" width="150"> <img src=".readme/btcmap.png" alt="Screenshot 4" width="150">

## Developing

The development docs are in [docs/dev.md](./docs/dev.md).

## Contributing

If you wish to contribute see [CONTRIBUTING.md](./CONTRIBUTING.md)

### _Notes for Running on M1 Mac:_

The app currently only builds for x86_64 simulators. Simulators prior to IOS 13.7 are x86_64 by default, however starting with 13.7 they become platform specific. In order to get an x86_64 simulator of a newer IOS version, one must set XCode to open in [emulation using Rosetta](https://www.macworld.com/article/338843/how-to-force-a-native-m1-mac-app-to-run-as-an-intel-app-instead.html). To run the project, open [BlinkApp.xcworkspace](./ios/BlinkApp.xcworkspace/) in XCode, choose an x86_64 simulator, and click the play button. This should start the Metro bundler in a new terminal as well as launch the simulator with the app.

## E2E testing

Android E2E runs with Maestro (smoke flows in `.maestro/flows/` and compiled user-story flows in `.maestro/stories/`); see [docs/e2e-testing.md](docs/e2e-testing.md).

## Local development with libraries

The mobile app uses [@blinkbitcoin/blink-client](https://github.com/blinkbitcoin/blink-client) for generic functions, such as parsing bitcoin transactions, lightning invoice, or managing translations across the different frontend of the Blink stack. If you want to make changes to the client locally to test changes in the app e.g. you want to add a key to the translations file these are the steps you should take. Since the metro bundler [does not support](https://github.com/facebook/metro/issues/68) `pnpm link`, we have to use [yalc](https://www.npmjs.com/package/yalc).

**Before you run these commands the client will need to be published using `yalc`. Instructions for this are included in the readme for the client.**

`npx yalc add @blinkbitcoin/blink-client`

When you are finished developing locally and are ready to push to github you will need to remove the yalc dependency using the following command.

`npx yalc remove @blinkbitcoin/blink-client`

## Adding new fonts

1. Add the new fonts to the `app/assets/fonts` directory.
2. Run `pnpm fonts` to link the font files to the native projects.
3. You should see the new font in the `ios/BlinkApp/Info.plist` file and the `android/app/src/main/assets/fonts` directory.

## Adding translation keys

To add a new string to be used in the application navigate to [en/index.ts](app/i18n/en/index.ts) and add the phrase you need in english. Proceed to run the command `pnpm update-translations`. This command will update the translation types as well as the raw english translation file. Then add the phrase to every language in [raw-i18n/translations/](/app/i18n/raw-i18n/translations/): `__tests__/i18n/locale-parity.spec.ts` fails on a key missing from any of them.

**Warning**: Do not edit [raw-i18n/source/en.json](/app/i18n/raw-i18n/source/en.json): `pnpm update-translations` generates it from `en/index.ts`. Translations for the other languages live in [raw-i18n/translations/](/app/i18n/raw-i18n/translations/)`<lang>.json` and are edited directly, in the same PR as the English change.

## Icons

**Warning**
We use [react-native-vector-icons](https://github.com/oblador/react-native-vector-icons) in this repo. Our main component library [react-native-elements](https://github.com/react-native-elements/react-native-elements) also uses the icons from this set in some of the components. We have added custom icons from the Ionicons sets to the existing components we import from the library. If you import a new component from react native elements which uses an icon from a set which isn't Ionicons then it might not render on the screen.

## Debugging

You can use the react native debugger with chrome or a standalone tool called `react-native-debugger` https://github.com/jhen0409/react-native-debugger to set breakpoints. With that tool you can view state with the included apollo dev tools. To enabled debugging you must turn off hermes in Android `android/gradle.properties` set `hermesEnabled=false` (at least, until this is fixed: https://github.com/facebook/react-native/issues/35600)
