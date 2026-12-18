import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  ActivityIndicator,
  KeyboardTypeOptions,
  ReturnKeyTypeOptions,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native"
import { MAX_FONT_SIZE_MULTIPLIER } from "@app/rne-theme/text-scaling"
import { makeStyles, Text, useTheme } from "@rn-vui/themed"

import { radius } from "@app/rne-theme/radius"
import { GaloyErrorBox } from "@app/components/atomic/galoy-error-box"
import { GaloyIcon, IconNamesType } from "@app/components/atomic/galoy-icon"
import { useI18nContext } from "@app/i18n/i18n-react"
import { staticSurface } from "@app/rne-theme/surfaces"
import { groupTitleGap, spacing } from "@app/rne-theme/tokens"
import { fonts } from "@app/rne-theme/fonts"

export const ValueStyle = {
  Bold: "bold",
  Regular: "regular",
  /** Paragraph 3 Regular in the foreground colour: a typed value that reads at
   *  the weight of the text around it. */
  Body: "body",
} as const

export type ValueStyleType = (typeof ValueStyle)[keyof typeof ValueStyle]

const InputSize = {
  Default: "default",
  Large: "large",
} as const

type InputSizeType = (typeof InputSize)[keyof typeof InputSize]

type IconProps = {
  rightIcon?: IconNamesType
}

type InputFieldProps = {
  label: string
  value: string
  onPress?: () => void
  onChangeText?: (text: string) => void
  onBlur?: (value: string) => void
  editable?: boolean
  placeholder?: string
  valueStyle?: ValueStyleType
  size?: InputSizeType
  helperText?: string
  error?: boolean
  errorMessage?: string
  required?: boolean
  minLength?: number
  validate?: (value: string) => string | undefined
  loading?: boolean
  disabled?: boolean
  keyboardType?: KeyboardTypeOptions
  /** Defaults to the platform's. A name or a link is not a word, so it turns this off. */
  autoCorrect?: boolean
  returnKeyType?: ReturnKeyTypeOptions
  maxLength?: number
  /** Keeps a line under the field for helper or error text, so the layout doesn't jump
   *  when one appears. Turn it off for a field that never shows either. */
  reserveHelperLine?: boolean
  formatDisplay?: (value: string) => string
  /** Defaults to textDisabled. An optional field passes textMuted, so its example
   *  reads as a suggestion rather than as a field that can't be used. */
  placeholderTextColor?: string
  /** Outlines the field in the error colour while it holds an error, as well as
   *  writing the error under it. The outline is always there, transparent until
   *  then, so showing it never moves anything. */
  showErrorBorder?: boolean
  /** Writes an error under the field with the app's `GaloyErrorBox`, in place of the
   *  helper line, and only while there is one. The unfilled variant: a bare red line
   *  with no background, which is the app's standard for a field's own error. */
  errorBox?: boolean
  testID?: string
} & IconProps

type StyleProps = {
  valueStyle: ValueStyleType
  size: InputSizeType
  showErrorBorder: boolean
}

