import { WalletCurrency } from '@app/graphql/generated';
import * as PaymentDetails from '@app/screens/send-bitcoin-screen/payment-details/intraledger';

import {
  btcSendingWalletDescriptor,
  convertMoneyAmountMock,
  createGetFeeMocks,
  createSendPaymentMocks,
  expectCannotGetFee,
  expectCannotSendPayment,
  expectDestinationSpecifiedMemoCannotSetMemo,
  testAmount,
  usdSendingWalletDescriptor,
  zeroAmount,
} from '../../../../__tests__/payment-details/helpers';

const defaultParams: PaymentDetails.CreateIntraledgerPaymentDetailsParams<WalletCurrency> = {
  handle: 'test',
  recipientWalletId: 'testid',
  convertMoneyAmount: convertMoneyAmountMock,
  sendingWalletDescriptor: btcSendingWalletDescriptor,
  unitOfAccountAmount: testAmount,
};

describe('intraledger payment details', () => {
  const { createIntraledgerPaymentDetails } = PaymentDetails;

  it('properly sets fields with all arguments provided', () => {
    const paymentDetails = createIntraledgerPaymentDetails(defaultParams);
    expect(paymentDetails).toEqual(
      expect.objectContaining({
        destination: defaultParams.handle,
        settlementAmount: defaultParams.convertMoneyAmount(
          defaultParams.unitOfAccountAmount,
          defaultParams.sendingWalletDescriptor.currency,
        ),
        unitOfAccountAmount: defaultParams.unitOfAccountAmount,
        sendingWalletDescriptor: defaultParams.sendingWalletDescriptor,
        settlementAmountIsEstimated: false,
        canGetFee: true,
        canSendPayment: true,
        canSetAmount: true,
        canSetMemo: true,
        convertMoneyAmount: defaultParams.convertMoneyAmount,
      }),
    );
  });

  describe('sending from a btc wallet', () => {
    const btcSendingWalletParams = {
      ...defaultParams,
      unitOfAccountAmount: testAmount,
      sendingWalletDescriptor: btcSendingWalletDescriptor,
    };
    const paymentDetails = createIntraledgerPaymentDetails(btcSendingWalletParams);
    const settlementAmount = defaultParams.convertMoneyAmount(
      testAmount,
      btcSendingWalletDescriptor.currency,
    );

    it('uses the correct send payment mutation and args', async () => {
      const sendPaymentMocks = createSendPaymentMocks();
      if (!paymentDetails.canSendPayment) {
        throw new Error('Cannot send payment');
      }

      try {
        await paymentDetails.sendPaymentMutation(sendPaymentMocks);
      } catch {
        // do nothing as function is expected to throw since we are not mocking the send payment response
      }

      expect(sendPaymentMocks.intraLedgerPaymentSend).toHaveBeenCalledWith({
        variables: {
          input: {
            recipientWalletId: defaultParams.recipientWalletId,
            amount: settlementAmount.amount,
            walletId: btcSendingWalletParams.sendingWalletDescriptor.id,
          },
        },
      });
    });
  });

  describe('sending from a usd wallet', () => {
    const usdSendingWalletParams = {
      ...defaultParams,
      unitOfAccountAmount: testAmount,
      sendingWalletDescriptor: usdSendingWalletDescriptor,
    };
    const settlementAmount = defaultParams.convertMoneyAmount(
      testAmount,
      usdSendingWalletDescriptor.currency,
    );
    const paymentDetails = createIntraledgerPaymentDetails(usdSendingWalletParams);

    it('uses the correct send payment mutation and args', async () => {
      const sendPaymentMocks = createSendPaymentMocks();
      if (!paymentDetails.canSendPayment) {
        throw new Error('Cannot send payment');
      }

      try {
        await paymentDetails.sendPaymentMutation(sendPaymentMocks);
      } catch {
        // do nothing as function is expected to throw since we are not mocking the send payment response
      }

      expect(sendPaymentMocks.intraLedgerUsdPaymentSend).toHaveBeenCalledWith({
        variables: {
          input: {
            recipientWalletId: defaultParams.recipientWalletId,
            amount: settlementAmount.amount,
            walletId: usdSendingWalletParams.sendingWalletDescriptor.id,
          },
        },
      });
    });
  });

  it('cannot calculate fee or send payment with zero amount', () => {
    const paramsWithMemo = {
      ...defaultParams,
      unitOfAccountAmount: zeroAmount,
    };
    const paymentDetails = createIntraledgerPaymentDetails(paramsWithMemo);
    expectCannotGetFee(paymentDetails);
    expectCannotSendPayment(paymentDetails);
  });

  it('cannot set memo if memo is provided', () => {
    const paramsWithMemo = {
      ...defaultParams,
      destinationSpecifiedMemo: 'sender memo',
    };
    const paymentDetails = createIntraledgerPaymentDetails(paramsWithMemo);
    expectDestinationSpecifiedMemoCannotSetMemo(
      paymentDetails,
      paramsWithMemo.destinationSpecifiedMemo,
    );
  });

  it('can set memo if no memo provided', () => {
    const paymentDetails = createIntraledgerPaymentDetails(defaultParams);
    const senderSpecifiedMemo = 'sender memo';
    if (!paymentDetails.canSetMemo) throw new Error('Memo is unable to be set');

    const newPaymentDetails = paymentDetails.setMemo(senderSpecifiedMemo);
    expect(newPaymentDetails.memo).toEqual(senderSpecifiedMemo);
  });

  it('can set amount', () => {
    const paymentDetails = createIntraledgerPaymentDetails(defaultParams);
    const unitOfAccountAmount = {
      amount: 100,
      currency: WalletCurrency.Btc,
      currencyCode: 'BTC',
    };
    if (!paymentDetails.canSetAmount) throw new Error('Amount is unable to be set');
    const newPaymentDetails = paymentDetails.setAmount(unitOfAccountAmount);

    expect(newPaymentDetails.unitOfAccountAmount).toEqual(unitOfAccountAmount);
  });

  it('can set sending wallet descriptor', () => {
    const paymentDetails = createIntraledgerPaymentDetails(defaultParams);
    const sendingWalletDescriptor = {
      currency: WalletCurrency.Btc,
      id: 'newtestwallet',
    };
    const newPaymentDetails = paymentDetails.setSendingWalletDescriptor(sendingWalletDescriptor);
    expect(newPaymentDetails.sendingWalletDescriptor).toEqual(sendingWalletDescriptor);
  });
});

