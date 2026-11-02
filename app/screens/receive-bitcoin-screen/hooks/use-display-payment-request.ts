import { getLightningAddress } from '@app/utils/pay-links';
import { useState } from 'react';
import { truncateMiddle } from '../payment/helpers';
import { Invoice } from '../payment/index.types';
import type { ReceivePaymentRequestState } from '../payment/request-state.types';

type RequestState = ReceivePaymentRequestState;

type DisplayPaymentRequestReturn = {
  displayPaymentRequest: string;
  showActions: boolean;
};

export const useDisplayPaymentRequest = (
  request: RequestState,
  isOnChainPage: boolean,
  onchainAddress: string | null,
): DisplayPaymentRequestReturn => {
  const { type: requestType, canUsePaycode, info, lnAddressHostname } = request;

  // Only Lightning falls back to its last value, to bridge an invoice being replaced.
  // An on-chain address that is not held right now may belong to another wallet, and
  // a Lightning request must never stand in for a Bitcoin address.
  const [prevLightning, setPrevLightning] = useState('');

  // The on-chain row stays put while an address loads, fails or changes wallet, so the
  // layout does not jump; the screen disables what has nothing to act on, and New retries.
  const showActions = isOnChainPage || requestType !== Invoice.PayCode || canUsePaycode;

  const readablePaymentRequest = (() => {
    if (info?.data?.invoiceType === Invoice.Lightning)
      return truncateMiddle(info.data.getFullUriFn({}));
    if (
      requestType === Invoice.PayCode &&
      info?.data?.invoiceType === Invoice.PayCode &&
      info.data.username
    )
      return getLightningAddress(lnAddressHostname, info.data.username);
  })();

  // Remember the last non-empty Lightning request so the display holds it while a new one
  // loads.
  if (readablePaymentRequest && readablePaymentRequest !== prevLightning) {
    setPrevLightning(readablePaymentRequest);
  }
  const onchainDisplay = onchainAddress ? truncateMiddle(onchainAddress) : '';
  const displayPaymentRequest = isOnChainPage
    ? onchainDisplay
    : readablePaymentRequest || prevLightning;

  return { displayPaymentRequest, showActions };
};
