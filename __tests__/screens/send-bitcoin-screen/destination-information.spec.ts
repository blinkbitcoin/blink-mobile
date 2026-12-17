import { Network } from "@app/graphql/generated"
import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import { invalidDestinationInformation } from "@app/screens/send-bitcoin-screen/destination-information"
import { InvalidDestinationReason } from "@app/screens/send-bitcoin-screen/payment-destination/index.types"

const wrongNetwork = {
  valid: false,
  invalidReason: InvalidDestinationReason.WrongNetwork,
  invalidPaymentDestination: {},
} as never

const bank = { bankName: "Blink", lnDomain: "blink.sv" }

describe("invalidDestinationInformation: a destination for another network (#4504)", () => {
  beforeAll(() => {
    loadLocale("en")
  })

  it("names mainnet as the wallet's network on mainnet", () => {
    const LL = i18nObject("en")
    expect(
      invalidDestinationInformation(wrongNetwork, LL, {
        ...bank,
        bitcoinNetwork: Network.Mainnet,
      })?.error,
    ).toBe("This is for a different network. Your wallet is on mainnet.")
  })
  ;[Network.Signet, Network.Regtest, Network.Testnet].forEach((bitcoinNetwork) =>
    it(`names ${bitcoinNetwork} as testnet`, () => {
      const LL = i18nObject("en")
      expect(
        invalidDestinationInformation(wrongNetwork, LL, { ...bank, bitcoinNetwork })
          ?.error,
      ).toBe("This is for a different network. Your wallet is on testnet.")
    }),
  )
})
