import {
  SettledSendHoldProvider,
  useSettledSendHold,
} from '@app/screens/send-bitcoin-screen/settled-send-hold';
import { renderHook } from '@testing-library/react-native';
import type React from 'react';

describe('useSettledSendHold', () => {
  it('outside the gated review, holds nothing and never counts the route as live', async () => {
    const { result } = await renderHook(() => useSettledSendHold());

    expect(() => result.current.hold()).not.toThrow();
    expect(result.current.isRouteLive()).toBe(false);
  });

  it('hands the screen the hold its provider gives', async () => {
    const value = { hold: jest.fn(), isRouteLive: () => true };
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <SettledSendHoldProvider value={value}>{children}</SettledSendHoldProvider>
    );
    const { result } = await renderHook(() => useSettledSendHold(), { wrapper });

    result.current.hold();

    expect(value.hold).toHaveBeenCalledTimes(1);
    expect(result.current.isRouteLive()).toBe(true);
  });
});
