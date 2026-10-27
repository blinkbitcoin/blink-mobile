import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type {
  RegistrationReturnRoute,
  RootStackParamList,
} from '@app/navigation/stack-param-lists';
import type { RouteProp } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import type { TestInstance } from 'test-renderer';

const mockPopTo = jest.fn();
const mockReplace = jest.fn();
const mockNavigate = jest.fn();
/** The routes under this screen, as the navigator would report them. */
let mockStackRouteNames: string[] = [];

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    popTo: mockPopTo,
    replace: mockReplace,
    navigate: mockNavigate,
    getState: () => ({ routes: mockStackRouteNames.map((name) => ({ name })) }),
  }),
}));

const mockUpdateCurrentProfile = jest.fn().mockResolvedValue(undefined);
jest.mock('@app/hooks/use-save-session-profile', () => ({
  useSaveSessionProfile: () => ({ updateCurrentProfile: mockUpdateCurrentProfile }),
}));

const mockEmailVerify = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useUserEmailRegistrationValidateMutation: () => [mockEmailVerify, { loading: false }],
}));

jest.mock('@app/components/success-animation', () => {
  const ReactActual = jest.requireActual('react');
  return {
    SuccessIconAnimation: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(ReactActual.Fragment, null, children),
  };
});

jest.mock('@app/components/code-input', () => {
  const ReactActual = jest.requireActual('react');
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    CodeInput: ({
      send,
      header,
      loading,
      errorMessage,
    }: {
      send: (code: string) => void;
      header: string;
      loading: boolean;
      errorMessage: string;
    }) =>
      ReactActual.createElement(
        ReactActual.Fragment,
        null,
        ReactActual.createElement(Text, { testID: 'code-header' }, header),
        ReactActual.createElement(Text, { testID: 'code-loading' }, String(loading)),
        ReactActual.createElement(Text, { testID: 'code-error' }, errorMessage),
        ReactActual.createElement(
          Pressable,
          { testID: 'submit-code', onPress: () => send('123456') },
          ReactActual.createElement(Text, null, 'submit'),
        ),
      ),
  };
});

// The success Modal stands in as a host element that is always rendered and
// carries the props the screen hands it (the preset's mock renders nothing at all
// while hidden), so its visibility and close handler can be read.
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const ReactActual = jest.requireActual('react');
  const MockModal = (props: { children?: React.ReactNode }) =>
    ReactActual.createElement('Modal', props, props.children);
  return { __esModule: true, default: MockModal };
});

const getModal = (): TestInstance => {
  const modals = screen.container.queryAll((node) => node.type === 'Modal');
  if (modals.length !== 1) throw new Error(`expected one Modal, found ${modals.length}`);
  return modals[0];
};

import { EmailRegistrationValidateScreen } from '@app/screens/email-registration-screen/email-registration-validate';

jest.useFakeTimers();

loadLocale('en');

const SUCCESS_DELAY = 2000;

const wrap = (ui: React.ReactElement) => (
  <ThemeProvider>
    <TypesafeI18n locale="en">{ui}</TypesafeI18n>
  </ThemeProvider>
);

const makeRoute = (
  params: RootStackParamList['emailRegistrationValidate'],
): RouteProp<RootStackParamList, 'emailRegistrationValidate'> => ({
  key: 'emailRegistrationValidate',
  name: 'emailRegistrationValidate',
  params,
});

const verifiedResponse = {
  data: {
    userEmailRegistrationValidate: {
      errors: null,
      me: { id: '1', email: { address: 'a@b.com', verified: true } },
    },
  },
};

