import { makeStyles } from '@rn-vui/themed';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, View } from 'react-native';

const ANIMATION_DURATION = 120;

type SegmentProps = {
  isFilled: boolean;
  fillColor: string;
};

const Segment: React.FC<SegmentProps> = ({ isFilled, fillColor }) => {
  const styles = useStyles();
  const fillTarget = isFilled ? 1 : 0;
  /** Created once, at the width the segment mounts with; later targets animate it. */
  const [fillAnimation] = useState(() => new Animated.Value(fillTarget));
  const drivenTo = useRef(fillTarget);

  const fillWidth = useMemo(
    () =>
      fillAnimation.interpolate({
        inputRange: [0, 1],
        outputRange: ['0%', '100%'],
      }),
    [fillAnimation],
  );

  useEffect(() => {
    /** The segment mounts already at its final width, and re-renders that leave
     *  the target alone have nothing to move towards either. */
    if (drivenTo.current === fillTarget) return;

    drivenTo.current = fillTarget;
    Animated.timing(fillAnimation, {
      toValue: fillTarget,
      duration: ANIMATION_DURATION,
      useNativeDriver: false,
    }).start();
  }, [fillTarget, fillAnimation]);

  return (
    <View style={styles.segment}>
      <Animated.View
        style={[styles.segmentFill, { backgroundColor: fillColor, width: fillWidth }]}
      />
    </View>
  );
};

type SegmentedProgressBarProps = {
  total: number;
  filled: number;
  fillColor: string;
};

/**
 * Progress as one equal-width segment per unit. The segments sit flush against
 * each other, so a filled run reads as a single continuous bar while each unit
 * still animates its own width in as it completes. The bar states nothing a
 * screen reader cannot already get from the labels beside it, so it stays out
 * of the accessibility tree rather than becoming an unnamed control.
 */
export const SegmentedProgressBar: React.FC<SegmentedProgressBarProps> = ({
  total,
  filled,
  fillColor,
}) => {
  const styles = useStyles();

  /** There are only ever `total` segments to paint, so progress past either end
   *  of that range is what the bar shows. */
  const unitsFilled = Math.min(Math.max(filled, 0), total);

  return (
    <View style={styles.container}>
      {Array.from({ length: total }, (_, index) => {
        const isSegmentFilled = index < unitsFilled;

        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional units with no identity of their own; a different key would change reconciliation and restart segment animations
          <Segment key={`segment-${index}`} isFilled={isSegmentFilled} fillColor={fillColor} />
        );
      })}
    </View>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    flexDirection: 'row',
    width: '100%',
  },
  segment: {
    flex: 1,
    height: 2,
    overflow: 'hidden',
    backgroundColor: colors.neutral,
  },
  segmentFill: {
    height: '100%',
  },
}));
