import { useCallback, useRef, useState } from "react"

import { useFocusEffect } from "@react-navigation/native"

import { useRemoteConfig } from "@app/config/feature-flags-context"
import { usePersistentStateContext } from "@app/store/persistent-state"
import {
  isAppLockSetupPending,
  withAppLockSetupPending,
} from "@app/store/persistent-state/app-lock-setup"
import KeyStoreWrapper from "@app/utils/storage/secureStorage"

/** Marks that an account was just opened here, so the home asks for a lock before it
 *  shows. Recorded whether or not the requirement is on: the flag decides what the home
 *  does with it. */
export const useRequestAppLockSetup = () => {
  const { updateState } = usePersistentStateContext()

  return useCallback(
    () => updateState((prev) => prev && withAppLockSetupPending(prev, true)),
    [updateState],
  )
}

export const AppLockSetupStatus = {
  /** Nothing is owed, or a lock is already on. */
  NotNeeded: "notNeeded",
  /** The device's lock has not been read yet, so the home must not show. */
  Checking: "checking",
  Required: "required",
} as const

export type AppLockSetupStatus =
  (typeof AppLockSetupStatus)[keyof typeof AppLockSetupStatus]

/**
 * Whether the home has to wait for a PIN or biometrics. The lock is read again each time
 * the home comes into focus, which is how a PIN set on its own screen is noticed, and
 * `refresh` answers for biometrics, which never leave the home.
 *
 * A read that failed is taken as a lock that is there. It says nothing about the user, and
 * asking for a second lock over a first one we could not see would overwrite it. The mark
 * stays, so the next launch asks again.
 */
export const useAppLockSetup = () => {
  const { appLockAtAccountOpeningEnabled } = useRemoteConfig()
  const { persistentState, updateState } = usePersistentStateContext()
  const [isLockMissing, setIsLockMissing] = useState<boolean | undefined>(undefined)
  const latestReadRef = useRef(0)

  const isOwed = appLockAtAccountOpeningEnabled && isAppLockSetupPending(persistentState)

  const refresh = useCallback(async () => {
    latestReadRef.current += 1
    const read = latestReadRef.current
    const [pin, biometrics] = await Promise.all([
      KeyStoreWrapper.readIsPinEnabled(),
      KeyStoreWrapper.readIsBiometricsEnabled(),
    ])
    if (read !== latestReadRef.current) return

    const hasLock = pin.status === "yes" || biometrics.status === "yes"
    if (hasLock) updateState((prev) => prev && withAppLockSetupPending(prev, false))
    setIsLockMissing(pin.status === "no" && biometrics.status === "no")
  }, [updateState])

  useFocusEffect(
    useCallback(() => {
      if (isOwed) refresh()
    }, [isOwed, refresh]),
  )

  const resolveStatus = (): AppLockSetupStatus => {
    if (!isOwed) return AppLockSetupStatus.NotNeeded
    if (isLockMissing === undefined) return AppLockSetupStatus.Checking
    return isLockMissing ? AppLockSetupStatus.Required : AppLockSetupStatus.NotNeeded
  }

  return { status: resolveStatus(), refresh }
}
