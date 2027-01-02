import { AccountLevel, LevelContextProvider, useLevel } from '@app/graphql/level-context';
import { renderHook } from '@testing-library/react-native';
import type React from 'react';

describe('AccountLevel', () => {
  it('maps each level to the value the server uses', () => {
    expect(AccountLevel).toEqual({
      NonAuth: 'NonAuth',
      Zero: 'ZERO',
      One: 'ONE',
      Two: 'TWO',
      Three: 'THREE',
    });
  });
});

describe('useLevel', () => {
  it('defaults to an unauthenticated user with no levels outside a provider', async () => {
    const { result } = await renderHook(() => useLevel());

    expect(result.current).toEqual({
      isAtLeastLevelZero: false,
      isAtLeastLevelOne: false,
      isAtLeastLevelTwo: false,
      isAtLeastLevelThree: false,
      currentLevel: 'NonAuth',
    });
  });

  it('returns the value given by the provider', async () => {
    const value = {
      isAtLeastLevelZero: true,
      isAtLeastLevelOne: true,
      isAtLeastLevelTwo: false,
      isAtLeastLevelThree: false,
      currentLevel: AccountLevel.One,
    };

    const { result } = await renderHook(() => useLevel(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <LevelContextProvider value={value}>{children}</LevelContextProvider>
      ),
    });

    expect(result.current).toBe(value);
  });
});
