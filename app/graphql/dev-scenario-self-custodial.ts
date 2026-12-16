import { WalletCurrency } from '@app/graphql/generated';
import { ActiveWalletStatus, toWalletId, type WalletState } from '@app/types/wallet';

export type SelfCustodialScenarioOverride = {
  readonly btcSats?: number;
  readonly usdCents?: number;
  readonly stableBalance?: boolean;
  readonly status?: ActiveWalletStatus;
};

/**
 * Parses `__DEV__` scenario keys for the self-custodial wallet provider:
 * - `sc:fund:<sats>` — override BTC balance on regtest
 * - `sc:dollar:<cents>` — enable Stable Balance + override USD balance
 * - `sc:both:<sats>:<cents>` — override BTC + USD balances and enable Stable Balance
 * - `sc:degraded` — report `ActiveWalletStatus.Degraded`
 */
let stickyBalanceOverride: SelfCustodialScenarioOverride | null = null;

export const parseSelfCustodialScenario = (
  scenario: string | null,
): SelfCustodialScenarioOverride | null => {
  if (!__DEV__ || !scenario) {
    stickyBalanceOverride = null;
    return null;
  }
  if (!scenario.startsWith('sc:')) {
    if (scenario.startsWith('convert:')) {
      return {
        btcSats: stickyBalanceOverride?.btcSats || 10_000,
        usdCents: stickyBalanceOverride?.usdCents || 1_000,
        stableBalance: true,
      };
    }
    return stickyBalanceOverride;
  }
  const parts = scenario.split(':');
  if (parts[1] === 'degraded')
    return { ...stickyBalanceOverride, status: ActiveWalletStatus.Degraded };
  if (parts[1] === 'offline' || scenario === 'sc:unclaimed:offline')
    return { ...stickyBalanceOverride, status: ActiveWalletStatus.Offline };
  if (parts[1] === 'fund') {
    const btcSats = Number(parts[2] ?? '10000');
    const res = Number.isFinite(btcSats) ? { btcSats } : null;
    if (res) stickyBalanceOverride = res;
    return res;
  }
  if (parts[1] === 'dollar') {
    const usdCents = Number(parts[2] ?? '0');
    const res = Number.isFinite(usdCents) ? { usdCents, stableBalance: true } : null;
    if (res) stickyBalanceOverride = res;
    return res;
  }
  if (parts[1] === 'both') {
    const btcSats = Number(parts[2] ?? '10000');
    const usdCents = Number(parts[3] ?? '0');
    const res =
      Number.isFinite(btcSats) && Number.isFinite(usdCents)
        ? { btcSats, usdCents, stableBalance: true }
        : null;
    if (res) stickyBalanceOverride = res;
    return res;
  }
  return stickyBalanceOverride;
};

export const applySelfCustodialScenarioWallets = (
  wallets: WalletState[],
  override: SelfCustodialScenarioOverride | null,
): WalletState[] => {
  if (!override) return wallets;
  const next = wallets.map((w) => ({ ...w }));
  if (override.btcSats !== undefined) {
    const btcIdx = next.findIndex((w) => w.walletCurrency === WalletCurrency.Btc);
    const btcWallet: WalletState = {
      id: next[btcIdx]?.id ?? toWalletId('sc-btc-fixture'),
      walletCurrency: WalletCurrency.Btc,
      balance: { amount: override.btcSats, currency: WalletCurrency.Btc },
      transactions: next[btcIdx]?.transactions ?? [],
    };
    if (btcIdx >= 0) next[btcIdx] = btcWallet;
    else next.unshift(btcWallet);
  }
  if (override.usdCents !== undefined) {
    const usdIdx = next.findIndex((w) => w.walletCurrency === WalletCurrency.Usd);
    const usdWallet: WalletState = {
      id: next[usdIdx]?.id ?? toWalletId('sc-usd-fixture'),
      walletCurrency: WalletCurrency.Usd,
      balance: { amount: override.usdCents, currency: WalletCurrency.Usd },
      transactions: next[usdIdx]?.transactions ?? [],
    };
    if (usdIdx >= 0) next[usdIdx] = usdWallet;
    else next.push(usdWallet);
  }
  return next;
};
