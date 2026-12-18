import {
  ConversionStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentType,
} from "@breeztech/breez-sdk-spark-react-native"

import { createBuildTransactionsCsvBase64 } from "@app/self-custodial/adapters/export-csv"

jest.mock("@app/self-custodial/config", () => ({
  requireSparkTokenIdentifier: () => "test-token-id",
  sparkTokenIdentifier: () => "test-token-id",
}))

const completedReceive = {
  id: "keep-1",
  paymentType: PaymentType.Receive,
  status: PaymentStatus.Completed,
  method: PaymentMethod.Lightning,
  amount: 1000n,
  fees: 0n,
  timestamp: 1735689600n,
  details: {
    tag: "Lightning",
    inner: {
      description: "kept",
      destinationPubkey: "02pub",
      htlcDetails: { paymentHash: "hash1" },
      lnurlPayInfo: undefined,
    },
  },
  conversionDetails: undefined,
}

const failedSend = {
  ...completedReceive,
  id: "failed-1",
  paymentType: PaymentType.Send,
  status: PaymentStatus.Failed,
}

const unknownTokenPayment = {
  ...completedReceive,
  id: "unknown-token-1",
  method: PaymentMethod.Token,
  details: {
    tag: "Token",
    inner: {
      metadata: { identifier: "someone-elses-token", ticker: "XXX", decimals: 6 },
      txHash: "xxxhash",
      txType: "Transfer",
      invoiceDetails: undefined,
      conversionInfo: undefined,
    },
  },
}

/** What a transfer of the user's own sent, as 0.32 lists it while the conversion settles. */
const settlingTransferSend = {
  ...completedReceive,
  id: "settling-transfer-1",
  paymentType: PaymentType.Send,
  status: PaymentStatus.Completed,
  method: PaymentMethod.Spark,
  details: {
    tag: "Spark",
    inner: {
      invoiceDetails: undefined,
      htlcDetails: undefined,
      conversionInfo: {
        tag: "Amm",
        inner: {
          poolId: "orchestra:quote",
          conversionId: "conversion",
          status: ConversionStatus.Pending,
          fee: undefined,
          purpose: { tag: "SelfTransfer" },
        },
      },
    },
  },
}

const createSdkStub = (payments: unknown[]) => ({
  getInfo: jest.fn().mockResolvedValue({ identityPubkey: "pubkey123" }),
  listPayments: jest.fn().mockResolvedValue({ payments }),
})

const decodeCsv = (base64: string | null): string =>
  Buffer.from(base64 ?? "", "base64").toString("utf8")

describe("createBuildTransactionsCsvBase64", () => {
  it("builds a base64 CSV from the full history", async () => {
    const buildCsv = createBuildTransactionsCsvBase64(
      createSdkStub([completedReceive]) as never,
    )

    const csv = decodeCsv(await buildCsv())

    expect(csv.startsWith("id,walletId,type,")).toBe(true)
    expect(csv).toContain("keep-1")
    expect(csv).toContain("pubkey123-btc")
  })

  it("excludes failed and unknown-token payments", async () => {
    const buildCsv = createBuildTransactionsCsvBase64(
      createSdkStub([completedReceive, failedSend, unknownTokenPayment]) as never,
    )

    const csv = decodeCsv(await buildCsv())

    expect(csv).toContain("keep-1")
    expect(csv).not.toContain("failed-1")
    expect(csv).not.toContain("unknown-token-1")
  })

  /** As the history screen shows it: a transfer still settling, pending. */
  it("exports what a transfer of the user's own sent while it settles, as pending", async () => {
    const buildCsv = createBuildTransactionsCsvBase64(
      createSdkStub([completedReceive, settlingTransferSend]) as never,
    )

    const csv = decodeCsv(await buildCsv())
    const settlingRow = csv
      .split("\n")
      .find((row) => row.startsWith("settling-transfer-1"))

    expect(csv).toContain("keep-1")
    expect(settlingRow?.split(",")[8]).toBe("true")
  })

  /** As the history screen shows it once its delivery is in: that delivery alone. */
  it("exports a transfer whose delivery is in as that delivery alone", async () => {
    const delivery = {
      ...settlingTransferSend,
      id: "transfer-delivery-1",
      paymentType: PaymentType.Receive,
      details: {
        ...settlingTransferSend.details,
        inner: {
          ...settlingTransferSend.details.inner,
          conversionInfo: {
            tag: "Amm",
            inner: {
              ...settlingTransferSend.details.inner.conversionInfo.inner,
              status: ConversionStatus.Completed,
            },
          },
        },
      },
    }
    const buildCsv = createBuildTransactionsCsvBase64(
      createSdkStub([delivery, settlingTransferSend]) as never,
    )

    const csv = decodeCsv(await buildCsv())

    expect(csv).toContain("transfer-delivery-1")
    expect(csv).not.toContain("settling-transfer-1")
  })

  it("resolves null when nothing is exportable", async () => {
    const buildCsv = createBuildTransactionsCsvBase64(
      createSdkStub([failedSend]) as never,
    )

    await expect(buildCsv()).resolves.toBeNull()
  })
})
