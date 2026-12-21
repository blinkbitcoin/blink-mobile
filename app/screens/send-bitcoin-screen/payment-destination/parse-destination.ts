import {
  type Network as NetworkBlinkClient,
  PaymentType,
  parsePaymentDestination,
} from '@blinkbitcoin/blink-client';

import {
  DestinationDirection,
  InvalidDestinationReason,
  MerchantPaymentType,
  type ParseDestinationParams,
  type ParseDestinationResult,
} from './index.types';
import { resolveIntraledgerDestination } from './intraledger';
import { resolveLightningDestination } from './lightning';
import { resolveLnurlDestination } from './lnurl';
import { merchantChoiceToLnurlDestination } from './merchant';
import { resolveOnchainDestination } from './onchain';
import { getLnurlFromUnifiedUri } from './unified';

export const parseDestination = async ({
  rawInput,
  myWalletIds,
  bitcoinNetwork,
  lnurlDomains,
  accountDefaultWalletQuery,
  inputSource,
  displayCurrency,
  preferLnurlForInternalHandles,
  canPayIntraledger = true,
}: ParseDestinationParams): Promise<ParseDestinationResult> => {
  const rawTrimmed = rawInput.trim();
  const destination =
    __DEV__ && /^[^@\s]+@(?:10\.0\.2\.2|localhost):3000$/i.test(rawTrimmed)
      ? rawTrimmed.slice(0, rawTrimmed.indexOf('@'))
      : rawTrimmed;
  /** Empty for a sender that cannot pay over the ledger, so no lnurl collapses to it. */
  const intraledgerDomains = canPayIntraledger ? lnurlDomains : [];
  const parsedDestination = parsePaymentDestination({
    destination,
    network: bitcoinNetwork as NetworkBlinkClient,
    lnAddressDomains: lnurlDomains,
    inputSource,
    displayCurrency,
    preferLnurlForInternalHandles,
  });

  if (parsedDestination.paymentType === MerchantPaymentType) {
    const { merchants } = parsedDestination;
    const [merchant] = merchants;

    if (merchants.length > 1) {
      return {
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: {
          paymentType: MerchantPaymentType,
          merchants,
        },
      } as const;
    }

    if (merchant) {
      return resolveLnurlDestination({
        parsedLnurlDestination: merchantChoiceToLnurlDestination(merchant),
        lnurlDomains: intraledgerDomains,
        accountDefaultWalletQuery,
        myWalletIds,
      });
    }

    // Defensive only: when paymentType is Merchant, blink-client returns merchant values.
    return {
      valid: false,
      invalidReason: InvalidDestinationReason.UnknownDestination,
      invalidPaymentDestination: parsedDestination,
    } as const;
  }

  switch (parsedDestination.paymentType) {
    case PaymentType.IntraledgerWithFlag:
      return resolveIntraledgerDestination({
        parsedIntraledgerDestination: parsedDestination,
        accountDefaultWalletQuery,
        myWalletIds,
        flag: parsedDestination.flag,
      });
    case PaymentType.Intraledger:
      return resolveIntraledgerDestination({
        parsedIntraledgerDestination: parsedDestination,
        accountDefaultWalletQuery,
        myWalletIds,
      });
    case PaymentType.Lnurl: {
      return resolveLnurlDestination({
        parsedLnurlDestination: parsedDestination,
        lnurlDomains: intraledgerDomains,
        accountDefaultWalletQuery,
        myWalletIds,
      });
    }
    case PaymentType.Lightning: {
      return resolveLightningDestination(parsedDestination);
    }
    case PaymentType.Onchain: {
      // BIP-21 unified URIs carrying a lightning=LNURL param end up here because
      // parsePaymentDestination only resolves bolt11 lightning params. Prefer the
      // lightning option and keep the onchain address as fallback.
      const lnurl = getLnurlFromUnifiedUri(destination);
      if (lnurl) {
        try {
          const lnurlDestination = await resolveLnurlDestination({
            parsedLnurlDestination: {
              paymentType: PaymentType.Lnurl,
              valid: true,
              lnurl,
              isMerchant: false,
            },
            lnurlDomains: intraledgerDomains,
            accountDefaultWalletQuery,
            myWalletIds,
          });
          if (lnurlDestination.valid) {
            return lnurlDestination;
          }
        } catch {
          // fall back to the onchain destination on any resolution failure
        }
      }
      return resolveOnchainDestination(parsedDestination);
    }
    default: {
      return {
        valid: false,
        invalidReason: InvalidDestinationReason.UnknownDestination,
        invalidPaymentDestination: parsedDestination,
      } as const;
    }
  }
};
