import { WalletCurrency } from '@app/graphql/generated';
import type {
  ConvertMoneyAmount,
  GetFeeParams,
  PaymentDetail,
  SendPaymentMutationParams,
} from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import {
  type CreateAmountLightningPaymentDetailsParams,
  type CreateLnurlPaymentDetailsParams,
  type CreateNoAmountLightningPaymentDetailsParams,
  createAmountLightningPaymentDetails,
  createLnurlPaymentDetails,
  createNoAmountLightningPaymentDetails,
} from '@app/screens/send-bitcoin-screen/payment-details/lightning';
import { toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import type { LnUrlPayServiceResponse, Satoshis } from 'lnurl-pay';

const btcWallet = { currency: WalletCurrency.Btc, id: 'btc-wallet' };
const usdWallet = { currency: WalletCurrency.Usd, id: 'usd-wallet' };

// Identity conversion that relabels the currency, so amounts stay easy to read.
const identityConvert: ConvertMoneyAmount = (amount, currency) => ({
  amount: amount.amount,
  currency,
  currencyCode: currency,
});

const doublingConvert: ConvertMoneyAmount = (amount, currency) => ({
  amount: amount.amount * 2,
  currency,
  currencyCode: currency,
});

const feeMocks = (): GetFeeParams => ({
  lnInvoiceFeeProbe: jest.fn(),
  lnInvoiceSendAllFeeProbe: jest.fn(),
  walletBalanceSats: jest.fn().mockResolvedValue(undefined),
  lnUsdInvoiceFeeProbe: jest.fn(),
  lnNoAmountInvoiceFeeProbe: jest.fn(),
  lnNoAmountUsdInvoiceFeeProbe: jest.fn(),
  onChainTxFee: jest.fn(),
  onChainUsdTxFee: jest.fn(),
  onChainUsdTxFeeAsBtcDenominated: jest.fn(),
});

const sendMocks = (): SendPaymentMutationParams => ({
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
});

const sendable = <T extends WalletCurrency>(detail: PaymentDetail<T>) => {
  if (!detail.canSendPayment || !detail.canGetFee) {
    throw new Error('expected a payment detail that can send and quote a fee');
  }
  return detail;
};

const asLnurl = <T extends WalletCurrency>(detail: PaymentDetail<T>) => {
  if (detail.paymentType !== 'lnurl') throw new Error('expected an lnurl payment detail');
  return detail;
};

describe('createNoAmountLightningPaymentDetails', () => {
  const params: CreateNoAmountLightningPaymentDetailsParams<WalletCurrency> = {
    paymentRequest: 'lnbc-no-amount',
    convertMoneyAmount: identityConvert,
    sendingWalletDescriptor: btcWallet,
    unitOfAccountAmount: toBtcMoneyAmount(500),
  };

  it('describes a lightning payment the user can size and annotate', () => {
    const detail = createNoAmountLightningPaymentDetails(params);

    expect(detail).toEqual(
      expect.objectContaining({
        destination: 'lnbc-no-amount',
        paymentType: 'lightning',
        settlementAmount: { amount: 500, currency: 'BTC', currencyCode: 'BTC' },
        settlementAmountIsEstimated: false,
        unitOfAccountAmount: params.unitOfAccountAmount,
        sendingWalletDescriptor: btcWallet,
        canSetAmount: true,
        canSetMemo: true,
        canSendPayment: true,
        canGetFee: true,
        memo: undefined,
      }),
    );
    expect(detail.idempotencyKeyRef).toEqual({});
  });

  it('cannot send or quote a fee for a zero amount', () => {
    const detail = createNoAmountLightningPaymentDetails({
      ...params,
      unitOfAccountAmount: toBtcMoneyAmount(0),
    });

    expect(detail.canSendPayment).toBe(false);
    expect(detail.canGetFee).toBe(false);
    expect(detail.sendPaymentMutation).toBeUndefined();
    expect(detail.getFee).toBeUndefined();
  });

  it('cannot send when the converter yields no amount', () => {
    const detail = createNoAmountLightningPaymentDetails({
      ...params,
      convertMoneyAmount: (() => undefined) as unknown as ConvertMoneyAmount,
    });

    expect(detail.settlementAmount).toBeUndefined();
    expect(detail.canSendPayment).toBe(false);
  });

  describe('from a btc wallet', () => {
    it('probes the fee with the settlement amount and converts a numeric fee', async () => {
      const detail = sendable(createNoAmountLightningPaymentDetails(params));
      const fees = feeMocks();
      jest.mocked(fees.lnNoAmountInvoiceFeeProbe).mockResolvedValue({
        data: { lnNoAmountInvoiceFeeProbe: { amount: 3, errors: [] } },
      } as never);

      expect(await detail.getFee(fees)).toEqual({
        amount: { amount: 3, currency: 'BTC', currencyCode: 'BTC' },
        errors: [],
      });
      expect(fees.lnNoAmountInvoiceFeeProbe).toHaveBeenCalledWith({
        variables: {
          input: {
            amount: 500,
            paymentRequest: 'lnbc-no-amount',
            walletId: 'btc-wallet',
          },
        },
      });
    });

    it('passes a missing fee through untouched', async () => {
      const detail = sendable(createNoAmountLightningPaymentDetails(params));
      const fees = feeMocks();
      jest.mocked(fees.lnNoAmountInvoiceFeeProbe).mockResolvedValue({
        data: { lnNoAmountInvoiceFeeProbe: { amount: null, errors: [{ message: 'x' }] } },
      } as never);

      expect(await detail.getFee(fees)).toEqual({
        amount: null,
        errors: [{ message: 'x' }],
      });
    });

    it('returns an empty fee when the probe gives no data', async () => {
      const detail = sendable(createNoAmountLightningPaymentDetails(params));
      const fees = feeMocks();
      jest.mocked(fees.lnNoAmountInvoiceFeeProbe).mockResolvedValue({} as never);

      expect(await detail.getFee(fees)).toEqual({ amount: undefined, errors: undefined });
    });

    it('sends the invoice with the amount and memo and returns the mutation result', async () => {
      const detail = sendable(
        createNoAmountLightningPaymentDetails({
          ...params,
          senderSpecifiedMemo: 'coffee',
        }),
      );
      const mutations = sendMocks();
      const transaction = { id: 'tx-1' };
      jest.mocked(mutations.lnNoAmountInvoicePaymentSend).mockResolvedValue({
        data: {
          lnNoAmountInvoicePaymentSend: { status: 'SUCCESS', errors: [], transaction },
        },
      } as never);

      expect(await detail.sendPaymentMutation(mutations)).toEqual({
        status: 'SUCCESS',
        errors: [],
        transaction,
      });
      expect(mutations.lnNoAmountInvoicePaymentSend).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: 'btc-wallet',
            paymentRequest: 'lnbc-no-amount',
            amount: 500,
            memo: 'coffee',
          },
        },
      });
    });

    it('returns an empty send result when the mutation gives no data', async () => {
      const detail = sendable(createNoAmountLightningPaymentDetails(params));
      const mutations = sendMocks();
      jest.mocked(mutations.lnNoAmountInvoicePaymentSend).mockResolvedValue({} as never);

      expect(await detail.sendPaymentMutation(mutations)).toEqual({
        status: undefined,
        errors: undefined,
        transaction: undefined,
      });
    });
  });

  describe('from a usd wallet', () => {
    const usdParams = { ...params, sendingWalletDescriptor: usdWallet };

    it('probes the usd fee and converts a numeric fee to cents', async () => {
      const detail = sendable(createNoAmountLightningPaymentDetails(usdParams));
      const fees = feeMocks();
      jest.mocked(fees.lnNoAmountUsdInvoiceFeeProbe).mockResolvedValue({
        data: { lnNoAmountUsdInvoiceFeeProbe: { amount: 2, errors: [] } },
      } as never);

      expect(await detail.getFee(fees)).toEqual({
        amount: { amount: 2, currency: 'USD', currencyCode: 'USD' },
        errors: [],
      });
      expect(fees.lnNoAmountUsdInvoiceFeeProbe).toHaveBeenCalledWith({
        variables: {
          input: {
            amount: 500,
            paymentRequest: 'lnbc-no-amount',
            walletId: 'usd-wallet',
          },
        },
      });
      expect(fees.lnNoAmountInvoiceFeeProbe).not.toHaveBeenCalled();
    });

    it('passes a missing usd fee through untouched', async () => {
      const detail = sendable(createNoAmountLightningPaymentDetails(usdParams));
      const fees = feeMocks();
      jest.mocked(fees.lnNoAmountUsdInvoiceFeeProbe).mockResolvedValue({} as never);

      expect(await detail.getFee(fees)).toEqual({ amount: undefined, errors: undefined });
    });

    it('sends through the usd mutation and returns its result', async () => {
      const detail = sendable(createNoAmountLightningPaymentDetails(usdParams));
      const mutations = sendMocks();
      jest.mocked(mutations.lnNoAmountUsdInvoicePaymentSend).mockResolvedValue({
        data: {
          lnNoAmountUsdInvoicePaymentSend: {
            status: 'PENDING',
            errors: [],
            transaction: null,
          },
        },
      } as never);

      expect(await detail.sendPaymentMutation(mutations)).toEqual({
        status: 'PENDING',
        errors: [],
        transaction: null,
      });
      expect(mutations.lnNoAmountUsdInvoicePaymentSend).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: 'usd-wallet',
            paymentRequest: 'lnbc-no-amount',
            amount: 500,
            memo: undefined,
          },
        },
      });
    });

    it('returns an empty usd send result when the mutation gives no data', async () => {
      const detail = sendable(createNoAmountLightningPaymentDetails(usdParams));
      const mutations = sendMocks();
      jest.mocked(mutations.lnNoAmountUsdInvoicePaymentSend).mockResolvedValue({} as never);

      expect(await detail.sendPaymentMutation(mutations)).toEqual({
        status: undefined,
        errors: undefined,
        transaction: undefined,
      });
    });
  });

  describe('setters', () => {
    it('prefers the invoice memo and then refuses a new one', () => {
      const detail = createNoAmountLightningPaymentDetails({
        ...params,
        destinationSpecifiedMemo: 'invoice memo',
        senderSpecifiedMemo: 'sender memo',
      });

      expect(detail.memo).toBe('invoice memo');
      expect(detail.canSetMemo).toBe(false);
      expect(detail.setMemo).toBeUndefined();
    });

    it('sets a sender memo and keeps the idempotency key', () => {
      const detail = createNoAmountLightningPaymentDetails(params);
      if (!detail.canSetMemo) throw new Error('expected settable memo');

      const updated = detail.setMemo('new memo');

      expect(updated.memo).toBe('new memo');
      expect(updated.idempotencyKeyRef).toBe(detail.idempotencyKeyRef);
    });

    it('swaps the converter, recomputing the settlement amount and keeping the key', () => {
      const detail = createNoAmountLightningPaymentDetails(params);

      const updated = detail.setConvertMoneyAmount(doublingConvert);

      expect(updated.settlementAmount.amount).toBe(1000);
      expect(updated.convertMoneyAmount).toBe(doublingConvert);
      expect(updated.idempotencyKeyRef).toBe(detail.idempotencyKeyRef);
    });

    it('sets a new amount and drops the idempotency key', () => {
      const idempotencyKeyRef = { current: 'k' };
      const detail = createNoAmountLightningPaymentDetails({
        ...params,
        idempotencyKeyRef,
      });
      if (!detail.canSetAmount) throw new Error('expected settable amount');

      const updated = detail.setAmount(toBtcMoneyAmount(42));

      expect(detail.idempotencyKeyRef).toBe(idempotencyKeyRef);
      expect(updated.unitOfAccountAmount.amount).toBe(42);
      expect(updated.settlementAmount.amount).toBe(42);
      expect(updated.idempotencyKeyRef).not.toBe(idempotencyKeyRef);
    });

    it('switches the sending wallet and drops the idempotency key', () => {
      const idempotencyKeyRef = { current: 'k' };
      const detail = createNoAmountLightningPaymentDetails({
        ...params,
        idempotencyKeyRef,
      });

      const updated = detail.setSendingWalletDescriptor(usdWallet);

      expect(updated.sendingWalletDescriptor).toBe(usdWallet);
      expect(updated.settlementAmount.currency).toBe('USD');
      expect(updated.idempotencyKeyRef).not.toBe(idempotencyKeyRef);
    });
  });
});

