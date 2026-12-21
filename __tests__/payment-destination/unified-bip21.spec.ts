import { getParams } from "js-lnurl"
import { requestPayServiceParams, LnUrlPayServiceResponse, Satoshis } from "lnurl-pay"

import { Network } from "@app/graphql/generated"
import {
  getLnurlFromUnifiedUri,
  hasUnreadableAmount,
  parseDestination,
} from "@app/screens/send-bitcoin-screen/payment-destination"
import {
  DestinationDirection,
  InvalidDestinationReason,
} from "@app/screens/send-bitcoin-screen/payment-destination/index.types"
import { createLnurlPaymentDetails } from "@app/screens/send-bitcoin-screen/payment-details"
import { PaymentType } from "@blinkbitcoin/blink-client"

// Real parser + LNURL detection; only the network boundaries are mocked.
jest.mock("js-lnurl", () => ({
  ...jest.requireActual("js-lnurl"),
  getParams: jest.fn(),
}))
jest.mock("lnurl-pay", () => ({
  ...jest.requireActual("lnurl-pay"),
  requestPayServiceParams: jest.fn(),
}))

// Payment-detail builders are lazy (createPaymentDetail closures); stub them so the
// real parser graph loads without pulling the heavy detail factories.
jest.mock("@app/screens/send-bitcoin-screen/payment-details", () => ({
  createAmountOnchainPaymentDetails: jest.fn(),
  createNoAmountOnchainPaymentDetails: jest.fn(),
  createAmountLightningPaymentDetails: jest.fn(),
  createNoAmountLightningPaymentDetails: jest.fn(),
  createIntraledgerPaymentDetails: jest.fn(),
  createLnurlPaymentDetails: jest.fn(),
}))

const mockGetParams = getParams as jest.MockedFunction<typeof getParams>
const mockRequestPayServiceParams = requestPayServiceParams as jest.MockedFunction<
  typeof requestPayServiceParams
>

// BIP-173 mainnet test vector
const onchainAddress = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4"
// LNURL from issue #3964 (BTCPay unified QR), lowercased
const lnurl =
  "lnurl1dp68gurn8ghj7cn5vdcxz7fwwpjhg7nnvd5zuet49ap9gse024y5cnj42fxz7urp0yhkjt64f44yxdr3f3vxz3nhxdmhxkt2v9png33kgg7u80eh"
// BOLT11 spec test vector (donation invoice, no expiry tag)
const bolt11 =
  "lnbc1pvjluezpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdpl2pkx2ctnv5sxxmmwwd5kgetjypeh2ursdae8g6twvus8g6rfwvs8qun0dfjkxaq8rkx3yf5tcsyz3d73gafnh3cax9rn449d9p5uxz9ezhhypd0elx87sjle52x86fux2ypatgddc6k63n7erqz25le42c4u4ecky03ylcqca784w"

const externalLnurlPayParams: LnUrlPayServiceResponse = {
  callback: "https://external.com/callback",
  fixed: false,
  min: 1 as Satoshis,
  max: 1000000 as Satoshis,
  domain: "external.com",
  metadata: [["text/plain", "pay bob"]],
  metadataHash: "hash",
  identifier: "bob@external.com",
  description: "",
  image: "",
  commentAllowed: 0,
  rawData: {},
}

const parseParams = (rawInput: string) => ({
  rawInput,
  myWalletIds: ["my-wallet-id"],
  bitcoinNetwork: Network.Mainnet,
  lnurlDomains: ["blink.sv"],
  accountDefaultWalletQuery: jest.fn() as never,
})

