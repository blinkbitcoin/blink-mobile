import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { ErrorMsgAction } from '@app/screens/send-bitcoin-screen/error-msg-action';
import { useReviewErrorSheet } from '@app/screens/send-bitcoin-screen/hooks/use-review-error-sheet';
import { toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import type { SendDustWarning } from '@app/types/payment';
import { SelfCustodialErrorCode } from '@app/types/sdk-error-code';
import { act, renderHook } from '@testing-library/react-native';

jest.mock('@app/i18n/i18n-react', () => {
  const { loadLocale: load } = jest.requireActual('@app/i18n/i18n-util.sync');
  const { i18nObject: make } = jest.requireActual('@app/i18n/i18n-util');
  load('en');
  const LL = make('en');
  return { useI18nContext: () => ({ LL }) };
});

jest.mock('@app/hooks', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: ({ moneyAmount }: { moneyAmount: { amount: number; currency: string } }) =>
      `${moneyAmount.amount} ${moneyAmount.currency}`,
  }),
}));

const mockChangeAmount = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/hooks/use-review-exits', () => ({
  useReviewExits: () => ({
    changeAmount: mockChangeAmount,
    actionButton: (action: string) => ({ primaryLabel: action, onPrimaryPress: jest.fn() }),
  }),
}));

loadLocale('en');
const LL = i18nObject('en');

const errorMsgActionFor = jest.fn(
  (_raw: string | undefined, outcome?: string): ErrorMsgAction =>
    outcome === 'failed' ? 'home' : 'tryAgain',
);

type Args = Parameters<typeof useReviewErrorSheet>[0];

const hidden: SendDustWarning = { status: 'hidden' };
const dust: SendDustWarning = {
  status: 'visible',
  remaining: toUsdMoneyAmount(3),
  remainingSats: toBtcMoneyAmount(30),
  minimum: toUsdMoneyAmount(5),
};

const base: Args = {
  paymentFailure: undefined,
  amountError: undefined,
  canSetAmount: true,
  isFeeFailed: false,
  feeErrorCode: undefined,
  feeErrorText: 'The fee could not be worked out',
  dustWarning: hidden,
  errorMsgActionFor,
  hasAttemptedSend: false,
};

const renderSheet = (args: Partial<Args> = {}) =>
  renderHook((props: Args) => useReviewErrorSheet(props), {
    initialProps: { ...base, ...args },
  });

describe('useReviewErrorSheet', () => {
  beforeEach(() => jest.clearAllMocks());

  it('stays closed while nothing is wrong', async () => {
    const { result } = await renderSheet();

    expect(result.current.isVisible).toBe(false);
    expect(result.current.dustSweepText).toBeUndefined();
    expect(result.current.changeAmount).toBe(mockChangeAmount);
  });

  it('opens for a send failure, with its own action', async () => {
    const { result } = await renderSheet({
      paymentFailure: { message: 'It may still land', action: 'home' },
      amountError: 'Over the balance',
    });

    expect(result.current).toMatchObject({
      isVisible: true,
      title: LL.SendBitcoinScreen.problemSheetTitle(),
      message: 'It may still land',
      button: { primaryLabel: 'home' },
    });
  });

  it.each([
    [true, 'changeAmount'],
    [false, 'tryAgain'],
  ])('offers a total over the balance %s -> %s', async (canSetAmount, action) => {
    const { result } = await renderSheet({ amountError: 'Over the balance', canSetAmount });

    expect(result.current.message).toBe('Over the balance');
    expect(result.current.button.primaryLabel).toBe(action);
  });

  it('opens for a classified self-custodial fee failure, judged by whether a send was tried', async () => {
    const failed = {
      isFeeFailed: true,
      feeErrorCode: SelfCustodialErrorCode.InsufficientFunds,
    };
    const { result, rerender } = await renderSheet(failed);

    expect(result.current.isVisible).toBe(true);
    expect(result.current.message).toBe(base.feeErrorText);
    expect(errorMsgActionFor).toHaveBeenLastCalledWith(
      SelfCustodialErrorCode.InsufficientFunds,
      'notSent',
    );

    await rerender({ ...base, ...failed, hasAttemptedSend: true });
    expect(errorMsgActionFor).toHaveBeenLastCalledWith(
      SelfCustodialErrorCode.InsufficientFunds,
      'failed',
    );
  });

  it('leaves a custodial fee failure inline', async () => {
    const { result } = await renderSheet({ isFeeFailed: true, feeErrorCode: 'raw server text' });

    expect(result.current.isVisible).toBe(false);
  });

  it('shows the dust sweep as a notice to acknowledge, and keeps its text as it closes', async () => {
    const { result, rerender } = await renderSheet({ dustWarning: dust });
    const text = result.current.dustSweepText;

    expect(text).toContain('3 USD');
    expect(result.current).toMatchObject({
      isVisible: true,
      title: LL.SendBitcoinConfirmationScreen.dustSweepSheetTitle(),
      message: text,
      button: { primaryLabel: LL.common.okay() },
    });

    await act(() => result.current.button.onPrimaryPress());
    expect(result.current.isVisible).toBe(false);

    await rerender({ ...base, dustWarning: hidden });
    expect(result.current.isVisible).toBe(false);
    expect(result.current.dustSweepText).toBeUndefined();
    expect(result.current.message).toBe(text);
  });

  it('stays dismissed for the same error and opens again for a new one', async () => {
    const failure = { message: 'It failed', action: 'home' as const };
    const { result, rerender } = await renderSheet({ paymentFailure: failure });

    await act(() => result.current.dismiss());
    expect(result.current.isVisible).toBe(false);

    await rerender({ ...base, paymentFailure: failure });
    expect(result.current.isVisible).toBe(false);

    await rerender({ ...base, paymentFailure: { ...failure } });
    expect(result.current.isVisible).toBe(true);
  });
});
