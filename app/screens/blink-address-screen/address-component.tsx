import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { useClipboard } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import { fonts } from '@app/rne-theme/fonts';
import { radius } from '@app/rne-theme/radius';
import { groupTitleGap } from '@app/rne-theme/tokens';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import { Linking, Pressable, Share, View } from 'react-native';

const addressTypes = {
  lightning: 'lightning',
  pos: 'pos',
  paycode: 'paycode',
} as const;

type AddressComponentprops = {
  address: string;
  addressType: (typeof addressTypes)[keyof typeof addressTypes];
  title: string;
  useGlobeIcon?: boolean;
  onToggleDescription?: () => void;
};

const AddressComponent: React.FC<AddressComponentprops> = ({
  address,
  addressType,
  title,
  onToggleDescription,
  useGlobeIcon,
}) => {
  const { LL } = useI18nContext();
  const { copyToClipboard } = useClipboard();
  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles();
  const trimmedUrl =
    address.includes('https://') || address.includes('http://')
      ? address.replace('https://', '')
      : address;

  const getClipboardMessage = () => {
    switch (addressType) {
      case addressTypes.lightning:
        return LL.BlinkAddressScreen.copiedLightningAddressToClipboard();
      case addressTypes.pos:
        return LL.BlinkAddressScreen.copiedCashRegisterLinkToClipboard();
      case addressTypes.paycode:
        return LL.BlinkAddressScreen.copiedPaycodeToClipboard();
    }
  };

  const handleCopyToClipboard = () => {
    copyToClipboard({
      content: address,
      message: getClipboardMessage(),
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.titleContainer}>
        <Text style={styles.addressTitle} type="p1">
          {title}
        </Text>
        <Pressable onPress={onToggleDescription} style={styles.descriptionContainer}>
          <Text style={styles.descriptionText}>{LL.BlinkAddressScreen.howToUseIt()}</Text>
          <BlinkIcon name="question" color={styles.descriptionText.color} size={20} />
        </Pressable>
      </View>
      <View style={styles.infoContainer}>
        <Text style={styles.address} bold type="p3">
          {trimmedUrl}
        </Text>
        <View style={styles.iconsContainer}>
          {useGlobeIcon && (
            <Pressable
              onPress={() => Linking.openURL(address)}
              accessibilityLabel={LL.Accessibility.openInBrowser()}
            >
              <BlinkIcon name="globe" size={20} color={colors.textOnBackground} />
            </Pressable>
          )}
          <Pressable onPress={handleCopyToClipboard} accessibilityLabel={LL.Accessibility.copy()}>
            <BlinkIcon name="copy-paste" size={20} color={colors.textOnBackground} />
          </Pressable>
          <Pressable
            onPress={() => {
              Share.share({
                url: address,
                message: address,
              });
            }}
            accessibilityLabel={LL.common.share()}
          >
            <BlinkIcon name="share" size={20} color={colors.textOnBackground} />
          </Pressable>
        </View>
      </View>
    </View>
  );
};

export default AddressComponent;

const useStyles = makeStyles(({ colors }) => ({
  container: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: groupTitleGap,
    width: '100%',
  },
  titleContainer: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },
  addressTitle: {
    color: colors.textSecondary,
    fontSize: 16,
    lineHeight: 24,
    flexShrink: 1,
  },
  infoContainer: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    backgroundColor: colors.surfaceInteractive,
    paddingVertical: 16,
    paddingHorizontal: 8,
    borderRadius: radius.default,
    columnGap: 20,
  },
  address: {
    color: colors.textOnBackground,
    fontSize: 14,
    lineHeight: 24,
  },
  descriptionContainer: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    columnGap: 5,
  },
  descriptionText: {
    color: colors.accent,
    textDecorationLine: 'underline',
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fonts.bold,
  },
  iconsContainer: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    columnGap: 20,
  },
}));
