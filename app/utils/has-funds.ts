import type { MoneyAmount, WalletOrDisplayCurrency } from '@app/types/amounts';

export type WalletWithBalance = { balance: MoneyAmount<WalletOrDisplayCurrency> };

export const isFunded = (wallet: WalletWithBalance): boolean => wallet.balance.amount > 0;

export const hasFunds = (wallets: readonly WalletWithBalance[]): boolean => wallets.some(isFunded);
