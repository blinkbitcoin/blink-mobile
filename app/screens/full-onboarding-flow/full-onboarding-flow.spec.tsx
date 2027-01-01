import type { MockedResponse } from '@apollo/client/testing';
import {
  FullOnboardingScreenDocument,
  KycFlowStartDocument,
  OnboardingStatus,
} from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { FullOnboardingFlowScreen } from '@app/screens/full-onboarding-flow/full-onboarding-flow';
import { it } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import { ContextForScreen } from '../../../__tests__/screens/helper';

/** How long a test holds an answer back to see the screen before it: long enough that a
 *  busy machine cannot render past it, as it did with 60 and 100 ms. */
const HELD_BACK_MS = 1000;
/** How long such a test then waits for the answer to show. */
const ANSWERED_WITHIN_MS = 5000;

let currentMocks: MockedResponse[] = [];

jest.mock('@app/utils/helper', () => ({
  ...jest.requireActual('@app/utils/helper'),
  isIos: true,
}));

jest.mock('../../../__tests__/support/graphql-mocks', () => ({
  __esModule: true,
  get default() {
    return currentMocks;
  },
}));

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      ...actual.useNavigation?.(),
      navigate: mockNavigate,
      goBack: mockGoBack,
    }),
  };
});

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: {
      blinkInstance: {
        kycUrl: 'https://kyc.example.com',
      },
    },
  }),
}));

// Trap: the screen must never start a KYC flow the user did not ask for -- not
// with the empty names it mounts with, and not with the partial names it holds
// while the user is still typing. The matcher is deliberately total, and it
// records: an unrequested start whose variables match no mock misses the mock
// link, gets swallowed by the hook's catch, and never navigates -- so a "did
// not navigate" test on its own would pass for the wrong reason. MockLink
// consults the matcher synchronously, as the request leaves the screen, which
// makes "was never called" a statement about the request itself, whatever the
// reply does or fails to do afterwards.
const unrequestedKycStart = jest.fn(() => true);

// Listed last because MockLink takes the first entry that matches, which keeps
// the John/Doe mock in play.
const kycFlowStartTrap: MockedResponse = {
  // Apollo 4's MockLink takes the matcher as `request.variables`.
  request: { query: KycFlowStartDocument, variables: unrequestedKycStart },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: {
    data: {
      kycFlowStart: {
        __typename: 'KycFlowStartPayload',
        workflowRunId: 'workflow-trap',
        tokenWeb: 'test-token-web-trap',
      },
    },
  },
};

const generateFullOnboardingMock = ({
  onboardingStatus,
  statusMock,
  kycMock,
}: {
  onboardingStatus: OnboardingStatus | null;
  statusMock?: Partial<MockedResponse>;
  kycMock?: Partial<MockedResponse>;
}): MockedResponse[] => {
  return [
    {
      request: { query: FullOnboardingScreenDocument },
      result: {
        data: {
          me: {
            __typename: 'User',
            id: 'user-id',
            defaultAccount: {
              __typename: 'ConsumerAccount',
              id: 'account-id',
              onboardingStatus,
            },
          },
        },
      },
      ...statusMock,
    },
    {
      request: {
        query: KycFlowStartDocument,
        variables: {
          input: {
            firstName: 'John',
            lastName: 'Doe',
          },
        },
      },
      result: {
        data: {
          kycFlowStart: {
            __typename: 'KycFlowStartPayload',
            workflowRunId: 'workflow-123',
            tokenWeb: 'test-token-web-123',
          },
        },
      },
      ...kycMock,
    },
    kycFlowStartTrap,
  ];
};

type AlertSpy = jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

const flushAsync = async () =>
  await act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      }),
  );

