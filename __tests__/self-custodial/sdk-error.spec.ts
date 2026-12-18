/* eslint-disable camelcase */
import { readFileSync } from "fs"
import { join } from "path"

import { it } from "@jest/globals"
import {
  classifySdkError,
  getSdkErrorReason,
  isPriceMovedRefusal,
  BalanceMovedError,
  QuoteMovedError,
  SelfCustodialErrorCode,
} from "@app/self-custodial/sdk-error"

jest.mock("@breeztech/breez-sdk-spark-react-native", () => {
  const tags = {
    SparkError: "SparkError",
    InsufficientFunds: "InsufficientFunds",
    InvalidUuid: "InvalidUuid",
    InvalidInput: "InvalidInput",
    NetworkError: "NetworkError",
    StorageError: "StorageError",
    ChainServiceError: "ChainServiceError",
    MaxDepositClaimFeeExceeded: "MaxDepositClaimFeeExceeded",
    MissingUtxo: "MissingUtxo",
    LnurlError: "LnurlError",
    Signer: "Signer",
    OptimizationAlreadyRunning: "OptimizationAlreadyRunning",
    OptimizationCancelled: "OptimizationCancelled",
    InsufficientCpfpFunds: "InsufficientCpfpFunds",
    DepositClaimInProgress: "DepositClaimInProgress",
    RefundReplacementFeeTooLow: "RefundReplacementFeeTooLow",
    CrossChainAmountOutOfRange: "CrossChainAmountOutOfRange",
    CrossChainRouteUnavailable: "CrossChainRouteUnavailable",
    CrossChainDisabled: "CrossChainDisabled",
    DepositTooSmall: "DepositTooSmall",
    TokenAllowance: "TokenAllowance",
    ConversionAmountOutOfRange: "ConversionAmountOutOfRange",
    Generic: "Generic",
  }
  return {
    SdkError: {
      instanceOf: (obj: unknown) =>
        typeof obj === "object" && obj !== null && "tag" in obj,
    },
    SdkError_Tags: tags,
  }
})

const sdkError = (tag: string, inner?: readonly [string]) => ({ tag, inner })

