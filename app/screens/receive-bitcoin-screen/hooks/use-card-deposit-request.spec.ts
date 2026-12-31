import {
  CardCollateralDepositIntentStatus,
  CardCollateralDepositMethod,
} from '@app/graphql/generated';
import { useCardDepositRequest } from '@app/screens/receive-bitcoin-screen/hooks/use-card-deposit-request';
import {
  Invoice,
  PaymentRequestState,
} from '@app/screens/receive-bitcoin-screen/payment/index.types';
import { CARD, DisplayCurrency } from '@app/types/amounts';
import { toastShow } from '@app/utils/toast';
import { act, renderHook } from '@testing-library/react-native';

const { Lightning, Onchain } = CardCollateralDepositMethod;

/** blink-card's mint and status, by deposit: the hook and its machine are real. */
const mockCreate = jest.fn();
const mockRead = jest.fn();
let mockStatuses: Record<string, string> = {};
jest.mock('@app/hooks/use-card-deposit-intent', () => ({
  useCardDepositIntentCreate: () => ({ create: mockCreate }),
  useCardDepositIntentStatus: (intentId: string | undefined) => {
    const status = intentId ? mockStatuses[intentId] : undefined;
    const readIntentId = status ? intentId : undefined;
    return {
      status,
      creditedSats: undefined,
      readIntentId,
      read: () => mockRead(intentId),
    };
  },
}));

/** Ten sats a cent, at the price the tests start from. */
const tenSatsPerCent = (moneyAmount: { amount: number }, toCurrency: string) => ({
  amount: moneyAmount.amount * 10,
  currency: toCurrency,
  currencyCode: toCurrency,
});
let mockHasPrice = true;
jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => ({
    convertMoneyAmount: mockHasPrice ? tenSatsPerCent : undefined,
  }),
}));
jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: ({ moneyAmount }: { moneyAmount: { amount: number } }) =>
      `${moneyAmount.amount} SAT`,
  }),
}));
jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        Deposit: {
          note: () => 'Card Balance Top-up',
          setAmount: () => 'Set an amount',
          crediting: () => 'Adding to your Card Balance',
          credited: ({ amount }: { amount: string }) => `${amount} added`,
          failed: () => 'Contact support',
          addressFailed: () => 'Could not load the address',
        },
        CardBalanceTransfer: {
          tooManyPending: () => 'Too many top-ups',
        },
      },
    },
  }),
}));
jest.mock('@app/utils/toast', () => ({ toastShow: jest.fn() }));

const TEN_CENTS = { amount: 10, currency: DisplayCurrency, currencyCode: 'USD' };
const TWENTY_CENTS = { ...TEN_CENTS, amount: 20 };
const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

/** blink-card mints each deposit under its own id: `LIGHTNING-1`, `ONCHAIN-2`... */
const mintEachTime = (expiresAt = () => inMinutes(60)) => {
  let mints = 0;
  mockCreate.mockImplementation(async (amountSats: number, method: string) => {
    mints += 1;
    return {
      intent: {
        intentId: `${method}-${mints}`,
        method,
        amountSats,
        destination: method === Onchain ? 'tb1qcard' : `lnbc${amountSats}`,
        expiresAt: expiresAt(),
      },
    };
  });
};

const methodsMinted = () => mockCreate.mock.calls.map(([, method]) => method);

/** What each mint asked blink-card for: its sats and its method. */
const mints = () => mockCreate.mock.calls.map(([sats, method]) => [sats, method]);

const renderRequest = () => renderHook(() => useCardDepositRequest());

