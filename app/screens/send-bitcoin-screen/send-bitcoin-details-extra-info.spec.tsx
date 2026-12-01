import { WalletCurrency } from '@app/graphql/generated';
import type { AccountLevel } from '@app/graphql/level-context';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import {
  AmountInvalidReason,
  type AmountStatus,
  LimitType,
} from '@app/screens/send-bitcoin-screen/payment-details';
import { SendBitcoinDetailsExtraInfo } from '@app/screens/send-bitcoin-screen/send-bitcoin-details-extra-info';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockNavigate = jest.fn();
let mockFocusCallback: (() => void) | undefined;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
  useFocusEffect: (callback: () => void) => {
    mockFocusCallback = callback;
  },
}));

const mockFormatMoneyAmount = jest.fn(
  ({ moneyAmount }: { moneyAmount: { amount: number; currency: string } }) =>
    `${moneyAmount.amount} ${moneyAmount.currency}`,
);
jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ formatMoneyAmount: mockFormatMoneyAmount }),
}));

// Stand-in for the trial limits modal: exposes its props so the screen's wiring
// (visibility, close, and the before-submit hook) can be driven directly.
jest.mock('@app/components/upgrade-account-modal', () => {
  const { Text, TouchableOpacity, View } = jest.requireActual('react-native');
  return {
    TrialAccountLimitsModal: ({
      isVisible,
      closeModal,
      beforeSubmit,
    }: {
      isVisible: boolean;
      closeModal: () => void;
      beforeSubmit: () => void;
    }) => (
      <View>
        <Text>{isVisible ? 'limits-modal-visible' : 'limits-modal-hidden'}</Text>
        <TouchableOpacity accessibilityLabel="limits-modal-close" onPress={closeModal} />
        <TouchableOpacity accessibilityLabel="limits-modal-before-submit" onPress={beforeSubmit} />
      </View>
    ),
  };
});

loadLocale('en');
const LL = i18nObject('en');

const remainingLimit = { amount: 1500, currency: WalletCurrency.Usd, currencyCode: 'USD' };
const balance = { amount: 200, currency: WalletCurrency.Btc, currencyCode: 'BTC' };

const limitStatus: AmountStatus = {
  validAmount: false,
  invalidReason: AmountInvalidReason.InsufficientLimit,
  remainingLimit,
  limitType: LimitType.Withdrawal,
};

const renderExtraInfo = async (props: {
  errorMessage?: string;
  amountStatus: AmountStatus;
  currentLevel: AccountLevel;
}) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <SendBitcoinDetailsExtraInfo {...props} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const limitText = () => LL.SendBitcoinScreen.amountExceedsLimit({ limit: '1500 USD' });

describe('SendBitcoinDetailsExtraInfo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFocusCallback = undefined;
  });

  it('shows the error message ahead of any amount problem', async () => {
    await renderExtraInfo({
      errorMessage: 'Something failed',
      amountStatus: limitStatus,
      currentLevel: 'ZERO',
    });

    expect(screen.getByText('Something failed')).toBeTruthy();
    expect(screen.queryByText(limitText())).toBeNull();
    expect(screen.queryByText('limits-modal-hidden')).toBeNull();
  });

  it('renders nothing for a valid amount', async () => {
    await renderExtraInfo({ amountStatus: { validAmount: true }, currentLevel: 'ONE' });

    expect(screen.toJSON()).toBeNull();
  });

  it('renders nothing when no amount has been entered', async () => {
    await renderExtraInfo({
      amountStatus: { validAmount: false, invalidReason: AmountInvalidReason.NoAmount },
      currentLevel: 'ONE',
    });

    expect(screen.toJSON()).toBeNull();
  });

  it('shows the formatted balance when the amount exceeds it', async () => {
    await renderExtraInfo({
      amountStatus: {
        validAmount: false,
        invalidReason: AmountInvalidReason.InsufficientBalance,
        balance,
      },
      currentLevel: 'ONE',
    });

    expect(mockFormatMoneyAmount).toHaveBeenCalledWith({ moneyAmount: balance });
    expect(
      screen.getByText(LL.SendBitcoinScreen.amountExceed({ balance: '200 BTC' })),
    ).toBeTruthy();
  });

  describe('when the amount exceeds the account limit', () => {
    it('offers a level zero account to upgrade via the trial limits modal', async () => {
      await renderExtraInfo({ amountStatus: limitStatus, currentLevel: 'ZERO' });

      expect(mockFormatMoneyAmount).toHaveBeenCalledWith({ moneyAmount: remainingLimit });
      expect(screen.getByText(limitText())).toBeTruthy();
      expect(screen.getByText('limits-modal-hidden')).toBeTruthy();
      expect(screen.queryByText(LL.TransactionLimitsScreen.increaseLimits())).toBeNull();

      await fireEvent.press(screen.getByText(LL.SendBitcoinScreen.upgradeAccountToIncreaseLimit()));
      expect(screen.getByText('limits-modal-visible')).toBeTruthy();

      await fireEvent.press(screen.getByLabelText('limits-modal-close'));
      expect(screen.getByText('limits-modal-hidden')).toBeTruthy();
    });

    it('reopens the modal on refocus only after the modal started a submit', async () => {
      await renderExtraInfo({ amountStatus: limitStatus, currentLevel: 'ZERO' });

      await act(() => mockFocusCallback?.());
      expect(screen.getByText('limits-modal-hidden')).toBeTruthy();

      await fireEvent.press(screen.getByLabelText('limits-modal-before-submit'));
      await act(() => mockFocusCallback?.());
      expect(screen.getByText('limits-modal-visible')).toBeTruthy();

      // the reopen flag is consumed, so a later refocus after closing keeps it closed
      await fireEvent.press(screen.getByLabelText('limits-modal-close'));
      await act(() => mockFocusCallback?.());
      expect(screen.getByText('limits-modal-hidden')).toBeTruthy();
    });

    it('sends a level one account to full onboarding to increase limits', async () => {
      await renderExtraInfo({ amountStatus: limitStatus, currentLevel: 'ONE' });

      expect(screen.queryByText(LL.SendBitcoinScreen.upgradeAccountToIncreaseLimit())).toBeNull();

      await fireEvent.press(screen.getByText(LL.TransactionLimitsScreen.increaseLimits()));

      expect(mockNavigate).toHaveBeenCalledWith('fullOnboardingFlow');
    });

    it('offers no upgrade action to a level two account', async () => {
      await renderExtraInfo({ amountStatus: limitStatus, currentLevel: 'TWO' });

      expect(screen.getByText(limitText())).toBeTruthy();
      expect(screen.queryByText(LL.SendBitcoinScreen.upgradeAccountToIncreaseLimit())).toBeNull();
      expect(screen.queryByText(LL.TransactionLimitsScreen.increaseLimits())).toBeNull();
    });
  });
});
