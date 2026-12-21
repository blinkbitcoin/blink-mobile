import { PayoutSpeed, WalletCurrency } from '@app/graphql/generated';
import {
  type ConvertMoneyAmount,
  type GetFeeParams,
  OnchainFeeQuote,
  type PaymentDetail,
  type SendPaymentMutationParams,
} from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import {
  type CreateAmountOnchainPaymentDetailsParams,
  type CreateNoAmountOnchainPaymentDetailsParams,
  createAmountOnchainPaymentDetails,
  createNoAmountOnchainPaymentDetails,
} from '@app/screens/send-bitcoin-screen/payment-details/onchain';
import { toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import { PaymentType } from '@blinkbitcoin/blink-client';

const sameCurrencyConvert: ConvertMoneyAmount = (amount, currency) => ({
  amount: amount.amount,
  currency,
  currencyCode: currency,
});

// Keeps the BTC denomination whatever the target, so a USD wallet sees a BTC settlement
const keepBtcConvert = ((amount) => ({
  amount: amount.amount,
  currency: WalletCurrency.Btc,
  currencyCode: WalletCurrency.Btc,
})) as ConvertMoneyAmount;

const btcWallet = { currency: WalletCurrency.Btc, id: 'btc-wallet' };
const usdWallet = { currency: WalletCurrency.Usd, id: 'usd-wallet' };

const getFeeMocks = () =>
  ({
    lnInvoiceFeeProbe: jest.fn(),
    lnInvoiceSendAllFeeProbe: jest.fn(),
    walletBalanceSats: jest.fn().mockResolvedValue(undefined),
    lnUsdInvoiceFeeProbe: jest.fn(),
    lnNoAmountInvoiceFeeProbe: jest.fn(),
    lnNoAmountUsdInvoiceFeeProbe: jest.fn(),
    onChainTxFee: jest.fn(),
    onChainUsdTxFee: jest.fn(),
    onChainUsdTxFeeAsBtcDenominated: jest.fn(),
  }) satisfies GetFeeParams;

const sendMocks = () =>
  ({
    lnInvoicePaymentSend: jest.fn(),
    lnInvoicePaymentSendAll: jest.fn(),
    lnNoAmountInvoicePaymentSend: jest.fn(),
    lnNoAmountUsdInvoicePaymentSend: jest.fn(),
    onChainPaymentSend: jest.fn(),
    onChainUsdPaymentSend: jest.fn(),
    onChainPaymentSendAll: jest.fn(),
    onChainUsdPaymentSendAsBtcDenominated: jest.fn(),
    intraLedgerPaymentSend: jest.fn(),
    intraLedgerUsdPaymentSend: jest.fn(),
  }) satisfies SendPaymentMutationParams;

const fees = <T extends WalletCurrency>(detail: PaymentDetail<T>) => {
  if (!detail.canGetFee) throw new Error('expected getFee');
  return detail.getFee;
};

const sender = <T extends WalletCurrency>(detail: PaymentDetail<T>) => {
  if (!detail.canSendPayment) throw new Error('expected sendPaymentMutation');
  return detail.sendPaymentMutation;
};

const payload = { status: 'SUCCESS', errors: [], transaction: { id: 'tx' } };

describe('createNoAmountOnchainPaymentDetails', () => {
  const base: CreateNoAmountOnchainPaymentDetailsParams<WalletCurrency> = {
    address: 'bc1qaddress',
    convertMoneyAmount: sameCurrencyConvert,
    sendingWalletDescriptor: btcWallet,
    unitOfAccountAmount: toBtcMoneyAmount(1000),
  };

  it('builds the shared fields with fast speed and a fresh key holder by default', () => {
    const detail = createNoAmountOnchainPaymentDetails(base);

    expect(detail).toEqual(
      expect.objectContaining({
        destination: 'bc1qaddress',
        settlementAmount: toBtcMoneyAmount(1000),
        settlementAmountIsEstimated: false,
        unitOfAccountAmount: toBtcMoneyAmount(1000),
        paymentType: PaymentType.Onchain,
        payoutSpeed: PayoutSpeed.Fast,
        canSetAmount: true,
        canSendMax: true,
        canSetMemo: true,
        memo: undefined,
        isSendingMax: undefined,
        feeQuote: OnchainFeeQuote.Btc,
        idempotencyKeyRef: {},
      }),
    );
  });

  it('keeps a given key holder, payout speed and sender memo', () => {
    const keyRef = { current: 'key-1' };
    const detail = createNoAmountOnchainPaymentDetails({
      ...base,
      idempotencyKeyRef: keyRef,
      payoutSpeed: PayoutSpeed.Slow,
      senderSpecifiedMemo: 'sender memo',
    });

    expect(detail.idempotencyKeyRef).toBe(keyRef);
    expect(detail.payoutSpeed).toBe(PayoutSpeed.Slow);
    expect(detail.memo).toBe('sender memo');
  });

  it('prefers the destination memo and forbids setting another', () => {
    const detail = createNoAmountOnchainPaymentDetails({
      ...base,
      destinationSpecifiedMemo: 'dest memo',
      senderSpecifiedMemo: 'sender memo',
    });

    expect(detail.memo).toBe('dest memo');
    expect(detail.canSetMemo).toBe(false);
    expect(detail.setMemo).toBeUndefined();
  });

  it('cannot send or quote a fee for a zero amount', () => {
    const detail = createNoAmountOnchainPaymentDetails({
      ...base,
      unitOfAccountAmount: toBtcMoneyAmount(0),
    });

    expect(detail.canSendPayment).toBe(false);
    expect(detail.canGetFee).toBe(false);
    expect(detail.sendPaymentMutation).toBeUndefined();
    expect(detail.getFee).toBeUndefined();
    expect(detail.feeQuote).toBeUndefined();
  });

  describe('sending max', () => {
    it('quotes the btc fee and sends everything from a btc wallet', async () => {
      const detail = createNoAmountOnchainPaymentDetails({
        ...base,
        isSendingMax: true,
        senderSpecifiedMemo: 'all of it',
      });
      expect(detail.feeQuote).toBe(OnchainFeeQuote.Btc);
      expect(detail.isSendingMax).toBe(true);

      const feeFns = getFeeMocks();
      feeFns.onChainTxFee.mockResolvedValue({ data: { onChainTxFee: { amount: 42 } } });
      await expect(fees(detail)(feeFns)).resolves.toEqual({
        amount: toBtcMoneyAmount(42),
      });
      expect(feeFns.onChainTxFee).toHaveBeenCalledWith({
        variables: {
          walletId: 'btc-wallet',
          speed: PayoutSpeed.Fast,
          address: 'bc1qaddress',
          amount: 1000,
        },
      });

      const send = sendMocks();
      send.onChainPaymentSendAll.mockResolvedValue({
        data: { onChainPaymentSendAll: payload },
      });
      await expect(sender(detail)(send)).resolves.toEqual(payload);
      expect(send.onChainPaymentSendAll).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: 'btc-wallet',
            speed: PayoutSpeed.Fast,
            address: 'bc1qaddress',
            memo: 'all of it',
          },
        },
      });
    });

    it('passes through a missing btc fee and a missing send-all result', async () => {
      const detail = createNoAmountOnchainPaymentDetails({ ...base, isSendingMax: true });

      const feeFns = getFeeMocks();
      feeFns.onChainTxFee.mockResolvedValue({ data: undefined });
      await expect(fees(detail)(feeFns)).resolves.toEqual({ amount: undefined });

      const send = sendMocks();
      send.onChainPaymentSendAll.mockResolvedValue({ data: undefined });
      await expect(sender(detail)(send)).resolves.toEqual({
        status: undefined,
        errors: undefined,
        transaction: undefined,
      });
    });

    it('quotes the usd fee from a usd wallet', async () => {
      const detail = createNoAmountOnchainPaymentDetails({
        ...base,
        sendingWalletDescriptor: usdWallet,
        unitOfAccountAmount: toUsdMoneyAmount(500),
        isSendingMax: true,
      });
      expect(detail.feeQuote).toBe(OnchainFeeQuote.Usd);
      expect(detail.settlementAmountIsEstimated).toBe(true);

      const feeFns = getFeeMocks();
      feeFns.onChainUsdTxFee.mockResolvedValue({
        data: { onChainUsdTxFee: { amount: 7 } },
      });
      await expect(fees(detail)(feeFns)).resolves.toEqual({
        amount: toUsdMoneyAmount(7),
      });
      expect(feeFns.onChainUsdTxFee).toHaveBeenCalledWith({
        variables: {
          walletId: 'usd-wallet',
          speed: PayoutSpeed.Fast,
          address: 'bc1qaddress',
          amount: 500,
        },
      });

      feeFns.onChainUsdTxFee.mockResolvedValue({ data: undefined });
      await expect(fees(detail)(feeFns)).resolves.toEqual({ amount: undefined });
    });

    it('returns a null fee for a wallet currency it does not know', async () => {
      const detail = createNoAmountOnchainPaymentDetails({
        ...base,
        sendingWalletDescriptor: {
          id: 'odd',
          currency: 'EUR' as WalletCurrency,
        },
        isSendingMax: true,
      });
      expect(detail.feeQuote).toBe(OnchainFeeQuote.Usd);

      const feeFns = getFeeMocks();
      await expect(fees(detail)(feeFns)).resolves.toEqual({ amount: null });
      expect(feeFns.onChainTxFee).not.toHaveBeenCalled();
      expect(feeFns.onChainUsdTxFee).not.toHaveBeenCalled();
    });
  });

  describe('btc wallet with an amount', () => {
    const detail = createNoAmountOnchainPaymentDetails({
      ...base,
      payoutSpeed: PayoutSpeed.Medium,
      senderSpecifiedMemo: 'memo',
    });

    it('quotes the fee in btc', async () => {
      expect(detail.feeQuote).toBe(OnchainFeeQuote.Btc);
      const feeFns = getFeeMocks();
      feeFns.onChainTxFee.mockResolvedValueOnce({ data: { onChainTxFee: { amount: 9 } } });
      await expect(fees(detail)(feeFns)).resolves.toEqual({
        amount: toBtcMoneyAmount(9),
      });
      expect(feeFns.onChainTxFee).toHaveBeenCalledWith({
        variables: {
          walletId: 'btc-wallet',
          speed: PayoutSpeed.Medium,
          address: 'bc1qaddress',
          amount: 1000,
        },
      });

      feeFns.onChainTxFee.mockResolvedValueOnce({ data: undefined });
      await expect(fees(detail)(feeFns)).resolves.toEqual({ amount: undefined });
    });

    it('sends and reports the mempool arrival estimate of an onchain settlement', async () => {
      const send = sendMocks();
      const transaction = {
        id: 'tx',
        settlementVia: {
          __typename: 'SettlementViaOnChain',
          arrivalInMempoolEstimatedAt: 1700000000,
        },
      };
      send.onChainPaymentSend.mockResolvedValue({
        data: { onChainPaymentSend: { status: 'PENDING', errors: [], transaction } },
      });

      await expect(sender(detail)(send)).resolves.toEqual({
        status: 'PENDING',
        errors: [],
        transaction,
        extraInfo: { arrivalAtMempoolEstimate: 1700000000 },
      });
      expect(send.onChainPaymentSend).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: 'btc-wallet',
            speed: PayoutSpeed.Medium,
            address: 'bc1qaddress',
            amount: 1000,
            memo: 'memo',
          },
        },
      });
    });

    it('leaves the estimate out when the onchain settlement has none', async () => {
      const send = sendMocks();
      send.onChainPaymentSend.mockResolvedValue({
        data: {
          onChainPaymentSend: {
            status: 'PENDING',
            errors: [],
            transaction: {
              settlementVia: {
                __typename: 'SettlementViaOnChain',
                arrivalInMempoolEstimatedAt: null,
              },
            },
          },
        },
      });

      const result = await sender(detail)(send);
      expect(result.extraInfo).toEqual({ arrivalAtMempoolEstimate: undefined });
    });

    it('leaves the estimate out for a non-onchain settlement or no data', async () => {
      const send = sendMocks();
      send.onChainPaymentSend.mockResolvedValueOnce({
        data: {
          onChainPaymentSend: {
            status: 'SUCCESS',
            errors: [],
            transaction: { settlementVia: { __typename: 'SettlementViaIntraLedger' } },
          },
        },
      });
      expect((await sender(detail)(send)).extraInfo).toEqual({
        arrivalAtMempoolEstimate: undefined,
      });

      send.onChainPaymentSend.mockResolvedValueOnce({ data: undefined });
      await expect(sender(detail)(send)).resolves.toEqual({
        status: undefined,
        errors: undefined,
        transaction: undefined,
        extraInfo: { arrivalAtMempoolEstimate: undefined },
      });
    });
  });

  describe('usd wallet with a usd settlement', () => {
    const detail = createNoAmountOnchainPaymentDetails({
      ...base,
      sendingWalletDescriptor: usdWallet,
      unitOfAccountAmount: toUsdMoneyAmount(250),
      senderSpecifiedMemo: 'dropped',
    });

    it('quotes the fee in usd', async () => {
      expect(detail.feeQuote).toBe(OnchainFeeQuote.Usd);
      const feeFns = getFeeMocks();
      feeFns.onChainUsdTxFee.mockResolvedValueOnce({
        data: { onChainUsdTxFee: { amount: 3 } },
      });
      await expect(fees(detail)(feeFns)).resolves.toEqual({
        amount: toUsdMoneyAmount(3),
      });
      expect(feeFns.onChainUsdTxFee).toHaveBeenCalledWith({
        variables: {
          walletId: 'usd-wallet',
          speed: PayoutSpeed.Fast,
          address: 'bc1qaddress',
          amount: 250,
        },
      });
      feeFns.onChainUsdTxFee.mockResolvedValueOnce({ data: undefined });
      await expect(fees(detail)(feeFns)).resolves.toEqual({ amount: undefined });
    });

    it('sends without the memo', async () => {
      const send = sendMocks();
      send.onChainUsdPaymentSend.mockResolvedValueOnce({
        data: { onChainUsdPaymentSend: payload },
      });
      await expect(sender(detail)(send)).resolves.toEqual(payload);
      // The sender memo is not sent with the USD onchain mutation.
      expect(send.onChainUsdPaymentSend).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: 'usd-wallet',
            speed: PayoutSpeed.Fast,
            address: 'bc1qaddress',
            amount: 250,
          },
        },
      });

      send.onChainUsdPaymentSend.mockResolvedValueOnce({ data: undefined });
      await expect(sender(detail)(send)).resolves.toEqual({
        status: undefined,
        errors: undefined,
        transaction: undefined,
      });
    });
  });

  describe('usd wallet with a btc-denominated settlement', () => {
    const detail = createNoAmountOnchainPaymentDetails({
      ...base,
      convertMoneyAmount: keepBtcConvert,
      sendingWalletDescriptor: usdWallet,
      unitOfAccountAmount: toBtcMoneyAmount(800),
    });

    it('quotes the fee as btc denominated', async () => {
      expect(detail.feeQuote).toBe(OnchainFeeQuote.UsdAsBtcDenominated);
      const feeFns = getFeeMocks();
      feeFns.onChainUsdTxFeeAsBtcDenominated.mockResolvedValueOnce({
        data: { onChainUsdTxFeeAsBtcDenominated: { amount: 11 } },
      });
      await expect(fees(detail)(feeFns)).resolves.toEqual({
        amount: toUsdMoneyAmount(11),
      });
      expect(feeFns.onChainUsdTxFeeAsBtcDenominated).toHaveBeenCalledWith({
        variables: {
          walletId: 'usd-wallet',
          speed: PayoutSpeed.Fast,
          address: 'bc1qaddress',
          amount: 800,
        },
      });
      feeFns.onChainUsdTxFeeAsBtcDenominated.mockResolvedValueOnce({ data: undefined });
      await expect(fees(detail)(feeFns)).resolves.toEqual({ amount: undefined });
    });

    it('sends as btc denominated', async () => {
      const send = sendMocks();
      send.onChainUsdPaymentSendAsBtcDenominated.mockResolvedValueOnce({
        data: { onChainUsdPaymentSendAsBtcDenominated: payload },
      });
      await expect(sender(detail)(send)).resolves.toEqual(payload);
      expect(send.onChainUsdPaymentSendAsBtcDenominated).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: 'usd-wallet',
            speed: PayoutSpeed.Fast,
            address: 'bc1qaddress',
            amount: 800,
          },
        },
      });

      send.onChainUsdPaymentSendAsBtcDenominated.mockResolvedValueOnce({
        data: undefined,
      });
      await expect(sender(detail)(send)).resolves.toEqual({
        status: undefined,
        errors: undefined,
        transaction: undefined,
      });
    });
  });

  describe('setters', () => {
    const keyRef = { current: 'kept' };
    const detail = createNoAmountOnchainPaymentDetails({
      ...base,
      idempotencyKeyRef: keyRef,
    });

    it('setAmount rebuilds with a new amount, not sending max by default, and a new key', () => {
      if (!detail.canSetAmount) throw new Error('expected setAmount');
      const next = detail.setAmount(toBtcMoneyAmount(2000));
      expect(next.unitOfAccountAmount).toEqual(toBtcMoneyAmount(2000));
      expect(next.isSendingMax).toBe(false);
      expect(next.idempotencyKeyRef).not.toBe(keyRef);

      const max = detail.setAmount(toBtcMoneyAmount(2000), true);
      expect(max.isSendingMax).toBe(true);
    });

    it('setMemo keeps the key and sets the sender memo', () => {
      if (!detail.canSetMemo) throw new Error('expected setMemo');
      const next = detail.setMemo('new memo');
      expect(next.memo).toBe('new memo');
      expect(next.idempotencyKeyRef).toBe(keyRef);
    });

    it('setMemo shares a freshly minted key holder too', () => {
      const fresh = createNoAmountOnchainPaymentDetails(base);
      if (!fresh.canSetMemo) throw new Error('expected setMemo');
      expect(fresh.setMemo('m').idempotencyKeyRef).toBe(fresh.idempotencyKeyRef);
    });

    it('setConvertMoneyAmount keeps the key and uses the new converter', () => {
      const next = detail.setConvertMoneyAmount(keepBtcConvert);
      expect(next.convertMoneyAmount).toBe(keepBtcConvert);
      expect(next.idempotencyKeyRef).toBe(keyRef);
    });

    it('setSendingWalletDescriptor switches the wallet and drops the key', () => {
      const next = detail.setSendingWalletDescriptor(usdWallet);
      expect(next.sendingWalletDescriptor).toBe(usdWallet);
      expect(next.idempotencyKeyRef).not.toBe(keyRef);
      expect(next.idempotencyKeyRef).toEqual({});
    });

    it('setPayoutSpeed keeps the key and changes the speed', () => {
      if (!detail.setPayoutSpeed) throw new Error('expected setPayoutSpeed');
      const next = detail.setPayoutSpeed(PayoutSpeed.Slow);
      expect(next.payoutSpeed).toBe(PayoutSpeed.Slow);
      expect(next.idempotencyKeyRef).toBe(keyRef);
    });
  });
});

