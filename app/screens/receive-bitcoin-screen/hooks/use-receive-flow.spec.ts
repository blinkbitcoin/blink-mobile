import { WalletCurrency } from '@app/graphql/generated';

import { useReceiveFlow } from '@app/screens/receive-bitcoin-screen/hooks/use-receive-flow';
import { Invoice } from '@app/screens/receive-bitcoin-screen/payment/index.types';
import type { MoneyAmount, WalletOrDisplayCurrency } from '@app/types/amounts';
import { act, renderHook } from '@testing-library/react-native';

const mockCopyToClipboard = jest.fn();
const mockShare = jest.fn();
jest.mock('@app/screens/receive-bitcoin-screen/hooks/use-payment-actions', () => ({
  usePaymentActions: () => ({
    copyToClipboard: mockCopyToClipboard,
    share: mockShare,
  }),
}));

const mockReceiveViaNFC = jest.fn();
jest.mock('@app/screens/receive-bitcoin-screen/hooks/use-lnurl-withdraw', () => ({
  useLnurlWithdraw: () => mockReceiveViaNFC,
}));

const zeroAmount: MoneyAmount<WalletOrDisplayCurrency> = {
  amount: 0,
  currency: 'BTC',
  currencyCode: 'BTC',
};

const nonZeroAmount: MoneyAmount<WalletOrDisplayCurrency> = {
  amount: 1000,
  currency: 'BTC',
  currencyCode: 'BTC',
};

type MockRequest = {
  pr: null;
  setAmount: jest.Mock;
  setType: jest.Mock;
  setMemo: jest.Mock;
  switchReceivingWallet: jest.Mock;
  type: string;
  state: string;
  canUsePaycode: boolean;
  memoChangeText: string | null;
  unitOfAccountAmount: MoneyAmount<WalletOrDisplayCurrency>;
  receivingWalletDescriptor: { currency: WalletCurrency };
};

const createMockRequest = (overrides: Partial<MockRequest> = {}): MockRequest => ({
  pr: null,
  setAmount: jest.fn(),
  setType: jest.fn(),
  setMemo: jest.fn(),
  switchReceivingWallet: jest.fn(),
  type: Invoice.Lightning,
  state: 'Created',
  canUsePaycode: true,
  memoChangeText: null,
  unitOfAccountAmount: zeroAmount,
  receivingWalletDescriptor: { currency: WalletCurrency.Btc },
  ...overrides,
});

const defaultCarousel = {
  isOnChainPage: false,
  onchainWalletCurrency: WalletCurrency.Btc,
  syncOnchainWallet: jest.fn(),
  onchainAddress: null,
};

