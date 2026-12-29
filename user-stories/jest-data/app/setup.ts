// Blink's own stand-ins, beside those story-contract's virtual phone has for the libraries many
// apps use. Registered once per test file, after the phone's.
import { addNativeModules } from '@blinkbitcoin/story-contract/jest';

addNativeModules(() => ({ GeetestModule: jest.requireActual('./captcha').captchaModule() }));
jest.mock('bip39', () => jest.requireActual('./wallet-phrase').bip39());

// The real Breez library, in its build for a computer, when a run is given one
// (STORY_BREEZ_NODE: the path of its entry file) and the key it connects with. Without them
// the app's own stand-in stays, which answers nothing: enough for a custodial story.
if (process.env.STORY_BREEZ_NODE) {
  jest.mock('@breeztech/breez-sdk-spark-react-native', () =>
    jest.requireActual('./wallet').wallet(process.env.STORY_BREEZ_NODE),
  );
  jest.mock('react-native-config', () => {
    const settings = { ...jest.requireActual('../../../__mocks__/react-native-config').default };
    settings.BREEZ_API_KEY = process.env.BREEZ_API_KEY;
    return { __esModule: true, ...settings, default: settings };
  });
}