describe('createAmountOnchainPaymentDetails', () => {
  const base: CreateAmountOnchainPaymentDetailsParams<WalletCurrency> = {
    address: 'bc1qfixed',
    destinationSpecifiedAmount: toBtcMoneyAmount(3000),
    convertMoneyAmount: sameCurrencyConvert,
    sendingWalletDescriptor: btcWallet,
  };

  it('builds the shared fields from the destination amount', () => {
    const detail = createAmountOnchainPaymentDetails(base);
    expect(detail).toEqual(
      expect.objectContaining({
        destination: 'bc1qfixed',
        destinationSpecifiedAmount: toBtcMoneyAmount(3000),
        settlementAmount: toBtcMoneyAmount(3000),
        settlementAmountIsEstimated: false,
        unitOfAccountAmount: toBtcMoneyAmount(3000),
        canSetAmount: false,
        canSetMemo: true,
        memo: undefined,
        paymentType: PaymentType.Onchain,
        payoutSpeed: PayoutSpeed.Fast,
        feeQuote: OnchainFeeQuote.Btc,
        canSendPayment: true,
        canGetFee: true,
        idempotencyKeyRef: {},
      }),
    );
  });

  it('prefers the destination memo and forbids setting another', () => {
    const detail = createAmountOnchainPaymentDetails({
      ...base,
      destinationSpecifiedMemo: 'dest',
      senderSpecifiedMemo: 'sender',
    });
    expect(detail.memo).toBe('dest');
    expect(detail.canSetMemo).toBe(false);
    expect(detail.setMemo).toBeUndefined();
  });

  describe('btc wallet', () => {
    const detail = createAmountOnchainPaymentDetails({
      ...base,
      payoutSpeed: PayoutSpeed.Slow,
      senderSpecifiedMemo: 'rent',
    });

    it('quotes the fee in btc', async () => {
      const feeFns = getFeeMocks();
      feeFns.onChainTxFee.mockResolvedValueOnce({ data: { onChainTxFee: { amount: 5 } } });
      await expect(fees(detail)(feeFns)).resolves.toEqual({
        amount: toBtcMoneyAmount(5),
      });
      expect(feeFns.onChainTxFee).toHaveBeenCalledWith({
        variables: {
          walletId: 'btc-wallet',
          speed: PayoutSpeed.Slow,
          address: 'bc1qfixed',
          amount: 3000,
        },
      });
      feeFns.onChainTxFee.mockResolvedValueOnce({ data: undefined });
      await expect(fees(detail)(feeFns)).resolves.toEqual({ amount: undefined });
    });

    it('sends with the memo and reports only status and errors', async () => {
      const send = sendMocks();
      send.onChainPaymentSend.mockResolvedValueOnce({
        data: { onChainPaymentSend: payload },
      });
      await expect(sender(detail)(send)).resolves.toEqual({
        status: 'SUCCESS',
        errors: [],
      });
      expect(send.onChainPaymentSend).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: 'btc-wallet',
            speed: PayoutSpeed.Slow,
            address: 'bc1qfixed',
            amount: 3000,
            memo: 'rent',
          },
        },
      });
      send.onChainPaymentSend.mockResolvedValueOnce({ data: undefined });
      await expect(sender(detail)(send)).resolves.toEqual({
        status: undefined,
        errors: undefined,
      });
    });
  });

  describe('usd wallet', () => {
    const usdConvert: ConvertMoneyAmount = (amount, currency) => ({
      amount: amount.amount * 2,
      currency,
      currencyCode: currency,
    });
    const detail = createAmountOnchainPaymentDetails({
      ...base,
      convertMoneyAmount: usdConvert,
      sendingWalletDescriptor: usdWallet,
    });

    it('estimates the settlement and quotes the fee on the btc amount', async () => {
      expect(detail.settlementAmountIsEstimated).toBe(true);
      expect(detail.settlementAmount).toEqual(toUsdMoneyAmount(6000));
      expect(detail.feeQuote).toBe(OnchainFeeQuote.UsdAsBtcDenominated);

      const feeFns = getFeeMocks();
      feeFns.onChainUsdTxFeeAsBtcDenominated.mockResolvedValueOnce({
        data: { onChainUsdTxFeeAsBtcDenominated: { amount: 4 } },
      });
      await expect(fees(detail)(feeFns)).resolves.toEqual({
        amount: toUsdMoneyAmount(4),
      });
      expect(feeFns.onChainUsdTxFeeAsBtcDenominated).toHaveBeenCalledWith({
        variables: {
          walletId: 'usd-wallet',
          speed: PayoutSpeed.Fast,
          address: 'bc1qfixed',
          amount: 3000,
        },
      });
      feeFns.onChainUsdTxFeeAsBtcDenominated.mockResolvedValueOnce({ data: undefined });
      await expect(fees(detail)(feeFns)).resolves.toEqual({ amount: undefined });
    });

    it('sends the btc amount', async () => {
      const send = sendMocks();
      send.onChainUsdPaymentSendAsBtcDenominated.mockResolvedValueOnce({
        data: { onChainUsdPaymentSendAsBtcDenominated: payload },
      });
      await expect(sender(detail)(send)).resolves.toEqual({
        status: 'SUCCESS',
        errors: [],
      });
      expect(send.onChainUsdPaymentSendAsBtcDenominated).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: 'usd-wallet',
            speed: PayoutSpeed.Fast,
            address: 'bc1qfixed',
            amount: 3000,
          },
        },
      });
      send.onChainUsdPaymentSendAsBtcDenominated.mockResolvedValueOnce({
        data: undefined,
      });
      await expect(sender(detail)(send)).resolves.toEqual({
        status: undefined,
        errors: undefined,
      });
    });
  });

  describe('setters', () => {
    const keyRef = { current: 'kept' };
    const detail = createAmountOnchainPaymentDetails({
      ...base,
      idempotencyKeyRef: keyRef,
    });

    it('setMemo keeps the key and sets the sender memo', () => {
      if (!detail.canSetMemo) throw new Error('expected setMemo');
      const next = detail.setMemo('note');
      expect(next.memo).toBe('note');
      expect(next.idempotencyKeyRef).toBe(keyRef);
    });

    it('setConvertMoneyAmount keeps the key and uses the new converter', () => {
      const next = detail.setConvertMoneyAmount(keepBtcConvert);
      expect(next.convertMoneyAmount).toBe(keepBtcConvert);
      expect(next.idempotencyKeyRef).toBe(keyRef);
    });

    it('setSendingWalletDescriptor switches the wallet and drops the key', () => {
      const next = detail.setSendingWalletDescriptor(usdWallet);
      expect(next.sendingWalletDescriptor).toBe(usdWallet);
      expect(next.idempotencyKeyRef).not.toBe(keyRef);
    });

    it('setPayoutSpeed keeps the key and changes the speed', () => {
      if (!detail.setPayoutSpeed) throw new Error('expected setPayoutSpeed');
      const next = detail.setPayoutSpeed(PayoutSpeed.Medium);
      expect(next.payoutSpeed).toBe(PayoutSpeed.Medium);
      expect(next.idempotencyKeyRef).toBe(keyRef);
    });
  });
});
