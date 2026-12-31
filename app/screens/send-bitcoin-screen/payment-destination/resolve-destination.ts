import { validateUsername } from '@app/components/set-lightning-address-modal/username-validation';
import type { UsernameAvailableLazyQueryHookResult } from '@app/graphql/generated';
import { parseSparkAddress } from '@app/self-custodial/bridge';
import { wrapDestination } from '@app/self-custodial/payment-details/wrap-destination';
import { isIssuedOnchainAddressOf } from '@app/self-custodial/storage/onchain-address';
import { reportError } from '@app/utils/error-logging';
import { isPhoneNumber } from '@app/utils/phone';
import { withTimeout } from '@app/utils/with-timeout';
import { PaymentType } from '@blinkbitcoin/blink-client';
import type { BreezSdkInterface, Network } from '@breeztech/breez-sdk-spark-react-native';

import { parseDestination } from './index';
import {
  InvalidDestinationReason,
  isUnresolvedUsername,
  type ParseDestinationParams,
  type ParseDestinationResult,
} from './index.types';
import { intraledgerHandle, resolveUsername } from './resolve-username';
import { resolveSparkDestination } from './spark';

export type SparkSession = {
  sdk: BreezSdkInterface | null;
  network: Network;
  /**
   * The account the SDK is connected as, whose issued on-chain addresses are its own.
   * Required, null before the SDK is connected, so a caller cannot leave the own-address
   * check out by omission.
   */
  accountId: string | null;
};

/**
 * Rejects an on-chain destination that is one of the wallet's own deposit addresses.
 * The check reads only what the receive screen recorded, so an address it cannot place
 * goes through as before.
 */
const rejectOwnOnchainAddress = async (
  destination: ParseDestinationResult,
  accountId: string | null,
): Promise<ParseDestinationResult> => {
  if (!accountId) return destination;
  if (!destination.valid) return destination;
  const { validDestination } = destination;
  if (validDestination.paymentType !== PaymentType.Onchain) return destination;
  const isOwnAddress = await isIssuedOnchainAddressOf(accountId, validDestination.address);
  if (!isOwnAddress) return destination;
  return {
    valid: false,
    invalidReason: InvalidDestinationReason.OwnOnchainAddress,
    invalidPaymentDestination: validDestination,
  };
};

/**
 * parseDestination with account-aware resolution: a custodial sender re-tries a Blink
 * username that is not a custodial account as a lightning address over LNURL; a
 * self-custodial sender resolves and wraps through the connected SDK.
 * Surrounding whitespace is trimmed off the raw input before any parsing.
 */
export const resolveDestination = async (
  rawParams: ParseDestinationParams,
  session: SparkSession,
  lnAddressHostname: string,
  usernameAvailableQuery: UsernameAvailableLazyQueryHookResult[0],
): Promise<ParseDestinationResult> => {
  const params = { ...rawParams, rawInput: rawParams.rawInput.trim() };
  const { sdk, network, accountId } = session;
  if (!sdk) {
    const parsed = await parseDestination(params);
    if (isUnresolvedUsername(parsed)) {
      const lnurlResult = await parseDestination({
        ...params,
        preferLnurlForInternalHandles: true,
      });
      if (lnurlResult.valid) return lnurlResult;
      return checkUnresolvedUsername(parsed, lnurlResult, usernameAvailableQuery);
    }
    return parsed;
  }

  const sparkParsed = await parseSparkAddress(sdk, params.rawInput, network);
  if (sparkParsed) {
    return wrapDestination(resolveSparkDestination(sparkParsed), sdk);
  }

  /**
   * A self-custodial wallet has no token for the intraledger mutation a Blink handle
   * would otherwise resolve to, so its own accounts are paid over lightning like
   * anyone else's. Its domains are declared for the same reason the flag is set: they
   * are what lets a Blink pay code be recognised as naming an account rather than
   * being fetched as an opaque lnurl, which is what showed the pay host on screen.
   */
  const selfCustodialParams = {
    ...params,
    preferLnurlForInternalHandles: true,
    canPayIntraledger: false,
  };
  const parsed = await parseDestination(selfCustodialParams);
  const resolved = await resolveUsername(parsed, lnAddressHostname, (rawInput) =>
    parseDestination({ ...selfCustodialParams, rawInput }),
  );
  const destination = await mapInternalLnurlError(
    resolved,
    lnAddressHostname,
    params.lnurlDomains,
    usernameAvailableQuery,
  );
  const checked = await rejectOwnOnchainAddress(destination, accountId);
  return wrapDestination(checked, sdk);
};

