import { useI18nContext } from '@app/i18n/i18n-react';
import { isHttpsUrl } from '@app/utils/lnurl';
import fetch from 'cross-fetch';
import { useCallback, useEffect, useRef } from 'react';
import { Alert } from 'react-native';

import type { ReceiveDestination } from '../../send-bitcoin-screen/payment-destination/index.types';
import { Invoice } from '../payment/index.types';

type LnurlWithdrawablePr = {
  info?: {
    data?: {
      invoiceType?: string;
      paymentRequest?: string;
    } | null;
  } | null;
};

/** The Lightning invoice a request offers to pay, if it offers one. */
const lightningInvoiceOf = (pr: LnurlWithdrawablePr | null | undefined) => {
  const data = pr?.info?.data;
  const isLightning = data?.invoiceType === Invoice.Lightning;
  return isLightning ? (data?.paymentRequest ?? undefined) : undefined;
};

export const useLnurlWithdraw = (pr: LnurlWithdrawablePr | null | undefined) => {
  const { LL } = useI18nContext();
  /** The NFC modal keeps the function it opened with while it waits for a card, so each
   *  scan is bound to the invoice shown when it opened. It sends that invoice only while
   *  the screen still offers it: one replaced meanwhile, by an amount change, or no
   *  longer offered, as a card deposit once a payment reached it, sends nothing. */
  const prRef = useRef(pr);
  useEffect(() => {
    prRef.current = pr;
  });
  const scannedInvoice = lightningInvoiceOf(pr);

  const receiveViaNFC = useCallback(
    async (destination: ReceiveDestination) => {
      const offeredInvoice = lightningInvoiceOf(prRef.current);
      const isStillOffered = scannedInvoice !== undefined && offeredInvoice === scannedInvoice;
      if (!isStillOffered) {
        Alert.alert(LL.RedeemBitcoinScreen.error());
        return;
      }

      const { callback, k1 } = destination.validDestination;

      // Defense in depth: resolveLnurlDestination already gates the callback to
      // https, but this hook fetches it directly, so enforce it here too.
      if (!isHttpsUrl(callback)) {
        Alert.alert(LL.RedeemBitcoinScreen.redeemingError());
        return;
      }

      const urlObject = new URL(callback);
      const searchParams = urlObject.searchParams;
      searchParams.set('k1', k1);
      searchParams.set('pr', scannedInvoice);

      const url = urlObject.toString();

      const result = await fetch(url);
      if (!result.ok) {
        // biome-ignore lint/suspicious/noConsole: deliberate error report of a failed LNURL withdraw submission (asserted by the spec)
        console.error(result.text(), 'error with submitting withdrawalRequest');
        Alert.alert(LL.RedeemBitcoinScreen.submissionError());
        return;
      }

      const lnurlResponse = await result.json();
      if (lnurlResponse?.status?.toLowerCase() !== 'ok') {
        // biome-ignore lint/suspicious/noConsole: deliberate error report of a rejected LNURL withdraw redemption (asserted by the spec)
        console.error(lnurlResponse, 'error with redeeming');
        Alert.alert(LL.RedeemBitcoinScreen.redeemingError(), lnurlResponse.reason);
      }
    },
    [scannedInvoice, LL.RedeemBitcoinScreen],
  );

  return receiveViaNFC;
};
