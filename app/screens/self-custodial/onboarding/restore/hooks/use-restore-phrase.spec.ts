import { PhraseStep } from '@app/navigation/stack-param-lists';

import {
  RestoreStatus,
  useRestorePhrase,
} from '@app/screens/self-custodial/onboarding/restore/hooks/use-restore-phrase';
import { act, renderHook } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockRequestRestore = jest.fn();
const mockGetString = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  getString: () => mockGetString(),
}));

jest.mock('bip39', () => ({
  validateMnemonic: (m: string) => m.split(' ').length === 12 && m.startsWith('valid'),
  wordlists: { english: [] },
}));

const mockUpdateWord = jest.fn();
const mockHandlePaste = jest.fn();

let mockBip39State = {
  words: Array(12).fill(''),
  stepWords: Array(6).fill(''),
  offset: 0,
  activeIndex: 0,
  setActiveIndex: jest.fn(),
  updateWord: mockUpdateWord,
  handlePaste: mockHandlePaste,
  suggestions: [],
  selectSuggestion: jest.fn(),
  stepFilled: false,
  allFilled: false,
  focusRequest: null as number | null,
  clearFocusRequest: jest.fn(),
};

jest.mock('@app/hooks/use-bip39-input', () => ({
  useBip39Input: () => mockBip39State,
}));

jest.mock('@app/screens/self-custodial/onboarding/restore/hooks/use-restore-wallet', () => ({
  RestoreWalletStatus: { Idle: 'idle', Restoring: 'restoring', Error: 'error' },
  useRestoreWallet: () => ({
    status: 'idle',
    requestRestore: mockRequestRestore,
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      RestoreScreen: {
        invalidMnemonic: () => 'Invalid mnemonic',
        pasteFailed: () => 'Paste failed',
      },
    },
  }),
}));

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: readonly unknown[]) => mockToastShow(...args),
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  ...jest.requireActual('@app/utils/error-logging'),
  reportError: (...args: readonly unknown[]) => mockReportError(...args),
}));

