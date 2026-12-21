import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import { typeDisplay } from "@app/screens/transaction-detail-screen/transaction-detail-screen"
import { PaymentType } from "@app/types/transaction"

const settlement = <T extends string>(typename: T) => ({ __typename: typename }) as never

loadLocale("en")
loadLocale("es")
const LL = i18nObject("en")

describe("typeDisplay", () => {
  it("returns 'Spark' when the self-custodial paymentType is Spark, even if settlementVia is Lightning", () => {
    expect(typeDisplay(settlement("SettlementViaLn"), LL, PaymentType.Spark)).toBe(
      "Spark",
    )
  })

  it("falls back to the settlementVia typename when no self-custodial paymentType is given", () => {
    expect(typeDisplay(settlement("SettlementViaOnChain"), LL)).toBe("Onchain")
    expect(typeDisplay(settlement("SettlementViaLn"), LL)).toBe("Lightning")
    expect(typeDisplay(settlement("SettlementViaIntraLedger"), LL)).toBe("Intraledger")
  })

  it("keeps the settlementVia mapping for non-Spark self-custodial paymentTypes (Lightning, Onchain)", () => {
    expect(typeDisplay(settlement("SettlementViaLn"), LL, PaymentType.Lightning)).toBe(
      "Lightning",
    )
    expect(typeDisplay(settlement("SettlementViaOnChain"), LL, PaymentType.Onchain)).toBe(
      "Onchain",
    )
  })

  it("returns 'Unknown' for missing or malformed settlementVia with no Spark hint", () => {
    expect(typeDisplay(undefined, LL)).toBe("Unknown")
    expect(typeDisplay({} as never, LL)).toBe("Unknown")
  })

  it("speaks the user's language, not the API's typename", () => {
    const es = i18nObject("es")

    expect(typeDisplay(settlement("SettlementViaOnChain"), es)).toBe(es.common.onchain())
    expect(typeDisplay(undefined, es)).toBe(es.common.unknown())
    expect(es.common.unknown()).not.toBe("Unknown")
  })
})