describe('useReceiveFlow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('handleSetAmount', () => {
    it('calls setAmount on the request', async () => {
      const request = createMockRequest();
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleSetAmount(nonZeroAmount);
      });

      expect(request.setAmount).toHaveBeenCalledWith(nonZeroAmount);
    });

    it('switches from PayCode to Lightning when amount is non-zero', async () => {
      const request = createMockRequest({ type: Invoice.PayCode });
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleSetAmount(nonZeroAmount);
      });

      expect(request.setType).toHaveBeenCalledWith(Invoice.Lightning);
    });

    it('switches from Lightning to PayCode when amount is zero and canUsePaycode', async () => {
      const request = createMockRequest({
        type: Invoice.Lightning,
        canUsePaycode: true,
        memoChangeText: null,
      });
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleSetAmount(zeroAmount);
      });

      expect(request.setType).toHaveBeenCalledWith(Invoice.PayCode);
    });

    it('does not switch to PayCode when memo is set', async () => {
      const request = createMockRequest({
        type: Invoice.Lightning,
        canUsePaycode: true,
        memoChangeText: 'some memo',
      });
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleSetAmount(zeroAmount);
      });

      expect(request.setType).not.toHaveBeenCalled();
    });

    it('does not switch to PayCode when canUsePaycode is false', async () => {
      const request = createMockRequest({
        type: Invoice.Lightning,
        canUsePaycode: false,
      });
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleSetAmount(zeroAmount);
      });

      expect(request.setType).not.toHaveBeenCalled();
    });
  });

  describe('handleMemoBlur', () => {
    it('calls setMemo on the request', async () => {
      const request = createMockRequest();
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleMemoBlur();
      });

      expect(request.setMemo).toHaveBeenCalled();
    });

    it('switches from PayCode to Lightning when memo is present', async () => {
      const request = createMockRequest({
        type: Invoice.PayCode,
        memoChangeText: 'test memo',
      });
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleMemoBlur();
      });

      expect(request.setType).toHaveBeenCalledWith(Invoice.Lightning);
    });

    it('switches from Lightning to PayCode when memo cleared and canUsePaycode', async () => {
      const request = createMockRequest({
        type: Invoice.Lightning,
        canUsePaycode: true,
        memoChangeText: null,
        unitOfAccountAmount: zeroAmount,
      });
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleMemoBlur();
      });

      expect(request.setType).toHaveBeenCalledWith(Invoice.PayCode);
    });

    it('does not switch to PayCode when amount is non-zero', async () => {
      const request = createMockRequest({
        type: Invoice.Lightning,
        canUsePaycode: true,
        memoChangeText: null,
        unitOfAccountAmount: nonZeroAmount,
      });
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleMemoBlur();
      });

      expect(request.setType).not.toHaveBeenCalled();
    });
  });

  describe('handleToggleWallet', () => {
    it('toggles from BTC to USD', async () => {
      const request = createMockRequest({
        receivingWalletDescriptor: { currency: WalletCurrency.Btc },
      });
      const carousel = { ...defaultCarousel };

      const { result } = await renderHook(() => useReceiveFlow(request as never, carousel));

      await act(() => {
        result.current.handleToggleWallet();
      });

      expect(request.switchReceivingWallet).toHaveBeenCalledWith(
        Invoice.Lightning,
        WalletCurrency.Usd,
      );
      expect(carousel.syncOnchainWallet).toHaveBeenCalledWith(WalletCurrency.Usd);
    });

    it('toggles from USD to BTC', async () => {
      const request = createMockRequest({
        receivingWalletDescriptor: { currency: WalletCurrency.Usd },
      });
      const carousel = { ...defaultCarousel };

      const { result } = await renderHook(() => useReceiveFlow(request as never, carousel));

      await act(() => {
        result.current.handleToggleWallet();
      });

      expect(request.switchReceivingWallet).toHaveBeenCalledWith(
        Invoice.PayCode,
        WalletCurrency.Btc,
      );
      expect(carousel.syncOnchainWallet).toHaveBeenCalledWith(WalletCurrency.Btc);
    });

    it('reverts to PayCode when switching to BTC with no content and canUsePaycode', async () => {
      const request = createMockRequest({
        receivingWalletDescriptor: { currency: WalletCurrency.Usd },
        canUsePaycode: true,
        memoChangeText: null,
        unitOfAccountAmount: zeroAmount,
      });
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleToggleWallet();
      });

      expect(request.switchReceivingWallet).toHaveBeenCalledWith(
        Invoice.PayCode,
        WalletCurrency.Btc,
      );
    });

    it('stays on Lightning when switching to BTC with non-zero amount', async () => {
      const request = createMockRequest({
        receivingWalletDescriptor: { currency: WalletCurrency.Usd },
        canUsePaycode: true,
        unitOfAccountAmount: nonZeroAmount,
      });
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleToggleWallet();
      });

      expect(request.switchReceivingWallet).toHaveBeenCalledWith(
        Invoice.Lightning,
        WalletCurrency.Btc,
      );
    });

    it('uses onchainWalletCurrency when on chain page', async () => {
      const request = createMockRequest({
        receivingWalletDescriptor: { currency: WalletCurrency.Btc },
      });
      const carousel = {
        ...defaultCarousel,
        isOnChainPage: true,
        onchainWalletCurrency: WalletCurrency.Btc,
      };

      const { result } = await renderHook(() => useReceiveFlow(request as never, carousel));

      await act(() => {
        result.current.handleToggleWallet();
      });

      expect(request.switchReceivingWallet).toHaveBeenCalledWith(
        Invoice.Lightning,
        WalletCurrency.Usd,
      );
    });

    it('switches once the request is ready when tapped while it loads', async () => {
      const loading = createMockRequest({ state: 'Loading' });
      const { result, rerender } = await renderHook(
        ({ request }: { request: MockRequest }) =>
          useReceiveFlow(request as never, defaultCarousel),
        { initialProps: { request: loading } },
      );

      await act(() => {
        result.current.handleToggleWallet();
      });
      expect(loading.switchReceivingWallet).not.toHaveBeenCalled();

      const ready = createMockRequest();
      await rerender({ request: ready });

      expect(ready.switchReceivingWallet).toHaveBeenCalledTimes(1);
      expect(ready.switchReceivingWallet).toHaveBeenCalledWith(
        Invoice.Lightning,
        WalletCurrency.Usd,
      );
      expect(defaultCarousel.syncOnchainWallet).toHaveBeenCalledWith(WalletCurrency.Usd);

      const later = createMockRequest();
      await rerender({ request: later });
      expect(later.switchReceivingWallet).not.toHaveBeenCalled();
    });

    it('stays on the wallet when tapped twice while the request loads', async () => {
      const loading = createMockRequest({ state: 'Loading' });
      const { result, rerender } = await renderHook(
        ({ request }: { request: MockRequest }) =>
          useReceiveFlow(request as never, defaultCarousel),
        { initialProps: { request: loading } },
      );

      await act(() => {
        result.current.handleToggleWallet();
        result.current.handleToggleWallet();
      });
      const ready = createMockRequest();
      await rerender({ request: ready });

      expect(ready.switchReceivingWallet).not.toHaveBeenCalled();
    });
  });

  describe('delegated actions', () => {
    it('exposes handleCopy from usePaymentActions', async () => {
      const request = createMockRequest();
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleCopy();
      });

      expect(mockCopyToClipboard).toHaveBeenCalled();
    });

    it('exposes handleShare from usePaymentActions', async () => {
      const request = createMockRequest();
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      await act(() => {
        result.current.handleShare();
      });

      expect(mockShare).toHaveBeenCalled();
    });

    it('exposes receiveViaNFC from useLnurlWithdraw', async () => {
      const request = createMockRequest();
      const { result } = await renderHook(() => useReceiveFlow(request as never, defaultCarousel));

      expect(result.current.receiveViaNFC).toBe(mockReceiveViaNFC);
    });
  });
});
