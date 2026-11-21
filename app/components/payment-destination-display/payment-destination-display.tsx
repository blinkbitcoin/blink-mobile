import { useAppConfig } from '@app/hooks';
import { fonts } from '@app/rne-theme/fonts';
import { makeStyles, Text } from '@rn-vui/themed';
import { ActivityIndicator } from 'react-native';

const useStyles = makeStyles(() => ({
  highlight: {
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  primaryTextStyle: {
    flex: 1,
  },
}));

export const PaymentDestinationDisplay = ({
  destination,
  paymentType,
}: {
  destination?: string;
  paymentType?: string;
}) => {
  const styles = useStyles();

  const {
    appConfig: {
      blinkInstance: { lnAddressHostname: lnDomain },
    },
  } = useAppConfig();

  if (!destination) {
    return <ActivityIndicator />;
  }

  if (destination.length < 40) {
    return (
      <Text type="p1" numberOfLines={1} ellipsizeMode={'middle'} style={styles.primaryTextStyle}>
        {destination}
        {paymentType === 'intraledger' ? `@${lnDomain}` : ''}
      </Text>
    );
  }

  // we assume this is a bitcoin address or lightning invoice
  // not a username
  const firstSix = destination.slice(0, 6);
  const middle = destination.slice(6, -6);
  const lastSix = destination.slice(-6);

  return (
    <Text type="p2" style={styles.primaryTextStyle} numberOfLines={1} ellipsizeMode={'middle'}>
      <Text type="p2" style={styles.highlight}>
        {firstSix}
      </Text>
      {middle}
      <Text type="p2" style={styles.highlight}>
        {lastSix}
      </Text>
    </Text>
  );
};