describe('intraledger payment details behaviour', () => {
  const { createIntraledgerPaymentDetails } = PaymentDetails;

  it("quotes a zero fee in the sending wallet's currency", async () => {
    const btcDetails = createIntraledgerPaymentDetails(defaultParams);
    const usdDetails = createIntraledgerPaymentDetails({
      ...defaultParams,
      sendingWalletDescriptor: usdSendingWalletDescriptor,
    });
    if (!btcDetails.canGetFee || !usdDetails.canGetFee) throw new Error('Cannot get fee');

    expect(await btcDetails.getFee(createGetFeeMocks())).toEqual({
      amount: { amount: 0, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
    });
    expect(await usdDetails.getFee(createGetFeeMocks())).toEqual({
      amount: { amount: 0, currency: WalletCurrency.Usd, currencyCode: 'USD' },
    });
  });

  it('sends from a btc wallet with the memo and returns the mutation result', async () => {
    const paymentDetails = createIntraledgerPaymentDetails({
      ...defaultParams,
      senderSpecifiedMemo: 'thanks',
    });
    if (!paymentDetails.canSendPayment) throw new Error('Cannot send payment');
    const mocks = createSendPaymentMocks();
    const transaction = { id: 'tx' };
    jest.mocked(mocks.intraLedgerPaymentSend).mockResolvedValue({
      data: {
        intraLedgerPaymentSend: { status: 'SUCCESS', errors: [], transaction },
      },
    } as never);

    const result = await paymentDetails.sendPaymentMutation(mocks);

    expect(mocks.intraLedgerPaymentSend).toHaveBeenCalledWith({
      variables: {
        input: {
          walletId: btcSendingWalletDescriptor.id,
          recipientWalletId: 'testid',
          amount: 100,
          memo: 'thanks',
        },
      },
    });
    expect(result).toEqual({ status: 'SUCCESS', errors: [], transaction });
  });

  it('returns an empty result when the btc mutation gives no data', async () => {
    const paymentDetails = createIntraledgerPaymentDetails(defaultParams);
    if (!paymentDetails.canSendPayment) throw new Error('Cannot send payment');
    const mocks = createSendPaymentMocks();
    jest.mocked(mocks.intraLedgerPaymentSend).mockResolvedValue({ data: null } as never);

    expect(await paymentDetails.sendPaymentMutation(mocks)).toEqual({
      status: undefined,
      errors: undefined,
      transaction: undefined,
    });
  });

  it('sends from a usd wallet and returns the mutation result', async () => {
    const paymentDetails = createIntraledgerPaymentDetails({
      ...defaultParams,
      sendingWalletDescriptor: usdSendingWalletDescriptor,
    });
    if (!paymentDetails.canSendPayment) throw new Error('Cannot send payment');
    const mocks = createSendPaymentMocks();
    jest.mocked(mocks.intraLedgerUsdPaymentSend).mockResolvedValue({
      data: {
        intraLedgerUsdPaymentSend: { status: 'PENDING', errors: [], transaction: null },
      },
    } as never);

    expect(await paymentDetails.sendPaymentMutation(mocks)).toEqual({
      status: 'PENDING',
      errors: [],
      transaction: null,
    });
  });

  it('returns an empty result when the usd mutation gives no data', async () => {
    const paymentDetails = createIntraledgerPaymentDetails({
      ...defaultParams,
      sendingWalletDescriptor: usdSendingWalletDescriptor,
    });
    if (!paymentDetails.canSendPayment) throw new Error('Cannot send payment');
    const mocks = createSendPaymentMocks();
    jest.mocked(mocks.intraLedgerUsdPaymentSend).mockResolvedValue({} as never);

    expect(await paymentDetails.sendPaymentMutation(mocks)).toEqual({
      status: undefined,
      errors: undefined,
      transaction: undefined,
    });
  });

  it('prefers the destination memo over the sender memo', () => {
    const paymentDetails = createIntraledgerPaymentDetails({
      ...defaultParams,
      destinationSpecifiedMemo: 'from destination',
      senderSpecifiedMemo: 'from sender',
    });

    expect(paymentDetails.memo).toBe('from destination');
  });

  it('recomputes the settlement amount with a new converter and keeps the idempotency key', () => {
    const paymentDetails = createIntraledgerPaymentDetails(defaultParams);
    const doubler: typeof convertMoneyAmountMock = (amount, currency) => ({
      amount: amount.amount * 2,
      currency,
      currencyCode: currency,
    });

    const converted = paymentDetails.setConvertMoneyAmount(doubler);

    expect(converted.convertMoneyAmount).toBe(doubler);
    expect(converted.settlementAmount.amount).toBe(200);
    expect(converted.idempotencyKeyRef).toBe(paymentDetails.idempotencyKeyRef);
  });

  it('reuses a supplied idempotency key', () => {
    const idempotencyKeyRef = { current: 'key-1' };
    const paymentDetails = createIntraledgerPaymentDetails({
      ...defaultParams,
      idempotencyKeyRef,
    });

    expect(paymentDetails.idempotencyKeyRef).toBe(idempotencyKeyRef);
  });

  it('keeps the idempotency key across a memo change', () => {
    const paymentDetails = createIntraledgerPaymentDetails(defaultParams);
    if (!paymentDetails.canSetMemo) throw new Error('Memo is unable to be set');

    expect(paymentDetails.setMemo('new').idempotencyKeyRef).toBe(paymentDetails.idempotencyKeyRef);
  });

  it('drops the idempotency key when the amount or the sending wallet changes', () => {
    const paymentDetails = createIntraledgerPaymentDetails(defaultParams);
    if (!paymentDetails.canSetAmount) throw new Error('Amount is unable to be set');

    expect(paymentDetails.setAmount(testAmount).idempotencyKeyRef).not.toBe(
      paymentDetails.idempotencyKeyRef,
    );
    expect(
      paymentDetails.setSendingWalletDescriptor(usdSendingWalletDescriptor).idempotencyKeyRef,
    ).not.toBe(paymentDetails.idempotencyKeyRef);
  });

  it('reports the intraledger payment type and the handle as destination', () => {
    const paymentDetails = createIntraledgerPaymentDetails(defaultParams);

    expect(paymentDetails.paymentType).toBe('intraledger');
    expect(paymentDetails.destination).toBe('test');
  });
});

describe('intraledger send-all', () => {
  it('offers a send-all, since a Blink-to-Blink send has no fee', () => {
    const detail = PaymentDetails.createIntraledgerPaymentDetails(defaultParams);

    expect(detail.canSendMax).toBe(true);
  });

  /** Nothing comes out of the amount, so the whole balance goes as a plain amount, and
   *  review keeps checking it against the balance. */
  it('sends the whole balance as a plain amount at 100%', () => {
    const balance = { ...testAmount, amount: 50_000 };
    const detail = PaymentDetails.createIntraledgerPaymentDetails(defaultParams);

    const all = detail.setAmount?.(balance, true);

    expect(all?.settlementAmount).toEqual(balance);
    expect(all?.isSendingMax).toBeFalsy();
    expect(all?.isFeeIncluded).toBeFalsy();
  });
});
