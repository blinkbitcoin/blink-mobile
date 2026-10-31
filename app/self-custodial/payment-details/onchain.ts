import type { WalletCurrency } from '@app/graphql/generated';
import { FeeTierOption } from '@app/screens/send-bitcoin-screen/hooks/fee-tiers.types';
import type {
  BaseCreatePaymentDetailsParams,
  ConvertMoneyAmount,
  PaymentDetail,
  PaymentDetailSendPaymentGetFee,
  PaymentDetailSetMemo,
  SetAmount,
  SetSendingWalletDescriptor,
} from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import type { MoneyAmount, WalletOrDisplayCurrency } from '@app/types/amounts';
import { PaymentType } from '@blinkbitcoin/blink-client';
import type { BreezSdkInterface } from '@breeztech/breez-sdk-spark-react-native';

import { ScRail } from '../measurement';

import { createGetFeeOnchain, createSendMutationOnchain } from './send-helpers';

type CreateOnchainParams<T extends WalletCurrency> = {
  sdk: BreezSdkInterface;
  address: string;
  unitOfAccountAmount: MoneyAmount<WalletOrDisplayCurrency>;
  feeTier?: FeeTierOption;
} & BaseCreatePaymentDetailsParams<T>;

export const createSelfCustodialOnchainPaymentDetails = <T extends WalletCurrency>(
  params: CreateOnchainParams<T>,
): PaymentDetail<T> => {
  const {
    sdk,
    address,
    unitOfAccountAmount,
    feeTier = FeeTierOption.Medium,
    convertMoneyAmount,
    sendingWalletDescriptor,
    destinationSpecifiedMemo,
    senderSpecifiedMemo,
  } = params;

  const memo = destinationSpecifiedMemo || senderSpecifiedMemo;
  const settlementAmount = convertMoneyAmount(
    unitOfAccountAmount,
    sendingWalletDescriptor.currency,
  );

  const prepareParams = {
    sdk,
    paymentRequest: address,
    amount: BigInt(settlementAmount.amount),
  };

  const sendPaymentAndGetFee: PaymentDetailSendPaymentGetFee<T> = settlementAmount.amount
    ? {
        canSendPayment: true,
        canGetFee: true,
        getFee: createGetFeeOnchain(prepareParams, feeTier),
        sendPaymentMutation: createSendMutationOnchain(prepareParams, feeTier, {
          rail: ScRail.Onchain,
          sendingWallet: sendingWalletDescriptor.currency,
        }),
      }
    : { canSendPayment: false, canGetFee: false };

  const setAmount: SetAmount<T> = (newAmount) =>
    createSelfCustodialOnchainPaymentDetails({
      ...params,
      unitOfAccountAmount: newAmount,
    });

  const setMemo: PaymentDetailSetMemo<T> = destinationSpecifiedMemo
    ? { canSetMemo: false }
    : {
        canSetMemo: true,
        setMemo: (newMemo) =>
          createSelfCustodialOnchainPaymentDetails({
            ...params,
            senderSpecifiedMemo: newMemo,
          }),
      };

  const setSendingWalletDescriptor: SetSendingWalletDescriptor<T> = (desc) =>
    createSelfCustodialOnchainPaymentDetails({
      ...params,
      sendingWalletDescriptor: desc,
    });

  const setConvertMoneyAmount = (fn: ConvertMoneyAmount) =>
    createSelfCustodialOnchainPaymentDetails({ ...params, convertMoneyAmount: fn });

  return {
    destination: address,
    memo,
    convertMoneyAmount,
    setConvertMoneyAmount,
    paymentType: PaymentType.Onchain,
    settlementAmount,
    settlementAmountIsEstimated: false,
    unitOfAccountAmount,
    sendingWalletDescriptor,
    setSendingWalletDescriptor,
    canSetAmount: true,
    setAmount,
    ...setMemo,
    ...sendPaymentAndGetFee,
  } as PaymentDetail<T>;
};
