import React, { useCallback, useEffect, useState } from "react"

import { useNavigation } from "@react-navigation/native"
import { NativeStackNavigationProp } from "@react-navigation/native-stack"
import { useTheme } from "@rn-vui/themed"

import { GaloyPrimaryButton } from "@app/components/atomic/galoy-primary-button"
import { GaloySecondaryButton } from "@app/components/atomic/galoy-secondary-button"
import { CloseHeader } from "@app/components/close-header"
import { IconHero } from "@app/components/icon-hero"
import { StepLayout } from "@app/components/step-layout"
import { useI18nContext } from "@app/i18n/i18n-react"
import { RootStackParamList } from "@app/navigation/stack-param-lists"
import { useHardwareBackGuard } from "@app/screens/account-migration/hooks/use-hardware-back-guard"
import BiometricWrapper from "@app/utils/biometricAuthentication"
import { PinScreenPurpose } from "@app/utils/enum"
import KeyStoreWrapper from "@app/utils/storage/secureStorage"
import { testProps } from "@app/utils/testProps"

type AppLockSetupScreenProps = {
  /** Called once biometrics are on, for the gate to read the lock again. A PIN needs no
   *  call: its own screen covers the home, and coming back from it is a fresh focus. */
  onBiometricsEnabled: () => void
}

/**
 * Stands in for the home after an account is opened, until a PIN or biometrics is set. It
 * has no close control and swallows the hardware back: a lock is required, and which one
 * is the user's choice. Biometrics are offered only where the device can prompt for them,
 * so a PIN is always a way through.
 */
export const AppLockSetupScreen: React.FC<AppLockSetupScreenProps> = ({
  onBiometricsEnabled,
}) => {
  const { LL } = useI18nContext()
  const {
    theme: { colors },
  } = useTheme()
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>()
  const [isBiometricsOffered, setIsBiometricsOffered] = useState(false)

  useHardwareBackGuard(undefined)

  useEffect(() => {
    let isMounted = true
    BiometricWrapper.isSensorAvailable().then((isAvailable) => {
      if (isMounted) setIsBiometricsOffered(isAvailable)
    })
    return () => {
      isMounted = false
    }
  }, [])

  const handleSetPin = useCallback(
    () => navigation.navigate("pin", { screenPurpose: PinScreenPurpose.SetPin }),
    [navigation],
  )

  /** A prompt the user closes leaves them here, with both choices still open. */
  const handleUseBiometrics = useCallback(
    () =>
      BiometricWrapper.authenticate(
        LL.AuthenticationScreen.setUpAuthenticationDescription(),
        async () => {
          if (await KeyStoreWrapper.setIsBiometricsEnabled()) onBiometricsEnabled()
        },
        () => {},
      ),
    [LL, onBiometricsEnabled],
  )

  const PinButton = isBiometricsOffered ? GaloySecondaryButton : GaloyPrimaryButton

  return (
    <StepLayout
      headerShown={false}
      header={<CloseHeader isHidden testID="app-lock-setup-close" />}
      footer={
        <>
          {isBiometricsOffered && (
            <GaloyPrimaryButton
              title={LL.AppLockSetup.useBiometrics()}
              onPress={handleUseBiometrics}
              {...testProps("app-lock-setup-biometrics")}
            />
          )}
          <PinButton
            title={LL.AppLockSetup.setPin()}
            onPress={handleSetPin}
            {...testProps("app-lock-setup-pin")}
          />
        </>
      }
    >
      <IconHero
        icon="lock-closed"
        iconColor={colors.textOnBackground}
        title={LL.AppLockSetup.title()}
        subtitle={LL.AppLockSetup.body()}
      />
    </StepLayout>
  )
}
