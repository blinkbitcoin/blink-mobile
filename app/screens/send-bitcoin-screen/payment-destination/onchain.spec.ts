// sort-imports-ignore

import type { WalletCurrency } from '@app/graphql/generated';
import type {
  CreateAmountLightningPaymentDetailsParams,
  CreateAmountOnchainPaymentDetailsParams,
  CreateIntraledgerPaymentDetailsParams,
  CreateLnurlPaymentDetailsParams,
  CreateNoAmountLightningPaymentDetailsParams,
  CreateNoAmountOnchainPaymentDetailsParams,
  PaymentDetail,
} from '@app/screens/send-bitcoin-screen/payment-details';

const mockCreateAmountLightningPaymentDetail = jest.fn<
  PaymentDetail<WalletCurrency>,
  [CreateAmountLightningPaymentDetailsParams<WalletCurrency>]
>();
const mockCreateNoAmountLightningPaymentDetail = jest.fn<
  PaymentDetail<WalletCurrency>,
  [CreateNoAmountLightningPaymentDetailsParams<WalletCurrency>]
>();
const mockCreateLnurlPaymentDetail = jest.fn<
  PaymentDetail<WalletCurrency>,
  [CreateLnurlPaymentDetailsParams<WalletCurrency>]
>();
const mockCreateNoAmountOnchainPaymentDetail = jest.fn<
  PaymentDetail<WalletCurrency>,
  [CreateNoAmountOnchainPaymentDetailsParams<WalletCurrency>]
>();
const mockCreateAmountOnchainPaymentDetail = jest.fn<
  PaymentDetail<WalletCurrency>,
  [CreateAmountOnchainPaymentDetailsParams<WalletCurrency>]
>();
const mockCreateIntraledgerPaymentDetail = jest.fn<
  PaymentDetail<WalletCurrency>,
  [CreateIntraledgerPaymentDetailsParams<WalletCurrency>]
>();

jest.mock('@app/screens/send-bitcoin-screen/payment-details', () => {
  return {
    get createAmountLightningPaymentDetails() {
      return mockCreateAmountLightningPaymentDetail;
    },
    get createNoAmountLightningPaymentDetails() {
      return mockCreateNoAmountLightningPaymentDetail;
    },
    get createLnurlPaymentDetails() {
      return mockCreateLnurlPaymentDetail;
    },
    get createNoAmountOnchainPaymentDetails() {
      return mockCreateNoAmountOnchainPaymentDetail;
    },
    get createAmountOnchainPaymentDetails() {
      return mockCreateAmountOnchainPaymentDetail;
    },
    get createIntraledgerPaymentDetails() {
      return mockCreateIntraledgerPaymentDetail;
    },
  };
});

import {
  createOnchainDestination,
  resolveOnchainDestination,
} from '@app/screens/send-bitcoin-screen/payment-destination';
import {
  DestinationDirection,
  InvalidDestinationReason,
} from '@app/screens/send-bitcoin-screen/payment-destination/index.types';
import { toBtcMoneyAmount, ZeroBtcMoneyAmount } from '@app/types/amounts';
import { InvalidOnchainDestinationReason } from '@blinkbitcoin/blink-client';
import { defaultPaymentDetailParams } from '../../../../__tests__/payment-destination/helpers';

