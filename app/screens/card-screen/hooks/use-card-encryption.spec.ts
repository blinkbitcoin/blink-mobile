import { useCardEncryption } from '@app/screens/card-screen/hooks/use-card-encryption';
import { act, renderHook } from '@testing-library/react-native';

const mockLazyQuery = jest.fn();
const mockUseLazyQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  useCardEncryptionPublicKeyLazyQuery: (options: unknown) => {
    mockUseLazyQuery(options);
    return [mockLazyQuery, { loading: false }];
  },
}));

describe('useCardEncryption', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns fetchPublicKey and loading', async () => {
    const { result } = await renderHook(() => useCardEncryption());

    expect(result.current.fetchPublicKey).toBeDefined();
    expect(result.current.loading).toBe(false);
  });

  it('calls the lazy query when fetchPublicKey is invoked', async () => {
    mockLazyQuery.mockResolvedValue({
      data: {
        cardEncryptionPublicKey: '-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----',
      },
    });

    const { result } = await renderHook(() => useCardEncryption());

    let response: ReturnType<typeof mockLazyQuery> | undefined;
    await act(async () => {
      response = await result.current.fetchPublicKey();
    });

    expect(mockLazyQuery).toHaveBeenCalled();
    expect(response).toEqual({
      data: {
        cardEncryptionPublicKey: '-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----',
      },
    });
  });

  it('hands the fetch policy it is given to the lazy query', async () => {
    await renderHook(() => useCardEncryption({ fetchPolicy: 'network-only' }));

    expect(mockUseLazyQuery).toHaveBeenCalledWith({ fetchPolicy: 'network-only' });
  });

  it('leaves the lazy query on its default policy when given none', async () => {
    await renderHook(() => useCardEncryption());

    expect(mockUseLazyQuery).toHaveBeenCalledWith(undefined);
  });
});
