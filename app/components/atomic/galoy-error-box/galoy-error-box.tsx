import React from "react"
import { Pressable, View } from "react-native"

import { makeStyles, Text, useTheme } from "@rn-vui/themed"

import { RichText } from "@app/components/rich-text"
import { useAccessibilityAnnouncement } from "@app/hooks/use-accessibility-announcement"

import { GaloyIcon, IconNamesType } from "../galoy-icon"

/** Every error in the app is this bare red line: an icon and P3 text, with no fill, border
 *  or side padding (blink-wip#2736). The screen, sheet or modal it sits in keeps it off the
 *  edges with its own body padding. */
type GaloyErrorBoxProps = {
  errorMessage: string
  /** The glyph before the text. `warning` unless a screen needs another. */
  icon?: IconNamesType
  noIcon?: boolean
  /** The Send error row under the amount: one line sits centred, a message that wraps
   *  reads left-aligned. */
  centered?: boolean
  /** Draws the line in the warning colour, for an alert rather than an error, as Send's
   *  slot does for its amber advisories. */
  isWarning?: boolean
  /** Speaks the error as it appears, for an error that shows without moving focus. Off by
   *  default, since a screen that opens with an error is already read. */
  announce?: boolean
  /** Makes the line a button, for an error whose details are a tap away. `pressHint` tells
   *  screen readers what the tap does. */
  onPress?: () => void
  pressHint?: string
  /** Makes the message's `<link>…</link>` part an underlined link, for an error that
   *  points somewhere (e.g. support). */
  onLinkPress?: () => void
}

const TAGS = /<\/?\w+>/g

export const GaloyErrorBox: React.FC<GaloyErrorBoxProps> = ({
  errorMessage,
  icon = "warning",
  noIcon,
  centered = false,
  isWarning = false,
  announce = false,
  onPress,
  pressHint,
  onLinkPress,
}) => {
  const {
    theme: { colors },
  } = useTheme()
  const styles = useStyles()
  const spokenMessage = onLinkPress ? errorMessage.replace(TAGS, "") : errorMessage
  useAccessibilityAnnouncement(announce ? spokenMessage : undefined)

  const lineColor = isWarning ? colors.warning : colors.error
  const Container = onPress ? Pressable : View
  return (
    <Container
      style={[styles.container, centered && styles.centeredContainer]}
      {...(onPress && {
        onPress,
        accessibilityRole: "button" as const,
        accessibilityHint: pressHint,
      })}
    >
      {!noIcon && <GaloyIcon name={icon} size={16} color={lineColor} />}
      {onLinkPress ? (
        <RichText
          text={errorMessage}
          style={[styles.text, styles.richText, { color: lineColor }]}
          tags={{
            link: {
              style: [styles.link, { color: lineColor }],
              onPress: onLinkPress,
              accessibilityRole: "link",
            },
          }}
        />
      ) : (
        <Text style={styles.text} type="p3" color={lineColor}>
          {errorMessage}
        </Text>
      )}
    </Container>
  )
}

const useStyles = makeStyles(() => ({
  /** The icon sits centred on the text, whether it runs one line or several. */
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    columnGap: 8,
    paddingVertical: 3,
  },
  centeredContainer: {
    justifyContent: "center",
  },
  /** Hugs its width rather than filling the row, so a centred row centres one line with
   *  its glyph, and a wrapped message keeps a straight left edge. */
  text: {
    flexShrink: 1,
    textAlign: "left",
  },
  /** RichText draws its own body type, so the line's P3 is set here. */
  richText: {
    fontSize: 14,
    lineHeight: 18,
  },
  link: {
    textDecorationLine: "underline",
  },
}))
