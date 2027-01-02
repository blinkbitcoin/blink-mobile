import type { WalletCurrency } from '@app/graphql/generated';

export type WalletDescriptor<T extends WalletCurrency> = {
  id: string;
  currency: T;
};

export type BtcWalletDescriptor = WalletDescriptor<'BTC'>;
