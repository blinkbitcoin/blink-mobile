import { SendAnswer } from '@app/types/send-attempt';

describe('SendAnswer', () => {
  /** What a send's own answer says of where its money went, as the guard reads it. */
  it('names the three outcomes a send can answer with', () => {
    expect(SendAnswer).toEqual({
      WentOut: 'wentOut',
      DidNotGoOut: 'didNotGoOut',
      Unknown: 'unknown',
    });
  });
});
