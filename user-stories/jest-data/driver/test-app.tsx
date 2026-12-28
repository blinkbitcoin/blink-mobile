/**
 * What the driver's own tests give it to drive: small screens where the right answer is known
 * beforehand, in place of the app. No backend and no fixture service.
 *
 * Every start of an app loads React and React Native anew, so a screen gets the copies it is
 * started with: a hook or a view of another copy would not work in it.
 */
import { Platform } from 'react-native';
import { factoryReset, phone } from '../phone/phone';
import { type AppUnderTest, Driver } from './driver';

export type Libraries = {
  React: typeof import('react');
  native: typeof import('react-native');
};
export type Screen = (libraries: Libraries) => React.ReactNode;

/** A phone out of the box, of the kind this Jest project runs as. */
export const freshPhone = (): void => {
  factoryReset();
  phone().platform = Platform.OS as 'android' | 'ios';
};

/** The least an app has to say of itself. */
const PLAIN: Omit<AppUnderTest, 'load'> = {
  backButton: { text: 'Go back' },
  fixturesUrl: 'http://127.0.0.1:9',
  fixtureFlows: {},
  unreachable: [],
  reachable: [],
  absentOnBackend: [],
  standIns: {},
  servers: {},
  remoteConfig: {},
  debugOnly: () => null,
};

/** A driver for an app that is this one screen. It starts with the first thing asked of it. */
export const driverFor = (screen: Screen, about: Partial<AppUnderTest> = {}): Driver =>
  new Driver({
    ...PLAIN,
    load: () => {
      const libraries: Libraries = {
        React: jest.requireActual('react'),
        native: jest.requireActual('react-native'),
      };
      return () => screen(libraries);
    },
    ...about,
  });

/** The app launched on the screen, and stopped again whatever comes of the steps. */
export const onScreen = async (
  screen: Screen,
  steps: (app: Driver) => Promise<void>,
  about: Partial<AppUnderTest> = {},
): Promise<void> => {
  const app = driverFor(screen, about);
  await app.launch({ clearState: false });
  try {
    await steps(app);
  } finally {
    await app.stop();
  }
};

/** One screen above the other, as one. */
export const above = (first: Screen, second: Screen): Screen =>
  function Both(libraries) {
    return (
      <>
        {first(libraries)}
        {second(libraries)}
      </>
    );
  };
