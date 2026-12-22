import React from "react"
import { ActivityIndicator, TextInput, TouchableOpacity, View } from "react-native"
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated"
import { Divider, makeStyles, Text, useTheme } from "@rn-vui/themed"

import { GaloyIcon } from "@app/components/atomic/galoy-icon"
import { GaloyTertiaryButton } from "@app/components/atomic/galoy-tertiary-button"
import { useI18nContext } from "@app/i18n/i18n-react"
import { radius } from "@app/rne-theme/radius"
import { staticSurface } from "@app/rne-theme/surfaces"
import { MAX_FONT_SIZE_MULTIPLIER } from "@app/rne-theme/text-scaling"
import { testProps } from "@app/utils/testProps"

const PANEL_IN_MS = 200
const PANEL_OUT_MS = 150
const DIVIDER_WIDTH = 1
const SEARCH_ICON_SIZE = 16
const SEARCH_PADDING_RIGHT = 10
const SEARCH_PADDING_VERTICAL = 5
const CLEAR_TOUCH_WIDTH = 48

export type DirectionFilter = {
  sent: boolean
  received: boolean
}

export const ALL_DIRECTIONS: DirectionFilter = { sent: true, received: true }

/**
 * Turns one direction on or off. Both can't be off: tapping the only one that is on
 * switches to the other, so Sent only becomes Received only and the other way round.
 */
export const toggleDirection = (
  current: DirectionFilter,
  direction: keyof DirectionFilter,
): DirectionFilter => {
  const next = { ...current, [direction]: !current[direction] }
  return next.sent || next.received
    ? next
    : { sent: !current.sent, received: !current.received }
}

type Props = {
  directions: DirectionFilter
  onToggleDirection: (direction: keyof DirectionFilter) => void
  searchText: string
  onSearchTextChange: (text: string) => void
}

/** Figma `filter-wrap`: the Sent / Received tabs over the search field and a divider. */
export const TransactionHistoryFilters: React.FC<Props> = ({
  directions,
  onToggleDirection,
  searchText,
  onSearchTextChange,
}) => {
  const styles = useStyles()
  const {
    theme: { colors },
  } = useTheme()
  const { LL } = useI18nContext()
  const [searchFocused, setSearchFocused] = React.useState(false)

  return (
    <Animated.View
      entering={FadeInUp.duration(PANEL_IN_MS)}
      exiting={FadeOutUp.duration(PANEL_OUT_MS)}
      style={styles.panel}
      testID="transaction-history-filters"
    >
      <View style={styles.tabs}>
        <GaloyTertiaryButton
          {...testProps("filter-sent")}
          accessibilityLabel={LL.TransactionScreen.sent()}
          title={LL.TransactionScreen.sent()}
          unfilled={!directions.sent}
          onPress={() => onToggleDirection("sent")}
          accessibilityState={{ selected: directions.sent }}
        />
        <GaloyTertiaryButton
          {...testProps("filter-received")}
          accessibilityLabel={LL.TransactionScreen.received()}
          title={LL.TransactionScreen.received()}
          unfilled={!directions.received}
          onPress={() => onToggleDirection("received")}
          accessibilityState={{ selected: directions.received }}
        />
      </View>
      <View style={[styles.search, searchFocused && styles.searchFocused]}>
        <GaloyIcon
          name="magnifying-glass"
          size={SEARCH_ICON_SIZE}
          color={colors.textMuted}
        />
        <TextInput
          {...testProps("transaction-history-search")}
          accessibilityLabel={LL.common.search()}
          style={styles.searchInput}
          maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
          value={searchText}
          onChangeText={onSearchTextChange}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          placeholder={LL.TransactionScreen.searchPlaceholder()}
          placeholderTextColor={colors.textMuted}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {searchText ? (
          <TouchableOpacity
            {...testProps("transaction-history-search-clear")}
            style={styles.searchClear}
            onPress={() => onSearchTextChange("")}
            accessibilityRole="button"
            accessibilityLabel={LL.TransactionScreen.clearSearch()}
          >
            <GaloyIcon
              name="close"
              size={SEARCH_ICON_SIZE}
              color={colors.accent}
              weight="bold"
            />
          </TouchableOpacity>
        ) : null}
      </View>
      <Divider color={colors.neutral} width={DIVIDER_WIDTH} style={styles.divider} />
    </Animated.View>
  )
}

/**
 * Figma `transaction-2026` empty state: one card under the wallet card. While older
 * payments are still being loaded to search through, it says so with a spinner.
 */
export const NoResultsCard: React.FC<{ expanding: boolean }> = ({ expanding }) => {
  const styles = useStyles()
  const { LL } = useI18nContext()

  return (
    <View style={styles.noResults} testID="transaction-history-no-results">
      {expanding ? <ActivityIndicator size="small" /> : null}
      <Text style={styles.noResultsText}>
        {expanding
          ? LL.TransactionScreen.expandingSearch()
          : LL.TransactionScreen.nothingCameBack()}
      </Text>
    </View>
  )
}

const useStyles = makeStyles(({ colors }) => ({
  panel: {
    rowGap: 20,
  },
  tabs: {
    flexDirection: "row",
    columnGap: 5,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    columnGap: 12,
    minHeight: 50,
    paddingLeft: 14,
    paddingRight: SEARCH_PADDING_RIGHT,
    paddingVertical: SEARCH_PADDING_VERTICAL,
    borderRadius: radius.default,
    backgroundColor: colors.surfaceInteractive,
  },
  // Focus fills the field; Blink inputs never outline it.
  searchFocused: {
    backgroundColor: colors.surfaceFocused,
  },
  // Figma draws the line in the gap (height 0, stroke above), so it takes no room.
  divider: {
    marginTop: -DIVIDER_WIDTH,
  },
  // The X stays where Figma draws it, but its touch box spans the field's full height and
  // reaches its right edge. Android drops touches outside the field, so no hitSlop.
  searchClear: {
    alignSelf: "stretch",
    justifyContent: "center",
    alignItems: "flex-end",
    width: CLEAR_TOUCH_WIDTH,
    marginLeft: SEARCH_ICON_SIZE - CLEAR_TOUCH_WIDTH + SEARCH_PADDING_RIGHT,
    marginRight: -SEARCH_PADDING_RIGHT,
    marginVertical: -SEARCH_PADDING_VERTICAL,
    paddingRight: SEARCH_PADDING_RIGHT,
  },
  searchInput: {
    flex: 1,
    minWidth: 100,
    paddingVertical: 0,
    fontSize: 14,
    lineHeight: 18,
    color: colors.textOnBackground,
  },
  noResults: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    columnGap: 10,
    padding: 10,
    borderRadius: radius.default,
    ...staticSurface(colors),
  },
  noResultsText: {
    fontSize: 18,
    lineHeight: 24,
    color: colors.textOnBackground,
    textAlign: "center",
  },
}))
