import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { labelledTestProps } from '@app/utils/testProps';
import { ListItem, type ListItemProps, makeStyles, useTheme } from '@rn-vui/themed';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';

export type ItemProps = {
  children: React.ReactNode;
  value: string;
  selected: boolean;
  onChange: (optionKey: string) => Promise<void>;
  loading: boolean;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  testPropId?: string;
} & ListItemProps;

export const Item: React.FC<ItemProps> = ({
  children,
  value,
  selected,
  onChange,
  loading,
  testPropId,
  setLoading,
  ...props
}) => {
  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles();

  const [showActivityIndicator, setShowActivityIndicator] = React.useState(false);

  const onPress = async () => {
    if (selected || loading) return;

    setLoading(true);
    setShowActivityIndicator(true);

    try {
      await onChange(value);
    } finally {
      setLoading(false);
      setShowActivityIndicator(false);
    }
  };

  return (
    <ListItem {...props} key={value} bottomDivider onPress={onPress}>
      <View key="icon" style={styles.iconContainer}>
        {showActivityIndicator ? (
          <ActivityIndicator size="small" />
        ) : (
          selected && <BlinkIcon name="check-circle" size={18} color={colors.success} />
        )}
      </View>
      <ListItem.Title key="title" {...(testPropId ? labelledTestProps(testPropId) : {})}>
        {children}
      </ListItem.Title>
    </ListItem>
  );
};

const useStyles = makeStyles(() => ({
  iconContainer: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
