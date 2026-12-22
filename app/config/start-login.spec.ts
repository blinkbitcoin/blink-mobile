import { Linking } from 'react-native';
import { getDevScenario, setDevScenario } from './dev-scenario';
import {
  applyStartLogin,
  isStartLoginLink,
  resetStartLoginForTests,
  takeStartLoginToken,
} from './start-login';

const globals = global as unknown as { __DEV__: boolean };
const LINK = 'blink://dev-login?token=ory_st_a%2Bb%3D&scenario=card%3Aactive';
const state = { schemaVersion: 24, blinkInstance: { id: 'Staging' }, blinkAuthToken: '' } as const;

describe('start login', () => {
  let getInitialURL: jest.SpyInstance;

  beforeEach(() => {
    globals.__DEV__ = true;
    resetStartLoginForTests();
    setDevScenario(null);
    getInitialURL = jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  });

  afterEach(() => {
    globals.__DEV__ = true;
    getInitialURL.mockRestore();
  });

  it('logs the app in on the Local instance, with the scenario, from the link it started on', async () => {
    getInitialURL.mockResolvedValue(LINK);

    expect(await applyStartLogin(state)).toEqual({
      schemaVersion: 24,
      blinkInstance: { id: 'Local' },
      blinkAuthToken: 'ory_st_a+b=',
      activeAccountId: 'custodial-default',
    });
    expect(getDevScenario()).toBe('card:active');
  });

  it('hands the token over once, for the session profile', async () => {
    getInitialURL.mockResolvedValue(LINK);
    await applyStartLogin(state);

    expect(takeStartLoginToken()).toBe('ory_st_a+b=');
    expect(takeStartLoginToken()).toBeNull();
  });

  it('opens logged out on the Local instance when the link has no token', async () => {
    getInitialURL.mockResolvedValue('blink://dev-login');

    expect(
      await applyStartLogin({
        ...state,
        blinkAuthToken: 'earlier',
        activeAccountId: 'custodial-default',
      }),
    ).toEqual({
      schemaVersion: 24,
      blinkInstance: { id: 'Local' },
      blinkAuthToken: '',
      activeAccountId: undefined,
    });
    expect(takeStartLoginToken()).toBeNull();
    expect(getDevScenario()).toBeNull();
  });

  it.each([null, 'lightning:lnbc1', 'blink://home?x=dev-login', 'not a url'])(
    'leaves the state alone when the app started on %s',
    async (url) => {
      getInitialURL.mockResolvedValue(url);

      expect(await applyStartLogin(state)).toBeNull();
      expect(takeStartLoginToken()).toBeNull();
    },
  );

  it('starts as usual when the link cannot be read', async () => {
    getInitialURL.mockRejectedValue(new Error('no activity'));

    expect(await applyStartLogin(state)).toBeNull();
  });

  it('is ignored by a release build, which does not even read the link', async () => {
    getInitialURL.mockResolvedValue(LINK);
    globals.__DEV__ = false;

    expect(await applyStartLogin(state)).toBeNull();
    expect(isStartLoginLink(LINK)).toBe(false);
    expect(takeStartLoginToken()).toBeNull();
    expect(getInitialURL).not.toHaveBeenCalled();
  });
});
