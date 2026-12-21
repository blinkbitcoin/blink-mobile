import type { WalletCurrency } from '@app/graphql/generated';
import { toBtcMoneyAmount, ZeroBtcMoneyAmount } from '@app/types/amounts';
import {
  InvalidOnchainDestinationReason,
  type OnchainPaymentDestination,
} from '@blinkbitcoin/blink-client';

import {
  createAmountOnchainPaymentDetails,
  createNoAmountOnchainPaymentDetails,
} from '../payment-details';
import {
  type CreatePaymentDetailParams,
  DestinationDirection,
  InvalidDestinationReason,
  type ParseDestinationResult,
  type PaymentDestination,
} from './index.types';

export const resolveOnchainDestination = (
  parsedOnchainDestination: OnchainPaymentDestination,
): ParseDestinationResult => {
  if (parsedOnchainDestination.valid === true) {
    if (
      parsedOnchainDestination.amount !== undefined &&
      (!Number.isFinite(parsedOnchainDestination.amount) || parsedOnchainDestination.amount < 0)
    ) {
      return {
        valid: false,
        invalidPaymentDestination: parsedOnchainDestination,
        invalidReason: InvalidDestinationReason.InvalidAmount,
      };
    }
    return createOnchainDestination(parsedOnchainDestination);
  }

  return {
    valid: false,
    invalidPaymentDestination: parsedOnchainDestination,
    invalidReason: mapInvalidReason(parsedOnchainDestination.invalidReason),
  };
};

export const createOnchainDestination = (
  parsedOnchainDestination: OnchainPaymentDestination & { valid: true },
): PaymentDestination => {
  const { address, amount, memo } = parsedOnchainDestination;

  let createPaymentDetail: PaymentDestination['createPaymentDetail'];

  if (amount) {
    createPaymentDetail = <T extends WalletCurrency>({
      convertMoneyAmount,
      sendingWalletDescriptor,
    }: CreatePaymentDetailParams<T>) => {
      return createAmountOnchainPaymentDetails({
        address,
        sendingWalletDescriptor,
        destinationSpecifiedAmount: toBtcMoneyAmount(amount),
        convertMoneyAmount,
        destinationSpecifiedMemo: memo,
      });
    };
  } else {
    createPaymentDetail = <T extends WalletCurrency>({
      convertMoneyAmount,
      sendingWalletDescriptor,
    }: CreatePaymentDetailParams<T>) => {
      return createNoAmountOnchainPaymentDetails({
        address,
        sendingWalletDescriptor,
        convertMoneyAmount,
        destinationSpecifiedMemo: memo,
        unitOfAccountAmount: ZeroBtcMoneyAmount,
      });
    };
  }
  return {
    valid: true,
    createPaymentDetail,
    destinationDirection: DestinationDirection.Send,
    validDestination: parsedOnchainDestination,
  };
};

const mapInvalidReason = (
  invalidReason: InvalidOnchainDestinationReason,
): InvalidDestinationReason => {
  switch (invalidReason) {
    case InvalidOnchainDestinationReason.WrongNetwork:
      return InvalidDestinationReason.WrongNetwork;
    case InvalidOnchainDestinationReason.InvalidAmount:
      return InvalidDestinationReason.InvalidAmount;
    case InvalidOnchainDestinationReason.Unknown:
      return InvalidDestinationReason.UnknownOnchain;
  }
};
