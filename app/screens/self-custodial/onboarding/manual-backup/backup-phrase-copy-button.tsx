import React from "react"
import { Pressable } from "react-native"

import { makeStyles, Text, useTheme } from "@rn-vui/themed"

import { GaloyIcon } from "@app/components/atomic/galoy-icon"
import { useI18nContext } from "@app/i18n/i18n-react"
import { radius } from "@app/rne-theme/radius"
import { testProps } from "@app/utils/testProps"

type BackupPhraseCopyButtonProps = {
  onPress: () => void
}

/** The full-width Copy button under the backup phrase words. */
export const BackupPhraseCopyButton: React.FC<BackupPhraseCopyButtonProps> = ({
  onPress,
}) => {
  const { LL } = useI18nContext()
  const styles = useStyles()
  const {
    theme: { colors },
  } = useTheme()

  const label = LL.BackupScreen.ManualBackup.Phrase.copy()

  return (
    <Pressable
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      {...testProps("backup-phrase-copy")}
      accessibilityLabel={label}
    >
      <Text type="p3" bold color={colors.accent}>
        {label}
      </Text>
      <GaloyIcon name="copy-paste" size={16} color={colors.accent} />
    </Pressable>
  )
}

const useStyles = makeStyles(({ colors }) => ({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: radius.default,
    backgroundColor: colors.surfaceInteractive,
  },
  pressed: {
    backgroundColor: colors.surfacePressed,
  },
}))
