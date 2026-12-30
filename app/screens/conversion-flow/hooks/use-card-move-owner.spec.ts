import { renderHook } from '@testing-library/react-native';

import { graphQLErrors } from '../../../../__tests__/helpers/apollo-errors';
import { useCardMoveOwner } from './use-card-move-owner';

const mockReadAccount = jest.fn();
const mockUseLazyQuery = jest.fn((_options: unknown) => [mockReadAccount]);
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useSendAttemptAccountLazyQuery: (options: unknown) => mockUseLazyQuery(options),
}));

const accountWith = (id: string) => ({ data: { me: { defaultAccount: { id } } } });

describe('useCardMoveOwner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reads the account from what the app already holds before asking for it', async () => {
    await renderHook(() => useCardMoveOwner());

    expect(mockUseLazyQuery).toHaveBeenCalledWith({ fetchPolicy: 'cache-first' });
  });

  it("names the signed-in account the move is kept for, asked with the move's context", async () => {
    mockReadAccount.mockResolvedValue(accountWith('account-1'));
    const { result } = await renderHook(() => useCardMoveOwner());
    const context = { requestSignal: new AbortController().signal };

    const owner = await result.current(context);

    expect(owner).toBe('account-1');
    expect(mockReadAccount).toHaveBeenCalledWith({ context });
  });

  it('names no account when the app holds none', async () => {
    mockReadAccount.mockResolvedValue({ data: { me: null } });
    const { result } = await renderHook(() => useCardMoveOwner());

    expect(await result.current()).toBeUndefined();
  });

  it('throws when the account read fails, so nothing moves', async () => {
    const error = graphQLErrors('Not authorized');
    mockReadAccount.mockResolvedValue({ data: undefined, error });
    const { result } = await renderHook(() => useCardMoveOwner());

    await expect(result.current()).rejects.toBe(error);
  });
});
