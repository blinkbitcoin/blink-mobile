import { DisabledFeature } from '@app/components/disabled-feature';
import { radius } from '@app/rne-theme/radius';
import { groupTitleGap } from '@app/rne-theme/tokens';
import { testProps } from '@app/utils/testProps';
import { Divider, makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { type StyleProp, type TextStyle, View, type ViewStyle } from 'react-native';

type SettingsGroupProps = {
  name?: string;
  items: React.FC[];
  containerStyle?: StyleProp<ViewStyle>;
  dividerStyle?: StyleProp<ViewStyle>;
  titleStyle?: StyleProp<TextStyle>;
  disabled?: boolean;
  onDisabledPress?: () => void;
};

export const SettingsGroup: React.FC<SettingsGroupProps> = ({
  name,
  items,
  containerStyle,
  dividerStyle,
  titleStyle,
  disabled = false,
  onDisabledPress,
}) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  const filteredItems = items.filter((x) => x({}) !== null);

  if (filteredItems.length === 0) return null;

  return (
    <View>
      {name && (
        <Text
          {...testProps(`${name}-group`)}
          style={[styles.title, titleStyle]}
          /** A disabled group reads as one element by this name, which would else be read twice. */
          accessibilityElementsHidden={disabled}
          importantForAccessibility={disabled ? 'no' : 'auto'}
        >
          {name}
        </Text>
      )}
      <View style={[styles.groupCard, containerStyle]}>
        <DisabledFeature
          disabled={disabled}
          onDisabledPress={onDisabledPress}
          accessibilityLabel={name}
        >
          {filteredItems.map((Element, index) => {
            const hasDividerBelow = index < filteredItems.length - 1;
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: items are zero-prop components with no stable id; a new key would change how React reconciles the rows
              <View key={index}>
                <Element />
                {hasDividerBelow && (
                  <Divider color={colors.neutral} style={[styles.divider, dividerStyle]} />
                )}
              </View>
            );
          })}
        </DisabledFeature>
      </View>
    </View>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  // Figma section title: Paragraph 14/20. Set here because the caller's titleStyle
  // used to replace the theme's text style whenever it was undefined.
  title: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  groupCard: {
    marginTop: groupTitleGap,
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.default,
    overflow: 'hidden',
  },
  divider: {
    marginHorizontal: 14,
  },
}));