describe('create onchain destination', () => {
  const baseParsedOnchainDestination = {
    paymentType: 'onchain',
    valid: true,
    address: 'testaddress',
    memo: 'testmemo',
  } as const;

  describe('with amount', () => {
    const parsedOnchainDestinationWithAmount = {
      ...baseParsedOnchainDestination,
      amount: 1000,
    } as const;
    it('correctly creates payment detail', () => {
      const amountOnchainDestination = createOnchainDestination(parsedOnchainDestinationWithAmount);

      amountOnchainDestination.createPaymentDetail(defaultPaymentDetailParams);

      expect(mockCreateAmountOnchainPaymentDetail).toHaveBeenCalledWith({
        address: parsedOnchainDestinationWithAmount.address,
        destinationSpecifiedAmount: toBtcMoneyAmount(parsedOnchainDestinationWithAmount.amount),
        convertMoneyAmount: defaultPaymentDetailParams.convertMoneyAmount,
        sendingWalletDescriptor: defaultPaymentDetailParams.sendingWalletDescriptor,
        destinationSpecifiedMemo: parsedOnchainDestinationWithAmount.memo,
      });
    });
  });

  describe('without amount', () => {
    const parsedOnchainDestinationWithoutAmount = {
      ...baseParsedOnchainDestination,
    } as const;
    it('correctly creates payment detail', () => {
      const noAmountOnchainDestination = createOnchainDestination(
        parsedOnchainDestinationWithoutAmount,
      );
      noAmountOnchainDestination.createPaymentDetail(defaultPaymentDetailParams);
      expect(mockCreateNoAmountOnchainPaymentDetail).toHaveBeenCalledWith({
        address: parsedOnchainDestinationWithoutAmount.address,
        unitOfAccountAmount: ZeroBtcMoneyAmount,
        convertMoneyAmount: defaultPaymentDetailParams.convertMoneyAmount,
        sendingWalletDescriptor: defaultPaymentDetailParams.sendingWalletDescriptor,
        destinationSpecifiedMemo: parsedOnchainDestinationWithoutAmount.memo,
      });
    });
  });
});

describe('resolve onchain destination', () => {
  it('builds a send destination from a valid address', () => {
    const parsed = {
      paymentType: 'onchain',
      valid: true,
      address: 'bc1qaddress',
    } as const;

    expect(resolveOnchainDestination(parsed)).toEqual({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: parsed,
      createPaymentDetail: expect.any(Function),
    });
  });

  it('rejects a non-finite or negative parsed amount as InvalidAmount', () => {
    const parsed = {
      paymentType: 'onchain',
      valid: true,
      address: 'bc1qaddress',
      amount: Number.NaN,
    } as const;

    expect(resolveOnchainDestination(parsed)).toEqual({
      valid: false,
      invalidPaymentDestination: parsed,
      invalidReason: InvalidDestinationReason.InvalidAmount,
    });
  });

  it.each([
    [InvalidOnchainDestinationReason.WrongNetwork, InvalidDestinationReason.WrongNetwork],
    [InvalidOnchainDestinationReason.InvalidAmount, InvalidDestinationReason.InvalidAmount],
    [InvalidOnchainDestinationReason.Unknown, InvalidDestinationReason.UnknownOnchain],
  ])('maps the parser reason %s to %s', (parserReason, expectedReason) => {
    const parsed = {
      paymentType: 'onchain',
      valid: false,
      invalidReason: parserReason,
    } as const;

    expect(resolveOnchainDestination(parsed)).toEqual({
      valid: false,
      invalidPaymentDestination: parsed,
      invalidReason: expectedReason,
    });
  });

  it('leaves the reason undefined for a reason it does not know', () => {
    const parsed = {
      paymentType: 'onchain',
      valid: false,
      invalidReason: 'SomethingNew' as never,
    } as const;

    expect(resolveOnchainDestination(parsed)).toEqual({
      valid: false,
      invalidPaymentDestination: parsed,
      invalidReason: undefined,
    });
  });

  it('treats a zero amount as no amount', () => {
    const destination = createOnchainDestination({
      paymentType: 'onchain',
      valid: true,
      address: 'bc1qaddress',
      amount: 0,
    });

    mockCreateNoAmountOnchainPaymentDetail.mockClear();
    mockCreateAmountOnchainPaymentDetail.mockClear();
    destination.createPaymentDetail(defaultPaymentDetailParams);

    expect(mockCreateNoAmountOnchainPaymentDetail).toHaveBeenCalledTimes(1);
    expect(mockCreateAmountOnchainPaymentDetail).not.toHaveBeenCalled();
  });
});
