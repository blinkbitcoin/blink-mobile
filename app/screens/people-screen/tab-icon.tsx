import { useApolloClient } from '@apollo/client/react';
import PeopleIcon from '@app/assets/icons/people.svg';
import { setInnerCircleCachedValue } from '@app/graphql/client-only-query';
import { useCirclesQuery, useInnerCircleValueQuery } from '@app/graphql/generated';
import { useI18nContext } from '@app/i18n/i18n-react';
import { testProps } from '@app/utils/testProps';
import { makeStyles } from '@rn-vui/themed';
import { useEffect } from 'react';
import { View } from 'react-native';

type TabIconProps = {
  color: string;
  focused: boolean;
};

export const PeopleTabIcon: React.FC<TabIconProps> = ({ color, focused }) => {
  const { LL } = useI18nContext();
  const styles = useStyles();

  const { data: cachedData } = useInnerCircleValueQuery();
  const { data: networkData } = useCirclesQuery({
    fetchPolicy: 'cache-first',
  });

  const client = useApolloClient();

  const innerCircleCachedValue = cachedData?.innerCircleValue || -1;
  const innerCircleRealValue =
    networkData?.me?.defaultAccount?.welcomeProfile?.innerCircleAllTimeCount || -1;
  const bothUnknown = innerCircleCachedValue === -1 && innerCircleRealValue === -1;
  const hidden = !bothUnknown && innerCircleRealValue === innerCircleCachedValue;

  useEffect(() => {
    setInnerCircleCachedValue(client, bothUnknown ? 0 : innerCircleRealValue);
  }, [cachedData, networkData, client, bothUnknown, innerCircleRealValue]);

  return (
    <View>
      {!hidden && (
        <>
          <View style={[styles.notificationDot, focused ? styles.notificationDotHighlight : {}]} />
          <View
            style={[styles.notificationRing, focused ? styles.notificationRingHighlight : {}]}
          />
        </>
      )}
      <PeopleIcon accessible={false} {...testProps(LL.PeopleScreen.title())} color={color} />
    </View>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  notificationDot: {
    position: 'absolute',
    right: -6,
    top: -1,
    zIndex: 10,
    height: 4,
    width: 4,
    borderRadius: 2,
    backgroundColor: colors.textMuted,
  },
  notificationDotHighlight: {
    backgroundColor: colors.accent,
  },
  notificationRing: {
    position: 'absolute',
    right: -8,
    top: -3,
    zIndex: 10,
    height: 8,
    width: 8,
    borderRadius: 5,
    borderColor: colors.textMuted,
    borderWidth: 1,
  },
  notificationRingHighlight: {
    borderColor: colors.accent,
  },
}));
