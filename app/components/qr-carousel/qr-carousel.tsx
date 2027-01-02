import { makeStyles } from '@rn-vui/themed';
import type React from 'react';
import { forwardRef, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, { interpolate, type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import {
  Carousel,
  type CarouselPanGesture,
  type CarouselRef,
} from 'react-native-reanimated-carousel';

// Ratios based on design spec (360px reference width)
const QR_TO_SCREEN_RATIO = 250 / 360;
const PARALLAX_TO_SCREEN_RATIO = 94 / 360;
const PAGES = [0, 1];
const MIN_SWIPE_DISTANCE = 10;

/** A drag with no sideways movement that lands while the page is still settling cancels the
 *  snap, and the carousel then shows a page it never reported. Only a sideways drag may
 *  start the gesture. */
const requireSidewaysDrag = (gesture: CarouselPanGesture): void => {
  gesture.activeOffsetX([-MIN_SWIPE_DISTANCE, MIN_SWIPE_DISTANCE]);
};

type QRCarouselProps = {
  page0: React.ReactNode;
  page1: React.ReactNode;
  onSnap: (index: number) => void;
};

const CarouselItem: React.FC<{
  animationValue: SharedValue<number>;
  children: React.ReactNode;
  pageStyle: ViewStyle | ViewStyle[];
  overlayStyle: ViewStyle;
}> = ({ animationValue, children, pageStyle, overlayStyle }) => {
  const animatedOverlay = useAnimatedStyle(() => ({
    opacity: interpolate(animationValue.value, [-1, 0, 1], [0.5, 0, 0.5]),
  }));

  return (
    <View style={pageStyle}>
      {children}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, overlayStyle, animatedOverlay]}
      />
    </View>
  );
};

export const QRCarousel = forwardRef<CarouselRef, QRCarouselProps>(
  ({ page0, page1, onSnap }, ref) => {
    const styles = useStyles();
    const { width: screenWidth, height: screenHeight } = useWindowDimensions();

    /** Square, so it is bounded by the shorter edge rather than by the width: the two are
     *  the same in portrait, and only the width overflows once the screen can rotate. */
    const qrContainerSize = useMemo(
      () => Math.round(QR_TO_SCREEN_RATIO * Math.min(screenWidth, screenHeight)),
      [screenWidth, screenHeight],
    );
    const parallaxOffset = useMemo(
      () => Math.round(PARALLAX_TO_SCREEN_RATIO * screenWidth),
      [screenWidth],
    );

    const renderItem = ({
      index,
      relativeProgress,
    }: {
      index: number;
      relativeProgress: SharedValue<number>;
    }) => (
      <CarouselItem
        animationValue={relativeProgress}
        pageStyle={[styles.page, { width: qrContainerSize, height: qrContainerSize }]}
        overlayStyle={styles.overlay}
      >
        {index === 0 ? page0 : page1}
      </CarouselItem>
    );

    return (
      <Carousel
        ref={ref}
        data={PAGES}
        renderItem={renderItem}
        style={{ width: screenWidth, height: qrContainerSize }}
        loop={false}
        layout={{ type: 'parallax', scale: 1, offset: parallaxOffset }}
        onConfigurePanGesture={requireSidewaysDrag}
        onSnapToItem={onSnap}
      />
    );
  },
);
QRCarousel.displayName = 'QRCarousel';

const useStyles = makeStyles(({ colors }) => ({
  page: {
    alignSelf: 'center',
  },
  overlay: {
    backgroundColor: colors.background,
    borderRadius: 20,
  },
}));
