import { WalletCurrency } from '@app/graphql/generated';
import theme from '@app/rne-theme/theme';
import {
  AmountInvalidReason,
  type AmountStatus,
  LimitType,
} from '@app/screens/send-bitcoin-screen/payment-details';
import { SendBitcoinDetailsExtraInfo } from '@app/screens/send-bitcoin-screen/send-bitcoin-details-extra-info';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

const mockNavigate = jest.fn();

/** The buttons render for real inside probes that record the props they were given:
 *  Test Renderer exposes host elements only. */
const mockTertiaryButtonProps = jest.fn();
jest.mock('@app/components/atomic/blink-tertiary-button', () => {
  const actual = jest.requireActual('@app/components/atomic/blink-tertiary-button');
  const { createElement } = jest.requireActual('react');
  return {
    ...actual,
    BlinkTertiaryButton: (props: Record<string, unknown>) => {
      mockTertiaryButtonProps(props);
      return createElement(actual.BlinkTertiaryButton, props);
    },
  };
});
const mockPrimaryButtonProps = jest.fn();
jest.mock('@app/components/atomic/blink-primary-button', () => {
  const actual = jest.requireActual('@app/components/atomic/blink-primary-button');
  const { createElement } = jest.requireActual('react');
  return {
    ...actual,
    BlinkPrimaryButton: (props: Record<string, unknown>) => {
      mockPrimaryButtonProps(props);
      return createElement(actual.BlinkPrimaryButton, props);
    },
  };
});

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
  useFocusEffect: jest.fn(),
}));

jest.mock('@app/components/upgrade-account-modal', () => ({
  TrialAccountLimitsModal: () => null,
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ formatMoneyAmount: () => '$418.90' }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      SendBitcoinScreen: {
        amountExceedsLimit: ({ limit }: { limit: string }) =>
          `Amount exceeds your remaining daily limit of ${limit}`,
        upgradeAccountToIncreaseLimit: () => 'Upgrade your account',
      },
      TransactionLimitsScreen: { increaseLimits: () => 'Increase your limits' },
    },
  }),
}));

const overLimit: AmountStatus = {
  validAmount: false,
  invalidReason: AmountInvalidReason.InsufficientLimit,
  remainingLimit: { amount: 41890, currency: WalletCurrency.Usd, currencyCode: 'USD' },
  limitType: LimitType.Withdrawal,
};

const renderOverLimit = () =>
  render(
    <ThemeProvider theme={theme}>
      <SendBitcoinDetailsExtraInfo amountStatus={overLimit} currentLevel="ONE" />
    </ThemeProvider>,
  );

describe('SendBitcoinDetailsExtraInfo over the daily limit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('offers Increase your limits as a tertiary action, not a second CTA', async () => {
    await renderOverLimit();

    expect(mockTertiaryButtonProps).toHaveBeenCalled();
    const increaseLimits = mockTertiaryButtonProps.mock.lastCall?.[0];

    expect(mockPrimaryButtonProps).not.toHaveBeenCalled();
    expect(increaseLimits.clear).toBe(true);
    expect(StyleSheet.flatten(increaseLimits.containerStyle).marginBottom).toBe(10);
  });

  it('opens the onboarding flow from Increase your limits', async () => {
    await renderOverLimit();

    await fireEvent.press(screen.getByText('Increase your limits'));

    expect(mockNavigate).toHaveBeenCalledWith('fullOnboardingFlow');
  });
});
