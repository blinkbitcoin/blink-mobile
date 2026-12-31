import {
  clear,
  getAllKeys,
  loadJson,
  loadJsonOrThrow,
  loadString,
  readString,
  remove,
  removeOrThrow,
  save,
  saveJson,
  saveString,
} from '@app/utils/storage';

const mockGetAllKeys = jest.fn();
const mockGetItem = jest.fn();
const mockSetItem = jest.fn();
const mockRemoveItem = jest.fn();
const mockClear = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getAllKeys: (...args: unknown[]) => mockGetAllKeys(...args),
    getItem: (...args: unknown[]) => mockGetItem(...args),
    setItem: (...args: unknown[]) => mockSetItem(...args),
    removeItem: (...args: unknown[]) => mockRemoveItem(...args),
    clear: (...args: unknown[]) => mockClear(...args),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

/** The removal pair, told apart the way the read pair is: one swallows, one tells. */
describe('removeOrThrow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('removes the key', async () => {
    mockRemoveItem.mockResolvedValue(undefined);

    await removeOrThrow('a');

    expect(mockRemoveItem).toHaveBeenCalledWith('a');
  });

  it('propagates a removal that failed', async () => {
    mockRemoveItem.mockRejectedValue(new Error('Database Error'));

    await expect(removeOrThrow('a')).rejects.toThrow('Database Error');
  });

  /** The contrast that makes the new helper necessary. */
  it('is what tells a failed removal apart from the best-effort remove', async () => {
    mockRemoveItem.mockRejectedValue(new Error('Database Error'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(remove('a')).resolves.toBeUndefined();
  });
});

describe('getAllKeys', () => {
  it('returns the stored keys', async () => {
    mockGetAllKeys.mockResolvedValue(['a', 'b']);

    expect(await getAllKeys()).toEqual(['a', 'b']);
  });

  it('returns null — not an empty list — when the listing fails', async () => {
    // An empty list is a fact about storage; a failure is the absence of one.
    // A sweep that cannot tell them apart marks itself complete having read
    // nothing, and never runs again.
    mockGetAllKeys.mockRejectedValue(new Error('storage unavailable'));

    expect(await getAllKeys()).toBeNull();
  });
});

describe('loadString', () => {
  it('returns the stored string for the key', async () => {
    mockGetItem.mockResolvedValue('hello');

    expect(await loadString('greeting')).toBe('hello');
    expect(mockGetItem).toHaveBeenCalledWith('greeting');
  });

  it('returns null when nothing is stored', async () => {
    mockGetItem.mockResolvedValue(null);

    expect(await loadString('missing')).toBeNull();
  });

  it('returns null when the read fails', async () => {
    mockGetItem.mockRejectedValue(new Error('read failed'));

    expect(await loadString('greeting')).toBeNull();
  });
});

describe('saveString', () => {
  it('stores the string as is and reports success', async () => {
    mockSetItem.mockResolvedValue(undefined);

    expect(await saveString('greeting', 'hello')).toBe(true);
    expect(mockSetItem).toHaveBeenCalledWith('greeting', 'hello');
  });

  it('reports failure when the write fails', async () => {
    mockSetItem.mockRejectedValue(new Error('write failed'));

    expect(await saveString('greeting', 'hello')).toBe(false);
  });
});

describe('saveJson', () => {
  it('stores the value serialised as JSON', async () => {
    mockSetItem.mockResolvedValue(undefined);

    await expect(saveJson('obj', { x: 1, y: [2] })).resolves.toBeUndefined();
    expect(mockSetItem).toHaveBeenCalledWith('obj', '{"x":1,"y":[2]}');
  });

  it('propagates the write error to the caller', async () => {
    const error = new Error('write failed');
    mockSetItem.mockRejectedValue(error);

    await expect(saveJson('obj', { x: 1 })).rejects.toBe(error);
  });
});

describe('loadJson', () => {
  it('parses the stored JSON', async () => {
    mockGetItem.mockResolvedValue('{"x":1}');

    expect(await loadJson('obj')).toEqual({ x: 1 });
    expect(mockGetItem).toHaveBeenCalledWith('obj');
  });

  it('returns null when nothing is stored', async () => {
    mockGetItem.mockResolvedValue(null);

    expect(await loadJson('obj')).toBeNull();
  });

  it('returns null for an empty stored string', async () => {
    mockGetItem.mockResolvedValue('');

    expect(await loadJson('obj')).toBeNull();
  });

  it('returns null when the stored value is not valid JSON', async () => {
    mockGetItem.mockResolvedValue('{not json');

    expect(await loadJson('obj')).toBeNull();
  });

  it('returns null when the read fails', async () => {
    mockGetItem.mockRejectedValue(new Error('read failed'));

    expect(await loadJson('obj')).toBeNull();
  });
});

