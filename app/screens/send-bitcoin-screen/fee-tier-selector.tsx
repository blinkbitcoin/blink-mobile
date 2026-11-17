import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { fonts } from '@app/rne-theme/fonts';
import { radius } from '@app/rne-theme/radius';
import { groupTitleGap } from '@app/rne-theme/tokens';
import { testProps } from '@app/utils/testProps';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useState } from 'react';
import { ActivityIndicator, TouchableOpacity, TouchableWithoutFeedback, View } from 'react-native';
import Modal from 'react-native-modal';

type OptionItem<T extends string> = {
  id: T;
  label: string;
  detail: string;
};

type FeeTierSelectorProps<T extends string> = {
  title: string;
  options: OptionItem<T>[];
  selected: T;
  onSelect: (id: T) => void;
  /** Shows a spinner in place of the caret while the fees are being quoted. */
  loading?: boolean;
};

export const FeeTierSelector = <T extends string>({
  title,
  options,
  selected,
  onSelect,
  loading = false,
}: FeeTierSelectorProps<T>): React.ReactElement => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const [isModalVisible, setModalVisible] = useState(false);

  const selectedOption = options.find((o) => o.id === selected);

  return (
    <>
      <Text style={styles.title}>{title}</Text>
      <TouchableWithoutFeedback
        onPress={() => setModalVisible(true)}
        {...testProps('fee-tier-dropdown')}
      >
        <View style={styles.fieldBackground}>
          <View style={styles.content}>
            <Text style={styles.selectedLabel}>{selectedOption?.label}</Text>
            {Boolean(selectedOption?.detail) && (
              <Text style={styles.selectedDetail}>{selectedOption?.detail}</Text>
            )}
          </View>
          <View style={styles.iconContainer}>
            {loading ? (
              <ActivityIndicator
                size="small"
                color={colors.accent}
                {...testProps('fee-tier-spinner')}
              />
            ) : (
              <BlinkIcon name="caret-down" size={24} color={colors.accent} />
            )}
          </View>
        </View>
      </TouchableWithoutFeedback>

      <Modal
        style={styles.modal}
        animationInTiming={200}
        animationOutTiming={200}
        animationIn="fadeInDown"
        animationOut="fadeOutUp"
        isVisible={isModalVisible}
        onBackdropPress={() => setModalVisible(false)}
        onBackButtonPress={() => setModalVisible(false)}
      >
        <View>
          {options.map((option) => {
            const isSelected = option.id === selected;

            return (
              <TouchableOpacity
                key={option.id}
                onPress={() => {
                  onSelect(option.id);
                  setModalVisible(false);
                }}
                {...testProps(`fee-tier-${option.id}`)}
              >
                <View style={[styles.optionRow, isSelected && styles.optionRowSelected]}>
                  <View style={styles.optionContent}>
                    <Text style={styles.optionLabel}>{option.label}</Text>
                    {Boolean(option.detail) && (
                      <Text style={styles.optionDetail}>{option.detail}</Text>
                    )}
                  </View>
                  {isSelected && <BlinkIcon name="check" size={16} color={colors.accent} />}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </Modal>
    </>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  title: {
    fontSize: 14,
    fontFamily: fonts.bold,
    color: colors.textSecondary,
    marginBottom: groupTitleGap,
  },
  fieldBackground: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.default,
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  content: {
    flex: 1,
  },
  selectedLabel: {
    fontSize: 16,
    fontFamily: fonts.bold,
    color: colors.textOnBackground,
  },
  selectedDetail: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  iconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  modal: {
    marginBottom: '70%',
  },
  optionRow: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.default,
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  optionRowSelected: {
    backgroundColor: colors.neutral,
  },
  optionContent: {
    flex: 1,
  },
  optionLabel: {
    fontSize: 15,
    fontFamily: fonts.bold,
    color: colors.textOnBackground,
  },
  optionDetail: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
}));