/** Lets the mints and their answers run. */
const settle = async () => {
  for (let step = 0; step < 5; step += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

describe('useCardDepositRequest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    mockHasPrice = true;
    mockStatuses = {};
    mockRead.mockResolvedValue(undefined);
    mintEachTime();
  });

  it("waits for the price, since an amount can't be counted without it", async () => {
    mockHasPrice = false;

    expect((await renderRequest()).result.current).toBeNull();
  });

  it('pays into the Card Balance, with the note fixed and nothing minted before an amount', async () => {
    const { result } = await renderRequest();

    expect(result.current).toMatchObject({
      destination: CARD,
      memoChangeText: 'Card Balance Top-up',
      canSetMemo: false,
      amountPrompt: 'Set an amount',
      state: PaymentRequestState.Idle,
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('mints the invoice for the amount in sats, and shows it ready to pay', async () => {
    const { result } = await renderRequest();

    await act(() => result.current?.setAmount(TEN_CENTS));
    await settle();

    expect(mints()).toEqual([[100, Lightning]]);
    expect(result.current?.state).toBe(PaymentRequestState.Created);
    expect(result.current?.info?.data?.paymentRequest).toBe('lnbc100');
    expect(result.current?.settlementAmount?.amount).toBe(100);
  });

  it('mints the page shown first, one deposit at a time', async () => {
    const { result } = await renderRequest();

    await act(() => result.current?.onPageShown?.(true));
    await act(() => result.current?.setAmount(TEN_CENTS));
    await settle();

    expect(methodsMinted()).toEqual([Onchain, Lightning]);
    expect(result.current?.onchainAddress).toBe('tb1qcard');
    expect(result.current?.getOnchainCopyableFn?.()).toBe('bitcoin:tb1qcard?amount=0.000001');
  });

  it('mints no address for an amount set or edited after leaving its page', async () => {
    const { result } = await renderRequest();

    await act(() => result.current?.onPageShown?.(true));
    await act(() => result.current?.onPageShown?.(false));
    await act(() => result.current?.setAmount(TEN_CENTS));
    await settle();
    await act(() => result.current?.setAmount(TWENTY_CENTS));
    await settle();

    expect(methodsMinted()).toEqual([Lightning, Lightning]);
    expect(result.current?.onchainAddress).toBeUndefined();
  });

  it("drops a mint's answer that comes back after the amount changed", async () => {
    let answerFirst: (value: unknown) => void = () => undefined;
    mockCreate.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerFirst = resolve;
        }),
    );
    const { result } = await renderRequest();

    await act(() => result.current?.setAmount(TEN_CENTS));
    await settle();
    await act(() => result.current?.setAmount(TWENTY_CENTS));
    await settle();

    expect(mints()).toEqual([[100, Lightning]]);

    await act(async () => {
      answerFirst({
        intent: {
          intentId: 'LIGHTNING-old',
          method: Lightning,
          destination: 'lnbc-old',
          expiresAt: inMinutes(60),
        },
      });
    });
    await settle();

    expect(mints()).toEqual([
      [100, Lightning],
      [200, Lightning],
    ]);
    expect(result.current?.info?.data?.paymentRequest).toBe('lnbc200');
  });

  describe('a wait blink-card asks for', () => {
    beforeEach(() => jest.useFakeTimers());

    it('is waited, at least a second, and the mint is tried again', async () => {
      mockCreate.mockResolvedValueOnce({
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Wait', retryAfterSeconds: 0 },
      });
      const { result } = await renderRequest();

      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();
      expect(result.current?.state).toBe(PaymentRequestState.Loading);
      await act(async () => {
        jest.advanceTimersByTime(999);
      });
      expect(mockCreate).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      await settle();

      expect(mockCreate).toHaveBeenCalledTimes(2);
      expect(result.current?.state).toBe(PaymentRequestState.Created);
    });

    /** A step before the request, such as the app's own checks, may never hear the
     *  request was given up. */
    it('gives up at its deadline a mint that ignores being told to, and mints the edited amount', async () => {
      mockCreate.mockImplementationOnce(() => new Promise(() => {}));
      const { result } = await renderRequest();

      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();
      await act(() => result.current?.setAmount(TWENTY_CENTS));
      await settle();
      expect(mockCreate).toHaveBeenCalledTimes(1);

      await act(async () => {
        jest.advanceTimersByTime(30_000);
      });
      await settle();

      expect(mints().at(-1)).toEqual([200, Lightning]);
      expect(result.current?.state).toBe(PaymentRequestState.Created);
    });

    /** No other mint starts before one answers. */
    it('gives up a mint blink-card never answers, and mints the edited amount', async () => {
      mockCreate.mockImplementationOnce(
        (_amountSats: number, _method: string, context: { requestSignal: AbortSignal }) =>
          new Promise((resolve) => {
            context.requestSignal.addEventListener('abort', () =>
              resolve({ error: { message: 'Aborted' } }),
            );
          }),
      );
      const { result } = await renderRequest();

      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();
      await act(() => result.current?.setAmount(TWENTY_CENTS));
      await settle();
      expect(mockCreate).toHaveBeenCalledTimes(1);

      await act(async () => {
        jest.advanceTimersByTime(30_000);
      });
      await settle();

      expect(mints().at(-1)).toEqual([200, Lightning]);
      expect(result.current?.state).toBe(PaymentRequestState.Created);
    });

    /** blink-card's wait holds for the account, whatever the member does meanwhile. */
    it("mints nothing for an amount edit or the address page before it's over, then the page shown first", async () => {
      mockCreate.mockResolvedValueOnce({
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Wait', retryAfterSeconds: 20 },
      });
      const { result } = await renderRequest();

      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();
      await act(() => result.current?.setAmount(TWENTY_CENTS));
      await settle();
      await act(() => result.current?.onPageShown?.(true));
      await settle();
      await act(async () => {
        jest.advanceTimersByTime(19_999);
      });
      await settle();
      expect(mockCreate).toHaveBeenCalledTimes(1);

      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      await settle();
      await settle();

      expect(mints()).toEqual([
        [100, Lightning],
        [200, Onchain],
        [200, Lightning],
      ]);
    });

    it('mints nothing once a payment reached the other deposit', async () => {
      const { result, rerender } = await renderRequest();
      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();
      mockCreate.mockResolvedValueOnce({
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Wait', retryAfterSeconds: 30 },
      });
      await act(() => result.current?.onPageShown?.(true));
      await settle();

      mockStatuses['LIGHTNING-1'] = CardCollateralDepositIntentStatus.Processing;
      await rerender({});
      await act(async () => {
        jest.advanceTimersByTime(30_000);
      });
      await settle();

      expect(methodsMinted()).toEqual([Lightning, Onchain]);
      expect(result.current?.state).toBe(PaymentRequestState.Converting);
      expect(result.current?.onchainState).toBe(PaymentRequestState.Converting);
    });
  });

  describe('an invoice whose countdown ends', () => {
    it('reads blink-card before offering a new one, and shows a payment that landed in time', async () => {
      mintEachTime(() => inMinutes(-1));
      mockRead.mockResolvedValue({
        intentId: 'LIGHTNING-1',
        status: CardCollateralDepositIntentStatus.Consumed,
      });
      const { result } = await renderRequest();

      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();

      expect(mockRead).toHaveBeenCalledWith('LIGHTNING-1');
      expect(result.current?.state).toBe(PaymentRequestState.Paid);
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });

    it('offers a new invoice for the same amount once blink-card still has it waiting', async () => {
      mintEachTime(() => inMinutes(-1));
      mockRead.mockResolvedValue({
        intentId: 'LIGHTNING-1',
        status: CardCollateralDepositIntentStatus.Pending,
      });
      const { result } = await renderRequest();

      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();

      expect(result.current?.state).toBe(PaymentRequestState.Expired);
      expect(result.current?.info).toBeUndefined();

      mintEachTime();
      await act(() => result.current?.regenerateInvoice());
      await settle();

      expect(mints().at(-1)).toEqual([100, Lightning]);
      expect(result.current?.state).toBe(PaymentRequestState.Created);
    });

    /** The countdown reads zero for the last part of its last second. */
    it("reads again at the invoice's real end when a read just before it still has it waiting, then offers a new one", async () => {
      jest.useFakeTimers();
      mintEachTime(() => new Date(Date.now() + 500).toISOString());
      mockRead.mockResolvedValue({
        intentId: 'LIGHTNING-1',
        status: CardCollateralDepositIntentStatus.Pending,
      });
      const { result } = await renderRequest();

      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();

      expect(mockRead).toHaveBeenCalledTimes(1);
      expect(result.current?.state).toBe(PaymentRequestState.Loading);

      await act(async () => {
        jest.advanceTimersByTime(500);
      });
      await settle();

      expect(mockRead).toHaveBeenCalledTimes(2);
      expect(result.current?.state).toBe(PaymentRequestState.Expired);
      expect(typeof result.current?.regenerateInvoice).toBe('function');
    });

    /** blink-card read it waiting just before the end, a payment landed in time, and the
     *  answer reached the phone only after the end. */
    it('offers no new invoice on a waiting answer sent before the end, and shows the payment the read sent at the end finds', async () => {
      jest.useFakeTimers();
      mintEachTime(() => new Date(Date.now() + 500).toISOString());
      let answerLate: (read: unknown) => void = () => undefined;
      mockRead
        .mockReturnValueOnce(
          new Promise((resolve) => {
            answerLate = resolve;
          }),
        )
        .mockResolvedValue({
          intentId: 'LIGHTNING-1',
          status: CardCollateralDepositIntentStatus.Processing,
        });
      const { result } = await renderRequest();

      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();
      expect(mockRead).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(600);
      });
      await act(async () => {
        answerLate({
          intentId: 'LIGHTNING-1',
          status: CardCollateralDepositIntentStatus.Pending,
        });
      });
      expect(result.current?.state).not.toBe(PaymentRequestState.Expired);
      await act(async () => {
        jest.advanceTimersByTime(0);
      });
      await settle();

      expect(mockRead).toHaveBeenCalledTimes(2);
      expect(result.current?.state).toBe(PaymentRequestState.Converting);
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });

    /** The first expiry read went out in the last fraction of a second and never comes
     *  back, also when told to give up. */
    it('reads again past an expiry read that never answers, and shows what the next one finds', async () => {
      jest.useFakeTimers();
      mintEachTime(() => inMinutes(-1));
      mockRead.mockReturnValueOnce(new Promise(() => {})).mockResolvedValue({
        intentId: 'LIGHTNING-1',
        status: CardCollateralDepositIntentStatus.Processing,
      });
      const { result } = await renderRequest();

      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();
      expect(result.current?.state).toBe(PaymentRequestState.Loading);

      await act(async () => {
        jest.advanceTimersByTime(10_000);
      });
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      await settle();

      expect(mockRead).toHaveBeenCalledTimes(2);
      expect(result.current?.state).toBe(PaymentRequestState.Converting);
    });

    it("keeps reading while blink-card doesn't answer, offering nothing meanwhile", async () => {
      jest.useFakeTimers();
      mintEachTime(() => inMinutes(-1));
      mockRead.mockResolvedValueOnce(undefined).mockResolvedValue({
        intentId: 'LIGHTNING-1',
        status: CardCollateralDepositIntentStatus.Pending,
      });
      const { result } = await renderRequest();

      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();
      expect(result.current?.state).toBe(PaymentRequestState.Loading);

      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      await settle();

      expect(mockRead).toHaveBeenCalledTimes(2);
      expect(result.current?.state).toBe(PaymentRequestState.Expired);
    });
  });

  describe('once a payment arrives', () => {
    const renderPaid = async (status: string) => {
      const view = await renderRequest();
      await act(() => view.result.current?.setAmount(TEN_CENTS));
      await settle();
      mockStatuses['LIGHTNING-1'] = status;
      await view.rerender({});
      await settle();
      return view;
    };

    it('announces the credit once, however often the screen draws again', async () => {
      const { rerender } = await renderPaid(CardCollateralDepositIntentStatus.Consumed);
      await rerender({});
      await rerender({});

      expect(toastShow).toHaveBeenCalledTimes(1);
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'success', message: '100 SAT added' }),
      );
    });

    it('ignores an amount set by a handler from before it', async () => {
      const { result } = await renderRequest();
      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();
      const staleSetAmount = result.current?.setAmount;
      mockStatuses['LIGHTNING-1'] = CardCollateralDepositIntentStatus.Processing;
      await act(() => result.current?.onPageShown?.(false));
      await settle();

      await act(() => staleSetAmount?.(TWENTY_CENTS));
      await settle();

      expect(result.current?.settlementAmount?.amount).toBe(100);
      expect(mockCreate).toHaveBeenCalledTimes(1);
      expect(result.current?.canSetAmount).toBe(false);
    });

    /** blink-card's regular look at the deposit went out once it was crediting and never
     *  comes back. */
    describe('while blink-card credits it', () => {
      const CREDITING_READ_MS = 15_000;
      const wait = async (ms: number) => {
        await act(async () => {
          jest.advanceTimersByTime(ms);
        });
        await settle();
      };
      beforeEach(() => {
        jest.useFakeTimers();
      });

      it('reads the same deposit afresh and shows the credit once it lands, announced once', async () => {
        mockRead.mockResolvedValue({
          intentId: 'LIGHTNING-1',
          status: CardCollateralDepositIntentStatus.Consumed,
        });
        const { result, rerender } = await renderPaid(CardCollateralDepositIntentStatus.Processing);
        expect(result.current?.state).toBe(PaymentRequestState.Converting);
        expect(mockRead).not.toHaveBeenCalled();

        await wait(CREDITING_READ_MS);

        expect(mockRead).toHaveBeenCalledWith('LIGHTNING-1');
        expect(result.current?.state).toBe(PaymentRequestState.Paid);
        expect(result.current?.onchainState).toBe(PaymentRequestState.Paid);
        mockStatuses['LIGHTNING-1'] = CardCollateralDepositIntentStatus.Consumed;
        await rerender({});
        await settle();
        expect(toastShow).toHaveBeenCalledTimes(1);
        expect(mockCreate).toHaveBeenCalledTimes(1);
      });

      it('reads again past a fresh read that never answers, and stops once the credit lands', async () => {
        mockRead.mockReturnValueOnce(new Promise(() => {})).mockResolvedValue({
          intentId: 'LIGHTNING-1',
          status: CardCollateralDepositIntentStatus.Consumed,
        });
        const { result } = await renderPaid(CardCollateralDepositIntentStatus.Processing);

        await wait(CREDITING_READ_MS);
        await wait(10_000);
        expect(result.current?.state).toBe(PaymentRequestState.Converting);
        await wait(CREDITING_READ_MS);

        expect(mockRead).toHaveBeenCalledTimes(2);
        expect(result.current?.state).toBe(PaymentRequestState.Paid);
        await wait(CREDITING_READ_MS * 4);
        expect(mockRead).toHaveBeenCalledTimes(2);
        expect(toastShow).toHaveBeenCalledTimes(1);
      });

      it('keeps reading while blink-card still credits it', async () => {
        mockRead.mockResolvedValue({
          intentId: 'LIGHTNING-1',
          status: CardCollateralDepositIntentStatus.Processing,
        });
        const { result } = await renderPaid(CardCollateralDepositIntentStatus.Processing);

        await wait(CREDITING_READ_MS);
        await wait(CREDITING_READ_MS);

        expect(mockRead).toHaveBeenCalledTimes(2);
        expect(result.current?.state).toBe(PaymentRequestState.Converting);
        expect(toastShow).not.toHaveBeenCalled();
      });

      it('reads nothing afresh while the deposit only waits for a payment', async () => {
        const { result } = await renderRequest();
        await act(() => result.current?.setAmount(TEN_CENTS));
        await settle();

        await wait(CREDITING_READ_MS * 2);

        expect(result.current?.state).toBe(PaymentRequestState.Created);
        expect(mockRead).not.toHaveBeenCalled();
      });
    });

    it("closes both pages on a status this build doesn't know", async () => {
      const { result } = await renderPaid('SOMETHING_NEW');

      expect(result.current?.state).toBe(PaymentRequestState.Error);
      expect(result.current?.onchainState).toBe(PaymentRequestState.Error);
      expect(result.current?.errorMessage).toBe('Contact support');
      expect(result.current?.info).toBeUndefined();
      expect(result.current?.retryInvoice).toBeUndefined();
    });
  });

  describe('a refused mint', () => {
    it('is offered again for that deposit alone', async () => {
      mockCreate.mockResolvedValueOnce({
        error: { code: 'UNEXPECTED', message: 'Refused' },
      });
      const { result } = await renderRequest();
      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();

      expect(result.current?.state).toBe(PaymentRequestState.Error);
      expect(result.current?.retryOnchainAddress).toBeUndefined();
      await act(() => result.current?.retryInvoice?.());
      await settle();

      expect(methodsMinted()).toEqual([Lightning, Lightning]);
      expect(result.current?.state).toBe(PaymentRequestState.Created);
    });

    it("isn't offered while too many top-ups wait, and says so", async () => {
      mockCreate.mockResolvedValueOnce({
        error: { code: 'TOO_MANY_PENDING_DEPOSIT_INTENTS', message: 'Too many' },
      });
      const { result } = await renderRequest();
      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();

      expect(result.current?.retryInvoice).toBeUndefined();
      expect(result.current?.errorMessage).toBe('Too many top-ups');
    });

    it('reads a refused address as failed, with its own message', async () => {
      const { result } = await renderRequest();
      mockCreate.mockResolvedValueOnce({ error: { code: 'UNEXPECTED', message: 'No' } });
      await act(() => result.current?.onPageShown?.(true));
      await act(() => result.current?.setAmount(TEN_CENTS));
      await settle();

      expect(result.current?.onchainAddressFailed).toBe(true);
      expect(result.current?.onchainErrorMessage).toBe('Could not load the address');
      expect(typeof result.current?.retryOnchainAddress).toBe('function');
    });
  });

  it("names its type as the Lightning invoice, on the screen's first page", async () => {
    expect((await renderRequest()).result.current?.type).toBe(Invoice.Lightning);
  });
});
