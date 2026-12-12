import { useCallback } from "react"
import { Linking, Platform } from "react-native"
import DeviceInfo from "react-native-device-info"

import { gql } from "@apollo/client"
import { useRemoteConfig } from "@app/config/feature-flags-context"
import { useMobileUpdateQuery } from "@app/graphql/generated"
import { updateFallbackLinkFor, updateLinkFor } from "@app/utils/app-store-link"

import { isUpdateAvailableOrRequired, resolveUpdatePrompt } from "./app-update.logic"

gql`
  query mobileUpdate {
    mobileVersions {
      platform
      currentSupported
      minSupported
    }
  }
`

const logLinkError = (err: unknown) => console.log({ err }, "error app link on link")

/**
 * Whether this build is out of date, and the way to the store that updates it. The
 * supported builds are the app's own, so every account asks, self-custodial included.
 * The store pages come from the remote config, so a moved listing needs no release.
 */
export const useAppUpdateStatus = () => {
  const { data, loading } = useMobileUpdateQuery({ fetchPolicy: "no-cache" })
  const { appUpdateLinks } = useRemoteConfig()

  const { available, required, minSupported, currentSupported } =
    isUpdateAvailableOrRequired({
      buildNumber: Number(DeviceInfo.getBuildNumber()),
      mobileVersions: data?.mobileVersions,
      OS: Platform.OS,
    })
  const prompt = resolveUpdatePrompt({ available, required })

  const openStore = useCallback(() => {
    const os = Platform.OS
    const primary = updateLinkFor({
      os,
      installer: os === "android" ? DeviceInfo.getInstallerPackageNameSync() : null,
      links: appUpdateLinks,
    })
    const fallback = updateFallbackLinkFor({ os, primary, links: appUpdateLinks })
    Linking.openURL(primary).catch((err) => {
      if (!fallback) return logLinkError(err)
      return Linking.openURL(fallback).catch(logLinkError)
    })
  }, [appUpdateLinks])

  /** The server answered, or failed to: an error ends the loading too, and owes no
   *  prompt. */
  const isAnswered = Boolean(data) || !loading

  return { prompt, isAnswered, minSupported, currentSupported, openStore }
}