describe('save', () => {
  it('stores the value serialised as JSON and reports success', async () => {
    mockSetItem.mockResolvedValue(undefined);

    expect(await save('obj', { x: 1 })).toBe(true);
    expect(mockSetItem).toHaveBeenCalledWith('obj', '{"x":1}');
  });

  it('reports failure instead of throwing when the write fails', async () => {
    mockSetItem.mockRejectedValue(new Error('write failed'));

    expect(await save('obj', { x: 1 })).toBe(false);
  });
});

describe('remove', () => {
  it('removes the key', async () => {
    mockRemoveItem.mockResolvedValue(undefined);

    await remove('obj');

    expect(mockRemoveItem).toHaveBeenCalledWith('obj');
  });

  it('logs the error instead of throwing when removal fails', async () => {
    const error = new Error('remove failed');
    mockRemoveItem.mockRejectedValue(error);
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(remove('obj')).resolves.toBeUndefined();

    expect(consoleError).toHaveBeenCalledWith(error);
    consoleError.mockRestore();
  });
});

describe('clear', () => {
  it('clears all storage', async () => {
    mockClear.mockResolvedValue(undefined);

    await clear();

    expect(mockClear).toHaveBeenCalledWith();
  });

  it('logs the error instead of throwing when clearing fails', async () => {
    const error = new Error('clear failed');
    mockClear.mockRejectedValue(error);
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(clear()).resolves.toBeUndefined();

    expect(consoleError).toHaveBeenCalledWith(error);
    consoleError.mockRestore();
  });
});

describe('loadJsonOrThrow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('parses the stored value', async () => {
    mockGetItem.mockResolvedValue(JSON.stringify({ step: 'balancesOverview' }));

    expect(await loadJsonOrThrow('key')).toEqual({ step: 'balancesOverview' });
  });

  it('returns null when the key holds nothing', async () => {
    mockGetItem.mockResolvedValue(null);

    expect(await loadJsonOrThrow('key')).toBeNull();
  });

  it('throws when the read fails, instead of reporting an empty store', async () => {
    /** A caller that ends a flow on "nothing stored" must not be told that by a store it
     *  merely could not open (blink-wip#1211). */
    mockGetItem.mockRejectedValue(new Error('SQLITE_CORRUPT'));

    await expect(loadJsonOrThrow('key')).rejects.toThrow('SQLITE_CORRUPT');
  });

  it('reads unparseable content as absent, so the key stays replaceable', async () => {
    /** The opposite of a failed read: the store answered, and what it holds is
     *  definitively unusable. Throwing would leave the key unreadable and unwritable. */
    mockGetItem.mockResolvedValue('{ not json');

    expect(await loadJsonOrThrow('key')).toBeNull();
  });

  it('differs from loadJson, which reports both absent and unreadable as null', async () => {
    mockGetItem.mockRejectedValue(new Error('SQLITE_CORRUPT'));

    expect(await loadJson('key')).toBeNull();
    await expect(loadJsonOrThrow('key')).rejects.toThrow('SQLITE_CORRUPT');
  });
});

describe('readString', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reports a stored value as found', async () => {
    mockGetItem.mockResolvedValue('{}');

    expect(await readString('persistentState')).toEqual({ status: 'found', value: '{}' });
    expect(mockGetItem).toHaveBeenCalledWith('persistentState');
  });

  it('reports a key that is not there as absent', async () => {
    mockGetItem.mockResolvedValue(null);

    expect(await readString('persistentState')).toEqual({ status: 'absent' });
  });

  it('reports a read that threw as failed, carrying the error', async () => {
    // The distinction this function exists for: absent is the fresh-install
    // signal, and answering a throwing store that way spends a credential wipe
    // on a device nobody reinstalled.
    const err = new Error('storage unavailable');
    mockGetItem.mockRejectedValue(err);

    expect(await readString('persistentState')).toEqual({ status: 'failed', err });
  });

  it('reports a rejection that is not an Error just as faithfully', async () => {
    mockGetItem.mockRejectedValue('not even an error');

    expect(await readString('persistentState')).toEqual({
      status: 'failed',
      err: 'not even an error',
    });
  });

  it('reports an empty stored value as found, not absent', async () => {
    // A zero-length value is a write that went wrong, not a key that was never
    // written, and its caller has a branch for damage that is not the
    // fresh-install one.
    mockGetItem.mockResolvedValue('');

    expect(await readString('persistentState')).toEqual({ status: 'found', value: '' });
  });

  it('leaves loadString collapsing both cases into null', async () => {
    // The contract every other caller reads as "skip this" is deliberately
    // unchanged; readString was added beside it rather than replacing it.
    mockGetItem.mockResolvedValue(null);
    expect(await loadString('anyKey')).toBeNull();

    mockGetItem.mockRejectedValue(new Error('storage unavailable'));
    expect(await loadString('anyKey')).toBeNull();
  });
});
