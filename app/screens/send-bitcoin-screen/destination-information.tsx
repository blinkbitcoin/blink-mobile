import React from "react"
import { View } from "react-native"

import { ModalTooltip } from "@app/components/modal-tooltip/modal-tooltip"
import { Network } from "@app/graphql/generated"
import { useAppConfig } from "@app/hooks"
import { useI18nContext } from "@app/i18n/i18n-react"
import { TranslationFunctions } from "@app/i18n/i18n-types"
import { IntraledgerPaymentDestination } from "@blinkbitcoin/blink-client"
import { Text, makeStyles, useTheme } from "@rn-vui/themed"

import {
  InvalidDestination,
  InvalidDestinationReason,
} from "./payment-destination/index.types"
import { DestinationState, SendBitcoinDestinationState } from "./send-bitcoin-reducer"

/** What the wrong-network message calls the wallet's network: any network but mainnet is
 *  one a wallet only uses for testing. Unknown only before the network loads, and no code
 *  is parsed until it has. */
const walletNetworkLabel = (bitcoinNetwork: Network | null | undefined) =>
  bitcoinNetwork && bitcoinNetwork !== Network.Mainnet ? "testnet" : "mainnet"

const createToLnAddress = (lnDomain: string) => {
  return (handle: string) => {
    return `${handle}@${lnDomain}`
  }
}

/**
 * The words for why a destination can't be paid, shared by the destination field and the
 * scanner so the two never tell the same code apart differently. Undefined for a reason
 * with nothing more specific to say than that the destination isn't valid.
 */
export const invalidDestinationInformation = (
  invalidDestination: InvalidDestination,
  translate: TranslationFunctions,
  bankDetails: { bankName: string; lnDomain: string; bitcoinNetwork?: Network | null },
): { error: string; adviceTooltip?: { text: string } } | undefined => {
  const { bankName, lnDomain, bitcoinNetwork } = bankDetails
  const toLnAddress = createToLnAddress(lnDomain)

  switch (invalidDestination.invalidReason) {
    case InvalidDestinationReason.InvoiceExpired:
      return {
        error: translate.SendBitcoinDestinationScreen.expiredInvoice(),
      }
    case InvalidDestinationReason.WrongNetwork:
      return {
        error: translate.SendBitcoinDestinationScreen.wrongNetwork({
          network: walletNetworkLabel(bitcoinNetwork),
        }),
      }
    case InvalidDestinationReason.InvalidAmount:
      return {
        error: translate.SendBitcoinDestinationScreen.invalidAmount(),
      }
    case InvalidDestinationReason.UsernameDoesNotExist:
      return {
        error: translate.SendBitcoinDestinationScreen.usernameDoesNotExist({
          lnAddress: toLnAddress(
            (
              invalidDestination.invalidPaymentDestination as IntraledgerPaymentDestination
            ).handle,
          ),
          bankName,
        }),
        adviceTooltip: {
          text: translate.SendBitcoinDestinationScreen.usernameDoesNotExistAdvice(),
        },
      }
    case InvalidDestinationReason.DestinationUnverifiable:
      return {
        error: translate.SendBitcoinDestinationScreen.destinationUnverifiable({
          lnAddress: toLnAddress(
            (
              invalidDestination.invalidPaymentDestination as IntraledgerPaymentDestination
            ).handle,
          ),
          bankName,
        }),
        adviceTooltip: {
          text: translate.SendBitcoinDestinationScreen.destinationUnverifiableAdvice(),
        },
      }
    case InvalidDestinationReason.SelfPayment:
      return {
        error: translate.SendBitcoinDestinationScreen.selfPaymentError({
          lnAddress: toLnAddress(
            (
              invalidDestination.invalidPaymentDestination as IntraledgerPaymentDestination
            ).handle,
          ),
          bankName,
        }),
        adviceTooltip: {
          text: translate.SendBitcoinDestinationScreen.selfPaymentAdvice(),
        },
      }
    case InvalidDestinationReason.OwnOnchainAddress:
      return {
        error: translate.SendBitcoinDestinationScreen.ownOnchainAddress(),
      }
    case InvalidDestinationReason.LnurlServiceError:
      return {
        error: translate.SendBitcoinDestinationScreen.lnurlServiceError(),
      }
    case InvalidDestinationReason.LnurlError || InvalidDestinationReason.LnurlUnsupported:
      return {
        error: translate.SendBitcoinDestinationScreen.lnAddressError(),
        adviceTooltip: {
          text: translate.SendBitcoinDestinationScreen.lnAddressAdvice(),
        },
      }
    case InvalidDestinationReason.UnknownLightning:
      return {
        error: translate.SendBitcoinDestinationScreen.unknownLightning(),
      }
    case InvalidDestinationReason.UnknownOnchain:
      return {
        error: translate.SendBitcoinDestinationScreen.unknownOnchain(),
      }
    default:
      return undefined
  }
}

