import { getLightningAddress } from '@app/utils/pay-links';
import { type ParsedPaymentDestination, PaymentType } from '@blinkbitcoin/blink-client';

import {
  InvalidDestinationReason,
  isSendDestination,
  type ParseDestinationResult,
  type ValidParsedPaymentDestination,
} from './index.types';

const parsedPaymentDestination = (
  result: ParseDestinationResult,
): ValidParsedPaymentDestination | ParsedPaymentDestination | undefined => {
  if (isSendDestination(result)) return result.validDestination;
  if (
    !result.valid &&
    (result.invalidReason === InvalidDestinationReason.UsernameDoesNotExist ||
      /** The backend could not be asked. The Lightning Address route runs against a
       *  different host, so it is still worth trying rather than giving up here. */
      result.invalidReason === InvalidDestinationReason.DestinationUnverifiable)
  ) {
    return result.invalidPaymentDestination;
  }
  return undefined;
};

/** The Blink username or phone number a result names, when it names one. */
export const intraledgerHandle = (result: ParseDestinationResult): string | undefined => {
  const destination = parsedPaymentDestination(result);
  if (!destination) return undefined;
  if (
    destination.paymentType === PaymentType.Intraledger ||
    destination.paymentType === PaymentType.IntraledgerWithFlag
  ) {
    return destination.handle;
  }
  return undefined;
};

/**
 * Re-resolves a bare Blink username as its Lightning Address so a self-custodial
 * account pays it over LNURL instead of the custodial intraledger mutation it has
 * no token for. A Blink username that does not resolve to a custodial account is
 * also re-tried this way, since it may belong to a self-custodial recipient.
 * Non-username destinations pass through unchanged.
 */
export const resolveUsername = async (
  result: ParseDestinationResult,
  lnAddressHostname: string,
  resolveLnAddress: (rawInput: string) => Promise<ParseDestinationResult>,
): Promise<ParseDestinationResult> => {
  const handle = intraledgerHandle(result);
  if (!handle) return result;
  const lnurlResult = await resolveLnAddress(getLightningAddress(lnAddressHostname, handle));
  if (
    !lnurlResult.valid &&
    lnurlResult.invalidReason === InvalidDestinationReason.LnurlUnsupported &&
    !result.valid &&
    result.invalidReason === InvalidDestinationReason.DestinationUnverifiable
  ) {
    return lnurlResult;
  }
  return !lnurlResult.valid && !result.valid ? result : lnurlResult;
};
