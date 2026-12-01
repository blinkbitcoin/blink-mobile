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

  const [prevPaymentRequest, setPrevPaymentRequest] = useState('');

  const showActions = isOnChainPage
    ? Boolean(onchainAddress)
    : requestType !== Invoice.PayCode || canUsePaycode;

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

  const activePaymentRequest = isOnChainPage
    ? onchainAddress
      ? truncateMiddle(onchainAddress)
      : null
    : readablePaymentRequest;
  // Remember the last non-empty request so the display holds it while a new one loads.
  if (activePaymentRequest && activePaymentRequest !== prevPaymentRequest) {
    setPrevPaymentRequest(activePaymentRequest);
  }
  const displayPaymentRequest = activePaymentRequest || prevPaymentRequest;

  return { displayPaymentRequest, showActions };
};
