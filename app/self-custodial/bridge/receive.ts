import type {
  PaymentError,
  ReceiveLightningAdapter,
  ReceiveOnchainAdapter,
} from '@app/types/payment';
import {
  type BreezSdkInterface,
  ReceivePaymentMethod,
  ReceivePaymentRequest,
} from '@breeztech/breez-sdk-spark-react-native';

const receiveError = (message: string) => ({
  errors: [{ message }] as PaymentError[],
});

export const createReceiveLightning = (sdk: BreezSdkInterface): ReceiveLightningAdapter => {
  return async ({ amount, memo, expirySecs }) => {
    try {
      const response = await sdk.receivePayment(
        ReceivePaymentRequest.create({
          paymentMethod: new ReceivePaymentMethod.Bolt11Invoice({
            description: memo ?? '',
            amountSats: amount ? BigInt(amount.amount) : undefined,
            expirySecs,
            paymentHash: undefined,
            receiverIdentityPublicKey: undefined,
            preimage: undefined,
          }),
        }),
      );
      return { invoice: response.paymentRequest };
    } catch (err) {
      return receiveError(err instanceof Error ? err.message : `Receive failed: ${err}`);
    }
  };
};

export const createReceiveOnchain = (sdk: BreezSdkInterface): ReceiveOnchainAdapter => {
  return async (params) => {
    try {
      const response = await sdk.receivePayment(
        ReceivePaymentRequest.create({
          paymentMethod: new ReceivePaymentMethod.BitcoinAddress({
            newAddress: params?.newAddress,
          }),
        }),
      );
      return { address: response.paymentRequest };
    } catch (err) {
      return receiveError(err instanceof Error ? err.message : `Address generation failed: ${err}`);
    }
  };
};
