import * as React from "react"
import { Pressable, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { GaloyIcon } from "@app/components/atomic/galoy-icon"
import { GaloyIconButton } from "@app/components/atomic/galoy-icon-button"
import { useI18nContext } from "@app/i18n/i18n-react"
import { testProps } from "@app/utils/testProps"
import { makeStyles, useTheme } from "@rn-vui/themed"

type DetailHeaderProps = {
  /** Steps back one screen */
  onBack: () => void
  /** Leaves the whole stack */
  onClose: () => void
}

/**
 * Back on the left, close on the right, floating over the top of the screen. The same
 * header in every state of the screen, so they all match one frame.
 */
export const DetailHeader = ({ onBack, onClose }: DetailHeaderProps) => {
  const styles = useStyles()
  const {
    theme: { colors },
  } = useTheme()
  const insets = useSafeAreaInsets()
  const { LL } = useI18nContext()

  return (
    <>
      {/* Centred on the close button. */}
      <Pressable
        {...testProps("transaction-detail-back")}
        style={[styles.backButton, { top: insets.top + 8 }]}
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel={LL.common.back()}
      >
        <GaloyIcon
          name="arrow-left"
          size={24}
          weight="bold"
          color={colors.textOnBackground}
        />
      </Pressable>

      <View style={[styles.closeButton, { top: insets.top + 14 }]}>
        <GaloyIconButton
          name="close"
          size="medium"
          backgroundColor={colors.surfaceInteractive}
          onPress={onClose}
        />
      </View>
    </>
  )
}

const useStyles = makeStyles(() => ({
  /** Figma header `icon-left`: arrow-back with 11/12/11/14 padding. */
  backButton: {
    position: "absolute",
    left: 0,
    paddingTop: 11,
    paddingRight: 12,
    paddingBottom: 11,
    paddingLeft: 14,
  },

  closeButton: {
    position: "absolute",
    right: 20,
  },
}))