describe('FullOnboardingFlowScreen', () => {
  let alertSpy: AlertSpy;

  beforeEach(() => {
    loadLocale('en');
    currentMocks = [];
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, 'alert');
  });

  const renderScreen = async () => {
    const screen = await render(
      <ContextForScreen>
        <FullOnboardingFlowScreen />
      </ContextForScreen>,
    );

    // The form only paints once the status query has resolved, so waiting on
    // it is what makes a later "did not navigate" assertion meaningful.
    await waitFor(() => {
      expect(screen.getByPlaceholderText('First name')).toBeTruthy();
    });

    return screen;
  };

  // waitFor returns on its first non-throwing evaluation, so anchoring on a
  // render alone can win the race against a request the screen already sent.
  // MockLink replies on a macrotask: one turn lands the reply, the next lands
  // whatever it triggered. Every "did not navigate" below runs after this, and
  // pairs it with unrequestedKycStart, which sees the request itself and so
  // does not depend on the reply arriving inside this window.
  const settleNetwork = async () => {
    await flushAsync();
    await flushAsync();
  };

  // Next only opens the confirmation alert; startKyc runs from its Yes handler.
  const openConfirmation = async (screen: Awaited<ReturnType<typeof renderScreen>>) => {
    await fireEvent.changeText(screen.getByPlaceholderText('First name'), 'John');
    await fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Doe');
    await fireEvent.press(screen.getByTestId('Next'));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalled();
    });
  };

  const pressAlertButton = async (index: number) => {
    // The alert currently on screen, and its handler insisted upon: a missing
    // button or a missing onPress makes the optional call below a no-op, which
    // no assertion afterwards can tell apart from a press that did nothing.
    const button = alertSpy.mock.calls.at(-1)?.[2]?.[index];
    expect(button?.onPress).toBeDefined();

    await act(async () => {
      button?.onPress?.();
    });
  };

  // Ahead of 'should not ask again while a KYC flow is already starting': that start
  // never settles, and useKycFlow holds a start in flight for every mounted screen
  // until it answers, so a confirmation after it could not start one.
  describe('Name confirmation', () => {
    const kycMockForNames: MockedResponse = {
      request: {
        query: KycFlowStartDocument,
        variables: { input: { firstName: 'Satoshi', lastName: 'Nakamoto' } },
      },
      result: {
        data: {
          kycFlowStart: {
            __typename: 'KycFlowStartPayload',
            workflowRunId: 'workflow-456',
            tokenWeb: 'named-token',
          },
        },
      },
    };

    const fillNamesAndPressNext = async () => {
      await render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );
      await fireEvent.changeText(await screen.findByPlaceholderText('First name'), 'Satoshi');
      await fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Nakamoto');
      expect(screen.getByDisplayValue('Satoshi')).toBeTruthy();
      expect(screen.getByDisplayValue('Nakamoto')).toBeTruthy();
      await act(async () => {
        await fireEvent.press(screen.getByText('Next'));
      });
    };

    it('asks the user to confirm the typed names, and cancelling starts nothing', async () => {
      // Ahead of the generated trap, which matches any start: MockLink takes the first match.
      currentMocks = [
        kycMockForNames,
        ...generateFullOnboardingMock({ onboardingStatus: OnboardingStatus.NotStarted }),
      ];
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

      await fillNamesAndPressNext();

      expect(alertSpy).toHaveBeenCalledWith(
        'Name confirmation',
        'Is the spelling of your name correct?\n\nSatoshi Nakamoto\n\nIt must match the name on your ID.',
        [
          { text: 'Cancel', onPress: expect.any(Function) },
          { text: 'Yes', onPress: expect.any(Function) },
        ],
      );
      const buttons = alertSpy.mock.calls[0][2] as AlertButton[];
      await act(async () => {
        buttons[0].onPress?.();
      });
      expect(mockNavigate).not.toHaveBeenCalled();
      alertSpy.mockRestore();
    });

    it('starts KYC with the typed names when the user confirms', async () => {
      // Ahead of the generated trap, which matches any start: MockLink takes the first match.
      currentMocks = [
        kycMockForNames,
        ...generateFullOnboardingMock({ onboardingStatus: OnboardingStatus.NotStarted }),
      ];
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

      await fillNamesAndPressNext();

      const buttons = alertSpy.mock.calls[0][2] as AlertButton[];
      await act(async () => {
        buttons[1].onPress?.();
      });

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          'webView',
          expect.objectContaining({
            url: expect.stringContaining('token=named-token'),
          }),
        );
      });
      alertSpy.mockRestore();
    });
  });

  describe('WebView navigation for KYC flow', () => {
    it('should not start the KYC flow while the user is typing their name', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.AwaitingInput,
      });

      const screen = await renderScreen();

      // One character at a time on purpose: startKyc is re-memoised on every
      // keystroke, and partial names are exactly what an effect watching it
      // would leak to the KYC provider.
      const firstNameInput = screen.getByPlaceholderText('First name');
      for (const value of ['J', 'Jo', 'Joh', 'John']) {
        await fireEvent.changeText(firstNameInput, value);
      }
      const lastNameInput = screen.getByPlaceholderText('Last name');
      for (const value of ['D', 'Do', 'Doe']) {
        await fireEvent.changeText(lastNameInput, value);
      }

      await waitFor(() => {
        expect(screen.getByDisplayValue('Doe')).toBeTruthy();
      });
      await settleNetwork();

      expect(unrequestedKycStart).not.toHaveBeenCalled();
      expect(alertSpy).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should ask the user to confirm the names they typed', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.AwaitingInput,
      });

      const screen = await renderScreen();
      await openConfirmation(screen);

      const [title, content, buttons] = alertSpy.mock.calls[0];
      expect(title).toBe('Name confirmation');
      // Only the interpolation is a contract; the copy around it is product
      // wording that gets reworded across 28 locales.
      expect(content).toContain('John Doe');
      // The Cancel and Yes tests reach for these by position.
      expect(buttons?.map((button) => button.text)).toEqual(['Cancel', 'Yes']);
    });

    it('should not start the KYC flow when the user cancels the confirmation', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.AwaitingInput,
      });

      const screen = await renderScreen();
      await openConfirmation(screen);
      await pressAlertButton(0);
      await settleNetwork();

      expect(unrequestedKycStart).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(screen.getByDisplayValue('John')).toBeTruthy();
      expect(screen.getByTestId('Next')).toBeEnabled();
    });

    // Next only opens the confirmation alert; startKyc runs from its Yes handler.
    const submitNames = async (screen: Awaited<ReturnType<typeof renderScreen>>) => {
      const alertSpy = jest.spyOn(Alert, 'alert');

      await fireEvent.changeText(screen.getByPlaceholderText('First name'), 'John');
      await fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Doe');
      await fireEvent.press(screen.getByTestId('Next'));

      await waitFor(() => {
        expect(alertSpy).toHaveBeenCalled();
      });

      const confirmButton = alertSpy.mock.calls[0][2]?.[1];
      await act(async () => {
        confirmButton?.onPress?.();
      });
    };

    // navigate() is only half the assertion. A start whose payload no longer
    // matches the trap mock above fails inside the hook's catch, which never
    // reaches navigate() either -- so an unrequested start would look exactly
    // like a screen that correctly stayed put. Alert and goBack are that
    // catch's own visible effects, so they keep this honest whatever shape the
    // mutation's input drifts into.
    it('should not start the KYC flow on its own when onboardingStatus is AWAITING_INPUT', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.AwaitingInput,
      });
      const alertSpy = jest.spyOn(Alert, 'alert');

      await renderScreen();
      // Let anything the mount kicked off actually settle. Without this the
      // assertions can run before an unrequested mutation has resolved, and
      // the test would report "stayed put" for a screen that did start one.
      await act(async () => {});

      expect(mockNavigate).not.toHaveBeenCalled();
      expect(alertSpy).not.toHaveBeenCalled();
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('should navigate to WebView with correct params when the user submits their name', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.AwaitingInput,
      });

      const screen = await renderScreen();
      await submitNames(screen);

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith(
          'webView',
          expect.objectContaining({
            url: expect.stringContaining('https://kyc.example.com/webflow'),
            headerTitle: expect.any(String),
          }),
        );
      });

      const navigationCall = mockNavigate.mock.calls[0];
      expect(navigationCall[1].url).toContain('token=test-token-web-123');
      expect(navigationCall[1].url).toContain('workflow_run_id=workflow-123');
    });

    it('should include theme parameter in KYC URL', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.NotStarted,
      });

      const screen = await renderScreen();
      await submitNames(screen);

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalled();
      });

      const navigationCall = mockNavigate.mock.calls[0];
      expect(navigationCall[1].url).toMatch(/theme=(dark|light)/);
    });

    it('should not ask again while a KYC flow is already starting', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.AwaitingInput,
        // Never settles, so the button stays mid-flight for the rest of the
        // test with no real delay for a slow runner to race past.
        kycMock: { delay: Number.POSITIVE_INFINITY },
      });

      const screen = await renderScreen();
      await submitNames(screen);

      // The button swaps its title for a spinner while it is busy, and that
      // same flag is what makes it swallow presses.
      expect(screen.queryByText('Next')).toBeNull();
      expect(
        screen.container.queryAll((node) => node.type === 'ActivityIndicator').length,
      ).toBeGreaterThan(0);

      await fireEvent.press(screen.getByTestId('Next'));
      await settleNetwork();

      expect(alertSpy).toHaveBeenCalledTimes(1);
      // The John/Doe mock is consumed by the start already in flight, so a
      // second one -- including a press wired straight to startKyc, which
      // would leave the alert count alone -- falls through to the trap.
      expect(unrequestedKycStart).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('Name form', () => {
    it('should keep Next disabled until both names hold more than whitespace', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.NotStarted,
      });

      const screen = await renderScreen();

      await fireEvent.changeText(screen.getByPlaceholderText('First name'), '   ');
      await fireEvent.changeText(screen.getByPlaceholderText('Last name'), '\t\n ');
      expect(screen.getByTestId('Next')).toBeDisabled();

      // The testID sits on the touchable RNE renders, so this takes the same
      // route a real tap does: RNTL asks that touchable's press responder
      // whether it will accept the touch, and a disabled one refuses.
      await fireEvent.press(screen.getByTestId('Next'));
      expect(alertSpy).not.toHaveBeenCalled();

      await fireEvent.changeText(screen.getByPlaceholderText('First name'), 'John');
      expect(screen.getByTestId('Next')).toBeDisabled();

      await fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Doe');
      expect(screen.getByTestId('Next')).toBeEnabled();
    });
  });

  describe('Onboarding status handling', () => {
    it.each([
      { onboardingStatus: OnboardingStatus.Abandoned, label: 'Abandoned' },
      { onboardingStatus: OnboardingStatus.Approved, label: 'Approved' },
      { onboardingStatus: OnboardingStatus.Declined, label: 'Declined' },
      { onboardingStatus: OnboardingStatus.Error, label: 'Error' },
      { onboardingStatus: OnboardingStatus.Processing, label: 'Processing' },
      { onboardingStatus: OnboardingStatus.Review, label: 'Review' },
    ])(
      'should show the status and contact support instead of the form when $onboardingStatus',
      async ({ onboardingStatus, label }) => {
        currentMocks = generateFullOnboardingMock({ onboardingStatus });

        const screen = await render(
          <ContextForScreen>
            <FullOnboardingFlowScreen />
          </ContextForScreen>,
        );

        await waitFor(() => {
          expect(screen.getByText(`Your onboarding status is: ${label}.`)).toBeTruthy();
        });
        expect(screen.getByText('Need help? Contact us.')).toBeTruthy();
        expect(screen.queryByPlaceholderText('First name')).toBeNull();
        expect(screen.queryByTestId('Next')).toBeNull();

        await settleNetwork();
        expect(unrequestedKycStart).not.toHaveBeenCalled();
        expect(mockNavigate).not.toHaveBeenCalled();
      },
    );

    it.each([
      { onboardingStatus: OnboardingStatus.NotStarted, name: 'NOT_STARTED' },
      { onboardingStatus: OnboardingStatus.AwaitingInput, name: 'AWAITING_INPUT' },
      { onboardingStatus: null, name: 'no status at all' },
    ])(
      'should render the name form with Next disabled when $name',
      async ({ onboardingStatus }) => {
        currentMocks = generateFullOnboardingMock({ onboardingStatus });

        const screen = await renderScreen();

        expect(screen.getByPlaceholderText('Last name')).toBeTruthy();
        expect(screen.getByTestId('Next')).toBeDisabled();
        expect(screen.queryByText('Need help? Contact us.')).toBeNull();
      },
    );

    it('should render the name form when the status query fails', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.NotStarted,
        // A MockedResponse carries either a result or an error, never both.
        statusMock: { result: undefined, error: new Error('network down') },
      });

      const screen = await renderScreen();

      expect(screen.getByTestId('Next')).toBeDisabled();
      expect(screen.queryByText('Need help? Contact us.')).toBeNull();
    });

    it('should show a spinner while the status query is in flight', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.NotStarted,
        statusMock: { delay: HELD_BACK_MS },
      });

      const screen = await render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

      // Synchronous on purpose: the point is that the form does not paint
      // before the status is known.
      expect(
        screen.container.queryAll((node) => node.type === 'ActivityIndicator').length,
      ).toBeGreaterThan(0);
      expect(screen.queryByPlaceholderText('First name')).toBeNull();

      await waitFor(
        () => {
          expect(screen.getByPlaceholderText('First name')).toBeTruthy();
        },
        { timeout: ANSWERED_WITHIN_MS },
      );
    });
  });

  describe('Loading state', () => {
    it('shows a spinner and no name inputs while the query is pending', async () => {
      // The async render flushes an immediate mocked response before it returns, so hold
      // the response back long enough for the pending state to be observed.
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.NotStarted,
      }).map((mock) => ({ ...mock, delay: HELD_BACK_MS }));

      await render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

      const spinners = () => screen.container.queryAll((node) => node.type === 'ActivityIndicator');
      expect(spinners()).toHaveLength(1);
      expect(screen.queryByPlaceholderText('First name')).toBeNull();
      expect(screen.queryByPlaceholderText('Last name')).toBeNull();

      expect(
        await screen.findByPlaceholderText('First name', {}, { timeout: ANSWERED_WITHIN_MS }),
      ).toBeTruthy();
      expect(spinners()).toHaveLength(0);
    });
  });

  describe('Next button', () => {
    it('stays disabled until both first and last name are filled', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.NotStarted,
      });

      await render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

      const nextButton = () => screen.getByRole('button', { name: 'Next' });

      const firstNameInput = await screen.findByPlaceholderText('First name');
      expect(nextButton()).toBeDisabled();

      await fireEvent.changeText(firstNameInput, 'Satoshi');
      expect(nextButton()).toBeDisabled();

      await fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Nakamoto');
      expect(nextButton()).toBeEnabled();

      await fireEvent.changeText(screen.getByPlaceholderText('First name'), '');
      expect(nextButton()).toBeDisabled();
    });
  });

  describe('Status screen', () => {
    it.each([
      [OnboardingStatus.Abandoned, 'Abandoned'],
      [OnboardingStatus.Approved, 'Approved'],
      [OnboardingStatus.Declined, 'Declined'],
      [OnboardingStatus.Error, 'Error'],
      [OnboardingStatus.Processing, 'Processing'],
      [OnboardingStatus.Review, 'Review'],
    ])('shows the %s status sentence instead of the name form', async (status, label) => {
      currentMocks = generateFullOnboardingMock({ onboardingStatus: status });

      await render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

      expect(await screen.findByText(`Your onboarding status is: ${label}.`)).toBeTruthy();
      expect(screen.queryByPlaceholderText('First name')).toBeNull();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('shows the name form when the account has no onboarding status', async () => {
      currentMocks = [
        {
          request: { query: FullOnboardingScreenDocument },
          result: { data: { me: null } },
        },
      ];

      await render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

      expect(await screen.findByPlaceholderText('First name')).toBeTruthy();
      expect(screen.getByPlaceholderText('Last name')).toBeTruthy();
    });
  });
});