describe('createAmountLightningPaymentDetails', () => {
  const params: CreateAmountLightningPaymentDetailsParams<WalletCurrency> = {
    paymentRequest: 'lnbc-amount',
    paymentRequestAmount: toBtcMoneyAmount(1500),
    convertMoneyAmount: identityConvert,
    sendingWalletDescriptor: btcWallet,
  };

  it('describes a fixed amount lightning payment from a btc wallet', () => {
    const detail = createAmountLightningPaymentDetails(params);

    expect(detail).toEqual(
      expect.objectContaining({
        destination: 'lnbc-amount',
        destinationSpecifiedAmount: params.paymentRequestAmount,
        unitOfAccountAmount: params.paymentRequestAmount,
        paymentType: 'lightning',
        settlementAmount: { amount: 1500, currency: 'BTC', currencyCode: 'BTC' },
        settlementAmountIsEstimated: false,
        canSetAmount: false,
        canSetMemo: true,
        canSendPayment: true,
        canGetFee: true,
      }),
    );
    expect(detail.idempotencyKeyRef).toEqual({});
  });

  it('marks the settlement amount as estimated from a usd wallet', () => {
    const detail = createAmountLightningPaymentDetails({
      ...params,
      sendingWalletDescriptor: usdWallet,
    });

    expect(detail.settlementAmountIsEstimated).toBe(true);
    expect(detail.settlementAmount).toEqual({
      amount: 1500,
      currency: 'USD',
      currencyCode: 'USD',
    });
  });

  describe('sending', () => {
    const sendWith = async (lnInvoicePaymentSend: unknown) => {
      const detail = sendable(
        createAmountLightningPaymentDetails({ ...params, senderSpecifiedMemo: 'memo' }),
      );
      const mutations = sendMocks();
      jest.mocked(mutations.lnInvoicePaymentSend).mockResolvedValue(lnInvoicePaymentSend as never);
      const result = await detail.sendPaymentMutation(mutations);
      return { mutations, result };
    };

    it('sends the invoice without an amount and surfaces a lightning preimage', async () => {
      const transaction = {
        id: 'tx',
        settlementVia: { __typename: 'SettlementViaLn', preImage: 'ln-preimage' },
      };
      const { mutations, result } = await sendWith({
        data: { lnInvoicePaymentSend: { status: 'SUCCESS', errors: [], transaction } },
      });

      expect(mutations.lnInvoicePaymentSend).toHaveBeenCalledWith({
        variables: {
          input: { walletId: 'btc-wallet', paymentRequest: 'lnbc-amount', memo: 'memo' },
        },
      });
      expect(result).toEqual({
        status: 'SUCCESS',
        errors: [],
        transaction,
        extraInfo: { preimage: 'ln-preimage' },
      });
    });

    it('surfaces the preimage of an intraledger settlement', async () => {
      const { result } = await sendWith({
        data: {
          lnInvoicePaymentSend: {
            status: 'SUCCESS',
            errors: [],
            transaction: {
              settlementVia: {
                __typename: 'SettlementViaIntraLedger',
                preImage: 'intra-preimage',
              },
            },
          },
        },
      });

      expect(result.extraInfo).toEqual({ preimage: 'intra-preimage' });
    });

    it('has no preimage for an onchain settlement', async () => {
      const { result } = await sendWith({
        data: {
          lnInvoicePaymentSend: {
            status: 'SUCCESS',
            errors: [],
            transaction: { settlementVia: { __typename: 'SettlementViaOnChain' } },
          },
        },
      });

      expect(result.extraInfo).toEqual({ preimage: undefined });
    });

    it('returns an empty result when the mutation gives no data', async () => {
      const { result } = await sendWith({});

      expect(result).toEqual({
        status: undefined,
        errors: undefined,
        transaction: undefined,
        extraInfo: { preimage: undefined },
      });
    });
  });

  describe('fees', () => {
    it('probes the btc fee and converts a numeric fee', async () => {
      const detail = sendable(createAmountLightningPaymentDetails(params));
      const fees = feeMocks();
      jest.mocked(fees.lnInvoiceFeeProbe).mockResolvedValue({
        data: { lnInvoiceFeeProbe: { amount: 7, errors: [] } },
      } as never);

      expect(await detail.getFee(fees)).toEqual({
        amount: { amount: 7, currency: 'BTC', currencyCode: 'BTC' },
        errors: [],
      });
      expect(fees.lnInvoiceFeeProbe).toHaveBeenCalledWith({
        variables: { input: { paymentRequest: 'lnbc-amount', walletId: 'btc-wallet' } },
      });
    });

    it('passes a missing btc fee through untouched', async () => {
      const detail = sendable(createAmountLightningPaymentDetails(params));
      const fees = feeMocks();
      jest.mocked(fees.lnInvoiceFeeProbe).mockResolvedValue({} as never);

      expect(await detail.getFee(fees)).toEqual({ amount: undefined, errors: undefined });
    });

    it('probes the usd fee from a usd wallet', async () => {
      const detail = sendable(
        createAmountLightningPaymentDetails({
          ...params,
          sendingWalletDescriptor: usdWallet,
        }),
      );
      const fees = feeMocks();
      jest.mocked(fees.lnUsdInvoiceFeeProbe).mockResolvedValue({
        data: { lnUsdInvoiceFeeProbe: { amount: 1, errors: [] } },
      } as never);

      expect(await detail.getFee(fees)).toEqual({
        amount: { amount: 1, currency: 'USD', currencyCode: 'USD' },
        errors: [],
      });
      expect(fees.lnUsdInvoiceFeeProbe).toHaveBeenCalledWith({
        variables: { input: { paymentRequest: 'lnbc-amount', walletId: 'usd-wallet' } },
      });
      expect(fees.lnInvoiceFeeProbe).not.toHaveBeenCalled();
    });

    it('passes a missing usd fee through untouched', async () => {
      const detail = sendable(
        createAmountLightningPaymentDetails({
          ...params,
          sendingWalletDescriptor: usdWallet,
        }),
      );
      const fees = feeMocks();
      jest.mocked(fees.lnUsdInvoiceFeeProbe).mockResolvedValue({
        data: { lnUsdInvoiceFeeProbe: { amount: null, errors: [] } },
      } as never);

      expect(await detail.getFee(fees)).toEqual({ amount: null, errors: [] });
    });
  });

  describe('setters', () => {
    it('prefers the invoice memo and then refuses a new one', () => {
      const detail = createAmountLightningPaymentDetails({
        ...params,
        destinationSpecifiedMemo: 'invoice memo',
        senderSpecifiedMemo: 'sender memo',
      });

      expect(detail.memo).toBe('invoice memo');
      expect(detail.canSetMemo).toBe(false);
      expect(detail.setMemo).toBeUndefined();
    });

    it('sets a sender memo and keeps the idempotency key', () => {
      const detail = createAmountLightningPaymentDetails(params);
      if (!detail.canSetMemo) throw new Error('expected settable memo');

      const updated = detail.setMemo('hello');

      expect(updated.memo).toBe('hello');
      expect(updated.idempotencyKeyRef).toBe(detail.idempotencyKeyRef);
    });

    it('swaps the converter and keeps the idempotency key', () => {
      const detail = createAmountLightningPaymentDetails(params);

      const updated = detail.setConvertMoneyAmount(doublingConvert);

      expect(updated.settlementAmount.amount).toBe(3000);
      expect(updated.idempotencyKeyRef).toBe(detail.idempotencyKeyRef);
    });

    it('switches the sending wallet and drops the idempotency key', () => {
      const idempotencyKeyRef = { current: 'k' };
      const detail = createAmountLightningPaymentDetails({ ...params, idempotencyKeyRef });

      const updated = detail.setSendingWalletDescriptor(usdWallet);

      expect(detail.idempotencyKeyRef).toBe(idempotencyKeyRef);
      expect(updated.sendingWalletDescriptor).toBe(usdWallet);
      expect(updated.settlementAmountIsEstimated).toBe(true);
      expect(updated.idempotencyKeyRef).not.toBe(idempotencyKeyRef);
    });
  });
});

