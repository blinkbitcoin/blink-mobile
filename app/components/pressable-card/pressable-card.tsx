import React from 'react';
import { Animated, Easing, Pressable } from 'react-native';

type PressableCardProps = {
  onPress: () => void;
  /** The card's name, when what it holds has no text (a QR code). */
  accessibilityLabel?: string;
};

export const PressableCard: React.FC<React.PropsWithChildren<PressableCardProps>> = ({
  children,
  onPress,
  accessibilityLabel,
}) => {
  const [scaleAnim] = React.useState(() => new Animated.Value(1));

  const breatheIn = () => {
    Animated.timing(scaleAnim, {
      toValue: 0.95,
      duration: 200,
      useNativeDriver: true,
      easing: Easing.inOut(Easing.quad),
    }).start();
  };

  const breatheOut = () => {
    onPress();
    Animated.timing(scaleAnim, {
      toValue: 1,
      duration: 100,
      useNativeDriver: true,
      easing: Easing.inOut(Easing.quad),
    }).start();
  };

  return (
    <Pressable
      onPressIn={breatheIn}
      onPressOut={breatheOut}
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>{children}</Animated.View>
    </Pressable>
  );
};