/** How long the sender waits for the backend after the address server already failed. */
export const USERNAME_LOOKUP_TIMEOUT_MS = 10_000;

/** The backend refuses to look up a name it would never have given out, so there is no
 *  point in asking. A phone number is a handle too, and the backend takes it with "+", with
 *  "00" or with neither. */
const canBeHandle = (handle: string): boolean =>
  validateUsername(handle).valid || isPhoneNumber(`+${handle.replace(/^(\+|00)/, '')}`);

/**
 * Why a username did not resolve when the address server gave no usable answer. The server
 * replies the same way for a name nobody holds as for its own failure, so the backend is
 * asked instead: it checks both account types. Only a name it confirms as free, or one no
 * account can have, does not exist; a taken name, an error or no answer in time leaves the
 * payee unverified.
 */
const unresolvedUsernameReason = async (
  username: string,
  usernameAvailableQuery: UsernameAvailableLazyQueryHookResult[0],
): Promise<
  | typeof InvalidDestinationReason.UsernameDoesNotExist
  | typeof InvalidDestinationReason.DestinationUnverifiable
> => {
  if (!canBeHandle(username)) return InvalidDestinationReason.UsernameDoesNotExist;
  try {
    const { data } = await withTimeout(
      usernameAvailableQuery({
        variables: { username },
        // a retry must not join a request that is still hanging
        context: { queryDeduplication: false },
      }),
      USERNAME_LOOKUP_TIMEOUT_MS,
      'Username lookup',
    );
    return data?.usernameAvailable === true
      ? InvalidDestinationReason.UsernameDoesNotExist
      : InvalidDestinationReason.DestinationUnverifiable;
  } catch (err) {
    reportError('Username lookup', err);
    return InvalidDestinationReason.DestinationUnverifiable;
  }
};

/**
 * The backend holds no custodial account under this name, but it may still belong to a
 * self-custodial one that the address server failed to serve.
 */
const checkUnresolvedUsername = async (
  parsed: ParseDestinationResult,
  lnurlResult: ParseDestinationResult,
  usernameAvailableQuery: UsernameAvailableLazyQueryHookResult[0],
): Promise<ParseDestinationResult> => {
  const isServiceError =
    !lnurlResult.valid && lnurlResult.invalidReason === InvalidDestinationReason.LnurlServiceError;
  const handle = intraledgerHandle(parsed);
  if (parsed.valid || !isServiceError || !handle) return parsed;
  const invalidReason = await unresolvedUsernameReason(handle, usernameAvailableQuery);
  return { ...parsed, invalidReason };
};

const mapInternalLnurlError = async (
  result: ParseDestinationResult,
  lnAddressHostname: string,
  lnurlDomains: readonly string[],
  usernameAvailableQuery: UsernameAvailableLazyQueryHookResult[0],
): Promise<ParseDestinationResult> => {
  if (result.valid) return result;
  const dest = result.invalidPaymentDestination;
  if (!dest || dest.paymentType !== PaymentType.Lnurl || !('lnurl' in dest)) return result;
  const atIdx = dest.lnurl.indexOf('@');
  if (atIdx <= 0) return result;
  const handle = dest.lnurl.slice(0, atIdx);
  const host = dest.lnurl.slice(atIdx + 1).toLowerCase();
  const isInternal =
    host === lnAddressHostname.toLowerCase() || lnurlDomains.some((d) => d.toLowerCase() === host);
  if (!isInternal) return result;
  if (result.invalidReason === InvalidDestinationReason.LnurlUnsupported) {
    return {
      valid: false,
      invalidReason: InvalidDestinationReason.UsernameDoesNotExist,
      invalidPaymentDestination: {
        valid: true,
        paymentType: PaymentType.Intraledger,
        handle,
      },
    };
  }
  if (result.invalidReason === InvalidDestinationReason.LnurlServiceError) {
    return {
      valid: false,
      invalidReason: await unresolvedUsernameReason(handle, usernameAvailableQuery),
      invalidPaymentDestination: {
        valid: true,
        paymentType: PaymentType.Intraledger,
        handle,
      },
    };
  }
  return result;
};
