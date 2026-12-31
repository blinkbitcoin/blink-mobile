import ChevronDownIcon from '@app/assets/icons/chevron-down.svg';
import CopyIcon from '@app/assets/icons/copy.svg';
import ErrorIcon from '@app/assets/icons/error.svg';
import InfoIcon from '@app/assets/icons/info.svg';
import MerchantIcon from '@app/assets/icons/merchant.svg';
import NFCIcon from '@app/assets/icons/nfc.svg';
import ReceiveBitcoinIcon from '@app/assets/icons/receive-bitcoin.svg';
import ShareIcon from '@app/assets/icons/share.svg';
import WebLink from '@app/assets/icons/web-link.svg';
import { View } from 'react-native';

export const CustomIcon = ({
  name,
  color,
  size,
}: {
  name: string;
  color: string;
  size?: number;
}) => {
  if (name === 'custom-receive-bitcoin') {
    return <ReceiveBitcoinIcon accessible={false} color={color} />;
  }
  if (name === 'custom-info-icon') {
    return <InfoIcon accessible={false} color={color} />;
  }
  if (name === 'custom-copy-icon') {
    return <CopyIcon accessible={false} color={color} />;
  }
  if (name === 'custom-share-icon') {
    return <ShareIcon accessible={false} color={color} />;
  }
  if (name === 'custom-error-icon') {
    return <ErrorIcon accessible={false} color={color} />;
  }
  if (name === 'custom-merchant-icon') {
    return <MerchantIcon accessible={false} color={color} />;
  }
  if (name === 'custom-chevron-down-icon') {
    return <ChevronDownIcon accessible={false} color={color} />;
  }
  if (name === 'custom-web-link-icon') {
    return <WebLink accessible={false} color={color} />;
  }
  if (name === 'nfc') {
    return <NFCIcon accessible={false} color={color} width={size} height={size} />;
  }
  return <View />;
};