describe("classifySdkError", () => {
  it("classifies a send-all stopped for a moved quote as QuoteMoved", () => {
    expect(classifySdkError(new QuoteMovedError())).toBe(
      SelfCustodialErrorCode.QuoteMoved,
    )
  })

  /** blink-mobile#4476 review: a balance that moved is not a price that moved. */
  it("classifies a dollar send-all stopped for a moved balance as BalanceMoved", () => {
    const err = new BalanceMovedError()

    expect(classifySdkError(err)).toBe(SelfCustodialErrorCode.BalanceMoved)
    expect(err).toBeInstanceOf(QuoteMovedError)
    expect(err.name).toBe("BalanceMovedError")
  })

  it("classifies non-SdkError exceptions as Generic", () => {
    expect(classifySdkError(new Error("plain js error"))).toBe(
      SelfCustodialErrorCode.Generic,
    )
    expect(classifySdkError("string thrown")).toBe(SelfCustodialErrorCode.Generic)
    expect(classifySdkError(undefined)).toBe(SelfCustodialErrorCode.Generic)
  })

  it("maps InsufficientFunds tag directly", () => {
    expect(classifySdkError(sdkError("InsufficientFunds"))).toBe(
      SelfCustodialErrorCode.InsufficientFunds,
    )
  })

  it("maps MaxDepositClaimFeeExceeded as InsufficientFunds (not enough left for fees)", () => {
    expect(classifySdkError(sdkError("MaxDepositClaimFeeExceeded"))).toBe(
      SelfCustodialErrorCode.InsufficientFunds,
    )
  })

  /** A CPFP fee-reserve shortfall on a unilateral exit is not the user's balance being too
   *  low, so it must not render the insufficient-funds copy. */
  it("maps InsufficientCpfpFunds (0.22) as Generic, not InsufficientFunds", () => {
    expect(classifySdkError(sdkError("InsufficientCpfpFunds"))).toBe(
      SelfCustodialErrorCode.Generic,
    )
  })

  it("maps the 0.22 optimization state conflicts to Generic", () => {
    for (const tag of ["OptimizationAlreadyRunning", "OptimizationCancelled"]) {
      expect(classifySdkError(sdkError(tag))).toBe(SelfCustodialErrorCode.Generic)
    }
  })

  it("maps a deposit claim already in progress (0.26) to Generic", () => {
    expect(classifySdkError(sdkError("DepositClaimInProgress"))).toBe(
      SelfCustodialErrorCode.Generic,
    )
  })

  it("maps a refund fee too low to replace the pending one (0.26) to InvalidInput", () => {
    expect(classifySdkError(sdkError("RefundReplacementFeeTooLow"))).toBe(
      SelfCustodialErrorCode.InvalidInput,
    )
  })

  it("maps the cross-chain and token allowance refusals to Generic", () => {
    for (const tag of [
      "CrossChainAmountOutOfRange",
      "CrossChainRouteUnavailable",
      "CrossChainDisabled",
      "TokenAllowance",
    ]) {
      expect(classifySdkError(sdkError(tag))).toBe(SelfCustodialErrorCode.Generic)
    }
  })

  it("maps a deposit too small to claim (0.27) to BelowMinimum", () => {
    expect(classifySdkError(sdkError("DepositTooSmall"))).toBe(
      SelfCustodialErrorCode.BelowMinimum,
    )
  })

  it("maps NetworkError and ChainServiceError to NetworkError", () => {
    expect(classifySdkError(sdkError("NetworkError"))).toBe(
      SelfCustodialErrorCode.NetworkError,
    )
    expect(classifySdkError(sdkError("ChainServiceError"))).toBe(
      SelfCustodialErrorCode.NetworkError,
    )
  })

  /** 0.32 raises an operator or service provider it could not reach as NetworkError,
   *  where 0.27 raised it as SparkError with the same text (spark-sdk #1463). */
  it.each([
    "Operator RPC error: Transport error: connection refused",
    "Service error: Service connection error: unavailable",
    "Tree service error: RPC error: deadline exceeded",
    "Token output service error: RPC error: unavailable",
    "SSP error: Network error: lost (code: 503)",
  ])(
    "reads an unreachable Spark wallet NetworkError as the SparkError it was: %s",
    (text) => {
      const asSparkError = classifySdkError(sdkError("SparkError", [text]))

      expect(classifySdkError(sdkError("NetworkError", [text]))).toBe(asSparkError)
    },
  )

  it("reads an unreachable operator with no hint in its text as Generic, as before", () => {
    expect(
      classifySdkError(
        sdkError("NetworkError", ["Operator RPC error: Connection: closed"]),
      ),
    ).toBe(SelfCustodialErrorCode.Generic)
  })

  it("keeps any other NetworkError a network error", () => {
    expect(
      classifySdkError(sdkError("NetworkError", ["error sending request for url"])),
    ).toBe(SelfCustodialErrorCode.NetworkError)
  })

  it("reads a conversion the SDK stopped waiting for (0.32) as the timeout it was", () => {
    expect(
      classifySdkError(
        sdkError("Generic", ["Conversion pending: Orchestra quote q1 has not settled"]),
      ),
    ).toBe(SelfCustodialErrorCode.NetworkError)
  })

  /** Up to 0.31 the timeout text named nothing else, so no other hint could match it. */
  it("reads a pending conversion as the timeout it was, whatever words the provider adds", () => {
    expect(
      classifySdkError(
        sdkError("Generic", [
          "Conversion pending: Orchestra quote q1 has not settled: insufficient liquidity",
        ]),
      ),
    ).toBe(SelfCustodialErrorCode.NetworkError)
  })

  /** The SDK's text (orchestra.rs, 0.32.0), raised before the deposit goes out. */
  it("reads a conversion quote refused as the price moved as a moved quote", () => {
    expect(
      classifySdkError(
        sdkError("Generic", [
          "The price moved: the quote delivers at least 860000, below the 870000 required",
        ]),
      ),
    ).toBe(SelfCustodialErrorCode.QuoteMoved)
  })

  /** After its deposit went out, a failed order passes on the provider's words. */
  it("does not read a failed conversion whose provider says the price moved as a moved quote", () => {
    expect(
      classifySdkError(
        sdkError("Generic", ["Conversion failed: The price moved beyond the slippage"]),
      ),
    ).toBe(SelfCustodialErrorCode.Generic)
  })

  it("tells the SDK's price-moved refusal apart from the app's own moved quote", () => {
    const refusal = sdkError("Generic", [
      "The price moved: the quote delivers at least 860000, below the 870000 required",
    ])
    expect(isPriceMovedRefusal(refusal)).toBe(true)
    expect(isPriceMovedRefusal(new QuoteMovedError())).toBe(false)
    expect(
      isPriceMovedRefusal(
        sdkError("Generic", ["Conversion failed: The price moved beyond the slippage"]),
      ),
    ).toBe(false)
  })

  it.each([
    [true, SelfCustodialErrorCode.BelowMinimum],
    [false, SelfCustodialErrorCode.Generic],
  ])(
    "maps a conversion amount out of range with tooSmall %s to %s",
    (tooSmall, expected) => {
      const err = {
        tag: "ConversionAmountOutOfRange",
        inner: { reason: "out of range", tooSmall, boundAmount: undefined, docsUrl: "" },
      }

      expect(classifySdkError(err)).toBe(expected)
    },
  )

  it("maps invalid-input shaped tags to InvalidInput", () => {
    for (const tag of ["InvalidInput", "InvalidUuid", "LnurlError", "MissingUtxo"]) {
      expect(classifySdkError(sdkError(tag))).toBe(SelfCustodialErrorCode.InvalidInput)
    }
  })

  it("maps purely technical tags to Generic", () => {
    for (const tag of ["StorageError", "Signer"]) {
      expect(classifySdkError(sdkError(tag))).toBe(SelfCustodialErrorCode.Generic)
    }
  })

  it("refines SparkError using its inner string", () => {
    expect(
      classifySdkError(
        sdkError("SparkError", ["Tree service error: insufficient funds"]),
      ),
    ).toBe(SelfCustodialErrorCode.InsufficientFunds)
    expect(classifySdkError(sdkError("SparkError", ["amount below minimum"]))).toBe(
      SelfCustodialErrorCode.BelowMinimum,
    )
    expect(classifySdkError(sdkError("SparkError", ["network unreachable"]))).toBe(
      SelfCustodialErrorCode.NetworkError,
    )
    expect(classifySdkError(sdkError("SparkError", ["request timeout"]))).toBe(
      SelfCustodialErrorCode.NetworkError,
    )
  })

  it("refines Generic using its inner string (real-world conversion failure)", () => {
    expect(
      classifySdkError(
        sdkError("Generic", [
          "Wallet: Service error: token output service error: insufficient funds",
        ]),
      ),
    ).toBe(SelfCustodialErrorCode.InsufficientFunds)
  })

  it("falls back to the tag mapping when no inner hint matches", () => {
    expect(classifySdkError(sdkError("SparkError", ["some other failure"]))).toBe(
      SelfCustodialErrorCode.Generic,
    )
    expect(classifySdkError(sdkError("Generic", ["unrecognized cause"]))).toBe(
      SelfCustodialErrorCode.Generic,
    )
  })

  it("handles wrapper tags missing or malformed inner without throwing", () => {
    expect(classifySdkError(sdkError("Generic"))).toBe(SelfCustodialErrorCode.Generic)
    expect(classifySdkError({ tag: "SparkError", inner: [] })).toBe(
      SelfCustodialErrorCode.Generic,
    )
  })

  it("refines InvalidInput using its inner string", () => {
    expect(classifySdkError(sdkError("InvalidInput", ["amount below minimum"]))).toBe(
      SelfCustodialErrorCode.BelowMinimum,
    )
  })

  it("refines InsufficientFunds using its inner string", () => {
    expect(
      classifySdkError(sdkError("InsufficientFunds", ["amount below minimum"])),
    ).toBe(SelfCustodialErrorCode.BelowMinimum)
  })

  it("falls back to the tag mapping for InvalidInput when no inner hint matches", () => {
    expect(classifySdkError(sdkError("InvalidInput", ["some other failure"]))).toBe(
      SelfCustodialErrorCode.InvalidInput,
    )
  })

  it("locks INNER_HINTS precedence: 'minimum' wins over 'insufficient' when both match", () => {
    // The order in INNER_HINTS is load-bearing: "minimum" precedes "insufficient",
    // so an SDK error like "amount below minimum due to insufficient funds" classifies
    // as BelowMinimum (record-deleting) rather than InsufficientFunds (record-retrying).
    expect(
      classifySdkError(
        sdkError("SparkError", ["amount below minimum due to insufficient funds"]),
      ),
    ).toBe(SelfCustodialErrorCode.BelowMinimum)
  })

  it("falls through to tag mapping when inner is an empty string", () => {
    // The `if (inner)` falsy-check in classifySdkError treats "" the same as
    // missing inner: tag-level mapping, no refinement.
    expect(classifySdkError(sdkError("SparkError", [""]))).toBe(
      SelfCustodialErrorCode.Generic,
    )
  })
})

