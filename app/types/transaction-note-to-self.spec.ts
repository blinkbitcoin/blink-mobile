import { TRANSACTION_NOTE_TO_SELF_MAX_LENGTH } from '@app/types/transaction-note-to-self';

describe('TRANSACTION_NOTE_TO_SELF_MAX_LENGTH', () => {
  it('caps a note to self at 140 characters, the cap the backend saves', () => {
    expect(TRANSACTION_NOTE_TO_SELF_MAX_LENGTH).toBe(140);
  });
});
