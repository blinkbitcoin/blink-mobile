import React from "react"

import { useNavigation } from "@react-navigation/native"
import { NativeStackNavigationProp } from "@react-navigation/native-stack"
import { makeStyles, Text, useTheme } from "@rn-vui/themed"

import { GaloyPrimaryButton } from "@app/components/atomic/galoy-primary-button"
import { IconHero } from "@app/components/icon-hero"
import { useI18nContext } from "@app/i18n/i18n-react"
import { PhraseStep, RootStackParamList } from "@app/navigation/stack-param-lists"
import { testProps } from "@app/utils/testProps"

import { OnboardingScreenLayout } from "../layouts"

/**
 * Shown before the words of a manual restore. A phrase someone else handed over is the
 * scam: whoever generated it holds the same keys and can empty the wallet once it is
 * funded.
 */
export const RestoreAlertScreen: React.FC = () => {
  const { LL } = useI18nContext()
  const styles = useStyles()
  const {
    theme: { colors },
  } = useTheme()
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>()

  return (
    <OnboardingScreenLayout
      footer={
        <GaloyPrimaryButton
          title={LL.RestoreScreen.alertConfirm()}
          onPress={() =>
            navigation.navigate("selfCustodialRestorePhrase", { step: PhraseStep.First })
          }
          {...testProps("restore-alert-confirm")}
        />
      }
    >
      <IconHero
        icon="warning"
        iconColor={colors.accent}
        iconSize={32}
        title={LL.RestoreScreen.alertTitle()}
        subtitle={
          <Text type="p2" style={styles.subtitle}>
            {LL.RestoreScreen.alertBody()}
          </Text>
        }
      />
    </OnboardingScreenLayout>
  )
}

const useStyles = makeStyles(() => ({
  subtitle: {
    textAlign: "center",
  },
}))