/**
 * The SDK's refusal of a quote as the price moved, read from the native library
 * installed: a release that words it otherwise fails here, rather than reading on a
 * device as another failure, whose conversion would not be sent again.
 */
describe("the installed SDK's price-moved refusal", () => {
  const nativeLibrary = join(
    __dirname,
    "../../node_modules/@breeztech/breez-sdk-spark-react-native",
    "android/src/main/jniLibs/arm64-v8a/libbreez_sdk_spark_bindings.so",
  )
  /** What comes before the amounts, as `token_conversion/orchestra.rs` formats it. */
  const REFUSAL_START = "The price moved: the quote delivers at least "

  it("is worded in the installed SDK as the app reads it", () => {
    const isInTheSdk = readFileSync(nativeLibrary).includes(REFUSAL_START)
    const refusal = sdkError("Generic", [
      `${REFUSAL_START}860000, below the 870000 required`,
    ])

    expect(isInTheSdk).toBe(true)
    expect(isPriceMovedRefusal(refusal)).toBe(true)
    expect(classifySdkError(refusal)).toBe(SelfCustodialErrorCode.QuoteMoved)
  })
})

describe("getSdkErrorReason", () => {
  it("returns the LNURL service reason from a LnurlError inner string", () => {
    expect(getSdkErrorReason(sdkError("LnurlError", ["Voucher already claimed"]))).toBe(
      "Voucher already claimed",
    )
  })

  it("returns undefined for non-LnurlError tags so raw SDK diagnostics never reach the user", () => {
    expect(
      getSdkErrorReason(sdkError("Generic", ["internal spark failure"])),
    ).toBeUndefined()
    expect(
      getSdkErrorReason(sdkError("NetworkError", ["request timeout"])),
    ).toBeUndefined()
  })

  it("returns undefined when a LnurlError carries no inner string", () => {
    expect(getSdkErrorReason(sdkError("LnurlError"))).toBeUndefined()
  })

  it("returns undefined for non-SdkError throwables", () => {
    expect(getSdkErrorReason(new Error("plain js error"))).toBeUndefined()
  })
})
