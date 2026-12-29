import { phone, type SystemDialog, strict } from '@blinkbitcoin/story-contract/jest';

/**
 * GeeTest's captcha (@blinkbitcoin/react-native-geetest-module): set up when a screen that may
 * ask for one opens, and released when it closes. Handed a challenge, it opens a window of its
 * own over the app, and what a person does there comes back as an event: the proof when they
 * solve it, or that they closed it. The events are those of the library's native code
 * (GeetestModule.m, GeetestModuleModule.java).
 *
 * The window is GeeTest's, filled by GeeTest's own servers with a puzzle to drag. No such
 * puzzle is here: the window reads "GeeTest captcha" and one tap on "Solve" is a person who
 * gets it right. Those words are the virtual phone's own; a real window says something else.
 */
export const captchaModule = () => {
  let window: SystemDialog | null = null;

  const tell = (event: string, what: object): void => {
    const { DeviceEventEmitter } = jest.requireActual('react-native');
    DeviceEventEmitter.emit(`GT3-->${event}-->`, what);
  };

  const close = (): void => {
    const { running } = phone();
    running.dialogs = running.dialogs.filter((dialog) => dialog !== window);
  };

  return strict('GeetestModule', {
    setUp: () => {},
    tearDown: close,
    // An emitter of events tells its native module how many listen.
    addListener: () => {},
    removeListeners: () => {},
    handleRegisteredGeeTestCaptcha: (params: string) => {
      const { gt, challenge } = JSON.parse(params);
      if (!gt || !challenge) throw new Error('GeeTest: a challenge needs gt and challenge');
      window = {
        title: 'GeeTest captcha',
        message: '',
        buttons: [
          {
            text: 'Solve',
            onPress: () =>
              tell('onDialogResult', {
                result: JSON.stringify({
                  geetest_challenge: challenge,
                  geetest_validate: 'solved',
                  geetest_seccode: 'solved|jordan',
                }),
              }),
          },
        ],
        cancelable: true,
        onDismiss: () => tell('onClosed', { closed: 1 }),
      };
      phone().running.dialogs.push(window);
    },
  });
};
