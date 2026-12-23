import React, { useLayoutEffect, useState } from "react"
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native"

import { makeStyles, useTheme } from "@rn-vui/themed"
import { useNavigation } from "@react-navigation/native"
import { NativeStackNavigationProp } from "@react-navigation/native-stack"

import { GaloyIcon } from "@app/components/atomic/galoy-icon"
import { GaloyPrimaryButton } from "@app/components/atomic/galoy-primary-button"
import {
  headerIconTouchArea,
  headerRightNoGlass,
  noHeaderRight,
} from "@app/components/header-no-glass"
import { WarningCard } from "@app/components/warning-card"
import { MnemonicWordsGrid } from "@app/components/mnemonic-words-grid"
import { Screen } from "@app/components/screen"
import { ScreenSecurityGate } from "@app/components/screen-security-gate"
import { SparkCompatibleInfo } from "@app/components/spark-compatible-info"
import {
  useAuthGateFailureHandler,
  useLocalAuthGate,
} from "@app/hooks/use-local-auth-gate"
import { useI18nContext } from "@app/i18n/i18n-react"
import { RootStackParamList } from "@app/navigation/stack-param-lists"
import { testProps } from "@app/utils/testProps"

import { useViewBackupPhrase } from "../hooks"
import { BackupPhraseCopyButton } from "./backup-phrase-copy-button"
import { BackupPhraseSeedQr } from "./backup-phrase-seed-qr"

type ViewBackupPhraseContentProps = {
  isAuthenticated: boolean
}

/** The gate mounts this only once the screenshot guard is actually on — the words,
 *  the SeedQR and the Copy action must not exist while registration is pending. */
const ViewBackupPhraseContent: React.FC<ViewBackupPhraseContentProps> = ({
  isAuthenticated,
}) => {
  const styles = useStyles()
  const {
    theme: { colors },
  } = useTheme()

  if (!isAuthenticated) {
    return (
      <Screen preset="fixed">
        <ActivityIndicator style={styles.loader} color={colors.accent} />
      </Screen>
    )
  }

  return <BackupPhraseContent />
}

/** Mounted only once the gate has passed: useViewBackupPhrase pulls the mnemonic
 *  out of the keystore, so neither the words, the SeedQR nor the Copy handler exist
 *  anywhere in the tree while authentication is still pending. The SeedQR is a
 *  toggle in this subtree, not a route, so it never reaches navigation state. */
const BackupPhraseContent: React.FC = () => {
  const { LL } = useI18nContext()
  const styles = useStyles()
  const {
    theme: { colors },
  } = useTheme()
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>()

  const { words, handleCopy, handleTestBackup } = useViewBackupPhrase()
  const [showSeedQr, setShowSeedQr] = useState(false)

  const toggleLabel = showSeedQr
    ? LL.BackupScreen.ManualBackup.Phrase.showAsWords()
    : LL.BackupScreen.ManualBackup.Phrase.showAsQr()

  useLayoutEffect(() => {
    navigation.setOptions(
      headerRightNoGlass(() => (
        <Pressable
          style={styles.headerButton}
          onPress={() => setShowSeedQr((shown) => !shown)}
          accessibilityRole="button"
          {...testProps("backup-phrase-view-toggle")}
          accessibilityLabel={toggleLabel}
        >
          <GaloyIcon
            name={showSeedQr ? "list-dashes" : "qr-code"}
            size={20}
            color={colors.textOnBackground}
          />
        </Pressable>
      )),
    )
    /** Header options outlive the component that set them — the route keeps the
     *  last value and unmounting the setter does not revert it. Without this the
     *  gate would hide the phrase while leaving the toggle live in the header,
     *  exactly while the guard is off. */
    return () => navigation.setOptions(noHeaderRight)
  }, [navigation, showSeedQr, toggleLabel, colors.textOnBackground, styles])

  if (showSeedQr) {
    return (
      <Screen preset="fixed">
        <ScrollView contentContainerStyle={styles.content}>
          <WarningCard title={LL.BackupScreen.ManualBackup.Phrase.doNotShareWarning()} />

          <BackupPhraseSeedQr words={words} />
        </ScrollView>
      </Screen>
    )
  }

  return (
    <Screen preset="fixed">
      <ScrollView contentContainerStyle={styles.content}>
        <WarningCard title={LL.BackupScreen.ManualBackup.Phrase.doNotShareWarning()} />

        <MnemonicWordsGrid words={words} />

        <BackupPhraseCopyButton onPress={handleCopy} />

        <SparkCompatibleInfo />
      </ScrollView>

      <View style={styles.buttonsContainer}>
        <GaloyPrimaryButton
          title={LL.BackupScreen.ManualBackup.Phrase.testBackup()}
          onPress={handleTestBackup}
          disabled={words.length === 0}
          {...testProps("test-backup-button")}
        />
      </View>
    </Screen>
  )
}

export const ViewBackupPhraseScreen: React.FC = () => {
  const { LL } = useI18nContext()
  const handleAuthFailure = useAuthGateFailureHandler()

  /** Held above the gate, which mounts its content again each time it re-activates
   *  (a theme flip re-acquires the guard to apply the new mask color). Inside it, a
   *  user who already authenticated would be prompted again, and a pin challenge
   *  still on screen would answer a mount that is gone. The prompt shows nothing
   *  sensitive, so it can run while the guard registers: the words still need both. */
  const isAuthenticated = useLocalAuthGate({
    description: LL.BackupScreen.ManualBackup.Phrase.authDescription(),
    onFailure: handleAuthFailure,
    // Product decision (blink-wip#1064): with NO app lock configured, the user
    // keeps one-tap access to their own backup phrase — the backup path is not
    // blocked behind lock setup. A factor they did configure is still enforced.
    required: false,
  })

  return (
    <ScreenSecurityGate>
      <ViewBackupPhraseContent isAuthenticated={isAuthenticated} />
    </ScreenSecurityGate>
  )
}

const useStyles = makeStyles(() => ({
  loader: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 20,
    gap: 20,
  },
  headerButton: headerIconTouchArea,
  buttonsContainer: {
    gap: 10,
    paddingHorizontal: 20,
    paddingBottom: 20,
    paddingTop: 10,
  },
}))