describe("parseDestination with unified BIP-21 URIs", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetParams.mockResolvedValue({
      status: "OK",
      reason: "",
      domain: "external.com",
      url: "https://external.com",
    } as never)
    mockRequestPayServiceParams.mockResolvedValue(externalLnurlPayParams)
  })

  it("prefers the lightning= LNURL over the onchain address", async () => {
    const destination = await parseDestination(
      parseParams(`bitcoin:${onchainAddress}?lightning=${lnurl}`),
    )

    expect(destination).toEqual(
      expect.objectContaining({
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: expect.objectContaining({
          paymentType: PaymentType.Lnurl,
          lnurl,
        }),
      }),
    )
  })

  it("handles fully-uppercase BTCPay QR content", async () => {
    const destination = await parseDestination(
      parseParams(
        `BITCOIN:${onchainAddress.toUpperCase()}?LIGHTNING=${lnurl.toUpperCase()}`,
      ),
    )

    expect(destination).toEqual(
      expect.objectContaining({
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: expect.objectContaining({
          paymentType: PaymentType.Lnurl,
          lnurl,
        }),
      }),
    )
  })

  it("prefers the LNURL even when the onchain address is on the wrong network", async () => {
    const testnetAddress = "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx"

    const destination = await parseDestination(
      parseParams(`bitcoin:${testnetAddress}?lightning=${lnurl}`),
    )

    expect(destination).toEqual(
      expect.objectContaining({
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: expect.objectContaining({
          paymentType: PaymentType.Lnurl,
          lnurl,
        }),
      }),
    )
  })

  it("falls back to the onchain address and amount when LNURL resolution fails", async () => {
    mockRequestPayServiceParams.mockRejectedValue(new Error("network error"))

    const destination = await parseDestination(
      parseParams(`bitcoin:${onchainAddress}?amount=0.001&lightning=${lnurl}`),
    )

    expect(destination).toEqual(
      expect.objectContaining({
        valid: true,
        validDestination: expect.objectContaining({
          paymentType: PaymentType.Onchain,
          address: onchainAddress,
          amount: 100000,
        }),
      }),
    )
  })

  it("falls back to the onchain address when LNURL resolution throws hard", async () => {
    mockRequestPayServiceParams.mockRejectedValue(new Error("network error"))
    mockGetParams.mockRejectedValue(new Error("network error"))

    const destination = await parseDestination(
      parseParams(`bitcoin:${onchainAddress}?lightning=${lnurl}`),
    )

    expect(destination).toEqual(
      expect.objectContaining({
        valid: true,
        validDestination: expect.objectContaining({
          paymentType: PaymentType.Onchain,
          address: onchainAddress,
        }),
      }),
    )
  })

  it("leaves plain onchain URIs untouched", async () => {
    const destination = await parseDestination(
      parseParams(`bitcoin:${onchainAddress}?amount=0.001`),
    )

    expect(destination).toEqual(
      expect.objectContaining({
        valid: true,
        validDestination: expect.objectContaining({
          paymentType: PaymentType.Onchain,
          address: onchainAddress,
        }),
      }),
    )
    expect(mockRequestPayServiceParams).not.toHaveBeenCalled()
    expect(mockGetParams).not.toHaveBeenCalled()
  })

  it("still resolves a lightning= bolt11 invoice as Lightning", async () => {
    const destination = await parseDestination(
      parseParams(`bitcoin:${onchainAddress}?lightning=${bolt11}`),
    )

    expect(destination).toEqual(
      expect.objectContaining({
        valid: true,
        validDestination: expect.objectContaining({
          paymentType: PaymentType.Lightning,
          paymentRequest: bolt11,
        }),
      }),
    )
    expect(mockRequestPayServiceParams).not.toHaveBeenCalled()
    expect(mockGetParams).not.toHaveBeenCalled()
  })
})

