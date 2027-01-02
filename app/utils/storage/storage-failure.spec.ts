import {
  classifyStorageFailure,
  PINNED_ASYNC_STORAGE_VERSION,
  StorageFailure,
  StorageWriteError,
} from '@app/utils/storage/storage-failure';
import { version as asyncStorageVersion } from '@react-native-async-storage/async-storage/package.json';

describe('storage failure classification', () => {
  it('is pinned to the async-storage version its markers were read from', () => {
    /** If this fails, the library moved: re-read its native error surface (iOS
     *  AsyncStorage.mm and legacy_storage/RNCAsyncStorage.mm, Android
     *  legacy_storage/LegacyStorageModule.kt), update the markers, then update this pin. */
    expect(asyncStorageVersion).toBe(PINNED_ASYNC_STORAGE_VERSION);
  });

  describe('out of space', () => {
    const expectOutOfSpace = (message: string): void => {
      expect(classifyStorageFailure(new Error(message))).toBe(StorageFailure.OutOfSpace);
    };

    it("recognizes SQLite's own wording on Android", () => {
      expectOutOfSpace('database or disk is full (code 13 SQLITE_FULL)');
    });

    it('recognizes the bare SQLITE_FULL code', () => {
      expectOutOfSpace('error code 13: SQLITE_FULL');
    });

    it('matches regardless of the casing the platform used', () => {
      expect(classifyStorageFailure(new Error('DATABASE OR DISK IS FULL'))).toBe(
        StorageFailure.OutOfSpace,
      );
    });
  });

  /**
   * What async-storage 3.2 rejects with on iOS: the operation, the store's own message and
   * the description of the NSError under it. The system errors were read off a write to a
   * full volume.
   */
  describe('out of space, as iOS reports it', () => {
    const expectOutOfSpace = (message: string): void => {
      expect(classifyStorageFailure(new Error(message))).toBe(StorageFailure.OutOfSpace);
    };

    it('recognizes a value that did not fit', () => {
      expectOutOfSpace(
        'Failed to set key-value pairs: Failed to write value.Error Domain=NSCocoaErrorDomain ' +
          'Code=640 "You can\u2019t save the file \u201cvalue\u201d because the volume ' +
          '\u201cData\u201d is out of space."',
      );
    });

    it('recognizes it in another language by the POSIX error under it', () => {
      expectOutOfSpace(
        'Failed to set key-value pairs: Failed to write manifest file.Error ' +
          'Domain=NSCocoaErrorDomain Code=640 "(null)" UserInfo={NSUnderlyingError=0x10da01140 ' +
          '{Error Domain=NSPOSIXErrorDomain Code=28 "No space left on device"}}',
      );
    });
  });

  describe('unknown', () => {
    it("refuses to conclude anything from Android's opaque database error", () => {
      /** The case that matters most, and the one the message cannot answer: a busy
       *  database and a corrupt one both arrive as this exact string. */
      expect(classifyStorageFailure(new Error('Database Error'))).toBe(StorageFailure.Unknown);
    });

    const expectUnknown = (message: string): void => {
      expect(classifyStorageFailure(new Error(message))).toBe(StorageFailure.Unknown);
    };

    it('does not claim an iOS read failure is about space', () => {
      expectUnknown(
        'Failed to get values for keys: Failed to read storage file.Error ' +
          'Domain=NSCocoaErrorDomain Code=257 "The file couldn\u2019t be opened because you ' +
          'don\u2019t have permission to view it."',
      );
    });

    it('does not claim an iOS manifest write failure is about space', () => {
      expectUnknown('Failed to set key-value pairs: Failed to write manifest file.');
    });

    it('does not claim an iOS encoding failure is about space', () => {
      expectUnknown('Failed to get values for keys: Incorrect encoding of storage file: 4');
    });

    it('does not claim Android corruption is about space', () => {
      expectUnknown('database disk image is malformed (code 11 SQLITE_CORRUPT)');
    });

    it("does not claim the Android wrapper's catch-all is about space", () => {
      expectUnknown('Unexpected AsyncStorage error: something else');
    });

    it('handles a rejection that is not an Error at all', () => {
      expect(classifyStorageFailure('plain string')).toBe(StorageFailure.Unknown);
      expect(classifyStorageFailure(undefined)).toBe(StorageFailure.Unknown);
    });

    it('reads space wording out of a non-Error rejection too', () => {
      expect(classifyStorageFailure('database or disk is full')).toBe(StorageFailure.OutOfSpace);
    });
  });
});

describe('StorageWriteError', () => {
  /** Callers catch it among unrelated errors, so it has to stay an Error they can tell
   *  apart by type and still report with the store's own message. */
  it("is an Error that keeps the store's message and names itself", () => {
    const error = new StorageWriteError(new Error('Database Error'));

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(StorageWriteError);
    expect(error.message).toBe('Database Error');
    expect(error.name).toBe('StorageWriteError');
  });

  /** The report groups by where the write failed, not by the hook that re-threw it. */
  it("keeps the store's own stack", () => {
    const storeError = new Error('Database Error');

    expect(new StorageWriteError(storeError).stack).toBe(storeError.stack);
  });

  it("keeps a stack of its own when the store's error has none", () => {
    const storeError = new Error('Database Error');
    storeError.stack = undefined;

    expect(new StorageWriteError(storeError).stack).toEqual(expect.any(String));
  });

  it('classifies a full disk where the store answered', () => {
    const error = new StorageWriteError(new Error('database or disk is full'));

    expect(error.failure).toBe(StorageFailure.OutOfSpace);
  });

  it('classifies any other refusal as unknown', () => {
    const error = new StorageWriteError(new Error('Database Error'));

    expect(error.failure).toBe(StorageFailure.Unknown);
  });

  it('reads the message and the kind out of a rejection that is not an Error', () => {
    const error = new StorageWriteError('database or disk is full');

    expect(error.message).toBe('database or disk is full');
    expect(error.failure).toBe(StorageFailure.OutOfSpace);
  });
});
