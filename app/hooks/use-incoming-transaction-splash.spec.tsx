import {
  IncomingTransactionSplashContext,
  type SplashCandidate,
  SplashPaymentType,
  useIncomingTransactionSplash,
} from '@app/hooks/use-incoming-transaction-splash';
import { renderHook } from '@testing-library/react-native';
import type React from 'react';

const candidate = { transaction: { id: 'tx-1' }, paymentType: 'lightning' } as SplashCandidate;

describe('useIncomingTransactionSplash', () => {
  it('shows nothing and reports no splash without a provider', async () => {
    const { result } = await renderHook(() => useIncomingTransactionSplash());

    expect(result.current.showSplash(candidate)).toBe(false);
    expect(result.current.isSplashShownForHash('hash')).toBe(false);
    expect(() => result.current.showSplashes([candidate])).not.toThrow();
    expect(() => result.current.refresh(candidate)).not.toThrow();
  });

  it('reads the provider above it', async () => {
    const value = {
      showSplash: jest.fn(() => true),
      showSplashes: jest.fn(),
      refresh: jest.fn(),
      isSplashShownForHash: jest.fn(() => true),
      isSplashOnScreen: false,
    };
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <IncomingTransactionSplashContext.Provider value={value}>
        {children}
      </IncomingTransactionSplashContext.Provider>
    );

    const { result } = await renderHook(() => useIncomingTransactionSplash(), { wrapper });

    expect(result.current).toBe(value);
  });

  it('names the three payment types the splash tells apart', () => {
    expect(Object.values(SplashPaymentType)).toEqual(['lightning', 'intraledger', 'onchain']);
  });
});
