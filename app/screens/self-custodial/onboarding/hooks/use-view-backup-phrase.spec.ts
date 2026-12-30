import { useViewBackupPhrase } from '@app/screens/self-custodial/onboarding/hooks/use-view-backup-phrase';
import { act, renderHook, waitFor } from '@testing-library/react-native';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({ sparkCompatibleWalletsUrl: 'https://spark.example' }),
}));

const mockCopyToClipboard = jest.fn();
jest.mock('@app/hooks', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      BackupScreen: {
        ManualBackup: {
          Phrase: { copiedToast: () => 'Copied' },
          Success: { testSuccess: () => 'Your backup phrase is correct' },
        },
      },
    },
  }),
}));

const PHRASE =
  'youth indicate void nation bundle execute ritual artwork harvest genuine plunge captain';
let mockMnemonic = PHRASE;

jest.mock('@app/screens/self-custodial/onboarding/hooks/use-wallet-mnemonic', () => ({
  useWalletMnemonic: () => mockMnemonic,
}));

describe('useViewBackupPhrase', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMnemonic = PHRASE;
  });

  it('exposes all 12 words from the secure storage mnemonic', async () => {
    const { result } = await renderHook(() => useViewBackupPhrase());

    await waitFor(() => {
      expect(result.current.words).toHaveLength(12);
    });
    expect(result.current.words[0]).toBe('youth');
    expect(result.current.words[11]).toBe('captain');
  });

  it('copies the joined phrase with the localized toast message', async () => {
    const { result } = await renderHook(() => useViewBackupPhrase());

    await waitFor(() => expect(result.current.words).toHaveLength(12));
    await act(() => result.current.handleCopy());

    expect(mockCopyToClipboard).toHaveBeenCalledWith({
      content:
        'youth indicate void nation bundle execute ritual artwork harvest genuine plunge captain',
      message: 'Copied',
    });
  });

  it('navigates to the confirm screen with random challenges and the test-success message', async () => {
    const { result } = await renderHook(() => useViewBackupPhrase());

    await waitFor(() => expect(result.current.words).toHaveLength(12));
    await act(() => result.current.handleTestBackup());

    expect(mockNavigate).toHaveBeenCalledWith(
      'selfCustodialBackupPhraseConfirm',
      expect.objectContaining({
        challenges: expect.arrayContaining([
          expect.objectContaining({
            index: expect.any(Number),
            word: expect.any(String),
          }),
        ]),
        successMessage: 'Your backup phrase is correct',
      }),
    );
    const lastCall = mockNavigate.mock.calls[0][1];
    expect(lastCall.challenges).toHaveLength(3);
  });

  it('exposes no words while the mnemonic is empty', async () => {
    mockMnemonic = '';

    const { result } = await renderHook(() => useViewBackupPhrase());

    expect(result.current.words).toEqual([]);
  });

  it('copies an empty phrase and builds no challenges when there are no words', async () => {
    mockMnemonic = '';
    const { result } = await renderHook(() => useViewBackupPhrase());

    await act(() => result.current.handleCopy());
    await act(() => result.current.handleTestBackup());

    expect(mockCopyToClipboard).toHaveBeenCalledWith({ content: '', message: 'Copied' });
    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialBackupPhraseConfirm', {
      challenges: [],
      successMessage: 'Your backup phrase is correct',
    });
  });

  it('draws each challenge from the word at its index', async () => {
    const { result } = await renderHook(() => useViewBackupPhrase());

    await waitFor(() => expect(result.current.words).toHaveLength(12));
    await act(() => result.current.handleTestBackup());

    const { challenges } = mockNavigate.mock.calls[0][1];
    const words = PHRASE.split(' ');
    challenges.forEach(({ index, word }: { index: number; word: string }) => {
      expect(word).toBe(words[index]);
    });
    const indices = challenges.map((c: { index: number }) => c.index);
    expect(new Set(indices).size).toBe(3);
    expect([...indices].sort((a, b) => a - b)).toEqual(indices);
  });
});
