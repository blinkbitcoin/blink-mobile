import OnchainIcon from '@app/assets/icons-redesign/bitcoin.svg';
import DollarIcon from '@app/assets/icons-redesign/dollar.svg';
import LightningIcon from '@app/assets/icons-redesign/lightning.svg';
import { WalletCurrency } from '@app/graphql/generated';
import { useTheme } from '@rn-vui/themed';
import type * as React from 'react';
import { View } from 'react-native';

type Props = {
  isReceive: boolean;
  pending?: boolean;
  walletCurrency: WalletCurrency;
  onChain: boolean;
};

export const IconTransaction: React.FC<Props> = ({
  walletCurrency,
  onChain = false,
  pending = false,
}) => {
  const {
    theme: { colors },
  } = useTheme();

  switch (walletCurrency) {
    case WalletCurrency.Btc:
      if (onChain && pending) return <OnchainIcon accessible={false} color={colors.textDisabled} />;
      if (onChain && !pending) return <OnchainIcon accessible={false} color={colors.accent} />;
      return <LightningIcon accessible={false} color={colors.accent} />;
    case WalletCurrency.Usd:
      return <DollarIcon accessible={false} color={colors.accent} />;
    default:
      return <View />;
  }
};
