import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { NumericKey, NumericKeypad } from '@app/components/numeric-keypad';
import { Screen } from '@app/components/screen';
import { StepsProgressBar } from '@app/components/steps-progress-bar';
import { useI18nContext } from '@app/i18n/i18n-react';
import { fonts } from '@app/rne-theme/fonts';
import { radius } from '@app/rne-theme/radius';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

const PIN_LENGTH = 4;

type CardPinLayoutProps = {
  steps: string[];
  currentStep: number;
  title: string;
  subtitle: string;
  errorMessage?: string;
  showConfirmButton?: boolean;
  confirmButtonLabel?: string;
  loading?: boolean;
  resetTrigger?: number;
  onPinComplete: (pin: string) => void;
  onPinChange?: () => void;
  onConfirm?: () => void;
};

export const CardPinLayout: React.FC<CardPinLayoutProps> = ({
  steps,
  currentStep,
  title,
  subtitle,
  errorMessage,
  showConfirmButton,
  confirmButtonLabel,
  loading,
  resetTrigger,
  onPinComplete,
  onPinChange,
  onConfirm,
}) => {
  const styles = useStyles();
  const { LL } = useI18nContext();
  const {
    theme: { colors },
  } = useTheme();

  const [pin, setPin] = useState('');
  const [prevResetTrigger, setPrevResetTrigger] = useState(resetTrigger);

  if (resetTrigger !== prevResetTrigger) {
    setPrevResetTrigger(resetTrigger);
    setPin('');
  }

  const handleKeyPress = useCallback(
    (key: NumericKey) => {
      if (key === NumericKey.Backspace) {
        setPin((prev) => {
          const newPin = prev.slice(0, -1);
          onPinChange?.();
          return newPin;
        });
        return;
      }

      if (key === NumericKey.Decimal || pin.length >= PIN_LENGTH) return;

      const newPin = pin + key;
      setPin(newPin);
      onPinChange?.();

      if (newPin.length === PIN_LENGTH) onPinComplete(newPin);
    },
    [pin, onPinComplete, onPinChange],
  );

  const renderPinDisplay = () => {
    const displayValue = pin.length > 0 ? pin : ' ';
    const containerStyle = errorMessage
      ? [styles.pinContainer, styles.pinContainerError]
      : styles.pinContainer;

    return (
      <View style={styles.pinDisplayWrapper}>
        <View style={containerStyle}>
          <Text style={styles.pinText}>{displayValue}</Text>
        </View>
        {errorMessage && <Text style={styles.errorText}>{errorMessage}</Text>}
      </View>
    );
  };

  return (
    <Screen preset="fixed" style={styles.screen}>
      <View style={styles.content}>
        <View style={styles.progressBarContainer}>
          <StepsProgressBar steps={steps} currentStep={currentStep} />
        </View>

        <View style={styles.mainContent}>
          <View style={styles.iconContainer}>
            <BlinkIcon
              accessible={false}
              name="key-outline"
              size={28}
              color={colors.accent}
              backgroundColor={colors.surfaceInteractive}
              containerSize={52}
            />
          </View>

          <View style={styles.textContainer}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>

          {renderPinDisplay()}
        </View>
      </View>

      {showConfirmButton && confirmButtonLabel && onConfirm && (
        <View style={styles.buttonWrapper}>
          <BlinkPrimaryButton
            title={confirmButtonLabel}
            // The steps above name one of them "Confirm" too, so the button's name says what.
            accessibilityLabel={`${confirmButtonLabel}, ${LL.SecurityScreen.pinTitle()}`}
            onPress={onConfirm}
            loading={loading}
            disabled={loading}
          />
        </View>
      )}

      <View style={styles.keypadContainer}>
        <NumericKeypad onKeyPress={handleKeyPress} disabledKeys={[NumericKey.Decimal]} />
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  screen: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
  },
  progressBarContainer: {
    marginTop: 16,
    alignSelf: 'center',
  },
  mainContent: {
    alignItems: 'center',
    marginTop: 20,
    gap: 20,
  },
  iconContainer: {
    marginTop: 12,
  },
  textContainer: {
    alignItems: 'center',
    gap: 0,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textOnBackground,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textMuted,
    textAlign: 'center',
  },
  pinDisplayWrapper: {
    alignItems: 'center',
    gap: 8,
  },
  pinContainer: {
    minWidth: 124,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.default,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surfaceInteractive,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinContainerError: {
    borderColor: colors.error,
  },
  pinText: {
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 32,
    color: colors.textOnBackground,
    textAlign: 'center',
  },
  errorText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.error,
    textAlign: 'center',
  },
  buttonWrapper: {
    paddingTop: 10,
    paddingBottom: 7,
    paddingHorizontal: 24,
  },
  keypadContainer: {
    paddingVertical: 14,
  },
}));