describe('EmailRegistrationValidateScreen — navigation after success', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStackRouteNames = ['Primary', 'settings', 'emailRegistrationInitiate'];
    mockEmailVerify.mockResolvedValue(verifiedResponse);
    mockUpdateCurrentProfile.mockResolvedValue(undefined);
  });

  it('pops back to the existing Settings screen when the flow started from Settings', async () => {
    const { getByTestId } = await render(
      wrap(
        <EmailRegistrationValidateScreen
          route={makeRoute({ emailRegistrationId: 'id', email: 'a@b.com' })}
        />,
      ),
    );

    await act(async () => {
      await fireEvent.press(getByTestId('submit-code'));
    });
    await act(() => {
      jest.advanceTimersByTime(SUCCESS_DELAY);
    });

    expect(mockPopTo).toHaveBeenCalledWith('settings');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('pops back into the two-factor setup when the flow was opened from it', async () => {
    mockStackRouteNames = ['Primary', 'twoFactorSetup', 'emailRegistrationInitiate'];
    const { getByTestId } = await render(
      wrap(
        <EmailRegistrationValidateScreen
          route={makeRoute({
            emailRegistrationId: 'id',
            email: 'a@b.com',
            returnTo: 'twoFactorSetup',
          })}
        />,
      ),
    );

    await act(async () => {
      await fireEvent.press(getByTestId('submit-code'));
    });
    await act(() => {
      jest.advanceTimersByTime(SUCCESS_DELAY);
    });

    expect(mockPopTo).toHaveBeenCalledWith('twoFactorSetup');
    expect(mockPopTo).not.toHaveBeenCalledWith('settings');
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('ignores a return route the stack does not hold, as a deep link could name one', async () => {
    mockStackRouteNames = ['Primary', 'emailRegistrationInitiate'];
    const { getByTestId } = await render(
      wrap(
        <EmailRegistrationValidateScreen
          route={makeRoute({
            emailRegistrationId: 'id',
            email: 'a@b.com',
            returnTo: 'twoFactorSetup',
          })}
        />,
      ),
    );

    await act(async () => {
      await fireEvent.press(getByTestId('submit-code'));
    });
    await act(() => {
      jest.advanceTimersByTime(SUCCESS_DELAY);
    });

    expect(mockPopTo).toHaveBeenCalledWith('settings');
    expect(mockPopTo).not.toHaveBeenCalledWith('twoFactorSetup');
  });

  it('ignores a return route a flow may not return to, even one the stack holds, as a deep link could name it', async () => {
    mockStackRouteNames = ['Primary', 'emailRegistrationInitiate'];
    /** What a crafted link hands the screen: a string the type never admits. */
    const returnTo = 'emailRegistrationInitiate' as RegistrationReturnRoute;
    const { getByTestId } = await render(
      wrap(
        <EmailRegistrationValidateScreen
          route={makeRoute({ emailRegistrationId: 'id', email: 'a@b.com', returnTo })}
        />,
      ),
    );

    await act(async () => {
      await fireEvent.press(getByTestId('submit-code'));
    });
    await act(() => {
      jest.advanceTimersByTime(SUCCESS_DELAY);
    });

    expect(mockPopTo).toHaveBeenCalledWith('settings');
    expect(mockPopTo).not.toHaveBeenCalledWith('emailRegistrationInitiate');
  });

  it('replaces with the onboarding flow (not Settings) when started from onboarding', async () => {
    const { getByTestId } = await render(
      wrap(
        <EmailRegistrationValidateScreen
          route={makeRoute({
            emailRegistrationId: 'id',
            email: 'a@b.com',
            onboarding: true,
          })}
        />,
      ),
    );

    await act(async () => {
      await fireEvent.press(getByTestId('submit-code'));
    });
    await act(() => {
      jest.advanceTimersByTime(SUCCESS_DELAY);
    });

    expect(mockReplace).toHaveBeenCalledWith('onboarding', {
      screen: 'lightningBenefits',
      params: { onboarding: true, canGoBack: false },
    });
    expect(mockPopTo).not.toHaveBeenCalled();
  });

  /** A deep link can carry both params; the onboarding, which the setup never starts,
   *  comes first. */
  it('lets the onboarding flow outrank a return route when a link carries both', async () => {
    mockStackRouteNames = ['Primary', 'twoFactorSetup', 'emailRegistrationInitiate'];
    const { getByTestId } = await render(
      wrap(
        <EmailRegistrationValidateScreen
          route={makeRoute({
            emailRegistrationId: 'id',
            email: 'a@b.com',
            onboarding: true,
            returnTo: 'twoFactorSetup',
          })}
        />,
      ),
    );

    await act(async () => {
      await fireEvent.press(getByTestId('submit-code'));
    });
    await act(() => {
      jest.advanceTimersByTime(SUCCESS_DELAY);
    });

    expect(mockReplace).toHaveBeenCalledWith('onboarding', expect.anything());
    expect(mockPopTo).not.toHaveBeenCalled();
  });
});

describe('EmailRegistrationValidateScreen — submitting the code', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUpdateCurrentProfile.mockResolvedValue(undefined);
  });

  const renderScreen = async (params: RootStackParamList['emailRegistrationValidate']) =>
    render(wrap(<EmailRegistrationValidateScreen route={makeRoute(params)} />));

  const submit = async () => {
    await act(async () => {
      await fireEvent.press(screen.getByTestId('submit-code'));
    });
  };

  it('shows a header naming the email and is not loading initially', async () => {
    await renderScreen({ emailRegistrationId: 'id', email: 'a@b.com' });

    expect(screen.getByTestId('code-header').props.children).toBe(
      'To confirm your email address, enter the code we just sent you on a@b.com',
    );
    expect(screen.getByTestId('code-loading').props.children).toBe('false');
    expect(screen.getByTestId('code-error').props.children).toBe('');
  });

  it('sends the code with the registration id, refreshes the profile and shows success', async () => {
    mockEmailVerify.mockResolvedValue(verifiedResponse);
    await renderScreen({ emailRegistrationId: 'reg-1', email: 'a@b.com' });

    await submit();

    expect(mockEmailVerify).toHaveBeenCalledWith({
      variables: { input: { code: '123456', emailRegistrationId: 'reg-1' } },
    });
    expect(mockUpdateCurrentProfile).toHaveBeenCalledTimes(1);
    expect(getModal().props.visible).toBe(true);
    expect(screen.getByTestId('code-loading').props.children).toBe('false');
  });

  it('shows the first server error and stays on the screen when the email is not verified', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockEmailVerify.mockResolvedValue({
      data: {
        userEmailRegistrationValidate: {
          errors: [{ message: 'Invalid code' }, { message: 'second' }],
          me: null,
        },
      },
    });
    await renderScreen({ emailRegistrationId: 'id', email: 'a@b.com' });

    await submit();
    await act(() => {
      jest.advanceTimersByTime(SUCCESS_DELAY);
    });

    expect(screen.getByTestId('code-error').props.children).toBe('Invalid code');
    // An unverified result is turned into an auth-token error that is only logged.
    expect(consoleSpy).toHaveBeenCalledWith(expect.any(Error));
    expect((consoleSpy.mock.calls[0][0] as Error).message).toBe('Missing auth token');
    expect(mockUpdateCurrentProfile).not.toHaveBeenCalled();
    expect(getModal().props.visible).toBe(false);
    expect(mockPopTo).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('leaves the error empty when the errors list is empty but the email is unverified', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockEmailVerify.mockResolvedValue({
      data: {
        userEmailRegistrationValidate: {
          errors: [],
          me: { id: '1', email: { address: 'a@b.com', verified: false } },
        },
      },
    });
    await renderScreen({ emailRegistrationId: 'id', email: 'a@b.com' });

    await submit();

    // An empty errors array still sets the message, to undefined.
    expect(screen.getByTestId('code-error').props.children).toBeUndefined();
    expect(mockUpdateCurrentProfile).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('logs and recovers when the mutation rejects', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('network down');
    mockEmailVerify.mockRejectedValue(failure);
    await renderScreen({ emailRegistrationId: 'id', email: 'a@b.com' });

    await submit();

    expect(consoleSpy).toHaveBeenCalledWith(failure);
    expect(screen.getByTestId('code-loading').props.children).toBe('false');
    expect(getModal().props.visible).toBe(false);
    consoleSpy.mockRestore();
  });

  it('replaces with the support screen when onboarding a user who already has a username', async () => {
    mockEmailVerify.mockResolvedValue(verifiedResponse);
    await renderScreen({
      emailRegistrationId: 'id',
      email: 'a@b.com',
      onboarding: true,
      hasUsername: true,
    });

    await submit();
    await act(() => {
      jest.advanceTimersByTime(SUCCESS_DELAY);
    });

    expect(mockReplace).toHaveBeenCalledWith('onboarding', {
      screen: 'supportScreen',
      params: { canGoBack: false },
    });
    expect(mockPopTo).not.toHaveBeenCalled();
  });

  it('does not navigate if the success modal is dismissed before the delay ends', async () => {
    mockEmailVerify.mockResolvedValue(verifiedResponse);
    await renderScreen({ emailRegistrationId: 'id', email: 'a@b.com' });

    await submit();
    await act(() => {
      getModal().props.onRequestClose();
    });
    await act(() => {
      jest.advanceTimersByTime(SUCCESS_DELAY);
    });

    expect(getModal().props.visible).toBe(false);
    expect(mockPopTo).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
