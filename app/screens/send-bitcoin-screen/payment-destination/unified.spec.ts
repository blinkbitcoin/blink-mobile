import { getLnurlFromUnifiedUri } from "@app/screens/send-bitcoin-screen/payment-destination/unified"

// LNURL from issue #3964 (BTCPay unified QR), lowercased
const lnurl =
  "lnurl1dp68gurn8ghj7cn5vdcxz7fwwpjhg7nnvd5zuet49ap9gse024y5cnj42fxz7urp0yhkjt64f44yxdr3f3vxz3nhxdmhxkt2v9png33kgg7u80eh"
const address = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4"

describe("getLnurlFromUnifiedUri", () => {
  it("returns undefined when the URI has no lightning param", () => {
    expect(getLnurlFromUnifiedUri(`bitcoin:${address}?amount=0.001`)).toBeUndefined()
  })

  it("returns undefined for a plain address", () => {
    expect(getLnurlFromUnifiedUri(address)).toBeUndefined()
  })

  it("extracts an LNURL given as the first param", () => {
    expect(getLnurlFromUnifiedUri(`bitcoin:${address}?lightning=${lnurl}`)).toBe(lnurl)
  })

  it("extracts an LNURL given after other params and stops at the next one", () => {
    expect(
      getLnurlFromUnifiedUri(
        `bitcoin:${address}?amount=0.001&lightning=${lnurl}&label=shop`,
      ),
    ).toBe(lnurl)
  })

  it("matches an all-uppercase URI and returns the LNURL lowercased", () => {
    expect(
      getLnurlFromUnifiedUri(
        `BITCOIN:${address.toUpperCase()}?LIGHTNING=${lnurl.toUpperCase()}`,
      ),
    ).toBe(lnurl)
  })

  it("percent-decodes the param before reading it", () => {
    expect(
      getLnurlFromUnifiedUri(`bitcoin:${address}?lightning=lightning%3A${lnurl}`),
    ).toBe(lnurl)
  })

  it("keeps the raw value when the percent-encoding is malformed", () => {
    expect(getLnurlFromUnifiedUri(`bitcoin:${address}?lightning=${lnurl}%`)).toBe(lnurl)
  })

  it("returns undefined when the lightning param is a bolt11 invoice", () => {
    expect(
      getLnurlFromUnifiedUri(`bitcoin:${address}?lightning=lnbc1pvjluezpp5`),
    ).toBeUndefined()
  })

  it("returns undefined when the lightning param is a lightning address", () => {
    expect(
      getLnurlFromUnifiedUri(`bitcoin:${address}?lightning=bob@example.com`),
    ).toBeUndefined()
  })
})
