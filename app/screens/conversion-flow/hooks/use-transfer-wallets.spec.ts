import { WalletCurrency } from '@app/graphql/generated';
import { useTransferWallets } from '@app/screens/conversion-flow/hooks/use-transfer-wallets';
import { CARD } from '@app/types/amounts';
import { renderHook } from '@testing-library/react-native';

const btcWallet = { id: 'btc-wallet', balance: 22, walletCurrency: WalletCurrency.Btc };
const usdWallet = { id: 'usd-wallet', balance: 5233, walletCurrency: WalletCurrency.Usd };
const card = { id: 'card-1', availableSats: 125000 };

type Input = Parameters<typeof useTransferWallets>[0];

const walletsFor = async (overrides: Partial<Input> = {}) =>
  (
    await renderHook(() =>
      useTransferWallets({
        btcWallet,
        usdWallet,
        card: undefined,
        destination: undefined,
        isDollarBalanceOffered: true,
        isDrainConversion: false,
        lastFromCurrency: undefined,
        ...overrides,
      }),
    )
  ).result.current;

describe('useTransferWallets', () => {
  it('offers the two wallets without a card', async () => {
    const { balances, transferWallets } = await walletsFor();

    expect(balances).toEqual([WalletCurrency.Btc, WalletCurrency.Usd]);
    expect(transferWallets[CARD]).toBeUndefined();
    expect(transferWallets[WalletCurrency.Btc]).toEqual({
      ...btcWallet,
      kind: WalletCurrency.Btc,
    });
  });

  it('adds the Card Balance as a side moving in sats', async () => {
    const { balances, transferWallets } = await walletsFor({ card });

    expect(balances).toEqual([WalletCurrency.Btc, WalletCurrency.Usd, CARD]);
    expect(transferWallets[CARD]).toEqual({
      id: 'card-1',
      balance: 125000,
      walletCurrency: WalletCurrency.Btc,
      kind: CARD,
    });
  });

  it('leaves the Dollar Balance out when it is not offered', async () => {
    expect((await walletsFor({ card, isDollarBalanceOffered: false })).balances).toEqual([
      WalletCurrency.Btc,
      CARD,
    ]);
  });

  it('leaves the card out of a drain, which only moves the Dollar into the Bitcoin Balance', async () => {
    expect((await walletsFor({ card, isDrainConversion: true })).balances).toEqual([
      WalletCurrency.Btc,
      WalletCurrency.Usd,
    ]);
  });

  it('reads a card balance not known yet as nothing to move, and as unknown to show', async () => {
    const { transferWallets, balanceAmounts } = await walletsFor({
      card: { id: 'card-1', availableSats: undefined },
    });

    expect(transferWallets[CARD]?.balance).toBe(0);
    expect(balanceAmounts[CARD].amount).toBeNaN();
  });

  it('tells what each balance holds', async () => {
    const { balanceAmounts } = await walletsFor({ card });

    expect(balanceAmounts[WalletCurrency.Btc]).toEqual(
      expect.objectContaining({ amount: 22, currency: WalletCurrency.Btc }),
    );
    expect(balanceAmounts[WalletCurrency.Usd]).toEqual(
      expect.objectContaining({ amount: 5233, currency: WalletCurrency.Usd }),
    );
    expect(balanceAmounts[CARD]).toEqual(
      expect.objectContaining({ amount: 125000, currency: WalletCurrency.Btc }),
    );
  });

  it('opens from the Bitcoin to the Dollar Balance, free to flip', async () => {
    const { initialWallets, isDirectionFixed } = await walletsFor({ card });

    expect(initialWallets?.initialFromWallet.kind).toBe(WalletCurrency.Btc);
    expect(initialWallets?.initialToWallet.kind).toBe(WalletCurrency.Usd);
    expect(isDirectionFixed).toBe(false);
  });

  it('opens from the wallet the member last moved money out of', async () => {
    const { initialWallets } = await walletsFor({ card, lastFromCurrency: WalletCurrency.Usd });

    expect(initialWallets?.initialFromWallet.kind).toBe(WalletCurrency.Usd);
    expect(initialWallets?.initialToWallet.kind).toBe(WalletCurrency.Btc);
  });

  it('opens into the fixed Card Balance, keeping the direction', async () => {
    const { initialWallets, isDirectionFixed } = await walletsFor({ card, destination: CARD });

    expect(initialWallets?.initialFromWallet.kind).toBe(WalletCurrency.Btc);
    expect(initialWallets?.initialToWallet.kind).toBe(CARD);
    expect(isDirectionFixed).toBe(true);
  });

  it('opens a drain from the Dollar to the Bitcoin Balance', async () => {
    const { initialWallets } = await walletsFor({ isDrainConversion: true });

    expect(initialWallets?.initialFromWallet.kind).toBe(WalletCurrency.Usd);
    expect(initialWallets?.initialToWallet.kind).toBe(WalletCurrency.Btc);
  });

  it('opens nothing until both sides are known', async () => {
    expect((await walletsFor({ btcWallet: undefined })).initialWallets).toBeUndefined();
    expect((await walletsFor({ usdWallet: undefined })).initialWallets).toBeUndefined();
  });

  it('counts unknown wallets as empty when choosing where a top-up comes from', async () => {
    const { initialWallets } = await walletsFor({
      card,
      destination: CARD,
      usdWallet: undefined,
    });

    expect(initialWallets?.initialFromWallet.kind).toBe(WalletCurrency.Btc);
  });
});
