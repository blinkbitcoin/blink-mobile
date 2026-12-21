import {
  clearPendingRestore,
  holdPendingRestore,
  readPendingRestore,
} from '@app/screens/self-custodial/onboarding/restore/pending-restore';
import { BackupMethod } from '@app/self-custodial/providers/backup-state';

const restoreA = { mnemonic: 'word1 word2 word3', method: BackupMethod.Manual };
const restoreB = { mnemonic: 'word4 word5 word6', method: BackupMethod.Cloud };

describe('pending restore', () => {
  beforeEach(() => clearPendingRestore());

  it('holds nothing until a restore is held', () => {
    expect(readPendingRestore()).toBeNull();
  });

  it('reads back the restore it holds', () => {
    holdPendingRestore(restoreA);

    expect(readPendingRestore()).toBe(restoreA);
  });

  it('replaces a held restore with a newer one', () => {
    holdPendingRestore(restoreA);
    holdPendingRestore(restoreB);

    expect(readPendingRestore()).toBe(restoreB);
  });

  it('clears whatever it holds when no restore is named', () => {
    holdPendingRestore(restoreA);

    clearPendingRestore();

    expect(readPendingRestore()).toBeNull();
  });

  it('clears the named restore while it is the one held', () => {
    holdPendingRestore(restoreA);

    clearPendingRestore(restoreA);

    expect(readPendingRestore()).toBeNull();
  });

  it('keeps a newer restore when an older one is cleared', () => {
    holdPendingRestore(restoreA);
    holdPendingRestore(restoreB);

    clearPendingRestore(restoreA);

    expect(readPendingRestore()).toBe(restoreB);
  });

  it('clears for a screen that found nothing held, only while nothing is held', () => {
    clearPendingRestore(null);
    expect(readPendingRestore()).toBeNull();

    holdPendingRestore(restoreA);
    clearPendingRestore(null);

    expect(readPendingRestore()).toBe(restoreA);
  });
});