export const InputField: React.FC<InputFieldProps> = ({
  label,
  value,
  rightIcon,
  onPress,
  onChangeText,
  onBlur,
  editable,
  placeholder,
  valueStyle = ValueStyle.Bold,
  size = InputSize.Default,
  helperText,
  error = false,
  errorMessage,
  required = false,
  minLength,
  validate,
  loading = false,
  disabled = false,
  keyboardType,
  autoCorrect,
  returnKeyType,
  maxLength,
  reserveHelperLine = true,
  formatDisplay,
  placeholderTextColor,
  showErrorBorder = false,
  errorBox = false,
  testID,
}) => {
  const styles = useStyles({ valueStyle, size, showErrorBorder })
  const {
    theme: { colors },
  } = useTheme()
  const { LL } = useI18nContext()

  const isEditable = editable || onBlur !== undefined || onChangeText !== undefined

  const [internalValue, setInternalValue] = useState(value)
  const [isFocused, setIsFocused] = useState(false)
  const [hasBlurred, setHasBlurred] = useState(false)
  const [hasTyped, setHasTyped] = useState(false)

  const validateRef = useRef(validate)
  validateRef.current = validate

  useEffect(() => {
    if (!isFocused && !disabled) {
      setInternalValue(value)
    }
  }, [value, isFocused, disabled])

  const validationError = useMemo(() => {
    if (!hasBlurred && !hasTyped) return undefined

    if (errorMessage !== undefined) return errorMessage

    const trimmed = (isEditable ? internalValue : value).trim()
    if (required && trimmed.length === 0) return LL.common.validation.required()
    if (minLength && trimmed.length > 0 && trimmed.length < minLength)
      return LL.common.validation.minChars({ min: minLength })
    if (validateRef.current) return validateRef.current(trimmed)
    return undefined
  }, [
    hasBlurred,
    hasTyped,
    errorMessage,
    isEditable,
    internalValue,
    value,
    required,
    minLength,
    LL,
  ])

  const displayHelperText = validationError ?? helperText
  const isError = Boolean(validationError) || error

  const rightIconElement = rightIcon ? (
    <GaloyIcon name={rightIcon} size={20} color={colors.accent} />
  ) : null

  if (isEditable) {
    const displayValue =
      formatDisplay && !isFocused ? formatDisplay(internalValue) : internalValue

    return (
      <View style={styles.container} testID={testID}>
        <Text style={styles.label}>{label}</Text>
        <View
          style={[
            styles.valueContainer,
            disabled && styles.valueContainerDisabled,
            isError && showErrorBorder && styles.valueContainerError,
          ]}
        >
          <TextInput
            maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
            style={[styles.value, styles.editableInput]}
            value={displayValue}
            onChangeText={(text) => {
              setInternalValue(text)
              setHasTyped(true)
              onChangeText?.(text)
            }}
            placeholder={placeholder ?? label}
            placeholderTextColor={placeholderTextColor ?? colors.textDisabled}
            accessibilityLabel={label}
            keyboardType={keyboardType}
            autoCorrect={autoCorrect}
            returnKeyType={returnKeyType}
            maxLength={maxLength}
            editable={!disabled}
            onFocus={() => setIsFocused(true)}
            onBlur={() => {
              setIsFocused(false)
              setHasBlurred(true)
              onBlur?.(internalValue)
            }}
          />
          {loading ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            rightIconElement
          )}
        </View>
        {errorBox && validationError ? (
          <View style={styles.errorBoxSpacing}>
            <GaloyErrorBox errorMessage={validationError} filled={false} />
          </View>
        ) : (
          reserveHelperLine && (
            <View style={[styles.helperTextContainer, styles.helperSpacing]}>
              {displayHelperText ? (
                <View style={styles.helperTextRow}>
                  {isError && (
                    <GaloyIcon name="warning-circle" size={12} color={colors.error} />
                  )}
                  <Text style={[styles.helperText, isError && styles.helperTextError]}>
                    {displayHelperText}
                  </Text>
                </View>
              ) : null}
            </View>
          )
        )}
      </View>
    )
  }

  const content = (
    <View style={[styles.valueContainer, !onPress && styles.valueContainerStatic]}>
      <Text style={styles.value}>{value}</Text>
      {rightIconElement}
    </View>
  )

  const pressableContent = onPress ? (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {content}
    </TouchableOpacity>
  ) : (
    content
  )

  return (
    <View style={styles.container} testID={testID}>
      <Text style={styles.label}>{label}</Text>
      {pressableContent}
      {helperText ? (
        <Text
          style={[
            styles.helperText,
            styles.helperSpacing,
            isError && styles.helperTextError,
          ]}
        >
          {helperText}
        </Text>
      ) : null}
    </View>
  )
}

const useStyles = makeStyles(({ colors }, props: StyleProps) => {
  const { valueStyle, size, showErrorBorder } = props
  const isBold = valueStyle === ValueStyle.Bold
  const isBody = valueStyle === ValueStyle.Body
  const isLarge = size === InputSize.Large
  // The outline takes its width out of the padding, so the text sits exactly
  // where it does without one.
  const border = showErrorBorder ? 1 : 0

  return {
    container: {},
    label: {
      color: colors.textSecondary,
      fontSize: 14,
      fontFamily: fonts.regular,
      lineHeight: 20,
      marginBottom: groupTitleGap,
    },
    valueContainer: {
      backgroundColor: colors.surfaceInteractive,
      borderRadius: radius.default,
      minHeight: isLarge ? 52 : 50,
      paddingLeft: 14 - border,
      paddingRight: 10 - border,
      paddingVertical: (isLarge ? 14 : 5) - border,
      justifyContent: "center",
      flexDirection: "row",
      alignItems: "center",
      ...(showErrorBorder ? { borderWidth: border, borderColor: "transparent" } : {}),
    },
    valueContainerError: {
      borderColor: colors.error,
    },
    valueContainerDisabled: {
      opacity: 0.5,
    },
    valueContainerStatic: staticSurface(colors),
    value: {
      flex: 1,
      color: isLarge || isBold || isBody ? colors.textOnBackground : colors.textMuted,
      fontSize: isLarge ? 18 : isBold || isBody ? 14 : 16,
      fontFamily: !isLarge && isBold ? fonts.bold : fonts.regular,
      lineHeight: isLarge ? 24 : isBold ? 20 : isBody ? 18 : 22,
    },
    editableInput: {
      padding: 0,
    },
    helperText: {
      color: colors.textOnBackground,
      fontSize: 10,
      lineHeight: 13,
      fontFamily: fonts.regular,
    },
    helperTextError: {
      color: colors.error,
    },
    helperSpacing: {
      marginTop: 3,
    },
    // Figma's field-to-error-line gap; the line carries its own 3 above the text.
    errorBoxSpacing: {
      marginTop: spacing.xs,
    },
    helperTextContainer: {
      minHeight: 13,
    },
    helperTextRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
  }
})