const destinationStateToInformation = (
  sendBitcoinReducerState: SendBitcoinDestinationState,
  translate: TranslationFunctions,
  bankDetails: { bankName: string; lnDomain: string; bitcoinNetwork?: Network | null },
): {
  error?: string
  warning?: string
  information?: string
  infoTooltip?: { title: string; text: string }
  adviceTooltip?: { text: string }
} => {
  const { bankName, lnDomain } = bankDetails

  const toLnAddress = createToLnAddress(lnDomain)

  if (sendBitcoinReducerState.destinationState === DestinationState.Entering) {
    return {}
  }

  if (sendBitcoinReducerState.destinationState === DestinationState.PhoneInvalid) {
    return {
      error: translate.SendBitcoinDestinationScreen.invalidPhoneNumber(),
    }
  }
  if (sendBitcoinReducerState.destinationState === DestinationState.PhoneNotAllowed) {
    return {
      error: translate.SendBitcoinDestinationScreen.phoneNotAllowed(),
    }
  }

  if (sendBitcoinReducerState.destinationState === DestinationState.Invalid) {
    const { invalidDestination } = sendBitcoinReducerState
    return (
      (invalidDestination &&
        invalidDestinationInformation(invalidDestination, translate, bankDetails)) ?? {
        error: translate.SendBitcoinDestinationScreen.enterValidDestination(),
        adviceTooltip: {
          text: translate.SendBitcoinDestinationScreen.destinationOptions({ bankName }),
        },
      }
    )
  }

  if (
    sendBitcoinReducerState.destinationState === "valid" &&
    sendBitcoinReducerState.confirmationUsernameType
  ) {
    return {
      warning: translate.SendBitcoinDestinationScreen.newBankAddressUsername({
        lnAddress: toLnAddress(sendBitcoinReducerState.confirmationUsernameType.username),
        bankName,
      }),
    }
  }

  return {}
}

export const DestinationInformation = ({
  destinationState,
  bitcoinNetwork,
}: {
  destinationState: SendBitcoinDestinationState
  /** The wallet's network, named when a destination is for another one. */
  bitcoinNetwork?: Network | null
}) => {
  const { LL } = useI18nContext()
  const { appConfig } = useAppConfig()
  const styles = useStyles()
  const {
    theme: { colors },
  } = useTheme()
  const { lnAddressHostname, name } = appConfig.galoyInstance
  const bankDetails = { lnDomain: lnAddressHostname, bankName: name, bitcoinNetwork }
  const information = destinationStateToInformation(destinationState, LL, bankDetails)

  return (
    <View style={styles.informationContainer}>
      {information.infoTooltip && (
        <ModalTooltip
          type="info"
          size={20}
          title={information.infoTooltip.title}
          text={information.infoTooltip.text}
        />
      )}
      <View style={styles.textContainer}>
        {information.information && (
          <Text style={styles.informationText}>{information.information}</Text>
        )}
        {information.error && <Text color={colors.error}>{information.error}</Text>}
        {information.warning && <Text color={colors.warning}>{information.warning}</Text>}
      </View>
    </View>
  )
}

const useStyles = makeStyles(() => ({
  informationContainer: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    marginTop: 5,
  },
  informationText: {
    paddingLeft: 2,
  },
  textContainer: {
    flex: 1,
  },
}))