describe('createLnurlPaymentDetails', () => {
  const lnurlParams = (min: number, max: number): LnUrlPayServiceResponse => ({
    callback: 'https://example.com/callback',
    fixed: min === max,
    min: min as Satoshis,
    max: max as Satoshis,
    domain: 'example.com',
    metadata: [['text/plain', 'pay']],
    metadataHash: 'hash',
    identifier: 'bob@example.com',
    description: 'pay bob',
    image: '',
    commentAllowed: 0,
    rawData: {},
  });

  const params: CreateLnurlPaymentDetailsParams<WalletCurrency> = {
    lnurl: 'bob@example.com',
    lnurlParams: lnurlParams(1, 1000),
    convertMoneyAmount: identityConvert,
    sendingWalletDescriptor: btcWallet,
    unitOfAccountAmount: toBtcMoneyAmount(10),
    isMerchant: false,
  };

  it('describes an lnurl payment awaiting an amount and invoice', () => {
    const detail = createLnurlPaymentDetails(params);

    expect(detail).toEqual(
      expect.objectContaining({
        destination: 'bob@example.com',
        paymentType: 'lnurl',
        lnurlParams: params.lnurlParams,
        destinationSpecifiedAmount: undefined,
        unitOfAccountAmount: params.unitOfAccountAmount,
        settlementAmount: { amount: 10, currency: 'BTC', currencyCode: 'BTC' },
        settlementAmountIsEstimated: false,
        paymentRequest: undefined,
        successAction: undefined,
        isMerchant: false,
        canSetAmount: true,
        canSetMemo: true,
        canSendPayment: false,
        canGetFee: false,
      }),
    );
    expect(detail.idempotencyKeyRef).toEqual({});
  });

  it("fixes the amount when the service's min equals its max", () => {
    const detail = createLnurlPaymentDetails({
      ...params,
      lnurlParams: lnurlParams(250, 250),
    });

    expect(detail.canSetAmount).toBe(false);
    expect(detail.setAmount).toBeUndefined();
    expect(detail.destinationSpecifiedAmount).toEqual(toBtcMoneyAmount(250));
    expect(detail.unitOfAccountAmount).toEqual(toBtcMoneyAmount(250));
    expect(detail.settlementAmount.amount).toBe(250);
  });

  it('marks the settlement amount as estimated from a usd wallet', () => {
    const detail = createLnurlPaymentDetails({
      ...params,
      sendingWalletDescriptor: usdWallet,
    });

    expect(detail.settlementAmountIsEstimated).toBe(true);
  });

  it('prefers the destination memo over the sender memo', () => {
    const detail = createLnurlPaymentDetails({
      ...params,
      destinationSpecifiedMemo: 'dest',
      senderSpecifiedMemo: 'sender',
    });

    expect(detail.memo).toBe('dest');
  });

  describe('once an invoice is set', () => {
    const invoiceAmount = toBtcMoneyAmount(800);

    const withInvoice = () =>
      asLnurl(
        asLnurl(createLnurlPaymentDetails({ ...params, senderSpecifiedMemo: 'memo' })).setInvoice({
          paymentRequest: 'lnbc-from-lnurl',
          paymentRequestAmount: invoiceAmount,
        }),
      );

    it('settles the invoice amount and can send and quote a fee', () => {
      const detail = withInvoice();

      expect(detail.paymentRequest).toBe('lnbc-from-lnurl');
      expect(detail.settlementAmount).toEqual({
        amount: 800,
        currency: 'BTC',
        currencyCode: 'BTC',
      });
      expect(detail.canSendPayment).toBe(true);
      expect(detail.canGetFee).toBe(true);
    });

    it('sends the invoice through the amount lightning mutation with the memo', async () => {
      const detail = sendable(withInvoice());
      const mutations = sendMocks();
      jest.mocked(mutations.lnInvoicePaymentSend).mockResolvedValue({
        data: {
          lnInvoicePaymentSend: { status: 'SUCCESS', errors: [], transaction: null },
        },
      } as never);

      expect(await detail.sendPaymentMutation(mutations)).toEqual({
        status: 'SUCCESS',
        errors: [],
        transaction: null,
        extraInfo: { preimage: undefined },
      });
      expect(mutations.lnInvoicePaymentSend).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: 'btc-wallet',
            paymentRequest: 'lnbc-from-lnurl',
            memo: 'memo',
          },
        },
      });
    });

    it('quotes the fee through the amount lightning probe', async () => {
      const detail = sendable(withInvoice());
      const fees = feeMocks();
      jest.mocked(fees.lnInvoiceFeeProbe).mockResolvedValue({
        data: { lnInvoiceFeeProbe: { amount: 4, errors: [] } },
      } as never);

      expect(await detail.getFee(fees)).toEqual({
        amount: { amount: 4, currency: 'BTC', currencyCode: 'BTC' },
        errors: [],
      });
    });

    it('keeps the idempotency key when the invoice is set', () => {
      const idempotencyKeyRef = { current: 'k' };
      const detail = asLnurl(
        createLnurlPaymentDetails({ ...params, idempotencyKeyRef }),
      ).setInvoice({
        paymentRequest: 'lnbc',
        paymentRequestAmount: invoiceAmount,
      });

      expect(detail.idempotencyKeyRef).toBe(idempotencyKeyRef);
    });

    it('drops the invoice and the idempotency key when a new amount is set', () => {
      const detail = withInvoice();
      if (!detail.canSetAmount) throw new Error('expected settable amount');

      const updated = detail.setAmount(toUsdMoneyAmount(99));

      expect(asLnurl(updated).paymentRequest).toBeUndefined();
      expect(updated.canSendPayment).toBe(false);
      expect(updated.unitOfAccountAmount).toEqual(toUsdMoneyAmount(99));
      expect(updated.settlementAmount).toEqual({
        amount: 99,
        currency: 'BTC',
        currencyCode: 'BTC',
      });
      expect(updated.idempotencyKeyRef).not.toBe(detail.idempotencyKeyRef);
    });
  });

  it('ignores a payment request that comes without an amount', () => {
    const detail = asLnurl(createLnurlPaymentDetails({ ...params, paymentRequest: 'lnbc-orphan' }));

    expect(detail.paymentRequest).toBe('lnbc-orphan');
    expect(detail.settlementAmount.amount).toBe(10);
    expect(detail.canSendPayment).toBe(false);
  });

  it('sets the memo as both the sender and the destination memo, keeping the key', () => {
    const detail = createLnurlPaymentDetails({
      ...params,
      destinationSpecifiedMemo: 'from service',
    });
    if (!detail.canSetMemo) throw new Error('expected settable memo');

    const updated = detail.setMemo('my note');

    expect(updated.memo).toBe('my note');
    expect(updated.canSetMemo).toBe(true);
    expect(updated.idempotencyKeyRef).toBe(detail.idempotencyKeyRef);
  });

  it('swaps the converter and keeps the idempotency key', () => {
    const detail = createLnurlPaymentDetails(params);

    const updated = detail.setConvertMoneyAmount(doublingConvert);

    expect(updated.settlementAmount.amount).toBe(20);
    expect(updated.idempotencyKeyRef).toBe(detail.idempotencyKeyRef);
  });

  it('records a success action and keeps the idempotency key', () => {
    const detail = createLnurlPaymentDetails(params);
    if (!detail.setSuccessAction) throw new Error('expected setSuccessAction');
    const successAction = { tag: 'message', message: 'thanks' } as never;

    const updated = detail.setSuccessAction(successAction);

    expect(updated.successAction).toBe(successAction);
    expect(updated.idempotencyKeyRef).toBe(detail.idempotencyKeyRef);
  });

  it('switches the sending wallet and drops the idempotency key', () => {
    const idempotencyKeyRef = { current: 'k' };
    const detail = createLnurlPaymentDetails({ ...params, idempotencyKeyRef });

    const updated = detail.setSendingWalletDescriptor(usdWallet);

    expect(updated.sendingWalletDescriptor).toBe(usdWallet);
    expect(updated.settlementAmountIsEstimated).toBe(true);
    expect(updated.idempotencyKeyRef).not.toBe(idempotencyKeyRef);
  });

  it('carries the merchant flag through', () => {
    expect(asLnurl(createLnurlPaymentDetails({ ...params, isMerchant: true })).isMerchant).toBe(
      true,
    );
  });
});
