import { loadLocale } from '@app/i18n/i18n-util.sync';
import { useCardPinUpdate } from '@app/screens/card-screen/pin-screens/hooks/use-card-pin-update';
import { act, renderHook } from '@testing-library/react-native';

const mockMutate = jest.fn();
let mockMutationLoading = false;
let mockPublicKeyLoading = false;
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardPinUpdateMutation: () => [mockMutate, { loading: mockMutationLoading }],
}));

let mockCard: { id: string } | undefined = { id: 'card-123' };
const mockFetchPublicKey = jest.fn();
jest.mock('@app/hooks/use-card-data', () => ({
  useCardData: () => ({ pinCard: mockCard }),
}));

jest.mock('@app/screens/card-screen/hooks', () => ({
  useCardEncryption: () => ({
    fetchPublicKey: mockFetchPublicKey,
    loading: mockPublicKeyLoading,
  }),
}));

jest.mock('@app/screens/card-screen/utils/card-encryption', () => ({
  encryptPin: () => ({
    encryptedPin: 'encrypted-pin-base64',
    iv: 'iv-base64',
    sessionId: 'session-id-base64',
  }),
}));

jest.mock('@app/graphql/utils', () => ({
  getErrorMessages: (
    input: readonly { message: string }[] | { errors: readonly { message: string }[] },
  ) => ('errors' in input ? input.errors : input).map((e) => e.message).join(', '),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        PinScreens: {
          common: {
            cardNotFound: () => 'Card not found. Please try again.',
            pinUpdateFailed: () => 'Failed to update PIN. Please try again.',
          },
        },
      },
    },
  }),
}));

import { toastShow } from '@app/utils/toast';
import { graphQLErrors } from '../../../../../__tests__/helpers/apollo-errors';

describe('useCardPinUpdate', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockCard = { id: 'card-123' };
    mockMutationLoading = false;
    mockPublicKeyLoading = false;
    mockFetchPublicKey.mockResolvedValue({
      data: {
        cardEncryptionPublicKey: '-----BEGIN PUBLIC KEY-----\nMOCK\n-----END PUBLIC KEY-----',
      },
    });
  });

  it('returns true on successful mutation', async () => {
    mockMutate.mockResolvedValue({
      data: { cardPinUpdate: true },
      errors: undefined,
    });

    const { result } = await renderHook(() => useCardPinUpdate());

    let success = false;
    await act(async () => {
      success = await result.current.updatePin('5829');
    });

    expect(success).toBe(true);
    expect(mockFetchPublicKey).toHaveBeenCalled();
    expect(mockMutate).toHaveBeenCalledWith({
      variables: {
        input: {
          cardId: 'card-123',
          encryptedPin: 'encrypted-pin-base64',
          iv: 'iv-base64',
          sessionId: 'session-id-base64',
        },
      },
    });
  });

  it('returns false and shows toast when public key not available', async () => {
    mockFetchPublicKey.mockResolvedValue({
      data: { cardEncryptionPublicKey: null },
    });

    const { result } = await renderHook(() => useCardPinUpdate());

    let success = true;
    await act(async () => {
      success = await result.current.updatePin('5829');
    });

    expect(success).toBe(false);
    expect(mockMutate).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to update PIN. Please try again.',
      }),
    );
  });

  it('returns false and shows toast on GQL errors', async () => {
    mockMutate.mockResolvedValue({
      data: null,
      error: graphQLErrors('server error'),
    });

    const { result } = await renderHook(() => useCardPinUpdate());

    let success = true;
    await act(async () => {
      success = await result.current.updatePin('5829');
    });

    expect(success).toBe(false);
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'server error' }));
  });

  it('returns false and shows toast when mutation returns false', async () => {
    mockMutate.mockResolvedValue({
      data: { cardPinUpdate: false },
      errors: undefined,
    });

    const { result } = await renderHook(() => useCardPinUpdate());

    let success = true;
    await act(async () => {
      success = await result.current.updatePin('5829');
    });

    expect(success).toBe(false);
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Failed to update PIN. Please try again.',
      }),
    );
  });

  it('returns false and shows toast when no card id', async () => {
    mockCard = undefined;

    const { result } = await renderHook(() => useCardPinUpdate());

    let success = true;
    await act(async () => {
      success = await result.current.updatePin('5829');
    });

    expect(success).toBe(false);
    expect(mockMutate).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Card not found. Please try again.',
      }),
    );
  });

  it('returns false on network error', async () => {
    mockMutate.mockRejectedValue(new Error('Network error'));

    const { result } = await renderHook(() => useCardPinUpdate());

    let success = true;
    await act(async () => {
      success = await result.current.updatePin('5829');
    });

    expect(success).toBe(false);
    expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ message: 'Network error' }));
  });

  it('returns false without a toast when something other than an Error is thrown', async () => {
    mockMutate.mockRejectedValue('boom');

    const { result } = await renderHook(() => useCardPinUpdate());

    let success = true;
    await act(async () => {
      success = await result.current.updatePin('5829');
    });

    expect(success).toBe(false);
    expect(toastShow).not.toHaveBeenCalled();
  });

  it('returns false and shows toast when fetching the public key returns no data', async () => {
    mockFetchPublicKey.mockResolvedValue({ data: undefined });

    const { result } = await renderHook(() => useCardPinUpdate());

    let success = true;
    await act(async () => {
      success = await result.current.updatePin('5829');
    });

    expect(success).toBe(false);
    expect(mockMutate).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Failed to update PIN. Please try again.' }),
    );
  });

  it('returns false and shows toast when the mutation returns no data', async () => {
    mockMutate.mockResolvedValue({ data: undefined });

    const { result } = await renderHook(() => useCardPinUpdate());

    let success = true;
    await act(async () => {
      success = await result.current.updatePin('5829');
    });

    expect(success).toBe(false);
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Failed to update PIN. Please try again.' }),
    );
  });

  describe('loading', () => {
    it('is false when neither request is in flight', async () => {
      const { result } = await renderHook(() => useCardPinUpdate());

      expect(result.current.loading).toBe(false);
    });

    it('is true while the mutation is in flight', async () => {
      mockMutationLoading = true;

      const { result } = await renderHook(() => useCardPinUpdate());

      expect(result.current.loading).toBe(true);
    });

    it('is true while the public key is being fetched', async () => {
      mockPublicKeyLoading = true;

      const { result } = await renderHook(() => useCardPinUpdate());

      expect(result.current.loading).toBe(true);
    });
  });
});