describe("parseDestination with a BIP-21 amount (#4504)", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetParams.mockResolvedValue({
      status: "OK",
      reason: "",
      domain: "external.com",
      url: "https://external.com",
    } as never)
    mockRequestPayServiceParams.mockResolvedValue(externalLnurlPayParams)
  })

  const createParams = {
    convertMoneyAmount: jest.fn(),
    sendingWalletDescriptor: { id: "w1", currency: "BTC" },
  } as never

  ;[
    "abc",
    "-1",
    "1e-4",
    "0,0005",
    "0.000000001",
    "21000001",
    "1X6",
    "x1",
    "0.000000005",
    "1.000000001",
    "21000000.000000004",
    "21000000.00000001",
    " 0.0005",
    "%200.0005",
    "0.0005+",
    ".",
  ].forEach((amount) =>
    it(`rejects amount=${amount} as an invalid amount rather than dropping it`, async () => {
      const destination = await parseDestination(
        parseParams(`bitcoin:${onchainAddress}?amount=${amount}`),
      )

      expect(destination).toEqual(
        expect.objectContaining({
          valid: false,
          invalidReason: InvalidDestinationReason.InvalidAmount,
        }),
      )
    }),
  )
  ;["0", "0.0", "", "%30"].forEach((amount) =>
    it(`reads amount=${amount} as no amount`, async () => {
      const destination = await parseDestination(
        parseParams(`bitcoin:${onchainAddress}?amount=${amount}`),
      )

      expect(destination).toEqual(expect.objectContaining({ valid: true }))
    }),
  )
  ;[
    ["0.00000001", 1],
    ["1.", 100_000_000],
    [".5", 50_000_000],
    ["0.29", 29_000_000],
    ["21000000", 2_100_000_000_000_000],
    ["21000000.00000000", 2_100_000_000_000_000],
  ].forEach(([amount, sats]) =>
    it(`reads amount=${amount} as ${sats} sats`, async () => {
      const destination = await parseDestination(
        parseParams(`bitcoin:${onchainAddress}?amount=${amount}`),
      )

      expect(destination).toEqual(expect.objectContaining({ valid: true }))
      if (!destination.valid || !("validDestination" in destination)) {
        throw new Error("expected a send destination")
      }
      expect(destination.validDestination).toEqual(
        expect.objectContaining({ amount: sats }),
      )
    }),
  )

  it("starts the LNURL option at the amount the URI asked for", async () => {
    const setAmount = jest.fn().mockReturnValue({ startedAt: "requested" })
    jest
      .mocked(createLnurlPaymentDetails)
      .mockReturnValueOnce({ canSetAmount: true, setAmount } as never)

    const destination = await parseDestination(
      parseParams(`bitcoin:${onchainAddress}?amount=0.0005&lightning=${lnurl}`),
    )

    expect(destination).toEqual(expect.objectContaining({ requestedAmount: 50000 }))
    if (!destination.valid || !("createPaymentDetail" in destination)) {
      throw new Error("expected a send destination")
    }
    expect(destination.createPaymentDetail(createParams)).toEqual({
      startedAt: "requested",
    })
    expect(setAmount).toHaveBeenCalledWith(expect.objectContaining({ amount: 50000 }))
  })

  it("pays on chain, at the amount asked for, when it is more than the LNURL takes", async () => {
    const destination = await parseDestination(
      parseParams(`bitcoin:${onchainAddress}?amount=0.02&lightning=${lnurl}`),
    )

    expect(destination).toEqual(
      expect.objectContaining({
        valid: true,
        validDestination: expect.objectContaining({
          paymentType: PaymentType.Onchain,
          address: onchainAddress,
          amount: 2_000_000,
        }),
      }),
    )
  })

  it("pays on chain when the amount asked for is less than the LNURL takes", async () => {
    mockRequestPayServiceParams.mockResolvedValueOnce({
      ...externalLnurlPayParams,
      min: 100_000 as Satoshis,
    })

    const destination = await parseDestination(
      parseParams(`bitcoin:${onchainAddress}?amount=0.0005&lightning=${lnurl}`),
    )

    expect(destination).toEqual(
      expect.objectContaining({
        validDestination: expect.objectContaining({
          paymentType: PaymentType.Onchain,
          amount: 50_000,
        }),
      }),
    )
  })

  it("keeps the LNURL's own starting amount over its range when the address is on the wrong network", async () => {
    const testnetAddress = "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx"
    const setAmount = jest.fn()
    jest
      .mocked(createLnurlPaymentDetails)
      .mockReturnValueOnce({ canSetAmount: true, setAmount } as never)

    const destination = await parseDestination(
      parseParams(`bitcoin:${testnetAddress}?amount=0.02&lightning=${lnurl}`),
    )
    if (!destination.valid || !("createPaymentDetail" in destination)) {
      throw new Error("expected a send destination")
    }
    destination.createPaymentDetail(createParams)

    expect(destination.validDestination).toEqual(
      expect.objectContaining({ paymentType: PaymentType.Lnurl }),
    )
    expect(setAmount).not.toHaveBeenCalled()
  })
})

/** A QR uppercased for its alphanumeric mode carries `AMOUNT=`, which blink-client
 *  doesn't read. */
