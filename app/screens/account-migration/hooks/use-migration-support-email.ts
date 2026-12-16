import { getReadableVersion } from "react-native-device-info"

import { useContactSupport } from "@app/hooks/use-contact-support"
import useDeviceLocation from "@app/hooks/use-device-location"
import { useI18nContext } from "@app/i18n/i18n-react"
import { MigrationSupportReason } from "@app/types/migration"
import { isIos } from "@app/utils/helper"

import { MigrationDiagnostic, useMigrationDiagnostics } from "./use-migration-diagnostics"

/**
 * Builds the migration support payload once for the error screen and the clipboard, so the
 * two can never drift. `cardDetails` is what the screen shows: the failure
 * reason first, then the account identity. `supportDetailsText` is the full block (the card
 * details plus platform, app version and country) that the copy control puts on the
 * clipboard. The reason value stays an untranslated code, greppable whatever the user's
 * locale; only its label is localized. The support email itself opens blank.
 */
export const useMigrationSupportEmail = (
  reason: MigrationSupportReason,
  custodialAccountId?: string,
) => {
  const { LL } = useI18nContext()
  const LLSupport = LL.AccountMigration.contactSupport
  const { openSupport } = useContactSupport()
  const { countryCode } = useDeviceLocation()
  const diagnostics = useMigrationDiagnostics(custodialAccountId)
  const platform = isIos ? "iOS" : "Android"

  const cardDetails: MigrationDiagnostic[] = [
    { label: LLSupport.reasonLabel(), value: reason, isIdentifier: false },
    ...diagnostics,
  ].filter((line) => Boolean(line.value))

  const supportDetails: MigrationDiagnostic[] = [
    ...cardDetails,
    { label: LLSupport.platformLabel(), value: platform, isIdentifier: false },
    {
      label: LLSupport.appVersionLabel(),
      value: getReadableVersion(),
      isIdentifier: false,
    },
    { label: LLSupport.countryLabel(), value: countryCode ?? "", isIdentifier: false },
  ].filter((line) => Boolean(line.value))

  const supportDetailsText = supportDetails
    .map(({ label, value }) => `${label}: ${value}`)
    .join("\n")

  /** Opens a blank email to support: the app never pre-fills the mail. The details reach
   *  support through the card's copy control instead. */
  const sendSupportEmail = openSupport

  return { cardDetails, supportDetailsText, sendSupportEmail }
}
