import { useBip39Input } from '@app/hooks/use-bip39-input';

import { act, renderHook } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

jest.mock('@app/utils/bip39-wordlist', () => ({
  BIP39_WORDLIST_EN: ['abandon', 'ability', 'able', 'about', 'above', 'absent', 'run', 'runway'],
  getBip39Suggestions: (prefix: string, options?: { maxResults?: number }) => {
    const all = ['abandon', 'ability', 'able', 'about', 'above', 'absent', 'run', 'runway'].filter(
      (w) => w.startsWith(prefix),
    );
    return options?.maxResults ? all.slice(0, options.maxResults) : all;
  },
  splitWords: (text: string) => text.trim().toLowerCase().split(/\s+/),
}));

describe('useBip39Input', () => {
  it('initializes with empty words', async () => {
    const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));

    expect(result.current.words).toHaveLength(12);
    expect(result.current.words.every((w) => w === '')).toBe(true);
  });

  it('accepts initialWords', async () => {
    const initial = ['abandon', 'ability', '', '', '', '', '', '', '', '', '', ''];
    const { result } = await renderHook(() =>
      useBip39Input({ wordCount: 12, initialWords: initial }),
    );

    expect(result.current.words[0]).toBe('abandon');
    expect(result.current.words[1]).toBe('ability');
  });

  it('updates a word', async () => {
    const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));

    await act(() => {
      result.current.updateWord(0, 'Abandon');
    });

    expect(result.current.words[0]).toBe('abandon');
  });

  it('returns stepWords for current step', async () => {
    const { result } = await renderHook(() =>
      useBip39Input({ wordCount: 12, wordsPerStep: 6, step: 1 }),
    );

    expect(result.current.stepWords).toHaveLength(6);
    expect(result.current.offset).toBe(0);
  });

  it('returns stepWords for step 2', async () => {
    const { result } = await renderHook(() =>
      useBip39Input({ wordCount: 12, wordsPerStep: 6, step: 2 }),
    );

    expect(result.current.stepWords).toHaveLength(6);
    expect(result.current.offset).toBe(6);
  });

  it('handles paste of correct word count', async () => {
    const { result } = await renderHook(() => useBip39Input({ wordCount: 3 }));

    let success = false;
    await act(() => {
      success = result.current.handlePaste('Abandon Ability Able');
    });

    expect(success).toBe(true);
    expect(result.current.words).toEqual(['abandon', 'ability', 'able']);
  });

  it('rejects paste of wrong word count', async () => {
    const { result } = await renderHook(() => useBip39Input({ wordCount: 3 }));

    let success = false;
    await act(() => {
      success = result.current.handlePaste('abandon ability');
    });

    expect(success).toBe(false);
  });

  it('provides suggestions after 3 characters', async () => {
    const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));

    await act(() => {
      result.current.updateWord(0, 'aba');
      result.current.setActiveIndex(0);
    });

    // Suggestions depend on keyboard being visible (keyboardVisible state)
    // In tests keyboard is not shown so suggestions are empty
    expect(result.current.suggestions).toEqual([]);
  });

  it('does not provide suggestions for valid BIP39 word', async () => {
    const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));

    await act(() => {
      result.current.updateWord(0, 'abandon');
      result.current.setActiveIndex(0);
    });

    expect(result.current.suggestions).toEqual([]);
  });

  it('selects suggestion and updates word', async () => {
    const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));

    await act(() => {
      result.current.setActiveIndex(0);
      result.current.selectSuggestion('abandon');
    });

    expect(result.current.words[0]).toBe('abandon');
  });

  it('stepFilled is true when all step words are filled', async () => {
    const words = ['a', 'b', 'c', '', '', '', '', '', '', '', '', ''];
    const { result } = await renderHook(() =>
      useBip39Input({ wordCount: 12, wordsPerStep: 3, step: 1, initialWords: words }),
    );

    expect(result.current.stepFilled).toBe(true);
  });

  it('allFilled is true when all words are filled', async () => {
    const words = Array(12).fill('abandon');
    const { result } = await renderHook(() =>
      useBip39Input({ wordCount: 12, initialWords: words }),
    );

    expect(result.current.allFilled).toBe(true);
  });

  it('rejects paste with empty text', async () => {
    const { result } = await renderHook(() => useBip39Input({ wordCount: 3 }));

    let success = false;
    await act(() => {
      success = result.current.handlePaste('  ');
    });

    expect(success).toBe(false);
  });

  it('advances activeIndex when selecting suggestion mid-step', async () => {
    const { result } = await renderHook(() =>
      useBip39Input({ wordCount: 12, wordsPerStep: 6, step: 1 }),
    );

    await act(() => {
      result.current.setActiveIndex(2);
    });

    await act(() => {
      result.current.selectSuggestion('able');
    });

    expect(result.current.words[2]).toBe('able');
    expect(result.current.activeIndex).toBe(3);
  });

  it('does not advance past step boundary', async () => {
    const { result } = await renderHook(() =>
      useBip39Input({ wordCount: 12, wordsPerStep: 6, step: 1 }),
    );

    await act(() => {
      result.current.setActiveIndex(5);
    });

    await act(() => {
      result.current.selectSuggestion('absent');
    });

    expect(result.current.words[5]).toBe('absent');
    expect(result.current.activeIndex).toBe(5);
  });

  it('requests focus on next index when input is a prefix-unique BIP39 word', async () => {
    const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));

    await act(() => {
      result.current.updateWord(0, 'abandon');
    });

    expect(result.current.focusRequest).toBe(1);
  });

  it('does not advance when input is BIP39 word but prefix has multiple matches', async () => {
    const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));

    await act(() => {
      result.current.updateWord(0, 'run');
    });

    expect(result.current.focusRequest).toBeNull();
  });

  it('does not advance when input is not a BIP39 word', async () => {
    const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));

    await act(() => {
      result.current.updateWord(0, 'ru');
    });

    expect(result.current.focusRequest).toBeNull();
  });

  it('does not advance past last index in step', async () => {
    const { result } = await renderHook(() =>
      useBip39Input({ wordCount: 12, wordsPerStep: 6, step: 1 }),
    );

    await act(() => {
      result.current.updateWord(5, 'abandon');
    });

    expect(result.current.focusRequest).toBeNull();
  });

  it('clearFocusRequest resets focusRequest', async () => {
    const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));

    await act(() => {
      result.current.updateWord(0, 'abandon');
    });

    expect(result.current.focusRequest).toBe(1);

    await act(() => {
      result.current.clearFocusRequest();
    });

    expect(result.current.focusRequest).toBeNull();
  });

  /** Suggestions only render while the keyboard is up, so these drive the keyboard
   *  listeners directly instead of leaving the whole memo untested. */
  describe('with the keyboard visible', () => {
    const keyboardListeners: Record<string, () => void> = {};

    beforeEach(() => {
      jest.spyOn(Keyboard, 'addListener').mockImplementation((event, listener) => {
        keyboardListeners[event] = listener as () => void;
        return { remove: jest.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
      });
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    const showKeyboard = async () => act(() => keyboardListeners.keyboardDidShow());

    it('suggests matches for a 3+ character prefix', async () => {
      const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));
      await showKeyboard();

      await act(() => {
        result.current.setActiveIndex(0);
        result.current.updateWord(0, 'abo');
      });

      expect(result.current.suggestions).toEqual(['about', 'above']);
    });

    it('suggests nothing below the character threshold', async () => {
      const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));
      await showKeyboard();

      await act(() => {
        result.current.setActiveIndex(0);
        result.current.updateWord(0, 'ab');
      });

      expect(result.current.suggestions).toEqual([]);
    });

    it('suggests nothing for an empty active word', async () => {
      const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));
      await showKeyboard();

      await act(() => {
        result.current.setActiveIndex(0);
      });

      expect(result.current.suggestions).toEqual([]);
    });

    it('suggests nothing once the word is complete and unique', async () => {
      const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));
      await showKeyboard();

      await act(() => {
        result.current.setActiveIndex(2);
        result.current.updateWord(2, 'runway');
      });

      expect(result.current.suggestions).toEqual([]);
    });

    it('keeps suggesting when the typed word is a prefix of other words', async () => {
      const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));
      await showKeyboard();

      await act(() => {
        result.current.setActiveIndex(0);
        result.current.updateWord(0, 'run');
      });

      expect(result.current.suggestions).toEqual(['run', 'runway']);
    });

    it('hides suggestions and deselects when the keyboard closes', async () => {
      const { result } = await renderHook(() => useBip39Input({ wordCount: 12 }));
      await showKeyboard();

      await act(() => {
        result.current.setActiveIndex(0);
        result.current.updateWord(0, 'abo');
      });
      expect(result.current.suggestions).toEqual(['about', 'above']);

      await act(() => keyboardListeners.keyboardDidHide());

      expect(result.current.suggestions).toEqual([]);
      expect(result.current.activeIndex).toBe(-1);
    });
  });
});
