import { utils as lnurlUtils } from "lnurl-pay"

import { isBlinkLnurlHost } from "../config"

/** Who an LNURL-pay send is to, as far as the app itself can tell. */
export type LnurlRecipient = {
  /** What the amount and review screens name the recipient by. */
  display: string
  /** The Lightning address the send is to, only when the app knows it is the recipient's:
   *  what the contact is saved as and what the wallet records with the payment. */
  address?: string
  /** The host the pay request was fetched from, as the input names it. */
  servedBy?: string
}

const normaliseDomain = (domain: string): string =>
  domain.toLowerCase().replace(/\.$/, "")

/** The host lnurl-pay fetches for an input; it throws on bech32 it cannot decode. */
const fetchedHostOf = (lnurl: string): string | undefined => {
  try {
    const url = lnurlUtils.decodeUrlOrAddress(lnurl.trim())
    return url ? normaliseDomain(new URL(url).hostname) || undefined : undefined
  } catch {
    return undefined
  }
}

const asAddress = (value: string): string | undefined => {
  const parsed = lnurlUtils.parseLightningAddress(value.trim())
  return parsed ? `${parsed.username}@${normaliseDomain(parsed.domain)}` : undefined
}

const domainOf = (address: string): string => address.slice(address.lastIndexOf("@") + 1)

/** Whether the host that answered stands behind an identifier at this domain: its own,
 *  or a Blink domain answered for by a Blink host. */
const isVouchedFor = (claimedDomain: string, servedBy: string): boolean =>
  claimedDomain === servedBy ||
  (isBlinkLnurlHost(claimedDomain) && isBlinkLnurlHost(servedBy))

/**
 * Who to name for an LNURL-pay send, from what the app resolved rather than from what the
 * paid server says about itself (blink-wip#2561). A pay request's `text/identifier` is
 * the server's own claim: any endpoint can name itself `someone@blink.sv` while its
 * callback is paid. LUD-06 asks wallets to show the domain the LNURL came from, and the
 * identifier is shown only where that domain stands behind it.
 *
 * The host the input names is what was fetched: an address's domain, or the URL a code
 * decodes to (lnurl-pay picks its URL with the same `decodeUrlOrAddress`). The identifier
 * is named when its domain is that host, or when both are Blink's own, since
 * blink-lnurl-server answers on `lnurl.*` for addresses at the bare domain: a phone
 * number typed as `+…@pay.blink.sv` is then named by the account it belongs to.
 * Otherwise a typed address (or one a Blink pay code was read as) is named as typed, and
 * a scanned code by its host.
 */
export const lnurlRecipientOf = (lnurl: string, identifier: string): LnurlRecipient => {
  const typedAddress = asAddress(lnurl)
  const servedBy = typedAddress ? domainOf(typedAddress) : fetchedHostOf(lnurl)
  if (!servedBy) return { display: lnurl }

  const claimed = asAddress(identifier)
  if (claimed && isVouchedFor(domainOf(claimed), servedBy)) {
    return { display: claimed, address: claimed, servedBy }
  }

  if (typedAddress) return { display: typedAddress, address: typedAddress, servedBy }
  return { display: servedBy, servedBy }
}
