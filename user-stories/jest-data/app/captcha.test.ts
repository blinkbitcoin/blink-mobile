/* GeeTest's captcha, as the app meets it: the window it opens over the app, and what a person does there. */

import { phone } from '@blinkbitcoin/story-contract/jest';
import { outOfTheBox } from '@blinkbitcoin/story-contract/jest/testing';
import { NativeEventEmitter, NativeModules } from 'react-native';

beforeEach(outOfTheBox);

const CHALLENGE = { gt: 'an id', challenge: 'a challenge', success: 1, new_captcha: true };

/** The captcha's module and what it tells the app from here on. */
const start = () => {
  const { GeetestModule } = NativeModules;
  const told: [string, unknown][] = [];
  const emitter = new NativeEventEmitter(GeetestModule);
  for (const name of ['onDialogResult', 'onFailed', 'onClosed'])
    emitter.addListener(`GT3-->${name}-->`, (event) => void told.push([name, event]));
  GeetestModule.setUp();
  return {
    told,
    hand: (challenge: object) =>
      GeetestModule.handleRegisteredGeeTestCaptcha(JSON.stringify(challenge)),
    tearDown: () => GeetestModule.tearDown(),
    done: () => {
      for (const name of ['onDialogResult', 'onFailed', 'onClosed'])
        emitter.removeAllListeners(`GT3-->${name}-->`);
    },
  };
};
const dialogs = () => phone().running.dialogs;

it('opens its window over the app when handed a challenge, and says nothing yet', () => {
  const captcha = start();
  expect(dialogs()).toEqual([]);
  captcha.hand(CHALLENGE);
  expect(dialogs()).toMatchObject([
    { title: 'GeeTest captcha', buttons: [{ text: 'Solve' }], cancelable: true },
  ]);
  expect(captcha.told).toEqual([]);
  captcha.done();
});

it('hands the app the proof for its own challenge once a person solves it', () => {
  const captcha = start();
  captcha.hand(CHALLENGE);
  dialogs().pop()?.buttons[0]?.onPress?.();
  const [[name, event]] = captcha.told as [[string, { result: string }]];
  expect(name).toBe('onDialogResult');
  expect(JSON.parse(event.result)).toEqual({
    geetest_challenge: 'a challenge',
    geetest_validate: 'solved',
    geetest_seccode: 'solved|jordan',
  });
  expect(captcha.told).toHaveLength(1);
  captcha.done();
});

it('says it was closed when a person leaves it unsolved', () => {
  const captcha = start();
  captcha.hand(CHALLENGE);
  dialogs().pop()?.onDismiss?.();
  expect(captcha.told).toEqual([['onClosed', { closed: 1 }]]);
  captcha.done();
});

it('fails on a challenge that lacks what its window is made from', () => {
  const captcha = start();
  expect(() => captcha.hand({ success: 1 })).toThrow('GeeTest: a challenge needs gt and challenge');
  expect(dialogs()).toEqual([]);
  captcha.done();
});

it('goes with the screen that asked for it, and leaves other windows alone', () => {
  const other = { title: 'other', message: '', buttons: [], cancelable: false };
  const captcha = start();
  captcha.tearDown();
  captcha.hand(CHALLENGE);
  dialogs().push(other);
  captcha.tearDown();
  expect(dialogs()).toEqual([other]);
  captcha.done();
});
