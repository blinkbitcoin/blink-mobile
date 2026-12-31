import { useDollarBalanceForcedConversion } from '@app/hooks/use-dollar-balance-forced-conversion';
import { act, renderHook } from '@testing-library/react-native';

type Params = Parameters<typeof useDollarBalanceForcedConversion>[0];

const baseParams: Params = {
  accountId: 'account-a',
  isRestricted: true,
  usdWalletBalance: 5000,
  minimumBalance: 1,
  isFocused: true,
};

const renderTrigger = async (initial: Partial<Params> = {}) =>
  renderHook(
    (overrides: Partial<Params>) =>
      useDollarBalanceForcedConversion({ ...baseParams, ...overrides }),
    { initialProps: initial },
  );

describe('useDollarBalanceForcedConversion', () => {
  it('opens the convert modal when restricted and the balance is convertible', async () => {
    const { result } = await renderTrigger();

    expect(result.current.isConvertModalVisible).toBe(true);
  });

  it('does not open when the account is not restricted', async () => {
    const { result } = await renderTrigger({ isRestricted: false });

    expect(result.current.isConvertModalVisible).toBe(false);
  });

  it('does not open when the restricted account has no balance', async () => {
    const { result } = await renderTrigger({ usdWalletBalance: 0 });

    expect(result.current.isConvertModalVisible).toBe(false);
  });

  it('does not open while the conversion minimum is still unknown', async () => {
    const { result } = await renderTrigger({ minimumBalance: null });

    expect(result.current.isConvertModalVisible).toBe(false);
  });

  it('does not open for a balance below the conversion minimum', async () => {
    const { result } = await renderTrigger({ minimumBalance: 300, usdWalletBalance: 200 });

    expect(result.current.isConvertModalVisible).toBe(false);
  });

  it('opens once the balance reaches the conversion minimum', async () => {
    const { result, rerender } = await renderTrigger({
      minimumBalance: 300,
      usdWalletBalance: 200,
    });
    expect(result.current.isConvertModalVisible).toBe(false);

    await rerender({ minimumBalance: 300, usdWalletBalance: 300 });
    expect(result.current.isConvertModalVisible).toBe(true);
  });

  it('stays closed after the user dismisses it while the screen stays focused', async () => {
    const { result, rerender } = await renderTrigger();
    expect(result.current.isConvertModalVisible).toBe(true);

    await act(() => result.current.closeConvertModal());
    expect(result.current.isConvertModalVisible).toBe(false);

    await rerender({});
    expect(result.current.isConvertModalVisible).toBe(false);
  });

  it('re-opens when the screen regains focus after a dismissal', async () => {
    const { result, rerender } = await renderTrigger();
    await act(() => result.current.closeConvertModal());
    expect(result.current.isConvertModalVisible).toBe(false);

    await rerender({ isFocused: false });
    expect(result.current.isConvertModalVisible).toBe(false);

    await rerender({ isFocused: true });
    expect(result.current.isConvertModalVisible).toBe(true);
  });

  it('re-opens when a convertible balance arrives after being zero', async () => {
    const { result, rerender } = await renderTrigger({ usdWalletBalance: 0 });
    expect(result.current.isConvertModalVisible).toBe(false);

    await rerender({ usdWalletBalance: 5000 });
    expect(result.current.isConvertModalVisible).toBe(true);
  });

  it('stays closed after a successful conversion zeroes the balance', async () => {
    const { result, rerender } = await renderTrigger();
    expect(result.current.isConvertModalVisible).toBe(true);

    await act(() => result.current.closeConvertModal());
    await rerender({ usdWalletBalance: 0 });

    expect(result.current.isConvertModalVisible).toBe(false);
  });

  it('closes an open modal once the balance stops being convertible', async () => {
    const { result, rerender } = await renderTrigger();
    expect(result.current.isConvertModalVisible).toBe(true);

    await rerender({ usdWalletBalance: 0 });
    expect(result.current.isConvertModalVisible).toBe(false);
  });

  it('self-heals a stale focus re-open when the refetched balance arrives at zero', async () => {
    const { result, rerender } = await renderTrigger();
    await act(() => result.current.closeConvertModal());

    /** Refocusing between the success-close and the balance refetch re-opens
     *  the modal on the stale balance; the refetch must close it again. */
    await rerender({ isFocused: false });
    await rerender({ isFocused: true });
    expect(result.current.isConvertModalVisible).toBe(true);

    await rerender({ usdWalletBalance: 0 });
    expect(result.current.isConvertModalVisible).toBe(false);
  });

  it('closes when switching to an account that is not restricted', async () => {
    const { result, rerender } = await renderTrigger();
    expect(result.current.isConvertModalVisible).toBe(true);

    await rerender({ accountId: 'account-b', isRestricted: false });
    expect(result.current.isConvertModalVisible).toBe(false);
  });

  it('re-opens for a new account that is itself restricted with a balance', async () => {
    const { result, rerender } = await renderTrigger();
    await act(() => result.current.closeConvertModal());
    expect(result.current.isConvertModalVisible).toBe(false);

    await rerender({ accountId: 'account-b' });
    expect(result.current.isConvertModalVisible).toBe(true);
  });
});
