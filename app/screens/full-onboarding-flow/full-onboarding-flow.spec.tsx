import type { MockedResponse } from '@apollo/client/testing';
import { GaloyPrimaryButton } from '@app/components/atomic/galoy-primary-button';
import {
  FullOnboardingScreenDocument,
  KycFlowStartDocument,
  OnboardingStatus,
} from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { FullOnboardingFlowScreen } from '@app/screens/full-onboarding-flow/full-onboarding-flow';
import { it } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActivityIndicator, Alert, type AlertButton } from 'react-native';
import { ContextForScreen } from '../../../__tests__/screens/helper';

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
      galoyInstance: {
        kycUrl: 'https://kyc.example.com',
      },
    },
  }),
}));

const generateFullOnboardingMock = ({
  onboardingStatus,
}: {
  onboardingStatus: OnboardingStatus;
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
    },
    {
      request: {
        query: KycFlowStartDocument,
        variables: {
          input: {
            firstName: '',
            lastName: '',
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
    },
  ];
};

describe('FullOnboardingFlowScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    currentMocks = [];
    jest.clearAllMocks();
  });

  describe('WebView navigation for KYC flow', () => {
    it('should navigate to WebView with correct params when onboardingStatus is AWAITING_INPUT', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.AwaitingInput,
      });

      render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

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
    });

    it('should include theme parameter in KYC URL', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.AwaitingInput,
      });

      render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalled();
      });

      const navigationCall = mockNavigate.mock.calls[0];
      expect(navigationCall[1].url).toMatch(/theme=(dark|light)/);
    });
  });

  describe('Onboarding status handling', () => {
    it('should not navigate when onboardingStatus is APPROVED', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.Approved,
      });

      render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

      // wait for the query to settle before checking nothing was navigated to
      expect(await screen.findByText('Your onboarding status is: Approved.')).toBeTruthy();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should not navigate when onboardingStatus is PROCESSING', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.Processing,
      });

      render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

      // wait for the query to settle before checking nothing was navigated to
      expect(await screen.findByText('Your onboarding status is: Processing.')).toBeTruthy();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should render properly when onboardingStatus is NOT_STARTED', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.NotStarted,
      });

      const { getByTestId } = render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

      await waitFor(() => {
        expect(getByTestId('RNE_BUTTON_WRAPPER')).toBeTruthy();
      });
    });
  });

  describe('Loading state', () => {
    it('shows a spinner and no name inputs while the query is pending', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.NotStarted,
      });

      render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

      expect(screen.UNSAFE_getByType(ActivityIndicator)).toBeTruthy();
      expect(screen.queryByPlaceholderText('First name')).toBeNull();
      expect(screen.queryByPlaceholderText('Last name')).toBeNull();

      expect(await screen.findByPlaceholderText('First name')).toBeTruthy();
      expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull();
    });
  });

  describe('Next button', () => {
    it('stays disabled until both first and last name are filled', async () => {
      currentMocks = generateFullOnboardingMock({
        onboardingStatus: OnboardingStatus.NotStarted,
      });

      render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

      const nextButton = () => screen.UNSAFE_getByType(GaloyPrimaryButton);

      const firstNameInput = await screen.findByPlaceholderText('First name');
      expect(nextButton().props.disabled).toBe(true);

      fireEvent.changeText(firstNameInput, 'Satoshi');
      expect(nextButton().props.disabled).toBe(true);

      fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Nakamoto');
      expect(nextButton().props.disabled).toBe(false);

      fireEvent.changeText(screen.getByPlaceholderText('First name'), '');
      expect(nextButton().props.disabled).toBe(true);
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

      render(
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

      render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );

      expect(await screen.findByPlaceholderText('First name')).toBeTruthy();
      expect(screen.getByPlaceholderText('Last name')).toBeTruthy();
    });
  });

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
      render(
        <ContextForScreen>
          <FullOnboardingFlowScreen />
        </ContextForScreen>,
      );
      fireEvent.changeText(await screen.findByPlaceholderText('First name'), 'Satoshi');
      fireEvent.changeText(screen.getByPlaceholderText('Last name'), 'Nakamoto');
      expect(screen.getByDisplayValue('Satoshi')).toBeTruthy();
      expect(screen.getByDisplayValue('Nakamoto')).toBeTruthy();
      await act(async () => {
        fireEvent.press(screen.getByText('Next'));
      });
    };

    it('asks the user to confirm the typed names, and cancelling starts nothing', async () => {
      currentMocks = [
        ...generateFullOnboardingMock({ onboardingStatus: OnboardingStatus.NotStarted }),
        kycMockForNames,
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
      currentMocks = [
        ...generateFullOnboardingMock({ onboardingStatus: OnboardingStatus.NotStarted }),
        kycMockForNames,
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
});
