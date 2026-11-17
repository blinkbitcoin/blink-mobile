import { CheckboxRow } from '@app/components/checkbox-row';
import { radius } from '@app/rne-theme/radius';

import { makeStyles } from '@rn-vui/themed';
import type React from 'react';
import { useEffect, useEffectEvent, useState } from 'react';
import { Animated, View, type ViewStyle } from 'react-native';

const REVEAL_DURATION_MS = 300;

type Props = {
  labels: readonly string[];
  testIdPrefix: string;
  onAllCheckedChange: (areAllChecked: boolean) => void;
};

/**
 * Acknowledgement checkboxes revealed one at a time: a box fades in once every
 * preceding box has been checked, and stays revealed thereafter. Owns the
 * checked state and reports when all boxes are checked so the caller can gate
 * its action.
 */
export const RevealedCheckboxList: React.FC<Props> = ({
  labels,
  testIdPrefix,
  onAllCheckedChange,
}) => {
  const styles = useStyles();
  const [checks, setChecks] = useState<readonly boolean[]>(() => labels.map(() => false));
  const [revealedCount, setRevealedCount] = useState(1);

  const areAllChecked = checks.every(Boolean);

  const report = useEffectEvent((allChecked: boolean) => onAllCheckedChange(allChecked));
  useEffect(() => {
    report(areAllChecked);
  }, [areAllChecked]);

  /** Reveal up to the first unchecked box; monotonic, so unchecking never re-hides. */
  const firstUnchecked = checks.findIndex((checked) => !checked);
  const revealTarget = firstUnchecked === -1 ? labels.length : firstUnchecked + 1;
  if (revealTarget > revealedCount) {
    setRevealedCount(revealTarget);
  }

  const toggle = (index: number) =>
    setChecks((prev) => prev.map((checked, i) => (i === index ? !checked : checked)));

  return (
    <View style={styles.list}>
      {labels.map((label, index) =>
        index < revealedCount ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional and labels may repeat; a label-based key would collide and change reconciliation
          <RevealingCard key={index} style={styles.card}>
            <CheckboxRow
              label={label}
              isChecked={checks[index]}
              onPress={() => toggle(index)}
              testID={`${testIdPrefix}-${index}`}
            />
          </RevealingCard>
        ) : null,
      )}
    </View>
  );
};

const RevealingCard: React.FC<{ style: ViewStyle; children: React.ReactNode }> = ({
  style,
  children,
}) => {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: REVEAL_DURATION_MS,
      useNativeDriver: true,
    }).start();
  }, [opacity]);

  return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>;
};

const useStyles = makeStyles(({ colors }) => ({
  list: {
    gap: 20,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  card: {
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.default,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
}));