describe('useRestorePhrase', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBip39State = {
      words: Array(12).fill(''),
      stepWords: Array(6).fill(''),
      offset: 0,
      activeIndex: 0,
      setActiveIndex: jest.fn(),
      updateWord: mockUpdateWord,
      handlePaste: mockHandlePaste,
      suggestions: [],
      selectSuggestion: jest.fn(),
      stepFilled: false,
      allFilled: false,
      focusRequest: null as number | null,
      clearFocusRequest: jest.fn(),
    };
  });

  it('re-exports the restore wallet status for the screen', () => {
    expect(RestoreStatus.Restoring).toBe('restoring');
  });

  it('returns initial state', async () => {
    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.First }));

    expect(result.current.validationError).toBeNull();
    expect(result.current.status).toBe('idle');
    expect(result.current.isStep1).toBe(true);
  });

  it('navigates to step 2 on continue from step 1', async () => {
    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.First }));

    await act(() => {
      result.current.handleContinue();
    });

    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialRestorePhrase', {
      step: PhraseStep.Second,
      words: Array(12).fill(''),
    });
  });

  it('pastes from clipboard', async () => {
    mockGetString.mockResolvedValue('word1 word2 word3');

    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.First }));

    await act(async () => {
      await result.current.handlePasteFromClipboard();
    });

    expect(mockHandlePaste).toHaveBeenCalledWith('word1 word2 word3');
  });

  it('auto-navigates to step 2 when full valid phrase is pasted in step 1', async () => {
    mockHandlePaste.mockReturnValue(true);
    const fullPhrase = 'valid a b c d e f g h i j k';

    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.First }));

    let returned: boolean | undefined;
    await act(() => {
      returned = result.current.handlePaste(fullPhrase);
    });

    expect(returned).toBe(true);
    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialRestorePhrase', {
      step: PhraseStep.Second,
      words: fullPhrase.split(' '),
    });
  });

  it('does not auto-navigate when paste happens on step 2', async () => {
    mockHandlePaste.mockReturnValue(true);
    const fullPhrase = 'valid a b c d e f g h i j k';

    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.Second }));

    await act(() => {
      result.current.handlePaste(fullPhrase);
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('does not auto-navigate when paste yields invalid mnemonic', async () => {
    mockHandlePaste.mockReturnValue(true);

    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.First }));

    await act(() => {
      result.current.handlePaste('invalid a b c d e f g h i j k');
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  /** The paste control lives on a header onPress, so a clipboard rejection would surface
   *  as an unhandled promise rejection; it is reported and toasted instead. */
  it('reports and toasts a clipboard read failure instead of rejecting', async () => {
    mockGetString.mockRejectedValue(new Error('clipboard unavailable'));

    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.First }));

    await act(async () => {
      await expect(result.current.handlePasteFromClipboard()).resolves.toBeUndefined();
    });

    expect(mockHandlePaste).not.toHaveBeenCalled();
    expect(mockReportError).toHaveBeenCalledWith(
      'Restore phrase clipboard read',
      expect.any(Error),
    );
    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Paste failed' }),
    );
  });

  it('does not paste when clipboard is empty', async () => {
    mockGetString.mockResolvedValue('');

    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.First }));

    await act(async () => {
      await result.current.handlePasteFromClipboard();
    });

    expect(mockHandlePaste).not.toHaveBeenCalled();
  });

  it('isValid is false when not all words filled', async () => {
    mockBip39State.allFilled = false;

    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.First }));

    expect(result.current.isValid).toBe(false);
  });

  it('isValid is true when all words valid', async () => {
    mockBip39State.allFilled = true;
    mockBip39State.words = 'valid a b c d e f g h i j k'.split(' ');

    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.First }));

    expect(result.current.isValid).toBe(true);
  });

  it('isValid is false when mnemonic invalid', async () => {
    mockBip39State.allFilled = true;
    mockBip39State.words = 'invalid a b c d e f g h i j k'.split(' ');

    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.First }));

    expect(result.current.isValid).toBe(false);
  });

  it('sets validation error on invalid mnemonic restore', async () => {
    mockBip39State.allFilled = true;
    mockBip39State.words = 'invalid a b c d e f g h i j k'.split(' ');

    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.Second }));

    await act(async () => {
      await result.current.handleRestore();
    });

    expect(result.current.validationError).toBe('Invalid mnemonic');
    expect(mockRequestRestore).not.toHaveBeenCalled();
  });

  it('calls restore with valid mnemonic', async () => {
    mockBip39State.allFilled = true;
    mockBip39State.words = 'valid a b c d e f g h i j k'.split(' ');
    mockRequestRestore.mockResolvedValue(undefined);

    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.Second }));

    await act(async () => {
      await result.current.handleRestore();
    });

    expect(mockRequestRestore).toHaveBeenCalledWith('valid a b c d e f g h i j k');
    expect(result.current.validationError).toBeNull();
  });

  /** useRestoreWallet reports its own failures and drives its status state; the hook
   *  only has to keep the rejection from escaping the button's onPress. */
  it('swallows a rejecting restore instead of rethrowing', async () => {
    mockBip39State.allFilled = true;
    mockBip39State.words = 'valid a b c d e f g h i j k'.split(' ');
    mockRequestRestore.mockRejectedValue(new Error('restore failed'));

    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.Second }));

    await expect(
      act(async () => {
        await result.current.handleRestore();
      }),
    ).resolves.toBeUndefined();
  });

  it('clears validation error on word update', async () => {
    const { result } = await renderHook(() => useRestorePhrase({ step: PhraseStep.First }));

    await act(() => {
      result.current.updateWord(0, 'test');
    });

    expect(mockUpdateWord).toHaveBeenCalledWith(0, 'test');
  });
});
