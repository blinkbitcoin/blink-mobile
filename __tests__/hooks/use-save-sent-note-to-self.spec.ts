import { useSaveSentNoteToSelf } from '@app/hooks/use-save-sent-note-to-self';
import { AccountType } from '@app/types/wallet';
import { it } from '@jest/globals';
import { renderHook, waitFor } from '@testing-library/react-native';

let mockActiveAccount: { id: string; type: AccountType } | undefined;
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}));

const mockSave = jest.fn();
const mockStoreFor = jest.fn();
jest.mock('@app/self-custodial/adapters/transaction-note-to-self', () => ({
  createSelfCustodialTransactionNoteToSelfStore: (accountId: string) => {
    mockStoreFor(accountId);
    return { save: (...args: unknown[]) => mockSave(...args) };
  },
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

describe('useSaveSentNoteToSelf', () => {
  beforeEach(async () => {
    mockActiveAccount = { id: 'account-1', type: AccountType.SelfCustodial };
    mockSave.mockReset().mockResolvedValue(true);
    mockStoreFor.mockReset();
    mockReportError.mockReset();
  });

  it('keeps the note to self, cleaned, against the payment it went out as', async () => {
    const { result } = await renderHook(() => useSaveSentNoteToSelf());

    result.current('payment-1', '  Paying\nfor dinner ');

    expect(mockStoreFor).toHaveBeenCalledWith('account-1');
    expect(mockSave).toHaveBeenCalledWith('payment-1', 'Paying for dinner');
  });

  it('keeps nothing on a custodial account, which has no store yet', async () => {
    mockActiveAccount = { id: 'account-1', type: AccountType.Custodial };
    const { result } = await renderHook(() => useSaveSentNoteToSelf());

    result.current('payment-1', 'Paying for dinner');

    expect(mockSave).not.toHaveBeenCalled();
  });

  it.each([
    ['no payment', undefined, 'Paying for dinner'],
    ['no note to self', 'payment-1', undefined],
    ['a note to self that cleans to nothing', 'payment-1', ' \n '],
  ])('keeps nothing with %s', async (_, paymentId, noteToSelf) => {
    const { result } = await renderHook(() => useSaveSentNoteToSelf());

    result.current(paymentId, noteToSelf);

    expect(mockSave).not.toHaveBeenCalled();
  });

  it('loses a note to self that fails to save, and only reports it', async () => {
    mockSave.mockRejectedValue(new Error('keychain'));
    const { result } = await renderHook(() => useSaveSentNoteToSelf());

    expect(() => result.current('payment-1', 'Paying for dinner')).not.toThrow();

    await waitFor(() =>
      expect(mockReportError).toHaveBeenCalledWith('send:save-note-to-self', expect.any(Error)),
    );
  });
});
