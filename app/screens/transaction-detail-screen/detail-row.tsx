import * as React from "react"
import { Pressable, View } from "react-native"

import { GaloyIcon } from "@app/components/atomic/galoy-icon"
import { radius } from "@app/rne-theme/radius"
import { staticSurface } from "@app/rne-theme/surfaces"
import { cappedFontScale } from "@app/rne-theme/text-scaling"
import { makeStyles, Text, useTheme } from "@rn-vui/themed"

import { middleCutToFit } from "./middle-cut"

type DetailRowProps = {
  label: string
  value?: string | null | JSX.Element
  /** Stays the same in every language, unlike the label. */
  testID: string
  /** Tapping anywhere on the row copies its value. */
  onCopy?: () => void
  /**
   * Hashes, invoices, IDs and addresses: a size down, on one line with the middle cut,
   * and the copy icon after it. The copy still holds the whole value.
   */
  technical?: boolean
}

/** The `p4` size technical values are set in */
const TECHNICAL_FONT_SIZE = 12

/** A label/value line in a details card. */
export const DetailRow = ({
  label,
  value,
  testID,
  onCopy,
  technical,
}: DetailRowProps) => {
  const styles = useStyles()
  const {
    theme: { colors },
  } = useTheme()
  const [valueWidth, setValueWidth] = React.useState(0)
  const shownValue =
    technical && typeof value === "string"
      ? middleCutToFit({
          value,
          width: valueWidth,
          fontSize: TECHNICAL_FONT_SIZE * cappedFontScale(),
        })
      : value

  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        technical && styles.rowTechnical,
        pressed && styles.rowPressed,
      ]}
      disabled={!onCopy}
      onPress={onCopy}
      accessibilityRole={onCopy ? "button" : undefined}
      testID={testID}
    >
      <Text type="p3" color={colors.textSecondary} style={styles.rowLabel}>
        {label}
      </Text>
      <Text
        type={technical ? "p4" : "p3"}
        bold
        style={styles.rowValue}
        numberOfLines={technical ? 1 : undefined}
        ellipsizeMode={technical ? "middle" : undefined}
        onLayout={
          technical ? (event) => setValueWidth(event.nativeEvent.layout.width) : undefined
        }
      >
        {shownValue}
      </Text>
      {technical ? <GaloyIcon name="copy-paste" size={14} color={colors.accent} /> : null}
    </Pressable>
  )
}

/** The static card the rows sit on. */
export const DetailCard = ({ children }: { children: React.ReactNode }) => {
  const styles = useStyles()
  return <View style={styles.card}>{children}</View>
}

const useStyles = makeStyles(({ colors }) => ({
  card: {
    ...staticSurface(colors),
    borderRadius: radius.default,
    padding: 14,
    gap: 14,
  },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  /** Figma's copyable rows space the label, value and icon 10 apart. */
  rowTechnical: {
    alignItems: "flex-start",
    gap: 10,
  },

  rowPressed: {
    opacity: 0.6,
  },

  rowLabel: {
    flex: 1,
    maxWidth: 100,
  },

  rowValue: {
    flex: 1,
    textAlign: "right",
  },
}))
