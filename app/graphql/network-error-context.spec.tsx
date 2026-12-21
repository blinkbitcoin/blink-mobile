import { NetworkErrorContextProvider, useNetworkError } from '@app/graphql/network-error-context';
import { renderHook } from '@testing-library/react-native';
import type React from 'react';

describe('useNetworkError', () => {
  it('has no error and no token outside a provider, and clearing is a no-op', async () => {
    const { result } = await renderHook(() => useNetworkError());

    expect(result.current.networkError).toBeUndefined();
    expect(result.current.token).toBeUndefined();
    expect(result.current.clearNetworkError()).toBeUndefined();
  });

  it('reads the error, token and clear callback the provider holds', async () => {
    const networkError = new Error('boom');
    const clearNetworkError = jest.fn();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <NetworkErrorContextProvider value={{ networkError, token: 'token-1', clearNetworkError }}>
        {children}
      </NetworkErrorContextProvider>
    );

    const { result } = await renderHook(() => useNetworkError(), { wrapper });

    expect(result.current.networkError).toBe(networkError);
    expect(result.current.token).toBe('token-1');
    result.current.clearNetworkError();
    expect(clearNetworkError).toHaveBeenCalledTimes(1);
  });
});