describe("parseDestination with an uppercase BIP-21 AMOUNT=", () => {
  const upper = onchainAddress.toUpperCase()

  beforeEach(() => {
    jest.clearAllMocks()
    mockGetParams.mockResolvedValue({
      status: "OK",
      reason: "",
      domain: "external.com",
      url: "https://external.com",
    } as never)
    mockRequestPayServiceParams.mockResolvedValue(externalLnurlPayParams)
  })

  it("fixes the on-chain send at the amount asked for", async () => {
    const destination = await parseDestination(
      parseParams(`BITCOIN:${upper}?AMOUNT=0.0005`),
    )

    expect(destination).toEqual(
      expect.objectContaining({
        valid: true,
        validDestination: expect.objectContaining({
          paymentType: PaymentType.Onchain,
          amount: 50_000,
        }),
      }),
    )
  })

  it("rejects an unreadable one as an invalid amount", async () => {
    const destination = await parseDestination(parseParams(`BITCOIN:${upper}?AMOUNT=abc`))

    expect(destination).toEqual(
      expect.objectContaining({
        valid: false,
        invalidReason: InvalidDestinationReason.InvalidAmount,
      }),
    )
  })

  it("starts the LNURL option at it", async () => {
    const destination = await parseDestination(
      parseParams(`BITCOIN:${upper}?AMOUNT=0.0005&LIGHTNING=${lnurl.toUpperCase()}`),
    )

    expect(destination).toEqual(expect.objectContaining({ requestedAmount: 50_000 }))
  })

  it("reads an explicit zero as no amount", async () => {
    const destination = await parseDestination(parseParams(`BITCOIN:${upper}?AMOUNT=0`))

    if (!destination.valid || !("validDestination" in destination)) {
      throw new Error("expected a send destination")
    }
    expect(destination.validDestination).toEqual(
      expect.not.objectContaining({ amount: expect.any(Number) }),
    )
  })
})

describe("hasUnreadableAmount", () => {
  it("ignores a URI with no amount param", () => {
    expect(hasUnreadableAmount(`bitcoin:${onchainAddress}`)).toBe(false)
  })

  it("passes a decimal bitcoin amount", () => {
    expect(hasUnreadableAmount(`bitcoin:${onchainAddress}?amount=0.0005`)).toBe(false)
  })

  it("reads the amount whatever the case of the scheme", () => {
    expect(hasUnreadableAmount(`BITCOIN:${onchainAddress}?amount=1X6`)).toBe(true)
  })

  it("reads the param's name in any case", () => {
    expect(hasUnreadableAmount(`BITCOIN:${onchainAddress}?AMOUNT=abc`)).toBe(true)
    expect(hasUnreadableAmount(`BITCOIN:${onchainAddress}?Amount=0.0005`)).toBe(false)
  })

  it("reads only the amount param, not one named like it", () => {
    expect(hasUnreadableAmount(`bitcoin:${onchainAddress}?xamount=abc`)).toBe(false)
  })
})

describe("getLnurlFromUnifiedUri", () => {
  it("extracts an LNURL from the lightning param", () => {
    expect(getLnurlFromUnifiedUri(`bitcoin:${onchainAddress}?lightning=${lnurl}`)).toBe(
      lnurl,
    )
  })

  it("matches param name and value case-insensitively", () => {
    expect(
      getLnurlFromUnifiedUri(
        `BITCOIN:${onchainAddress.toUpperCase()}?AMOUNT=0.001&LIGHTNING=${lnurl.toUpperCase()}`,
      ),
    ).toBe(lnurl)
  })

  it("decodes percent-encoded values", () => {
    expect(
      getLnurlFromUnifiedUri(
        `bitcoin:${onchainAddress}?lightning=${encodeURIComponent(lnurl.toUpperCase())}`,
      ),
    ).toBe(lnurl)
  })

  it("keeps the raw value when percent-decoding fails", () => {
    // trailing bare "%" makes decodeURIComponent throw; the raw value still parses
    expect(
      getLnurlFromUnifiedUri(
        `bitcoin:${onchainAddress}?lightning=${lnurl.toUpperCase()}%`,
      ),
    ).toBe(lnurl)
  })

  it("returns undefined when there is no lightning param", () => {
    expect(getLnurlFromUnifiedUri(`bitcoin:${onchainAddress}?amount=0.001`)).toBe(
      undefined,
    )
  })

  it("returns undefined for bolt11 values (handled by the library)", () => {
    expect(getLnurlFromUnifiedUri(`bitcoin:${onchainAddress}?lightning=${bolt11}`)).toBe(
      undefined,
    )
  })
})
