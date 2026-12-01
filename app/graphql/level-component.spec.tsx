import { MockedProvider } from '@apollo/client/testing/react';
import { createCache } from '@app/graphql/cache';
import { LevelDocument } from '@app/graphql/generated';
import { IsAuthedContextProvider } from '@app/graphql/is-authed-context';
import { LevelContainer } from '@app/graphql/level-component';
import { useLevel } from '@app/graphql/level-context';
import { renderHook } from '@testing-library/react-native';
import type React from 'react';

type Level = 'ZERO' | 'ONE' | 'TWO' | 'THREE';

/** The container reads cache-only, so the level must already sit in the cache. */
const cacheWithLevel = (level?: Level) => {
  const cache = createCache();
  if (level) {
    cache.writeQuery({
      query: LevelDocument,
      data: {
        __typename: 'Query',
        me: {
          __typename: 'User',
          id: 'user-id',
          defaultAccount: { __typename: 'ConsumerAccount', id: 'account-id', level },
        },
      },
    });
  }
  return cache;
};

const renderContainer = async ({ isAuthed, level }: { isAuthed: boolean; level?: Level }) =>
  (
    await renderHook(() => useLevel(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <MockedProvider mocks={[]} cache={cacheWithLevel(level)}>
          <IsAuthedContextProvider value={isAuthed}>
            <LevelContainer>{children}</LevelContainer>
          </IsAuthedContextProvider>
        </MockedProvider>
      ),
    })
  ).result;

describe('LevelContainer', () => {
  it('reports an unauthenticated user with nothing cached as NonAuth with no levels', async () => {
    const result = await renderContainer({ isAuthed: false });

    expect(result.current).toEqual({
      isAtLeastLevelZero: false,
      isAtLeastLevelOne: false,
      isAtLeastLevelTwo: false,
      isAtLeastLevelThree: false,
      currentLevel: 'NonAuth',
    });
  });

  it('reports an authenticated user whose level is not cached yet as level zero but NonAuth', async () => {
    const result = await renderContainer({ isAuthed: true });

    expect(result.current).toEqual({
      isAtLeastLevelZero: true,
      isAtLeastLevelOne: false,
      isAtLeastLevelTwo: false,
      isAtLeastLevelThree: false,
      currentLevel: 'NonAuth',
    });
  });

  it.each([
    { level: 'ZERO', atLeastOne: false, atLeastTwo: false, atLeastThree: false },
    { level: 'ONE', atLeastOne: true, atLeastTwo: false, atLeastThree: false },
    { level: 'TWO', atLeastOne: true, atLeastTwo: true, atLeastThree: false },
    { level: 'THREE', atLeastOne: true, atLeastTwo: true, atLeastThree: true },
  ] as const)(
    'derives the flags for an authenticated $level account',
    async ({ level, atLeastOne, atLeastTwo, atLeastThree }) => {
      const result = await renderContainer({ isAuthed: true, level });

      expect(result.current).toEqual({
        isAtLeastLevelZero: true,
        isAtLeastLevelOne: atLeastOne,
        isAtLeastLevelTwo: atLeastTwo,
        isAtLeastLevelThree: atLeastThree,
        currentLevel: level,
      });
    },
  );

  it('reports NonAuth once signed out, even with a level still cached', async () => {
    const result = await renderContainer({ isAuthed: false, level: 'TWO' });

    // Looks off: isAtLeastLevelOne/Two ignore isAuthed, so a stale cached level still counts.
    expect(result.current).toEqual({
      isAtLeastLevelZero: false,
      isAtLeastLevelOne: true,
      isAtLeastLevelTwo: true,
      isAtLeastLevelThree: false,
      currentLevel: 'NonAuth',
    });
  });
});
