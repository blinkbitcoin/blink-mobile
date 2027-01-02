import { BlinkIcon, type IconNamesType } from '@app/components/atomic/blink-icon';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { Screen } from '@app/components/screen';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type * as React from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type OnboardingLayoutProps = {
  title?: string;
  descriptions?: string[];
  customContent?: React.ReactNode;
  iconName?: IconNamesType;
  primaryLabel: string;
  secondaryLabel?: string;
  onPrimaryAction: () => void;
  onSecondaryAction?: () => void;
  primaryLoading?: boolean;
  secondaryLoading?: boolean;
};

export const OnboardingLayout: React.FC<OnboardingLayoutProps> = ({
  title,
  descriptions,
  customContent,
  iconName,
  primaryLabel,
  onPrimaryAction,
  secondaryLabel,
  onSecondaryAction,
  primaryLoading = false,
  secondaryLoading = false,
}) => {
  const {
    theme: { colors },
  } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useStyles(insets);
  const descriptionItems = descriptions?.length ? descriptions : undefined;
  const hasDescriptions = Boolean(descriptionItems);

  return (
    <Screen style={styles.screenStyle}>
      <View style={styles.content}>
        <View>
          {title && (
            <Text type="h2" style={styles.title}>
              {title}
            </Text>
          )}

          <View style={styles.descriptionList}>
            {descriptionItems && (
              <FlatList
                accessibilityRole="list"
                data={descriptionItems}
                keyExtractor={(_, i) => String(i)}
                scrollEnabled={false}
                renderItem={({ item }) => (
                  <View accessible accessibilityLabel={`• ${item}`} style={styles.descriptionItem}>
                    <Text type="h2" style={styles.descriptionBullet}>
                      •
                    </Text>
                    <Text type="h2" style={styles.descriptionText}>
                      {item}
                    </Text>
                  </View>
                )}
              />
            )}

            {customContent && (
              <View style={hasDescriptions && styles.customContent}>{customContent}</View>
            )}
          </View>
        </View>

        {iconName && (
          <View style={styles.iconWrapper}>
            <BlinkIcon accessible={false} name={iconName} color={colors.accent} size={110} />
          </View>
        )}

        <View style={styles.bottom}>
          <BlinkPrimaryButton
            title={primaryLabel}
            onPress={onPrimaryAction}
            loading={primaryLoading}
          />
          {secondaryLabel && onSecondaryAction && (
            <BlinkSecondaryButton
              title={secondaryLabel}
              onPress={onSecondaryAction}
              loading={secondaryLoading}
              containerStyle={styles.secondaryButtonContainer}
            />
          )}
        </View>
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  screenStyle: {
    flex: 1,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  secondaryButtonContainer: {
    marginTop: 15,
    marginBottom: -15,
  },
  title: {
    paddingHorizontal: 5,
    marginBottom: 16,
  },
  descriptionList: {
    paddingHorizontal: 5,
    paddingBottom: 20,
  },
  descriptionItem: {
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  descriptionBullet: {
    color: colors.textMuted,
    marginRight: 8,
    lineHeight: 22,
  },
  descriptionText: {
    color: colors.textMuted,
    flex: 1,
    flexWrap: 'wrap',
    lineHeight: 22,
  },
  customContent: {
    marginTop: 10,
  },
  bottom: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingBottom: 10,
  },
  iconWrapper: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
}));
