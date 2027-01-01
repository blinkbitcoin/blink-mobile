// Blink's own stand-ins, beside those story-contract's virtual phone has for the libraries many
// apps use. Registered once per test file, after the phone's.
import { addNativeModules } from '@blinkbitcoin/story-contract/jest';

addNativeModules(() => ({ GeetestModule: jest.requireActual('./captcha').captchaModule() }));
jest.mock('bip39', () => jest.requireActual('./wallet-phrase').bip39());

// The real Breez library, in its build for a computer, when a run has the key it connects with
// (BREEZ_API_KEY). Without it the app's own stand-in stays, which answers nothing: enough for a
// custodial story.
if (process.env.BREEZ_API_KEY) {
  jest.mock('@breeztech/breez-sdk-spark-react-native', () =>
    jest.requireActual('./wallet').wallet(),
  );
  jest.mock('react-native-config', () => {
    const settings = { ...jest.requireActual('../../../__mocks__/react-native-config').default };
    settings.BREEZ_API_KEY = process.env.BREEZ_API_KEY;
    return { __esModule: true, ...settings, default: settings };
  });
}
